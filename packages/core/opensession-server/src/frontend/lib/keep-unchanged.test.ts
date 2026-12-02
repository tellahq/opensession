import { describe, expect, test } from "bun:test";
import { keepUnchanged, sameData } from "./keep-unchanged";

describe("sameData", () => {
  test("compares the data, not the objects", () => {
    expect(sameData({ a: [1, { b: "x" }] }, { a: [1, { b: "x" }] })).toBe(true);
    expect(sameData({ a: [1, { b: "x" }] }, { a: [1, { b: "y" }] })).toBe(
      false,
    );
    expect(sameData([1, 2], [1, 2, 3])).toBe(false);
  });

  test("an undefined field reads as absent", () => {
    expect(
      sameData<{ a: number; b?: number }>({ a: 1, b: undefined }, { a: 1 }),
    ).toBe(true);
    expect(sameData<{ a: number; b?: number }>({ a: 1 }, { a: 1, b: 2 })).toBe(
      false,
    );
  });
});

describe("keepUnchanged", () => {
  const ts = (m: { ts: string }) => m.ts;

  test("returns the previous array when nothing changed", () => {
    const previous = [
      { ts: "1", text: "a" },
      { ts: "2", text: "b" },
    ];
    const next = [
      { ts: "1", text: "a" },
      { ts: "2", text: "b" },
    ];
    expect(keepUnchanged(previous, next, ts)).toBe(previous);
  });

  test("keeps unchanged items and takes changed or new ones", () => {
    const previous = [
      { ts: "1", text: "a" },
      { ts: "2", text: "b" },
    ];
    const next = [
      { ts: "1", text: "a" },
      { ts: "2", text: "edited" },
      { ts: "3", text: "c" },
    ];
    const merged = keepUnchanged(previous, next, ts);
    expect(merged).not.toBe(previous);
    expect(merged[0]).toBe(previous[0]);
    expect(merged[1]).toBe(next[1]);
    expect(merged[2]).toBe(next[2]);
  });

  test("a removed or reordered item is a change", () => {
    const previous: { ts: string }[] = [{ ts: "1" }, { ts: "2" }];
    expect(keepUnchanged(previous, [{ ts: "1" }], ts)).toEqual([{ ts: "1" }]);
    const swapped = keepUnchanged(previous, [{ ts: "2" }, { ts: "1" }], ts);
    expect(swapped).not.toBe(previous);
    expect(swapped[0]).toBe(previous[1]);
  });
});
