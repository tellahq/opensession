import { describe, expect, test } from "bun:test";
import {
  applyCanvasOps,
  CanvasError,
  emptyCanvas,
  parseCanvasOps,
  signCanvasOps,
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

  describe("whose words they are", () => {
    const comment = (by: string, text: string, replies?: object[]) => ({
      op: "put" as const,
      in: "comments" as const,
      value: { id: "c", item: "a", at: [0, 0], by, text, replies },
    });
    const put = (
      from: ReturnType<typeof emptyCanvas>,
      user: string,
      ...ops: object[]
    ) => applyCanvasOps(from, signCanvasOps(from, parseCanvasOps(ops), user));

    test("a new comment and reply carry the name of who sent them", () => {
      const { comments } = put(
        emptyCanvas(),
        "Sam",
        comment("Alex", "Ship it", [{ by: "Alex", text: "Really" }]),
      );
      expect(comments[0]).toMatchObject({
        by: "Sam",
        replies: [{ by: "Sam", text: "Really" }],
      });
    });

    test("nobody rewrites or drops what someone else said", () => {
      const alex = put(
        emptyCanvas(),
        "Alex",
        comment("Alex", "Too tight", [{ by: "Alex", text: "By 4pt" }]),
      );
      const { comments } = put(
        alex,
        "Sam",
        comment("Alex", "Perfect", [{ by: "Sam", text: "On it" }]),
      );
      expect(comments[0]).toMatchObject({
        by: "Alex",
        text: "Too tight",
        replies: [
          { by: "Alex", text: "By 4pt" },
          { by: "Sam", text: "On it" },
        ],
      });
    });

    test("people change and remove their own words", () => {
      const first = put(
        emptyCanvas(),
        "Alex",
        comment("Alex", "Too tigt", [{ by: "Alex", text: "By 4pt" }]),
      );
      const { comments } = put(first, "Alex", comment("Alex", "Too tight", []));
      expect(comments[0]).toMatchObject({ text: "Too tight", replies: [] });
    });

    test("a note keeps who placed it when someone else moves it", () => {
      const placed = put(emptyCanvas(), "Alex", {
        op: "put",
        in: "items",
        value: { ...note("a"), by: "Sam" },
      });
      const { items } = put(placed, "Sam", {
        op: "put",
        in: "items",
        value: { ...note("a", 40), by: "Sam" },
      });
      expect(items[0]).toMatchObject({ by: "Alex", frame: [40, 0, 220, 160] });
    });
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
