import { describe, expect, test } from "bun:test";
import { DOCS_COLLAB_PATH, handleDocsCollabUpgrade } from "./collab-ws";

const url = new URL(
  `https://os.example.test${DOCS_COLLAB_PATH}?space=team&path=Welcome.md`,
);

function upgradeFrom(headers: Record<string, string>) {
  let upgraded = false;
  const response = handleDocsCollabUpgrade(
    new Request(url, {
      headers: { host: "os.example.test", ...headers },
    }),
    url,
    {
      upgrade: () => {
        upgraded = true;
        return true;
      },
    },
    null,
  );
  return { response, upgraded };
}

describe("docs co-editing socket", () => {
  test("a page on another site cannot open it, even without sign-in", () => {
    const foreign: Array<Record<string, string>> = [
      { origin: "https://evil.example.test" },
      { "sec-fetch-site": "cross-site", origin: "https://evil.example.test" },
      { origin: "null" },
    ];
    for (const headers of foreign) {
      const { response, upgraded } = upgradeFrom(headers);
      expect(response?.status).toBe(403);
      expect(upgraded).toBe(false);
    }
  });
});
