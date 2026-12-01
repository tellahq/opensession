import { describe, expect, test } from "bun:test";
import { inboxTime } from "./inbox-time";

const now = new Date(2026, 11, 1, 12, 0, 0).getTime();
const ago = (seconds: number) => now - seconds * 1000;

describe("inboxTime", () => {
  test("counts minutes, hours and days for the last week", () => {
    expect(inboxTime(ago(20), now)).toBe("now");
    expect(inboxTime(ago(12 * 60), now)).toBe("12m");
    expect(inboxTime(ago(5 * 3600), now)).toBe("5h");
    expect(inboxTime(ago(3 * 86_400), now)).toBe("3d");
  });

  test("a time in the future reads as now", () => {
    expect(inboxTime(now + 60_000, now)).toBe("now");
  });

  test("older ones show the date, with the year only when it differs", () => {
    const thisYear = inboxTime(new Date(2026, 10, 20).getTime(), now);
    expect(thisYear).not.toMatch(/2026/);
    expect(thisYear).toMatch(/20/);
    expect(inboxTime(new Date(2025, 10, 20).getTime(), now)).toMatch(/2025/);
  });
});
