import { expect, test } from "bun:test";
import {
  ScheduleMessageBody,
  schedulePresets,
  scheduledWhen,
} from "./slack-scheduled";

const at = (s: string) => new Date(s);
const hour = (seconds: number) => new Date(seconds * 1000);

test("presets: in 30 minutes, tomorrow at 9, next Monday at 9", () => {
  // A Wednesday afternoon.
  const now = at("2026-12-02T15:00:00");
  const [soon, tomorrow, monday] = schedulePresets(now);
  expect(soon?.at).toBe(now.getTime() / 1000 + 1800);
  expect(hour(tomorrow!.at).getDate()).toBe(3);
  expect(hour(tomorrow!.at).getHours()).toBe(9);
  expect(hour(monday!.at).getDay()).toBe(1);
  expect(hour(monday!.at).getDate()).toBe(7);
});

test("on a Sunday, Monday is not offered twice", () => {
  const labels = schedulePresets(at("2026-12-06T10:00:00")).map((p) => p.label);
  expect(labels).toEqual(["In 30 minutes", "Tomorrow"]);
});

test("the list says today, tomorrow or the day", () => {
  const now = at("2026-12-02T10:00:00");
  const s = (d: string) => at(d).getTime() / 1000;
  expect(scheduledWhen(s("2026-12-02T15:00:00"), now)).toStartWith("Today at");
  expect(scheduledWhen(s("2026-12-03T09:00:00"), now)).toStartWith(
    "Tomorrow at",
  );
  expect(scheduledWhen(s("2026-12-07T09:00:00"), now)).toContain("Dec");
});

test("a scheduled message needs text and a time", () => {
  expect(ScheduleMessageBody.safeParse({ text: " ", postAt: 1 }).success).toBe(
    false,
  );
  expect(ScheduleMessageBody.safeParse({ text: "hi", postAt: 1 }).success).toBe(
    true,
  );
});
