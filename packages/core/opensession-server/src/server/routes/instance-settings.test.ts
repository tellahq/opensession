import sharp from "sharp";
import { getConfigAsync } from "../config";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { configuredAssetStorage } from "../config";
import type { RouteContext } from "./context";
import {
  assetStorageCandidate,
  handleInstanceSettingsRoutes,
} from "./instance-settings";
import { handleStaticAssetsRoutes } from "./static-assets";

const saved = {
  config: process.env.OPENSESSION_CONFIG,
  state: process.env.OPENSESSION_STATE_DIR,
  clientId: process.env.OPENSESSION_GITHUB_CLIENT_ID,
};
const dirs: string[] = [];

async function seed(options: { storage?: boolean } = {}): Promise<{
  root: string;
  config: string;
}> {
  const root = mkdtempSync(join(tmpdir(), "opensession-instance-settings-"));
  dirs.push(root);
  const config = join(root, "config.json");
  writeFileSync(
    config,
    JSON.stringify({
      branding: { productName: "Open Session" },
      future: { keep: true },
      ...(options.storage
        ? {
            storage: {
              assets: {
                provider: "s3",
                bucket: "assets",
                region: "auto",
                endpoint: "https://account.r2.cloudflarestorage.com",
                prefix: "sessions/assets",
                accessKeyId: "key-id",
                secretAccessKey: "secret",
                forcePathStyle: false,
              },
            },
          }
        : {}),
      integrations: {
        github: { userPrAuth: true, oauthClientId: "test-client" },
      },
      identity: {
        team: [{ name: "Ada", github: "ada" }],
      },
    }),
  );
  process.env.OPENSESSION_CONFIG = config;
  await getConfigAsync();
  process.env.OPENSESSION_STATE_DIR = root;
  process.env.OPENSESSION_GITHUB_CLIENT_ID = "test-client";
  return { root, config };
}

function context(
  path: string,
  method = "GET",
  opts: { login?: string; body?: unknown; bytes?: Uint8Array } = {},
): RouteContext {
  const url = new URL(`http://localhost${path}`);
  return {
    req: new Request(url, {
      method,
      ...(opts.bytes
        ? {
            body: opts.bytes.slice().buffer as ArrayBuffer,
            headers: { "Content-Type": "image/png" },
          }
        : opts.body !== undefined
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(opts.body),
            }
          : {}),
    }),
    url,
    path,
    publicPrefix: "",
    authUser: opts.login ? { login: opts.login, name: opts.login } : null,
  };
}

function squarePngHeader(side = 256): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.set([73, 72, 68, 82], 12);
  for (const offset of [16, 20]) {
    bytes[offset] = (side >>> 24) & 0xff;
    bytes[offset + 1] = (side >>> 16) & 0xff;
    bytes[offset + 2] = (side >>> 8) & 0xff;
    bytes[offset + 3] = side & 0xff;
  }
  return bytes;
}

afterEach(() => {
  for (const [key, value] of [
    ["OPENSESSION_CONFIG", saved.config],
    ["OPENSESSION_STATE_DIR", saved.state],
    ["OPENSESSION_GITHUB_CLIENT_ID", saved.clientId],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("instance general settings", () => {
  test("writes the organization name and preserves unrelated config", async () => {
    const { config } = await seed();
    const response = await handleInstanceSettingsRoutes(
      context("/api/settings/general", "PUT", {
        login: "ada",
        body: { organizationName: " Acme " },
      }),
    );
    expect(response?.status).toBe(200);
    expect((await response?.json()).organizationName).toBe("Acme");
    const stored = JSON.parse(readFileSync(config, "utf-8"));
    expect(stored.organization).toEqual({ name: "Acme" });
    expect(stored.future).toEqual({ keep: true });
  });

  test("workspace uploads supply resized PWA icons, refresh on replacement, and fall back on removal", async () => {
    await seed();
    const paths = [
      ["/apple-touch-icon.png", 180],
      ["/apple-touch-icon-precomposed.png", 180],
      ["/icon-192.png", 192],
      ["/icon.png", 512],
      // The favicon and link-preview image agree with the install icons.
      ["/favicon.png", 192],
      ["/favicon.ico", 192],
    ] as const;
    const bundled = new Map<string, ArrayBuffer>();
    for (const [path] of paths) {
      const response = await handleStaticAssetsRoutes(context(path));
      expect(response?.status).toBe(200);
      bundled.set(path, await response!.arrayBuffer());
    }
    const macBefore = await (await handleStaticAssetsRoutes(
      context("/mac-app-icon.png"),
    ))!.arrayBuffer();
    let previousRevision = "";
    for (const color of ["#ff0000", "#0000ff"]) {
      const bytes = await sharp({
        create: { width: 256, height: 256, channels: 4, background: color },
      })
        .png()
        .toBuffer();
      const uploaded = await handleInstanceSettingsRoutes(
        context("/api/settings/general/icon", "POST", { login: "ada", bytes }),
      );
      expect(uploaded?.status).toBe(200);
      const { organizationIconRevision: revision } = await uploaded!.json();
      expect(revision).not.toBe(previousRevision);
      previousRevision = revision;
      for (const [path, size] of paths) {
        // Like Safari's installer, fetch without an authenticated API identity.
        const response = await handleStaticAssetsRoutes(context(path));
        expect(response?.headers.get("content-type")).toBe("image/png");
        expect(response?.headers.get("cache-control")).toBe("no-cache");
        const image = sharp(await response!.arrayBuffer());
        const metadata = await image.metadata();
        expect([metadata.width, metadata.height]).toEqual([size, size]);
        expect(metadata.hasAlpha).toBe(false);
        const pixel = await image.raw().toBuffer();
        expect([...pixel.subarray(0, 3)]).toEqual(
          color === "#ff0000" ? [255, 0, 0] : [0, 0, 255],
        );
      }
      const manifestResponse = await handleStaticAssetsRoutes({
        ...context("/manifest.webmanifest"),
        publicPrefix: "/backstage",
      });
      expect(manifestResponse?.headers.get("cache-control")).toBe("no-cache");
      const manifest = await manifestResponse!.json();
      expect(manifest.start_url).toBe("/backstage/");
      expect(manifest.icons.map((icon: { src: string }) => icon.src)).toEqual([
        `/backstage/icon-192.png?v=${revision}`,
        `/backstage/icon.png?v=${revision}`,
      ]);
      expect(manifest.shortcuts[0].icons[0].src).toBe(
        `/backstage/icon-192.png?v=${revision}`,
      );
    }
    const macAfter = await (await handleStaticAssetsRoutes(
      context("/mac-app-icon.png"),
    ))!.arrayBuffer();
    expect(macAfter).toEqual(macBefore);
    const removed = await handleInstanceSettingsRoutes(
      context("/api/settings/general/icon", "DELETE", { login: "ada" }),
    );
    expect(removed?.status).toBe(200);
    for (const [path] of paths) {
      const response = await handleStaticAssetsRoutes(context(path));
      expect(await response!.arrayBuffer()).toEqual(bundled.get(path)!);
    }
    const manifest = await (await handleStaticAssetsRoutes(
      context("/manifest.webmanifest"),
    ))!.json();
    expect(manifest.icons[0].src).toBe("/icon-192.png?v=6");
  });

  test("unreadable PNG artwork keeps the bundled install icon", async () => {
    await seed();
    const before = await (await handleStaticAssetsRoutes(
      context("/apple-touch-icon.png"),
    ))!.arrayBuffer();
    // Older uploads validate the PNG header, not the complete image stream.
    await handleInstanceSettingsRoutes(
      context("/api/settings/general/icon", "POST", {
        login: "ada",
        bytes: squarePngHeader(),
      }),
    );
    const after = await (await handleStaticAssetsRoutes(
      context("/apple-touch-icon.png"),
    ))!.arrayBuffer();
    expect(after).toEqual(before);
  });

  test("persists the worktree policy for new shared-checkout sessions", async () => {
    const { config } = await seed();
    const initial = await handleInstanceSettingsRoutes(
      context("/api/settings/worktrees", "GET", { login: "ada" }),
    );
    expect(initial?.status).toBe(200);
    expect((await initial?.json()).mode).toBe("shared");

    const updated = await handleInstanceSettingsRoutes(
      context("/api/settings/worktrees", "PUT", {
        login: "ada",
        body: { mode: "worktree" },
      }),
    );
    expect(updated?.status).toBe(200);
    expect((await updated?.json()).mode).toBe("worktree");
    const stored = JSON.parse(readFileSync(config, "utf-8"));
    expect(stored.selfDev).toBe("worktree");
    expect(stored.future).toEqual({ keep: true });
  });

  test("rejects an invalid worktree policy", async () => {
    const { config } = await seed();
    const response = await handleInstanceSettingsRoutes(
      context("/api/settings/worktrees", "PUT", {
        login: "ada",
        body: { mode: "sometimes" },
      }),
    );
    expect(response?.status).toBe(400);
    expect(JSON.parse(readFileSync(config, "utf-8")).selfDev).toBeUndefined();
  });

  test("masks the asset secret and retains it when a draft leaves it blank", async () => {
    await seed({ storage: true });
    const response = await handleInstanceSettingsRoutes(
      context("/api/settings/asset-storage", "GET", { login: "ada" }),
    );
    const body = await response?.json();
    expect(response?.status).toBe(200);
    expect(body).toMatchObject({
      provider: "s3",
      bucket: "assets",
      endpoint: "https://account.r2.cloudflarestorage.com",
      secretAccessKeySet: true,
    });
    expect(body.secretAccessKey).toBeUndefined();
    expect(configuredAssetStorage()).toMatchObject({
      provider: "s3",
      bucket: "assets",
      prefix: "sessions/assets",
      secretAccessKey: "secret",
    });

    expect(
      assetStorageCandidate({
        provider: "s3",
        bucket: "assets",
        region: "auto",
        endpoint: "https://account.r2.cloudflarestorage.com",
        prefix: "/sessions/assets/",
        accessKeyId: "key-id",
        secretAccessKey: "",
      }),
    ).toMatchObject({
      provider: "s3",
      prefix: "sessions/assets",
      secretAccessKey: "secret",
    });
  });

  test("switches back to local without deleting unrelated config", async () => {
    const { config } = await seed({ storage: true });
    const response = await handleInstanceSettingsRoutes(
      context("/api/settings/asset-storage", "PUT", {
        login: "ada",
        body: { provider: "local" },
      }),
    );
    expect(response?.status).toBe(200);
    expect((await response?.json()).provider).toBe("local");
    const stored = JSON.parse(readFileSync(config, "utf8"));
    expect(stored.storage).toBeUndefined();
    expect(stored.future).toEqual({ keep: true });
  });

  test("stores, serves, and removes the organization icon", async () => {
    await seed();
    const bytes = squarePngHeader();
    const upload = await handleInstanceSettingsRoutes(
      context("/api/settings/general/icon", "POST", { login: "ada", bytes }),
    );
    const uploaded = await upload?.json();
    expect(upload?.status).toBe(200);
    expect(uploaded.organizationIconUrl).toMatch(
      /^\/organization-icon\.png\?v=[a-f0-9]{12}$/,
    );

    const asset = await handleStaticAssetsRoutes(
      context("/organization-icon.png"),
    );
    expect(asset?.status).toBe(200);
    expect(asset?.headers.get("Content-Type")).toBe("image/png");
    expect(Array.from(new Uint8Array(await asset!.arrayBuffer()))).toEqual(
      Array.from(bytes),
    );

    const removed = await handleInstanceSettingsRoutes(
      context("/api/settings/general/icon", "DELETE", { login: "ada" }),
    );
    expect((await removed?.json()).organizationIconUrl).toBeNull();
    expect(
      (await handleStaticAssetsRoutes(context("/organization-icon.png")))
        ?.status,
    ).toBe(404);
  });

  test("the agent picture defaults to the app icon until one is uploaded", async () => {
    await seed();
    const before = await handleInstanceSettingsRoutes(
      context("/api/settings/identity", "GET", { login: "ada" }),
    );
    expect((await before?.json()).agentIconUrl).toBeNull();
    const bundled = await handleStaticAssetsRoutes(context("/agent-icon.png"));
    expect(bundled?.status).toBe(200);
    expect(bundled?.headers.get("Content-Type")).toBe("image/png");

    const bytes = squarePngHeader();
    const upload = await handleInstanceSettingsRoutes(
      context("/api/settings/identity/icon", "POST", { login: "ada", bytes }),
    );
    expect(upload?.status).toBe(200);
    expect((await upload?.json()).agentIconUrl).toMatch(
      /^\/agent-icon\.png\?v=[a-f0-9]{12}$/,
    );
    const asset = await handleStaticAssetsRoutes(context("/agent-icon.png"));
    expect(Array.from(new Uint8Array(await asset!.arrayBuffer()))).toEqual(
      Array.from(bytes),
    );

    const removed = await handleInstanceSettingsRoutes(
      context("/api/settings/identity/icon", "DELETE", { login: "ada" }),
    );
    expect((await removed?.json()).agentIconUrl).toBeNull();
    const after = await handleStaticAssetsRoutes(context("/agent-icon.png"));
    expect(Array.from(new Uint8Array(await after!.arrayBuffer()))).not.toEqual(
      Array.from(bytes),
    );
  });

  test("rejects non-square or oversized icon dimensions", async () => {
    await seed();
    const bytes = squarePngHeader(4096);
    const response = await handleInstanceSettingsRoutes(
      context("/api/settings/general/icon", "POST", { login: "ada", bytes }),
    );
    expect(response?.status).toBe(400);
    expect((await response?.json()).error).toContain("square icon");
  });

  test("rejects oversized icon bodies before storing them", async () => {
    await seed();
    const response = await handleInstanceSettingsRoutes(
      context("/api/settings/general/icon", "POST", {
        login: "ada",
        bytes: new Uint8Array(4 * 1024 * 1024 + 1),
      }),
    );
    expect(response?.status).toBe(413);
    expect((await response?.json()).error).toContain("4 MB");
  });
});
