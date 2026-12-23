import { describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { UPLOADS_DIR } from "../uploads";
import type { RouteContext } from "./context";
import { handleMediaRoutes, keptScratchCopy } from "./media";

describe("keptScratchCopy", () => {
  it("maps a session's scratch file onto its walkthrough copy", () => {
    expect(
      keptScratchCopy(
        "/home/acme/.opensession/session-scratch/os-abc_1/shots/zoom bar.png",
      ),
    ).toBe(`${UPLOADS_DIR}/walkthrough/os-abc_1/zoom bar.png`);
  });

  it("sanitizes the name the way the walkthrough stages it", () => {
    expect(
      keptScratchCopy("/home/acme/.opensession/session-scratch/os-1/a+b.png"),
    ).toBe(`${UPLOADS_DIR}/walkthrough/os-1/a_b.png`);
  });

  it("leaves other paths alone", () => {
    expect(keptScratchCopy("/tmp/shots/after.png")).toBeNull();
    expect(
      keptScratchCopy("/home/acme/.opensession/session-scratch/.."),
    ).toBeNull();
  });
});

describe("/media", () => {
  const get = (path: string) => {
    const url = new URL(
      `http://localhost/media?path=${encodeURIComponent(path)}`,
    );
    return handleMediaRoutes({
      req: new Request(url),
      url,
      path: url.pathname,
      publicPrefix: "",
    } as unknown as RouteContext);
  };

  it("serves an uploaded file wherever the uploads are kept", async () => {
    const dir = join(UPLOADS_DIR, "media-test");
    await mkdir(dir, { recursive: true });
    try {
      await writeFile(join(dir, "views.csv"), "day,views\n");
      const response = await get(join(dir, "views.csv"));
      expect(response?.status).toBe(200);
      expect(await response?.text()).toBe("day,views\n");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("serves the pictures of a demo account, and only in one", async () => {
    // Outside the home and /tmp, where the Mac app keeps a demo's state.
    const state = await mkdtemp("/var/tmp/media-demo-");
    const keys = [
      "OPENSESSION_SESSIONS_DIR",
      "OPENSESSION_DEMO",
      "OPENSESSION_DEMO_DATASET",
    ] as const;
    const before = keys.map((key) => process.env[key]);
    try {
      process.env.OPENSESSION_SESSIONS_DIR = state;
      const media = join(state, "demo", "media");
      await mkdir(media, { recursive: true });
      await writeFile(join(media, "a.png"), "png");
      await writeFile(join(state, "demo", "b.png"), "png");
      expect((await get(join(media, "a.png")))?.status).toBe(403);
      process.env.OPENSESSION_DEMO = "1";
      process.env.OPENSESSION_DEMO_DATASET = "/dataset";
      expect((await get(join(media, "a.png")))?.status).toBe(200);
      expect((await get(join(state, "demo", "b.png")))?.status).toBe(403);
      expect((await get(`${media}/../b.png`))?.status).toBe(403);
    } finally {
      keys.forEach((key, index) => {
        if (before[index] === undefined) delete process.env[key];
        else process.env[key] = before[index];
      });
      await rm(state, { recursive: true, force: true });
    }
  });

  it("refuses other files, also in the home", async () => {
    const dir = await mkdtemp(join(homedir(), ".media-test-"));
    try {
      await writeFile(join(dir, "secret.json"), "{}");
      expect((await get(join(dir, "secret.json")))?.status).toBe(403);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
