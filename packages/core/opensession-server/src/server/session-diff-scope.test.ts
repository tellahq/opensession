import { describe, expect, test } from "bun:test";
import { diffAuthors } from "./session-diff-scope";

const dir = "/worktrees/acme-feature";

describe("diffAuthors", () => {
  test("a worktree only this session works in keeps the whole diff", () => {
    expect(
      diffAuthors("a", dir, [
        { id: "a", worktreeDir: dir },
        { id: "b", worktreeDir: "/worktrees/acme-other" },
      ]),
    ).toBeNull();
  });

  test("a sibling chat in the same worktree scopes the diff to this one", () => {
    expect(
      diffAuthors("a", dir, [
        { id: "a", worktreeDir: dir },
        { id: "b", worktreeDir: `${dir}/` },
      ]),
    ).toEqual(["a"]);
  });

  test("archived siblings no longer share the tree", () => {
    expect(
      diffAuthors("a", dir, [
        { id: "a", worktreeDir: dir },
        { id: "b", worktreeDir: dir, archived: true },
      ]),
    ).toBeNull();
  });

  test("workers this session started count as its own work", () => {
    expect(
      diffAuthors("a", dir, [
        { id: "a", worktreeDir: dir },
        { id: "w1", worktreeDir: dir, parentSessionId: "a" },
        { id: "w2", worktreeDir: dir, parentSessionId: "w1" },
      ]),
    ).toBeNull();
    expect(
      diffAuthors("a", dir, [
        { id: "a", worktreeDir: dir },
        { id: "w1", worktreeDir: dir, parentSessionId: "a" },
        { id: "b", worktreeDir: dir },
      ]),
    ).toEqual(["a", "w1"]);
  });

  test("a sibling with the tree attached as a second repo shares it", () => {
    expect(
      diffAuthors("a", dir, [
        { id: "a", worktreeDir: dir },
        {
          id: "b",
          worktreeDir: "/worktrees/other-x",
          attachedRepos: [{ repo: "acme", branch: "feature", dir }],
        },
      ]),
    ).toEqual(["a"]);
  });
});
