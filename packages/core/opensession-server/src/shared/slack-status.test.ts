import { expect, test } from "bun:test";
import {
  dndPausedUntil,
  STATUS_PRESETS,
  StatusBody,
  statusError,
  statusExpiration,
} from "./slack-status";

test("clear after counts from now, today ends at midnight", () => {
  // A Wednesday at 10:00 local time.
  const now = new Date(2026, 11, 2, 10, 0, 0);
  const s = Math.floor(now.getTime() / 1000);
  expect(statusExpiration("never", now)).toBe(0);
  expect(statusExpiration("30m", now)).toBe(s + 1800);
  expect(statusExpiration("4h", now)).toBe(s + 4 * 3600);
  const today = new Date(statusExpiration("today", now) * 1000);
  expect([today.getDate(), today.getHours()]).toEqual([2, 23]);
  const week = new Date(statusExpiration("week", now) * 1000);
  expect([week.getDay(), week.getDate()]).toEqual([0, 6]);
  const sunday = new Date(2026, 11, 6, 10);
  expect(new Date(statusExpiration("week", sunday) * 1000).getDate()).toBe(6);
});

test("a status body takes Slack emoji codes and clears when empty", () => {
  expect(StatusBody.parse({ text: " Lunch " })).toEqual({
    text: "Lunch",
    emoji: "",
    expiresAt: 0,
  });
  expect(StatusBody.safeParse({ text: "x", emoji: "🍕" }).success).toBe(false);
  for (const preset of STATUS_PRESETS)
    expect(
      StatusBody.safeParse({ text: preset.text, emoji: preset.code }).success,
    ).toBe(true);
});

test("a missing scope asks to reconnect", () => {
  expect(statusError("missing_scope")).toContain("Reconnect Slack");
  expect(statusError("nope")).toBe("Couldn't update your status");
});

test("dndPausedUntil reads a snooze or the schedule in effect", () => {
  const now = 1_000_000;
  expect(dndPausedUntil({ ok: false, error: "missing_scope" }, now)).toBe(0);
  expect(dndPausedUntil(null, now)).toBe(0);
  const snoozed = { ok: true, snooze_enabled: true, snooze_endtime: now + 60 };
  expect(dndPausedUntil(snoozed, now)).toBe(now + 60);
  expect(dndPausedUntil({ ...snoozed, snooze_endtime: now - 1 }, now)).toBe(0);
  const schedule = {
    ok: true,
    dnd_enabled: true,
    next_dnd_start_ts: now - 10,
    next_dnd_end_ts: now + 3600,
  };
  expect(dndPausedUntil(schedule, now)).toBe(now + 3600);
  expect(
    dndPausedUntil({ ...schedule, next_dnd_start_ts: now + 10 }, now),
  ).toBe(0);
  expect(dndPausedUntil({ ...schedule, dnd_enabled: false }, now)).toBe(0);
  expect(dndPausedUntil({ ...schedule, ...snoozed }, now)).toBe(now + 3600);
});
