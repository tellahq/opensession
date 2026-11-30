import { expect, test } from "bun:test";
import { albersAvatarUrl, albersPalette, albersSvg } from "./albers-avatar";

test("a person is drawn by their first name, in any case", () => {
  expect(albersPalette("Kent de Bruin")).toEqual(albersPalette("kent"));
  expect(albersAvatarUrl(" Kent ")).toBe(albersAvatarUrl("KENT"));
});

test("names spread across the palettes", () => {
  const names = ["Ada", "Bram", "Iris", "Jonas", "Maya", "Nora", "Priya"];
  const palettes = new Set(names.map((n) => albersPalette(n).join()));
  expect(palettes.size).toBeGreaterThan(3);
});

function squares(name: string) {
  return [
    ...albersSvg(name).matchAll(
      /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="[\d.]+" rx="[\d.]+" fill="#/g,
    ),
  ].map((m) => m.slice(1).map(Number));
}

test("the squares are concentric", () => {
  for (const [x, y, size] of squares("Iris")) {
    expect(y).toBe(x);
    expect(x + size / 2).toBeCloseTo(20);
  }
  expect(squares("Iris").length).toBe(albersPalette("Iris").length);
});

test("every inner square holds a white letter at 3:1 or better", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const inners = new Set<string>();
  for (let i = 0; i < 500; i++) inners.add(albersPalette(`n${i}`).at(-1) ?? "");
  for (const inner of inners)
    expect(1.05 / (luminance(inner) + 0.05)).toBeGreaterThanOrEqual(3);
});
