import { expect, test } from "bun:test";
import { niceRange, niceTicks } from "./viz";

test("ticks carry no float dust", () => {
  // 3 × 0.2 is 0.6000000000000001 in floating point; the axis printed it.
  expect(niceRange(0, 0.55, 3)).toEqual({
    lo: 0,
    hi: 0.6,
    ticks: [0, 0.2, 0.4, 0.6],
  });
  expect(niceRange(-0.25, 0.35, 4).ticks).toEqual([-0.4, -0.2, 0, 0.2, 0.4]);
  expect(niceTicks(0.7)).toEqual([0.5]);
  expect(niceTicks(30)).toEqual([10, 20, 30]);
});
