import { expect, test } from "bun:test";
import type { DocsHistoryEntry } from "../../shared/docs/types";
import { pickVersion, shownVersion } from "./docs-history";

const entry = (sha: string): DocsHistoryEntry => ({
  sha,
  author: { name: "Ada" },
  at: 0,
  message: "Edit Plan",
});

test("the newest version is shown until one is picked", () => {
  const entries = [entry("c3"), entry("b2"), entry("a1")];
  expect(shownVersion(null, [])).toBeNull();
  expect(shownVersion(null, entries)).toEqual({ sha: "c3", page: "c3" });
  expect(shownVersion(pickVersion(entries, "a1"), entries)).toEqual({
    sha: "a1",
    page: "c3",
  });
});

test("a picked version stays with the page it was picked for when the list is loaded again", () => {
  const picked = pickVersion([entry("c3"), entry("b2"), entry("a1")], "a1");
  // The path holds another page now, and its history is what loads.
  const replaced = [entry("f6"), entry("e5")];
  expect(shownVersion(picked, replaced)).toEqual({ sha: "a1", page: "c3" });
});
