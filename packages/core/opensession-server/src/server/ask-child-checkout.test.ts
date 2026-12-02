import { expect, test } from "bun:test";
import { askChildReadsParentCheckout } from "./ask-child-checkout";

const codeParent = {
  mode: "code" as const,
  worktreeDir: "/work/acme-feature",
  attachedRepos: [
    { repo: "docs", dir: "/work/docs-feature", branch: "feature" },
  ],
};

test("a reviewer reading its Code parent's checkout gets its own", () => {
  expect(
    askChildReadsParentCheckout(
      { mode: "ask", worktreeDir: "/work/acme-feature" },
      codeParent,
    ),
  ).toBe(true);
  expect(
    askChildReadsParentCheckout(
      { mode: "ask", worktreeDir: "/work/docs-feature" },
      codeParent,
    ),
  ).toBe(true);
});

test("ordinary Ask sessions keep same-workspace behavior", () => {
  // Standalone Ask tab: no parent session.
  expect(
    askChildReadsParentCheckout(
      { mode: "ask", worktreeDir: "/work/acme-ask-checkout" },
      null,
    ),
  ).toBe(false);
  // Ask child on the pinned Ask checkout, not its parent's.
  expect(
    askChildReadsParentCheckout(
      { mode: "ask", worktreeDir: "/work/acme-ask-checkout" },
      codeParent,
    ),
  ).toBe(false);
  // Code parent of the new session: today's sharing applies.
  expect(askChildReadsParentCheckout(codeParent, null)).toBe(false);
  // Ask child of a Scratch session.
  expect(
    askChildReadsParentCheckout(
      { mode: "ask", worktreeDir: "/work/scratch" },
      { mode: "scratch", worktreeDir: "/work/scratch" },
    ),
  ).toBe(false);
});
