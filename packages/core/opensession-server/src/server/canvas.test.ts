import { describe, expect, test } from "bun:test";
import {
  applyCanvasOps,
  CanvasError,
  emptyCanvas,
  parseCanvasOps,
} from "./canvas";

const note = (id: string, x = 0) => ({
  id,
  kind: "note",
  frame: [x, 0, 220, 160],
  data: { text: id },
});

describe("canvas changes", () => {
  test("a put adds an item, then replaces it", () => {
    const ops = parseCanvasOps([
      { op: "put", in: "items", value: note("a") },
      { op: "put", in: "items", value: note("b") },
      { op: "put", in: "items", value: note("a", 40) },
    ]);
    const { items } = applyCanvasOps(emptyCanvas(), ops);
    expect(items.map((item) => [item.id, item.frame[0]])).toEqual([
      ["a", 40],
      ["b", 0],
    ]);
  });

  test("deleting an item takes its links and comments along", () => {
    const full = applyCanvasOps(
      emptyCanvas(),
      parseCanvasOps([
        { op: "put", in: "items", value: note("a") },
        { op: "put", in: "items", value: note("b") },
        { op: "put", in: "links", value: { id: "l", from: "a", to: "b" } },
        {
          op: "put",
          in: "comments",
          value: { id: "c", item: "b", at: [0.5, 0.5], by: "Sam", text: "Hm" },
        },
      ]),
    );
    const left = applyCanvasOps(full, [{ op: "delete", in: "items", id: "b" }]);
    expect(left.items).toHaveLength(1);
    expect(left.links).toEqual([]);
    expect(left.comments).toEqual([]);
    expect(full.items).toHaveLength(2);
  });

  test("one bad change refuses the batch", () => {
    for (const bad of [
      [],
      [{ op: "put", in: "elsewhere", value: note("a") }],
      [{ op: "put", in: "items", value: { id: "a", kind: "note" } }],
      [{ op: "put", in: "items", value: { ...note("a"), frame: [0, 0, 1] } }],
      [{ op: "delete", in: "items" }],
    ])
      expect(() => parseCanvasOps(bad)).toThrow(CanvasError);
  });
});
