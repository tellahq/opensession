import { describe, expect, it } from "bun:test";
import { retrySrc } from "./missing-still";

describe("retrySrc", () => {
  it("asks a /media URL again past any cache", () => {
    const src = "/media?path=%2Ftmp%2Fa.png&w=10&h=20";
    expect(retrySrc(src, 1)).toBe(`${src}&retry=1`);
    expect(retrySrc(`${src}&retry=1`, 2)).toBe(`${src}&retry=2`);
  });

  it("leaves any other address as written", () => {
    const signed = "https://cdn.example.test/a.png?sig=abc";
    expect(retrySrc(signed, 3)).toBe(signed);
  });
});
