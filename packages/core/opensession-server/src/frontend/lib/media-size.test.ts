import { describe, expect, it } from "bun:test";
import { mediaSizeFromSrc, mediaSizeStyle } from "./media-size";

describe("mediaSizeFromSrc", () => {
  it("reads the size the server wrote into a /media URL", () => {
    expect(
      mediaSizeFromSrc("/media?path=%2Ftmp%2Fa.png&size=1280x720"),
    ).toEqual({ width: 1280, height: 720 });
  });

  it("has none for a URL without one", () => {
    expect(mediaSizeFromSrc("/media?path=%2Ftmp%2Fa.png")).toBeNull();
    expect(mediaSizeFromSrc("/media?path=%2Ftmp%2Fsize%3D3x4.png")).toBeNull();
    expect(mediaSizeFromSrc("/media?path=x&size=0x10")).toBeNull();
    expect(mediaSizeFromSrc(undefined)).toBeNull();
  });

  it("styles the box from it", () => {
    expect(mediaSizeStyle({ width: 4, height: 3 })).toBe(
      "--media-w:4;--media-h:3",
    );
  });
});
