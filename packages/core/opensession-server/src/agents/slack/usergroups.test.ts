import { expect, test } from "bun:test";
import { groupHandles } from "./usergroups";

test("user group handles read from usergroups.list, and nothing from an error", () => {
  const handles = groupHandles({
    ok: true,
    usergroups: [
      { id: "S1", handle: "design", name: "Design team" },
      { id: "S2" },
    ],
  });
  expect([...handles]).toEqual([["S1", "@design"]]);
  expect(groupHandles({ ok: false, error: "missing_scope" }).size).toBe(0);
  expect(groupHandles(null).size).toBe(0);
});
