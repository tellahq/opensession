import { expect, test } from "bun:test";
import {
  decodeMinibarItems,
  encodeMinibarItems,
  normalizeMinibarItems,
} from "./minibar-items";

test("a choice stored before Team existed gets Team", () => {
  expect(decodeMinibarItems("channels,activity,library")).toBe(
    "channels,team,activity,library",
  );
  // Only Sessions, chosen before Team: Team is new, so it still joins.
  expect(decodeMinibarItems("-")).toBe("team");
});

test("leaving Team out is stored and stays out", () => {
  const stored = encodeMinibarItems("channels,activity");
  expect(stored).toBe("channels,activity,!team");
  expect(decodeMinibarItems(stored)).toBe("channels,activity");
  expect(encodeMinibarItems("")).toBe("!team");
  expect(decodeMinibarItems("!team")).toBe("");
});

test("a choice that shows Team round-trips unchanged", () => {
  const value = normalizeMinibarItems(["library", "team", "channels"]);
  expect(value).toBe("channels,team,library");
  expect(encodeMinibarItems(value)).toBe(value);
  expect(decodeMinibarItems(encodeMinibarItems(value))).toBe(value);
});
