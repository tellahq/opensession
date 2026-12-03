import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import type { PrInfo } from "./pr-cache";
import {
  enrichSessionPrRefs,
  pendingPrReviewers,
  prRequesterLogin,
  projectWorkspacePrRefs,
  sessionPrBranch,
  shareWorkspacePrRefs,
} from "./session-pr-target";
import type { UnifiedSession } from "./types";
import {
  SessionKernelStore,
  __setSessionKernelStoreForTest,
} from "./session-kernel";
import {
  __resetWorkspaceProjectionForTest,
  createWorkspace,
  type Workspace,
} from "./workspaces";

const session = {
  id: "bks-ghpr-5286-review",
  branch: "add-lottie-primitive-os-review",
  automation: "github-pr-review",
} as UnifiedSession;

const workspace = {
  id: "ws-review",
  name: "#5286 Add Lottie timeline primitive",
  createdBy: "GitHub (automation)",
  createdAt: "2026-07-28T00:00:00.000Z",
  prNumber: 5286,
  branch: "add-lottie-primitive",
} as Workspace;

describe("shareWorkspacePrRefs", () => {
  const pr = {
    repo: "opensession",
    branch: "fix-workspace-prs",
    source: "primary" as const,
    number: 123,
    url: "https://github.com/tellahq/opensession/pull/123",
    state: "OPEN" as const,
  };

  test("shares a PR with every tab in its workspace", () => {
    const owner = {
      id: "os-owner",
      workspaceId: "ws-one",
      prs: [pr],
    } as UnifiedSession;
    const sibling = {
      id: "os-sibling",
      workspaceId: "ws-one",
    } as UnifiedSession;

    shareWorkspacePrRefs([owner, sibling]);

    expect(owner.prs).toEqual([pr]);
    expect(sibling.prs).toEqual([{ ...pr, source: "discovered" }]);
  });

  test("projects legacy flat PR fields from indexed rows", () => {
    const owner = {
      id: "os-owner",
      workspaceId: "ws-one",
      repo: pr.repo,
      branch: pr.branch,
      prUrl: pr.url,
      prNumber: pr.number,
      prState: pr.state,
    } as UnifiedSession;
    const sibling = {
      id: "os-sibling",
      workspaceId: "ws-one",
    } as UnifiedSession;

    shareWorkspacePrRefs([owner, sibling]);

    expect(owner.prs).toEqual([pr]);
    expect(sibling.prs).toEqual([{ ...pr, source: "discovered" }]);
  });

  test("shares every PR while preserving each tab's own primary", () => {
    const secondPr = {
      ...pr,
      branch: "fix-workspace-prs-ios",
      number: 124,
      url: "https://github.com/tellahq/opensession/pull/124",
    };
    const first = {
      id: "os-first",
      workspaceId: "ws-many",
      prs: [pr],
    } as UnifiedSession;
    const second = {
      id: "os-second",
      workspaceId: "ws-many",
      prs: [secondPr],
    } as UnifiedSession;

    shareWorkspacePrRefs([first, second]);

    expect(first.prs).toEqual([pr, { ...secondPr, source: "discovered" }]);
    expect(second.prs).toEqual([secondPr, { ...pr, source: "discovered" }]);
  });

  test("restores footer PRs omitted from a targeted session read", () => {
    const detail = {
      id: "os-detail",
      workspaceId: "ws-one",
      repo: "tella-fusion",
      branch: "parent-branch",
    } as UnifiedSession;
    const footerPr = {
      url: "https://github.com/tellahq/opensession/pull/257",
      state: "MERGED",
      number: 257,
      title: "Keep workspace reviews populated",
      isDraft: false,
      additions: 12,
      deletions: 4,
      changedFiles: 2,
      reviewDecision: "APPROVED",
      mergeable: "UNKNOWN",
      checks: { total: 1, passed: 1, failed: 0, pending: 0 },
    } as PrInfo;

    const enriched = enrichSessionPrRefs(detail, {
      defaultRepoId: "tella-fusion",
      prsByRepo: new Map(),
      footerMatches: [
        {
          repo: "opensession",
          branch: "workspace-review-fix",
          pr: footerPr,
        },
      ],
    });

    expect(enriched.prs).toEqual([
      expect.objectContaining({
        repo: "opensession",
        branch: "workspace-review-fix",
        number: 257,
        state: "MERGED",
        source: "discovered",
      }),
    ]);
    expect(detail.prs).toBeUndefined();
  });

  test("projects indexed sibling PRs onto one authoritative detail row", () => {
    const detail = {
      id: "os-detail",
      workspaceId: "ws-one",
      repo: "tella-fusion",
      branch: "parent-branch",
    } as UnifiedSession;
    const indexedDetail = {
      ...detail,
      prs: [
        {
          repo: "opensession",
          branch: "footer-pr",
          source: "discovered" as const,
          number: 122,
        },
      ],
    };
    const sibling = {
      id: "os-sibling",
      workspaceId: "ws-one",
      prs: [pr],
    } as UnifiedSession;

    const projected = projectWorkspacePrRefs(detail, [indexedDetail, sibling]);

    expect(projected.prs).toEqual([
      { ...indexedDetail.prs[0], source: "discovered" },
      { ...pr, source: "discovered" },
    ]);
    expect(detail.prs).toBeUndefined();
  });

  test("does not leak PRs across workspaces", () => {
    const owner = {
      id: "os-owner",
      workspaceId: "ws-one",
      prs: [pr],
    } as UnifiedSession;
    const other = {
      id: "os-other",
      workspaceId: "ws-two",
    } as UnifiedSession;

    shareWorkspacePrRefs([owner, other]);

    expect(other.prs).toBeUndefined();
  });

  test("does not turn a bare attached branch into a PR", () => {
    const owner = {
      id: "os-owner",
      workspaceId: "ws-one",
      prs: [
        {
          repo: "infra",
          branch: "infra-feature",
          source: "attached" as const,
        },
      ],
    } as UnifiedSession;
    const sibling = {
      id: "os-sibling",
      workspaceId: "ws-one",
    } as UnifiedSession;

    shareWorkspacePrRefs([owner, sibling]);

    expect(sibling.prs).toBeUndefined();
  });

  test("fills sparse refs without changing how a tab owns the PR", () => {
    const owner = {
      id: "os-owner",
      workspaceId: "ws-one",
      prs: [pr],
    } as UnifiedSession;
    const sibling = {
      id: "os-sibling",
      workspaceId: "ws-one",
      prs: [
        {
          repo: pr.repo,
          branch: pr.branch,
          source: "linked" as const,
        },
      ],
    } as UnifiedSession;

    shareWorkspacePrRefs([owner, sibling]);

    expect(sibling.prs).toEqual([{ ...pr, source: "linked" }]);
  });
});

describe("sessionPrBranch", () => {
  test("uses the PR workspace branch for a GitHub review checkout", () => {
    expect(sessionPrBranch(session, workspace)).toBe("add-lottie-primitive");
  });

  // A tab the user opens in a PR workspace inherits the review checkout branch
  // rather than the PR head, so it must resolve like the review session does.
  test("a user tab on the derived review checkout resolves to the PR head", () => {
    expect(
      sessionPrBranch(
        { ...session, automation: undefined } as UnifiedSession,
        workspace,
      ),
    ).toBe("add-lottie-primitive");
  });

  // A PR workspace materialized by its review checkout carried that derived
  // branch instead of the head, so every tab in it showed "No PR open".
  test("a PR workspace on its own review checkout resolves to the head", () => {
    const reviewBranchWorkspace = {
      ...workspace,
      branch: "add-lottie-primitive-os-review",
    };
    expect(sessionPrBranch(session, reviewBranchWorkspace)).toBe(
      "add-lottie-primitive",
    );
    expect(
      sessionPrBranch(
        { id: "bks-ask" } as UnifiedSession,
        reviewBranchWorkspace,
      ),
    ).toBe("add-lottie-primitive");
  });

  test("only strips the review suffix from a PR-backed workspace", () => {
    expect(
      sessionPrBranch({ id: "bks-ask" } as UnifiedSession, {
        ...workspace,
        prNumber: undefined,
        branch: "add-lottie-primitive-os-review",
      }),
    ).toBe("add-lottie-primitive-os-review");
  });

  test("does not rewrite ordinary session branches", () => {
    expect(
      sessionPrBranch(
        {
          ...session,
          automation: undefined,
          branch: "my-own-branch",
        } as UnifiedSession,
        workspace,
      ),
    ).toBe("my-own-branch");
  });

  test("requires a structurally PR-backed workspace", () => {
    expect(
      sessionPrBranch(session, { ...workspace, prNumber: undefined }),
    ).toBe("add-lottie-primitive-os-review");
  });

  // An ask-style session shares its workspace's checkout but stores no branch of
  // its own, so without the fallback it showed "Create PR" beside a sibling
  // tab on the same workspace's connected PR.
  test("a branchless session inherits its workspace's branch", () => {
    expect(
      sessionPrBranch(
        { id: "bks-ask", branch: null } as unknown as UnifiedSession,
        workspace,
      ),
    ).toBe("add-lottie-primitive");
  });

  test("inherits from a workspace with no PR of its own yet", () => {
    expect(
      sessionPrBranch({ id: "bks-ask" } as UnifiedSession, {
        ...workspace,
        prNumber: undefined,
      }),
    ).toBe("add-lottie-primitive");
  });

  test("stays branchless when the workspace owns no branch", () => {
    expect(
      sessionPrBranch({ id: "bks-ask" } as UnifiedSession, {
        ...workspace,
        branch: undefined,
      }),
    ).toBeNull();
  });

  test("an explicit null workspace opts out of inheriting", () => {
    expect(
      sessionPrBranch({ id: "bks-ask" } as UnifiedSession, null),
    ).toBeNull();
  });

  // A workspace can hold sessions from several repos; the branch belongs to one.
  test("never inherits a branch from another repo", () => {
    expect(
      sessionPrBranch(
        { id: "bks-ask", repo: "opensession" } as UnifiedSession,
        {
          ...workspace,
          repo: "tella-fusion",
        },
      ),
    ).toBeNull();
  });

  test("inherits when both sides name the same repo", () => {
    expect(
      sessionPrBranch(
        { id: "bks-ask", repo: "tella-fusion" } as UnifiedSession,
        {
          ...workspace,
          repo: "tella-fusion",
        },
      ),
    ).toBe("add-lottie-primitive");
  });
});

describe("flat PR fields on a review checkout", () => {
  // The workspace has to come from the store here: shareWorkspacePrRefs reads
  // it through the default reader (the memory projection), the same way the
  // list assembly does. A fresh in-memory kernel store holds it, and the
  // legacy export lands under a scratch state root.
  const stateDir = mkdtempSync(join(tmpdir(), "pr-target-"));
  const previous = process.env.OPENSESSION_STATE_DIR;
  let store: SessionKernelStore;
  let previousStore: SessionKernelStore | undefined;
  beforeEach(async () => {
    process.env.OPENSESSION_STATE_DIR = stateDir;
    store = new SessionKernelStore(":memory:");
    previousStore = __setSessionKernelStoreForTest(store);
    __resetWorkspaceProjectionForTest();
    await createWorkspace({
      id: workspace.id,
      name: workspace.name,
      createdBy: workspace.createdBy,
      createdAt: workspace.createdAt,
      prNumber: workspace.prNumber,
      branch: workspace.branch,
      repo: "tella-fusion",
    });
  });
  afterEach(() => {
    __setSessionKernelStoreForTest(previousStore);
    store.close();
    __resetWorkspaceProjectionForTest();
    process.env.OPENSESSION_STATE_DIR = previous;
    rmSync(stateDir, { recursive: true, force: true });
  });

  test("projects the primary ref on the PR head, not the review branch", () => {
    const tab = {
      id: "os-user-tab",
      repo: "tella-fusion",
      workspaceId: workspace.id,
      branch: "add-lottie-primitive-os-review",
      prNumber: 5286,
      prUrl: "https://github.com/tellahq/tella-fusion/pull/5286",
      prState: "OPEN",
    } as UnifiedSession;
    const sibling = {
      id: "os-head-tab",
      repo: "tella-fusion",
      workspaceId: workspace.id,
      branch: "add-lottie-primitive",
      prNumber: 5286,
      prUrl: "https://github.com/tellahq/tella-fusion/pull/5286",
      prState: "OPEN",
    } as UnifiedSession;

    shareWorkspacePrRefs([tab, sibling]);

    // One ref, on the branch GitHub actually has the PR for. The PR routes
    // resolve their target from this ref, so a review-branch ref sent them
    // after a PR that never existed.
    expect(tab.prs?.map((ref) => [ref.branch, ref.source, ref.number])).toEqual(
      [["add-lottie-primitive", "primary", 5286]],
    );
  });
});

describe("prRequesterLogin", () => {
  test("names a human author as-is", () => {
    expect(
      prRequesterLogin({ author: "jfrolich", assignees: ["johnnylinsf"] }),
    ).toBe("jfrolich");
  });

  test("names the human assignee behind a bot-authored pull request", () => {
    expect(
      prRequesterLogin({
        author: "acme-butler[bot]",
        assignees: ["release-bot", "johnnylinsf"],
      }),
    ).toBe("johnnylinsf");
  });

  test("keeps the bot when nobody is assigned", () => {
    expect(prRequesterLogin({ author: "acme-bot", assignees: [] })).toBe(
      "acme-bot",
    );
  });
});

describe("pendingPrReviewers", () => {
  test("only an open PR is still waiting on its requested reviewers", () => {
    const reviewRequested = ["kent", "jaap"];
    expect(pendingPrReviewers({ state: "OPEN", reviewRequested })).toEqual(
      reviewRequested,
    );
    expect(pendingPrReviewers({ state: "MERGED", reviewRequested })).toEqual(
      [],
    );
    expect(pendingPrReviewers({ state: "CLOSED", reviewRequested })).toEqual(
      [],
    );
  });
});
