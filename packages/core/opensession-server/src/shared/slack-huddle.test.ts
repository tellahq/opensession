import { expect, test } from "bun:test";
import { huddleLength, huddleRoomOf } from "./slack-huddle";

test("an ended huddle keeps its times and everyone who joined", () => {
  expect(
    huddleRoomOf({
      date_start: 1000,
      date_end: 2920,
      has_ended: true,
      participants: [],
      participant_history: ["U1", "U2", "U1"],
    }),
  ).toEqual({ startedAt: 1000, endedAt: 2920, people: ["U1", "U2"] });
});

test("a huddle still going has no end", () => {
  expect(
    huddleRoomOf({
      date_start: 1000,
      date_end: 0,
      has_ended: false,
      participants: ["U3"],
    }),
  ).toEqual({ startedAt: 1000, people: ["U3"] });
});

test("a room without a start is not a huddle", () => {
  expect(huddleRoomOf(undefined)).toBeUndefined();
  expect(huddleRoomOf({ participants: ["U1"] })).toBeUndefined();
});

test("the length reads in minutes and hours", () => {
  expect(huddleLength(0, 20)).toBe("Under a minute");
  expect(huddleLength(0, 32 * 60)).toBe("32 min");
  expect(huddleLength(0, 65 * 60)).toBe("1 hr 5 min");
  expect(huddleLength(0, 120 * 60)).toBe("2 hr");
});
