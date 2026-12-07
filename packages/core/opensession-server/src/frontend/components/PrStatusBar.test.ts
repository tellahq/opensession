import { expect, test } from "bun:test";
import type { GitStatusInfo, PrDetails } from "../lib/types";
import { deriveHeadline } from "../lib/pr-headline";

const statusBarSource = await Bun.file(
  new URL("./PrStatusBar.tsx", import.meta.url),
).text();
const panelSource = await Bun.file(
  new URL("./PrPanel.tsx", import.meta.url),
).text();

function gitStatus(overrides: Partial<GitStatusInfo> = {}): GitStatusInfo {
  return {
    branch: "main",
    hasUpstream: true,
    ahead: 0,
    behind: 0,
    behindBase: 0,
    baseBranch: "main",
    uncommittedFiles: 0,
    sharedCheckout: false,
    ...overrides,
  };
}

test("does not offer PR, Pull, or Push status for a shared checkout", () => {
  const shared = gitStatus({ sharedCheckout: true, ahead: 71, behind: 187 });
  expect(deriveHeadline(null, shared)).toEqual({
    key: "clean",
    label: "Up to date",
    tone: "muted",
  });
  // A transient GitHub failure does not make PR status relevant: shared
  // checkouts do not create per-session PRs.
  expect(deriveHeadline(null, shared, true).key).toBe("clean");
});

test("says the PR status is unavailable rather than claiming there is no PR", () => {
  // A failed PR read arrives as a null pr, exactly like a branch with no PR.
  // Claiming "No PR open" there offers Create PR on a branch that may already
  // have one, and nothing about it ever corrects itself.
  expect(
    deriveHeadline(null, gitStatus({ branch: "feature", ahead: 2 }), true),
  ).toEqual({
    key: "unavailable",
    label: "PR status unavailable",
    tone: "yellow",
  });
});

test("a rate-limited read is a quiet wait, not an outage", () => {
  // Retry cannot succeed before GitHub's reset, so this headline offers none
  // and reads muted; the detail line says when PR status returns.
  expect(
    deriveHeadline(
      null,
      gitStatus({ branch: "feature", ahead: 2 }),
      "rate-limited",
    ),
  ).toEqual({
    key: "rate-limited",
    label: "GitHub rate limited",
    tone: "muted",
  });
  expect(statusBarSource).toContain(
    'case "rate-limited":\n        return null;',
  );
});

test("shows the pull request API failure reason beside both retry states", () => {
  expect(statusBarSource).toContain(
    'prLoadProblem(prResource.error, "Couldn’t load pull request.")',
  );
  expect(statusBarSource).toContain("{prLoadError}");
  expect(panelSource).toContain(
    "<span {...stylex.props(styles.pretty)}>{loadError}</span>",
  );
});

test("a successful read with no PR still says No PR open", () => {
  expect(
    deriveHeadline(null, gitStatus({ branch: "feature", ahead: 2 }), false).key,
  ).toBe("no-pr");
});

test("keeps Pull for an isolated worktree behind its own upstream", () => {
  expect(deriveHeadline(null, gitStatus({ behind: 2 }))).toEqual({
    key: "behind",
    label: "Behind by 2 commits",
    tone: "yellow",
  });
});

test("offers Merge instead of Pull when a behind PR has no conflicts", () => {
  const pr: PrDetails = {
    number: 42,
    title: "Behind but mergeable",
    url: "https://github.com/tellahq/app/pull/42",
    state: "OPEN",
    isDraft: false,
    baseRefName: "main",
    headRefName: "feature",
    additions: 1,
    deletions: 0,
    changedFiles: 1,
    reviewDecision: "APPROVED",
    author: "octocat",
    body: "",
    checks: [],
    mergeable: "MERGEABLE",
    mergeStateStatus: "BEHIND",
  };

  expect(deriveHeadline(pr, gitStatus({ behind: 2, behindBase: 3 }))).toEqual({
    key: "ready",
    label: "Ready to merge",
    tone: "green",
  });
  expect(
    deriveHeadline(
      { ...pr, mergeable: "CONFLICTING" },
      gitStatus({ behind: 2, behindBase: 3 }),
    ),
  ).toEqual({ key: "conflicts", label: "Merge conflicts", tone: "red" });
});

test("says a branch-protected PR is blocked instead of ready", () => {
  const pr: PrDetails = {
    number: 43,
    title: "Held by a ruleset",
    url: "https://github.com/acme/app/pull/43",
    state: "OPEN",
    isDraft: false,
    baseRefName: "main",
    headRefName: "feature",
    additions: 1,
    deletions: 0,
    changedFiles: 1,
    reviewDecision: "",
    author: "octocat",
    body: "",
    checks: [],
    mergeable: "MERGEABLE",
    mergeStateStatus: "BLOCKED",
  };

  expect(deriveHeadline(pr, gitStatus())).toEqual({
    key: "blocked",
    label: "Blocked",
    tone: "yellow",
  });
  expect(
    deriveHeadline({ ...pr, reviewDecision: "REVIEW_REQUIRED" }, gitStatus())
      .label,
  ).toBe("Review required");
  expect(
    deriveHeadline(
      { ...pr, autoMerge: { method: "squash", enabledBy: "octocat" } },
      gitStatus(),
    ),
  ).toEqual({ key: "blocked", label: "Merges when ready", tone: "green" });
});

test("a stale agent review chip re-runs the review instead of opening Review", () => {
  expect(statusBarSource).toContain(
    "onClick={stale ? rerunReview : () => onOpenPrTab?.()}",
  );
  expect(statusBarSource).toContain('? "Re-review"');
  expect(statusBarSource).not.toContain('? "New commits"');
  expect(statusBarSource).toContain(
    'triggerPrActionApi(sessionId, "review", getCurrentUser(), targetRepo)',
  );
});

test("the next-step row runs after the action helpers it calls are defined", async () => {
  // The React Compiler rewrites some of these function declarations into
  // `const` function expressions, which are not hoisted. Called from a branch
  // above them, they throw "Cannot access before initialization" and the
  // whole app unmounts. Check the compiled output, since that is what ships.
  const { transformSync } = await import("oxc-transform-react");
  const { code } = transformSync("PrStatusBar.tsx", statusBarSource, {
    lang: "tsx",
    jsx: { development: false },
    reactCompiler: { target: "19", panicThreshold: "none" },
  });
  const nextRow = code.lastIndexOf('if (variant === "next")');
  expect(nextRow).toBeGreaterThan(0);
  for (const helper of [
    "withMergeUndo",
    "renderArchive",
    "renderFloatingShip",
    "renderAction",
    "renderActionButton",
  ]) {
    const declared = code.search(
      new RegExp(`(function|const|let) ${helper}\\b`),
    );
    expect({ helper, declared: declared > 0 && declared < nextRow }).toEqual({
      helper,
      declared: true,
    });
  }
});
