import { describe, expect, test } from "bun:test";
import { jumpKey, needsOlder, requestJump, takeJump } from "./channel-jump";

describe("opening a conversation at a message", () => {
  test("a request is taken once, by its own list", () => {
    requestJump(jumpKey("C1", "1.0"), "2.0");
    expect(takeJump("C1")).toBeUndefined();
    expect(takeJump("C1:1.0")).toBe("2.0");
    expect(takeJump("C1:1.0")).toBeUndefined();
  });

  test("loads older pages only while the message is further back", () => {
    const loaded = [{ ts: "10.0" }, { ts: "11.0" }];
    expect(needsOlder(loaded, "5.0", true, 3)).toBe(true);
    expect(needsOlder(loaded, "10.0", true, 3)).toBe(false);
    expect(needsOlder(loaded, "12.0", true, 3)).toBe(false);
    expect(needsOlder(loaded, "5.0", false, 3)).toBe(false);
    expect(needsOlder(loaded, "5.0", true, 0)).toBe(false);
    expect(needsOlder([], "5.0", true, 3)).toBe(false);
  });
});

test("a jump to a date lands on the first message from then", async () => {
  const { dayTs, jumpPresets, landingTs } = await import("./channel-jump");
  const loaded = [{ ts: "100.0" }, { ts: "200.0" }, { ts: "300.0" }];
  expect(landingTs(loaded, "200.0")).toBe("200.0");
  expect(landingTs(loaded, "150.5")).toBe("200.0");
  expect(landingTs(loaded, "1.000000")).toBe("100.0");
  expect(landingTs(loaded, "400.0")).toBeUndefined();
  const now = new Date(2026, 11, 8, 15, 30);
  expect(dayTs(now)).toBe(`${new Date(2026, 11, 8).getTime() / 1000}.000000`);
  expect(jumpPresets(now)[1]).toEqual({
    label: "Last week",
    ts: `${new Date(2026, 11, 1).getTime() / 1000}.000000`,
  });
});
