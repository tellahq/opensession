import { expect, test } from "bun:test";
import { cn } from "./cn";

test("cn joins the truthy class names in order", () => {
  expect(cn("a", false, undefined, "b", null, { c: true, d: false })).toBe(
    "a b c",
  );
});

test("cn keeps every class: nothing is merged away", () => {
  expect(cn("hook", "hook-two", "hook")).toBe("hook hook-two hook");
});
