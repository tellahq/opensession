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

test("the squares sit low, a third of each vertical gap below", () => {
  const svg = albersSvg("Iris");
  const rects = [
    ...svg.matchAll(
      /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="[\d.]+" fill="#/g,
    ),
  ].map((m) => m.slice(1).map(Number));
  expect(rects.length).toBe(albersPalette("Iris").length);
  const [, [x, y, size]] = rects;
  const below = 40 - (y + size);
  expect(y).toBeCloseTo(1.5 * x);
  expect(below).toBeCloseTo(0.5 * x);
});

test("the url is a self-contained svg", () => {
  expect(albersAvatarUrl("Nora")).toStartWith('url("data:image/svg+xml,');
});
