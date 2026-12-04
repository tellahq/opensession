import { describe, expect, test } from "bun:test";
import type { OpenPr } from "./api";
import type { FilterState } from "./sidebar-filter";
import type { WsRow } from "./sidebar-types";
import type { UnifiedSession, Workspace } from "./types";
import {
  automationActivityKey,
  buildAutomationGroups,
  completeSidebarRepoOrder,
  deriveSidebarPrRows,
  deriveSidebarProjectBands,
  deriveWorkspacePlacement,
  discoverSidebarRepos,
  filterSidebarSessions,
  latestSupportSessionsByThread,
  personLensName,
  pinnedWorkspaceRows,
  sortSidebarSessions,
  supportThreadFromFeedItem,
} from "./sidebar-derived";

function session(
  id: string,
  overrides: Partial<UnifiedSession> = {},
): UnifiedSession {
  return {
    id,
    source: "opensession",
    branch: null,
    worktreeDir: null,
    startedBy: "Jaap",
    title: id,
    lastActivity: "2026-08-18T12:00:00.000Z",
    createdAt: "2026-08-18T11:00:00.000Z",
    isRunning: false,
    ...overrides,
  };
}

function row(id: string, owner: string): WsRow {
  return {
    key: id,
    workspace: null,
    name: id,
    sessions: [session(id, { startedBy: owner })],
    status: "pending",
    lastActivity: "2026-08-18T12:00:00.000Z",
    createdAt: "2026-08-18T11:00:00.000Z",
    unread: false,
    running: false,
    owner,
  };
}

function pr(number: number): OpenPr {
  return {
    repo: "tellahq/opensession",
    branch: `change-${number}`,
    url: `https://github.com/tellahq/opensession/pull/${number}`,
    number,
    title: `PR ${number}`,
    isDraft: false,
    reviewDecision: "",
    author: "jaap",
    person: "jaap",
    createdAt: "2026-08-18T10:00:00.000Z",
    updatedAt: "2026-08-18T12:00:00.000Z",
    checks: { total: 1, passed: 1, failed: 0, pending: 0 },
  };
}

function filter(overrides: Partial<FilterState> = {}): FilterState {
  return {
    groupBy: "inbox",
    byProject: true,
    repo: "all",
    person: "me",
    sort: "updated",
    prs: "none",
    autoCreated: "hide",
    emptyProjects: "show",
    ...overrides,
  };
}

describe("sidebar derived data", () => {
  test("decodes support feed metadata at the runtime boundary", () => {
    const thread = supportThreadFromFeedItem({
      id: "feed-item",
      title: "Fallback title",
      meta: {
        id: "thread-1",
        title: "Help needed",
        previewText: "The latest reply",
        status: "todo",
        statusChangedAt: null,
        createdAt: "2026-08-18T10:00:00.000Z",
        priority: 1,
        customer: { name: "Ada", email: "ada@example.com" },
        assignee: { id: "user-1", name: "Jaap", isBot: false },
      },
    });

    expect(thread).toMatchObject({
      id: "thread-1",
      customer: { name: "Ada", email: "ada@example.com" },
      assignee: { id: "user-1", name: "Jaap", isBot: false },
    });
    expect(
      supportThreadFromFeedItem({
        id: "broken",
        title: "Broken",
        meta: { id: "thread-2" },
      }),
    ).toBeNull();
  });

  test("keeps only the newest live session for each support thread", () => {
    const latest = latestSupportSessionsByThread([
      session("older", {
        plainThreadId: "thread-1",
        lastActivity: "2026-08-18T10:00:00.000Z",
      }),
      session("newer", {
        plainThreadId: "thread-1",
        lastActivity: "2026-08-18T12:00:00.000Z",
      }),
      session("archived", { plainThreadId: "thread-2", archived: true }),
    ]);

    expect([...latest.keys()]).toEqual(["thread-1"]);
    expect(latest.get("thread-1")?.id).toBe("newer");
  });

  test("orders repositories by activity and completes saved order", () => {
    const discovered = discoverSidebarRepos(
      ["unused", "busy"],
      [
        session("one", { repo: "busy" }),
        session("two", { repo: "busy" }),
        session("three", { repo: "other" }),
        session("repo-less", { repoLess: true }),
      ],
      [],
    );

    expect(discovered).toEqual(["busy", "other", "unused"]);
    expect(completeSidebarRepoOrder(["unused"], discovered)).toEqual([
      "unused",
      "busy",
      "other",
    ]);
  });

  test("derives ordered project bands while keeping scratch work loose", () => {
    const repoA = {
      ...row("repo-a-row", "jaap"),
      status: "needsinput" as const,
    };
    const repoB = row("repo-b-row", "jaap");
    const ask = row("ask-row", "jaap");
    const scratch = row("scratch-row", "jaap");
    const snoozed = row("repo-a-snoozed", "jaap");
    const projects = deriveSidebarProjectBands({
      activeRows: [repoA, repoB, ask, scratch],
      snoozedRows: [snoozed],
      needsReviewRows: [],
      approvedRows: [],
      awaitingReviewRows: [],
      lanePrItems: [],
      requestedPrItems: [],
      registeredRepos: [],
      repos: ["repo-b", "repo-a"],
      savedRepoOrder: ["repo-b", "repo-a"],
      filter: filter(),
      search: "",
      isPhone: false,
      askBand: "__ask__",
      rowIsFeedOnly: () => false,
      rowIsScratch: (candidate) => candidate.key === scratch.key,
      rowIsAsk: (candidate) => candidate.key === ask.key,
      workspaceRepo: (candidate) =>
        candidate.key.startsWith("repo-b") ? "repo-b" : "repo-a",
    });

    expect(projects.scratchRows.map(({ key }) => key)).toEqual(["scratch-row"]);
    expect(projects.bands.map(({ repo }) => repo)).toEqual([
      "__ask__",
      "repo-b",
      "repo-a",
    ]);
    expect(projects.bands.at(-1)).toMatchObject({
      repo: "repo-a",
      urgent: 1,
      snoozedRows: [{ key: "repo-a-snoozed" }],
    });
    expect(projects.canReorder).toBe(true);
  });

  test("keeps the selected session visible through repo and search filters", () => {
    const selected = session("selected", {
      repo: "repo-a",
      workspaceId: "workspace-a",
      title: "Selected work",
    });
    const visible = filterSidebarSessions({
      sessions: [
        selected,
        session("match", { repo: "repo-b", title: "Matching result" }),
        session("hidden", { repo: "repo-a", title: "Other work" }),
      ],
      workspaces: [
        {
          id: "workspace-a",
          name: "Selected",
          repo: "repo-a",
          createdBy: "Jaap",
          createdAt: "2026-08-18T10:00:00.000Z",
        } satisfies Workspace,
      ],
      filter: filter({ repo: "repo-b" }),
      search: "matching",
      canonicalNames: new Map(),
      selectedSession: selected,
      selectedWorkspaceId: "workspace-a",
    });

    expect(visible.map(({ id }) => id)).toEqual(["selected", "match"]);
  });

  test("keeps a collaborator's workspace in their named-person lens", () => {
    const workspace = (id: string, collaborators: string[]): Workspace => ({
      id,
      name: id,
      repo: "repo-a",
      createdBy: "Grace",
      createdAt: "2026-08-18T10:00:00.000Z",
      collaborators: collaborators.map((name) => ({
        name,
        by: "Grace",
        at: "2026-08-18T10:00:00.000Z",
      })),
    });
    const visible = filterSidebarSessions({
      sessions: [
        session("shared", { workspaceId: "ws-shared", startedBy: "Grace" }),
        session("private", { workspaceId: "ws-private", startedBy: "Grace" }),
        session("own", { startedBy: "Ada" }),
      ],
      workspaces: [
        workspace("ws-shared", ["Ada"]),
        workspace("ws-private", []),
      ],
      filter: filter({ person: "ada" }),
      search: "",
      canonicalNames: new Map(),
      selectedSession: null,
    });

    expect(visible.map(({ id }) => id)).toEqual(["shared", "own"]);
  });

  test("groups automations by name in case-insensitive display order", () => {
    const groups = buildAutomationGroups({
      sessions: [
        session("weekly", {
          automation: "Weekly check",
          automationRunCount: 4,
        }),
        session("daily", { automation: "daily check" }),
        session("claimed", { automation: "Claimed" }),
      ],
      nestedSubagentIds: new Set(),
      automationOverview: new Map(),
      filter: filter(),
      currentUser: "Jaap",
      isClaimed: (item) => item.id === "claimed",
    });

    expect(groups.map(({ label }) => label)).toEqual([
      "daily check",
      "Weekly check",
    ]);
    expect(groups[1]?.totalItems).toBe(4);
    expect(groups[0]?.dotColor).toBe("var(--yellow)");
  });

  test("places only in-scope workspaces and preserves explicit pin order", () => {
    const mine = row("mine", "jaap");
    const theirs = row("theirs", "kent");
    const placement = deriveWorkspacePlacement({
      rows: [mine, theirs],
      filter: filter({ autoCreated: "show" }),
      currentUser: "Jaap",
      activeSnoozeKeys: new Set(),
      feedRefKinds: new Set(),
      ownsSelection: () => false,
      isClaimed: () => false,
      hasPersonalLane: () => false,
    });

    expect(
      placement.placedWsRows.map(({ row: item, placement: lane }) => [
        item.key,
        lane,
      ]),
    ).toEqual([
      ["mine", "status"],
      ["theirs", "outside"],
    ]);
    expect(
      pinnedWorkspaceRows([mine, theirs], ["theirs", "mine"], new Set()),
    ).toEqual([theirs, mine]);
  });

  test("files a teammate's workspace for its collaborators", () => {
    const shared: WsRow = {
      ...row("shared", "kent"),
      workspace: {
        id: "shared",
        name: "Shared",
        createdBy: "Kent",
        createdAt: "2026-08-18T11:00:00.000Z",
        collaborators: [
          { name: "Jaap", by: "Kent", at: "2026-08-18T11:30:00.000Z" },
        ],
      },
    };
    const placement = deriveWorkspacePlacement({
      rows: [shared, row("theirs", "kent")],
      filter: filter(),
      currentUser: "Jaap",
      activeSnoozeKeys: new Set(),
      feedRefKinds: new Set(),
      ownsSelection: () => false,
      isClaimed: () => false,
      hasPersonalLane: () => false,
    });

    expect(
      placement.placedWsRows.map(({ row: item, placement: lane }) => [
        item.key,
        lane,
      ]),
    ).toEqual([
      ["shared", "status"],
      ["theirs", "outside"],
    ]);
  });

  test("keeps a collaborator's workspace in Active when they are asked to review it", () => {
    const base = row("shared", "kent");
    const shared: WsRow = {
      ...base,
      sessions: [
        session("shared", {
          startedBy: "Kent",
          reviewRequest: {
            to: "Jaap",
            by: "Kent",
            at: "2026-08-18T11:45:00.000Z",
          },
        }),
      ],
      workspace: {
        id: "shared",
        name: "Shared",
        createdBy: "Kent",
        createdAt: "2026-08-18T11:00:00.000Z",
        collaborators: [
          { name: "Jaap", by: "Kent", at: "2026-08-18T11:30:00.000Z" },
        ],
      },
    };
    const handedOver: WsRow = { ...shared, key: "handed", workspace: null };
    const placement = deriveWorkspacePlacement({
      rows: [shared, handedOver],
      filter: filter(),
      currentUser: "Jaap",
      activeSnoozeKeys: new Set(),
      feedRefKinds: new Set(),
      ownsSelection: () => false,
      isClaimed: () => false,
      hasPersonalLane: () => false,
    });

    expect(
      placement.placedWsRows.map(({ row: item, placement: lane }) => [
        item.key,
        lane,
      ]),
    ).toEqual([
      ["shared", "status"],
      ["handed", "needs-review"],
    ]);
  });

  test("removes pull requests already represented by a workspace", () => {
    const covered = pr(1);
    const visible = pr(2);
    const result = deriveSidebarPrRows({
      openPrs: [covered, visible],
      currentUser: "Jaap",
      githubLogin: "jaap",
      workspaceRows: [
        {
          key: "workspace-1",
          workspace: {
            id: "workspace-1",
            name: "PR work",
            createdBy: "Jaap",
            createdAt: "2026-08-18T10:00:00.000Z",
            repo: covered.repo,
            prNumber: covered.number,
          },
          name: "PR work",
          sessions: [],
          status: "pending",
          lastActivity: "",
          createdAt: "2026-08-18T10:00:00.000Z",
          unread: false,
          running: false,
          owner: "jaap",
        },
      ],
      workspaceDataReady: true,
      filter: filter({ prs: "all" }),
      search: "",
    });

    expect(result.workspaceCoveredPrUrls).toEqual(new Set([covered.url]));
    expect(result.prRowItems.map(({ pr }) => pr.url)).toEqual([visible.url]);
  });

  test("keeps a review asked of you while PR rows are hidden", () => {
    const watched = pr(3);
    const asked = { ...pr(4), reviewRequested: ["jaap"] };
    const result = deriveSidebarPrRows({
      openPrs: [watched, asked],
      currentUser: "Jaap",
      githubLogin: "jaap",
      workspaceRows: [],
      workspaceDataReady: true,
      filter: filter({ prs: "none" }),
      search: "",
    });

    expect(result.prRowItems.map(({ pr: item }) => item.url)).toEqual([
      asked.url,
    ]);
    expect(result.prRowItems[0]?.source).toBe("requested");
  });

  test("a row holding the session that made a PR covers it", () => {
    // The session sits on another branch (a PR opened in a second repo), so
    // only the server's word ties the two together.
    const made = { ...pr(5), sessionId: "maker" };
    const result = deriveSidebarPrRows({
      openPrs: [made],
      currentUser: "Jaap",
      githubLogin: "jaap",
      workspaceRows: [
        {
          key: "workspace-2",
          workspace: null,
          name: "Cross-repo work",
          sessions: [session("maker", { branch: "elsewhere" })],
          status: "pending",
          lastActivity: "",
          createdAt: "2026-08-18T10:00:00.000Z",
          unread: false,
          running: false,
          owner: "jaap",
        },
      ],
      workspaceDataReady: true,
      filter: filter({ prs: "all" }),
      search: "",
    });

    expect(result.workspaceCoveredPrUrls).toEqual(new Set([made.url]));
    expect(result.prRowItems).toEqual([]);
  });

  test("derives stable activity and display ordering", () => {
    const sessions = [
      session("older", {
        automation: "Check",
        lastActivity: "2026-08-18T10:00:00.000Z",
      }),
      session("newer", {
        automation: "Check",
        lastActivity: "2026-08-18T12:00:00.000Z",
      }),
    ];

    expect(automationActivityKey(sessions)).toBe("2:2026-08-18T12:00:00.000Z");
    expect(
      sortSidebarSessions(sessions, "updated").map(({ id }) => id),
    ).toEqual(["newer", "older"]);
    expect(personLensName("kent", [], [{ key: "kent", label: "Kent" }])).toBe(
      "Kent",
    );
  });
});
