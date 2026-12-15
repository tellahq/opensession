import { expect, test } from "bun:test";
import {
  decodeMinibarItems,
  DEFAULT_SIDEBAR_SHORTCUTS,
  encodeMinibarItems,
  normalizeMinibarItems,
} from "./minibar-items";

test("Single sidebar shortcuts start without Team and allow an empty list", () => {
  expect(normalizeMinibarItems(DEFAULT_SIDEBAR_SHORTCUTS)).toBe(
    "channels,support,library",
  );
  expect(normalizeMinibarItems(["-"])).toBe("");
  expect(normalizeMinibarItems(["meetings", "channels"])).toBe(
    "channels,meetings",
  );
});

test("a choice stored before Team existed gets Team", () => {
  expect(decodeMinibarItems("channels,support,library")).toBe(
    "channels,team,support,library",
  );
  // Only Sessions, chosen before Team: Team is new, so it still joins.
  expect(decodeMinibarItems("-")).toBe("team");
});

test("leaving Team out is stored and stays out", () => {
  const stored = encodeMinibarItems("channels,support");
  expect(stored).toBe("channels,support,!team");
  expect(decodeMinibarItems(stored)).toBe("channels,support");
  expect(encodeMinibarItems("")).toBe("!team");
  expect(decodeMinibarItems("!team")).toBe("");
});

test("a stored Activity, a place since removed, is dropped", () => {
  expect(decodeMinibarItems("channels,team,activity,library")).toBe(
    "channels,team,library",
  );
});

test("a choice that shows Team round-trips unchanged", () => {
  const value = normalizeMinibarItems(["library", "team", "channels"]);
  expect(value).toBe("channels,team,library");
  expect(encodeMinibarItems(value)).toBe(value);
  expect(decodeMinibarItems(encodeMinibarItems(value))).toBe(value);
});
