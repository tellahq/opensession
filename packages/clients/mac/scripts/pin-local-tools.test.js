const { afterEach, beforeEach, describe, expect, test } = require("bun:test");
const http = require("node:http");
const { currentRelease } = require("./pin-local-tools");

const TARGETS = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl",
  "linux-x64": "x86_64-unknown-linux-musl",
};
const sum = (letter) => letter.repeat(64);

let site;
let origin;
let published;

/** What asking the stand-in publishers looks like. */
const options = () => ({
  channels: {
    claude: `${origin}/claude/latest`,
    codex: `${origin}/codex/channels/latest`,
  },
  sources: { claude: `${origin}/claude`, codex: `${origin}/codex/releases` },
});

beforeEach(async () => {
  published = {};
  site = http.createServer((req, res) => {
    const body = published[req.url];
    if (body === undefined) {
      res.writeHead(404);
      return res.end();
    }
    res.end(body);
  });
  await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${site.address().port}`;
});

afterEach(() => new Promise((resolve) => site.close(resolve)));

describe("the publisher's current release", () => {
  test("of Claude Code is read from its manifests, for every computer", async () => {
    const platforms = (letter) =>
      Object.fromEntries(
        Object.keys(TARGETS).map((target) => [
          target,
          { checksum: sum(letter), size: 1234 },
        ]),
      );
    published["/claude/latest"] = "9.9.1\n";
    published["/claude/9.9.1/manifest.zst.json"] = JSON.stringify({
      platforms: platforms("a"),
    });
    published["/claude/9.9.1/manifest.json"] = JSON.stringify({
      platforms: platforms("b"),
    });
    const release = await currentRelease("claude", options());
    expect(release.version).toBe("9.9.1");
    expect(Object.keys(release.builds)).toEqual(Object.keys(TARGETS));
    expect(release.builds["darwin-arm64"]).toEqual({
      sha256: sum("a"),
      size: 1234,
      binarySha256: sum("b"),
    });
  });

  const channel = (url) =>
    JSON.stringify({
      tag_name: "rust-v0.5.0",
      assets: Object.values(TARGETS).map((triple) => ({
        name: `codex-${triple}.zst`,
        digest: `sha256:${sum("c")}`,
        browser_download_url: url(`codex-${triple}.zst`),
      })),
    });

  test("of Codex is read from its channel", async () => {
    published["/codex/channels/latest"] = channel(
      (name) => `${origin}/codex/releases/0.5.0/${name}`,
    );
    const release = await currentRelease("codex", options());
    expect(release.version).toBe("0.5.0");
    expect(release.builds["linux-x64"]).toEqual({ sha256: sum("c") });
    expect(Object.keys(release.builds)).toEqual(Object.keys(TARGETS));
  });

  test("is refused when Codex's files are not where the app fetches them", async () => {
    published["/codex/channels/latest"] = channel(
      (name) => `https://example.test/${name}`,
    );
    await expect(currentRelease("codex", options())).rejects.toThrow(
      /Codex has no checksum for darwin-arm64/,
    );
  });

  test("is refused when it does not name a version", async () => {
    published["/claude/latest"] = "<html>not found</html>";
    await expect(currentRelease("claude", options())).rejects.toThrow(
      /did not say which version is current/,
    );
  });
});
