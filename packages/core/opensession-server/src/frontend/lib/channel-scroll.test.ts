import { expect, test } from "bun:test";
import { recallScroll, rememberScroll, topMark } from "./channel-scroll";

test("the place kept is the first message still in view", () => {
  const rows = [
    { ts: "1.0", top: -120, bottom: -40 },
    { ts: "2.0", top: -40, bottom: 30 },
    { ts: "3.0", top: 30, bottom: 90 },
  ];
  expect(topMark(rows, 0)).toEqual({ ts: "2.0", offset: -40 });
  expect(topMark([], 0)).toBeNull();
});

test("a conversation left at its bottom forgets its place", () => {
  rememberScroll("C1", { ts: "2.0", offset: -4 });
  expect(recallScroll("C1")).toEqual({ ts: "2.0", offset: -4 });
  rememberScroll("C1", null);
  expect(recallScroll("C1")).toBeUndefined();
});

test("a shorter frame keeps its bottom edge in place", async () => {
  const { heldBottom } = await import("./channel-scroll");
  expect(heldBottom(500, 800, 500)).toBe(800);
  expect(heldBottom(500, 500, 800)).toBe(500);
  expect(heldBottom(500, 600, 600)).toBe(500);
});
