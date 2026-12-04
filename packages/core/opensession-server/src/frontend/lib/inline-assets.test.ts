import { describe, expect, test } from "bun:test";
import { inlineAssetPaths } from "./inline-assets";

describe("inlineAssetPaths", () => {
  test("shows written assets first, then named ones", () => {
    expect(
      inlineAssetPaths(
        ["report.html"],
        "See `mock.html` and shots/before.png.",
        ["mock.html", "report.html", "shots/before.png", "data.bin"],
      ),
    ).toEqual(["report.html", "mock.html", "shots/before.png"]);
  });

  test("only pictures, recordings and pages, capped", () => {
    expect(
      inlineAssetPaths(
        ["a.bin", "b.mp3", "c.md", "d.css", "e.pdf", "f.png", "g.mp4"],
        "",
        [],
      ),
    ).toEqual(["f.png", "g.mp4"]);
    expect(
      inlineAssetPaths(["a.png", "b.jpg", "c.html", "d.webp"], "", []),
    ).toEqual(["a.png", "b.jpg", "c.html"]);
  });

  test("a named code file stays out", () => {
    expect(
      inlineAssetPaths([], "See proto2.css and rex.jpg.", [
        "proto2.css",
        "rex.jpg",
      ]),
    ).toEqual(["rex.jpg"]);
  });

  test("ignores ambiguous names and partial matches", () => {
    expect(
      inlineAssetPaths([], "Open before.png or mock.html.bak", [
        "a/before.png",
        "b/before.png",
        "mock.html",
      ]),
    ).toEqual([]);
  });

  test("a sentence-ending period still names the file", () => {
    expect(inlineAssetPaths([], "Open mock.html.", ["mock.html"])).toEqual([
      "mock.html",
    ]);
  });
});
