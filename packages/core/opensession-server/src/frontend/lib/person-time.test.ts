import { expect, test } from "bun:test";
import { localTime, timeDifference } from "./person-time";

test("their local time comes from their zone", () => {
  const noonUtc = new Date("2026-11-29T12:05:00Z");
  expect(localTime("Asia/Tokyo", noonUtc)).toMatch(/9:05/);
  expect(localTime("Not/AZone", noonUtc)).toBeUndefined();
});

test("the difference from you reads in hours", () => {
  expect(timeDifference(3600, 0)).toBe("1 hour ahead");
  expect(timeDifference(-18000, 3600)).toBe("6 hours behind");
  expect(timeDifference(19800, 0)).toBe("5.5 hours ahead");
  expect(timeDifference(0, 0)).toBe("");
});
