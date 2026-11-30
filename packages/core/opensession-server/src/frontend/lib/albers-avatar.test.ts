import { expect, test } from "bun:test";
import { albersAvatar, albersPalette } from "./albers-avatar";

test("a person is drawn by their first name, in any case", () => {
  expect(albersPalette("Kent de Bruin")).toEqual(albersPalette("kent"));
  expect(albersAvatar(" Kent ")).toBe(albersAvatar("KENT"));
});

test("names spread across the palettes", () => {
  const names = ["Ada", "Bram", "Iris", "Jonas", "Maya", "Nora", "Priya"];
  const palettes = new Set(names.map((n) => albersPalette(n).join()));
  expect(palettes.size).toBeGreaterThan(3);
});

test("the inner colour rises from below and the outer ones wash the top", () => {
  const palette = albersPalette("Iris");
  const { background } = albersAvatar("Iris");
  const inner = palette[palette.length - 1];
  expect(background).toStartWith(
    `radial-gradient(in oklab 90% 80% at 50% 105%, ${inner} 0%`,
  );
  expect(background).toContain(
    `linear-gradient(in oklab 160deg, ${palette[0]}, ${palette[1]})`,
  );
});

test("a light palette takes dark ink and a dark one white", () => {
  const inks = new Set(
    ["Ada", "Bram", "Iris", "Jonas", "Maya", "Nora", "Priya", "Theo", "Ines"]
      .map((n) => albersAvatar(n).ink)
      .concat(
        ["Kent", "Louise", "Local User", "Assistant", "Yuki", "Tom", "Mia"].map(
          (n) => albersAvatar(n).ink,
        ),
      ),
  );
  expect(inks).toEqual(new Set(["#ffffff", "rgb(20 20 20 / 0.82)"]));
});
