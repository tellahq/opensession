import { describe, expect, test } from "bun:test";
import { merge3 } from "./merge";

describe("merge3", () => {
  test("changes to different lines both land", () => {
    expect(merge3("a\nb\nc\n", "A\nb\nc\n", "a\nb\nC\n")).toEqual({
      text: "A\nb\nC\n",
      conflicts: 0,
    });
  });

  test("an insert and a delete elsewhere both land", () => {
    expect(merge3("a\nb\nc\n", "a\nc\n", "a\nb\nc\nd\n")).toEqual({
      text: "a\nc\nd\n",
      conflicts: 0,
    });
  });

  test("the same change on both sides lands once", () => {
    expect(merge3("a\nb\n", "a\nB\n", "a\nB\n").text).toBe("a\nB\n");
  });

  test("different changes to one line keep both", () => {
    expect(merge3("a\nb\nc\n", "a\nours\nc\n", "a\ntheirs\nc\n")).toEqual({
      text: "a\nours\ntheirs\nc\n",
      conflicts: 1,
    });
  });

  test("a last line without a newline is kept as written", () => {
    expect(merge3("a\nx\nb", "A\nx\nb", "a\nx\nb!").text).toBe("A\nx\nb!");
  });

  test("text appended on both sides keeps both", () => {
    const merged = merge3("a\n", "a\nours\n", "a\ntheirs\n");
    expect(merged.text).toBe("a\nours\ntheirs\n");
    expect(merged.conflicts).toBe(1);
  });
});
