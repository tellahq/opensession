import { expect, test } from "bun:test";
import { edgeOffset, edgeSwipeDone, startsAtEdge } from "./edge-swipe";

test("a sideways swipe from the edge goes back, a scroll does not", () => {
  expect(startsAtEdge(10)).toBe(true);
  expect(startsAtEdge(120)).toBe(false);
  expect(edgeOffset(50, 10)).toBe(50);
  expect(edgeOffset(-30, 0)).toBe(0);
  expect(edgeOffset(40, 90)).toBe(0);
  expect(edgeSwipeDone(120, 20)).toBe(true);
  expect(edgeSwipeDone(60, 5)).toBe(false);
  expect(edgeSwipeDone(120, 200)).toBe(false);
});

test("a pull follows at half speed and stops at a limit", async () => {
  const { PULL_TRIGGER, pullOffset } = await import("./edge-swipe");
  expect(pullOffset(-20)).toBe(0);
  expect(pullOffset(100)).toBe(50);
  expect(pullOffset(400)).toBe(96);
  expect(pullOffset(140) >= PULL_TRIGGER).toBe(true);
});
