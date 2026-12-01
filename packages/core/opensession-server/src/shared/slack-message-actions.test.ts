import { expect, test } from "bun:test";
import {
  PinBody,
  RemindBody,
  messageActionError,
  reminderPresets,
  reminderText,
} from "./slack-message-actions";

test("reminder presets run from minutes to next week, all in the future", () => {
  // A Wednesday afternoon.
  const now = new Date(2026, 11, 2, 15, 0, 0);
  const presets = reminderPresets(now);
  expect(presets.map((p) => p.label)).toEqual([
    "In 20 minutes",
    "In 1 hour",
    "In 3 hours",
    "Tomorrow",
    "Next week",
  ]);
  const seconds = now.getTime() / 1000;
  expect(presets[0]!.at).toBe(seconds + 1200);
  expect(new Date(presets[3]!.at * 1000).getHours()).toBe(9);
  const nextWeek = new Date(presets[4]!.at * 1000);
  expect(nextWeek.getDay()).toBe(1);
  expect(presets.every((p) => p.at > seconds)).toBe(true);
});

test("on a Sunday next week is the Monday after tomorrow", () => {
  const sunday = new Date(2026, 11, 6, 15, 0, 0);
  const nextWeek = new Date(reminderPresets(sunday)[4]!.at * 1000);
  expect(nextWeek.getDate()).toBe(14);
});

test("a reminder names the author and links the message", () => {
  expect(reminderText("Ada", "  ship  it ", "https://example.test/p1")).toBe(
    'Message from Ada: "ship it" https://example.test/p1',
  );
  expect(reminderText("Ada", "x".repeat(100), "u")).toContain("…");
  expect(reminderText("Ada", "", "u")).toBe("Message from Ada u");
});

test("bodies are checked and refusals read plainly", () => {
  expect(PinBody.parse({ ts: "1.2" }).unpin).toBe(false);
  expect(RemindBody.safeParse({ ts: "1.2", at: -1 }).success).toBe(false);
  expect(messageActionError("pin", "missing_scope")).toContain("Reconnect");
  expect(messageActionError("remind", "weird")).toBe(
    "Couldn't set the reminder",
  );
});
