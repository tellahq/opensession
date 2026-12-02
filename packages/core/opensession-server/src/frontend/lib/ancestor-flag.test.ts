import { expect, test } from "bun:test";
import { holdFlag } from "./ancestor-flag";

function target() {
  const attributes = new Set<string>();
  return {
    attributes,
    setAttribute: (name: string) => void attributes.add(name),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
}

test("a flag stays until its last holder releases it", () => {
  const pane = target();
  const left = holdFlag(pane, "data-session-tabs");
  const right = holdFlag(pane, "data-session-tabs");
  const band = holdFlag(pane, "data-band");
  left();
  left();
  expect([...pane.attributes].sort()).toEqual([
    "data-band",
    "data-session-tabs",
  ]);
  right();
  expect([...pane.attributes]).toEqual(["data-band"]);
  band();
  expect(pane.attributes.size).toBe(0);
});
