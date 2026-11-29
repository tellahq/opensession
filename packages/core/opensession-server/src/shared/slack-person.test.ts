import { expect, test } from "bun:test";
import { MAX_STATUS_IDS, parseStatusIds, statusOf } from "./slack-person";

test("status ids are Slack user ids, deduplicated and capped", () => {
  expect(parseStatusIds("U1, W2,U1,C3,,bad")).toEqual(["U1", "W2"]);
  expect(parseStatusIds(null)).toEqual([]);
  const many = Array.from({ length: 60 }, (_, i) => `U${i}`).join(",");
  expect(parseStatusIds(many)).toHaveLength(MAX_STATUS_IDS);
});

test("a row keeps only presence and status", () => {
  expect(statusOf({ id: "U1", presence: "away", statusEmoji: "🌴" })).toEqual({
    id: "U1",
    presence: "away",
    statusEmoji: "🌴",
  });
  expect(statusOf({ id: "U2" })).toEqual({ id: "U2" });
});
