import { expect, test } from "bun:test";
import { timeInZone } from "./local-time";

const noonUtc = new Date("2026-12-02T12:00:00Z");

test("formats the time in a known zone", () => {
  expect(timeInZone("Asia/Tokyo", noonUtc)).toContain("9");
  expect(timeInZone("UTC", noonUtc)).toContain("12");
});

test("is null for an empty or unknown zone", () => {
  expect(timeInZone("", noonUtc)).toBeNull();
  expect(timeInZone("Mars/Olympus", noonUtc)).toBeNull();
});
