import { expect, test } from "bun:test";
import { smoothPath } from "./viz";

/** The control points of every cubic segment, as [x, y] pairs. */
function controls(d: string): Array<[number, number]> {
  return [...d.matchAll(/C([^ ]+) ([^ ]+) ([^ ]+)/g)].flatMap((m) =>
    [m[1], m[2], m[3]].map((p): [number, number] => {
      const [x, y] = p.split(",").map(Number);
      return [x, y];
    }),
  );
}

test("a curve passes through every reading", () => {
  const points: Array<[number, number]> = [
    [0, 10],
    [10, 40],
    [20, 5],
    [30, 25],
  ];
  const d = smoothPath(points);
  expect(d.startsWith("M0,10")).toBe(true);
  for (const [x, y] of points.slice(1)) expect(d).toContain(` ${x},${y}`);
});

test("a curve never bends past a peak or below a trough", () => {
  const ys = [10, 40, 5, 25, 25, 60, 0];
  const d = smoothPath(ys.map((y, i) => [i * 10, y]));
  for (const [, y] of controls(d)) {
    expect(y).toBeGreaterThanOrEqual(Math.min(...ys));
    expect(y).toBeLessThanOrEqual(Math.max(...ys));
  }
});

test("a flat run stays flat", () => {
  const d = smoothPath([
    [0, 20],
    [10, 20],
    [20, 20],
    [30, 50],
  ]);
  const ys = controls(d)
    .slice(0, 6)
    .map(([, y]) => y);
  expect(ys.every((y) => y === 20)).toBe(true);
});

test("two points draw a straight line", () => {
  expect(
    smoothPath([
      [0, 0],
      [10, 5],
    ]),
  ).toBe("M0,0 L10,5");
});
