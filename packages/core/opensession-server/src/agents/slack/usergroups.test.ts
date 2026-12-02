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

test("a bare group mention in plain text reads as its handle", async () => {
  const { renderSlackText } = await import("./message-view");
  const groups = new Map([["S1", "@design"]]);
  expect(await renderSlackText("hi <!subteam^S1>", (t) => t, groups)).toBe(
    "hi [[@design]]",
  );
  expect(await renderSlackText("hi <!subteam^S2>", (t) => t, groups)).toBe(
    "hi [[@group]]",
  );
});
