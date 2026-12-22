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
