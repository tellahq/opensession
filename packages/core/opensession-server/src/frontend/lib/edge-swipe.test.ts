import { expect, test } from "bun:test";
import { PULL_TRIGGER, pullOffset } from "./edge-swipe";

test("a pull follows at half speed and stops at a limit", () => {
  expect(pullOffset(-20)).toBe(0);
  expect(pullOffset(100)).toBe(50);
  expect(pullOffset(400)).toBe(96);
  expect(pullOffset(140) >= PULL_TRIGGER).toBe(true);
});
