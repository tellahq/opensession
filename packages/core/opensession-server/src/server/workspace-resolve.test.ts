import { getConfigAsync } from "./config";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { prKey } from "../agents/github/constants";
import type { UnifiedSession } from "./types";

const scratch = mkdtempSync(join(tmpdir(), "opensession-workspace-resolve-"));
const previousState = process.env.OPENSESSION_STATE_DIR;
const previousConfig = process.env.OPENSESSION_CONFIG;
const configPath = join(scratch, "config.json");
const repoId = "workspace-resolve-test";
const ghRepo = "tellahq/workspace-resolve-test";
writeFileSync(
  configPath,
  JSON.stringify({
    repos: {
      [repoId]: {
        repo: "/home/ubuntu/projects/opensession",
        ghRepo,
        label: "Workspace resolve test",
      },
    },
  }),
);
process.env.OPENSESSION_STATE_DIR = scratch;
process.env.OPENSESSION_CONFIG = configPath;
await getConfigAsync();

const { SessionListStore } = await import("./session-list-sqlite");
const { __setSessionListStoreForTest } = await import("./session-list-store");
const { invalidateSessionsCache } = await import("./session-cache");
const { SessionKernelStore, __setSessionKernelStoreForTest } =
  await import("./session-kernel");
const { __resetWorkspaceProjectionForTest, createWorkspace, getWorkspace } =
  await import("./workspaces");
const {
  __setPrLookupForTest,
  __setSessionLookupForTest,
  pickPrSession,
  resolvePrWorkspace,
  resolvedPrSessionId,
  workspaceBacksOpenPr,
} = await import("./workspace-resolve");

// Workspaces live in the kernel catalog: a fresh in-memory store per test.
let store: InstanceType<typeof SessionKernelStore>;
let index: InstanceType<typeof SessionListStore>;
let previousIndex: InstanceType<typeof SessionListStore> | undefined;
let previousStore: InstanceType<typeof SessionKernelStore> | undefined;
beforeEach(async () => {
  process.env.OPENSESSION_STATE_DIR = scratch;
  process.env.OPENSESSION_CONFIG = configPath;
  await getConfigAsync();
  store = new SessionKernelStore(":memory:");
  previousStore = __setSessionKernelStoreForTest(store);
  // Workspace resolution reads the session list to adopt matching siblings.
  // These fixtures have none; use a complete, isolated projection, not a scan
  // of the operator's legacy session directories.
  index = new SessionListStore(":memory:");
  index.replaceAll([]);
  previousIndex = __setSessionListStoreForTest(index);
  invalidateSessionsCache();
  __resetWorkspaceProjectionForTest();
});

afterEach(() => {
  __setPrLookupForTest(undefined);
  __setSessionLookupForTest(undefined);
  __setSessionListStoreForTest(previousIndex);
  index.close();
  invalidateSessionsCache();
  __setSessionKernelStoreForTest(previousStore);
  store.close();
  __resetWorkspaceProjectionForTest();
});

afterAll(async () => {
  if (previousState === undefined) delete process.env.OPENSESSION_STATE_DIR;
  else process.env.OPENSESSION_STATE_DIR = previousState;
  if (previousConfig === undefined) delete process.env.OPENSESSION_CONFIG;
  else {
    process.env.OPENSESSION_CONFIG = previousConfig;
    await getConfigAsync();
  }
  rmSync(scratch, { recursive: true, force: true });
});

describe("workspaceBacksOpenPr", () => {
  const openPrs = [
    {
      repo: repoId,
      number: 9128,
      branch: "skip-running-next-fallbacks",
    },
  ];

  test("keeps a session-less workspace active while its PR is open", () => {
    expect(
      workspaceBacksOpenPr(
        { repo: repoId, prNumber: 9128, branch: "skip-running-next-fallbacks" },
        openPrs,
        "fallback",
      ),
    ).toBe(true);
  });

  test("matches a branch-only workspace by branch, and the default repo", () => {
    expect(
      workspaceBacksOpenPr(
        { branch: "skip-running-next-fallbacks" },
        openPrs,
        repoId,
      ),
    ).toBe(true);
    expect(
      workspaceBacksOpenPr({ repo: repoId, branch: "other" }, openPrs, repoId),
    ).toBe(false);
    expect(workspaceBacksOpenPr({ repo: repoId }, openPrs, repoId)).toBe(false);
  });

  test("a PR on any of the workspace's branches keeps it active", () => {
    const at = "2026-11-08T00:00:00.000Z";
    expect(
      workspaceBacksOpenPr(
        {
          repo: repoId,
          prNumber: 1,
          branch: "primary",
          branches: [
            { repo: repoId, branch: "skip-running-next-fallbacks", at },
          ],
        },
        openPrs,
        repoId,
      ),
    ).toBe(true);
    expect(
      workspaceBacksOpenPr(
        { repo: repoId, branches: [{ repo: repoId, branch: "other", at }] },
        openPrs,
        repoId,
      ),
    ).toBe(false);
  });

  test("does not revive closed or cross-repo PR workspaces", () => {
    expect(
      workspaceBacksOpenPr(
        { repo: repoId, prNumber: 9129, branch: "other" },
        openPrs,
        "fallback",
      ),
    ).toBe(false);
    expect(
      workspaceBacksOpenPr(
        { repo: "other-repo", prNumber: 9128 },
        openPrs,
        "fallback",
      ),
    ).toBe(false);
  });
});

describe("resolvePrWorkspace", () => {
  test("repairs a generated placeholder when the PR title arrives", async () => {
    const number = 9128;
    const workspace = await createWorkspace({
      name: `#${number}`,
      repo: repoId,
      key: `ghpr-${prKey(number, ghRepo)}`,
      prNumber: number,
      createdBy: "Kent",
    });

    const resolved = await resolvePrWorkspace({
      repoId,
      number,
      branch: "skip-running-next-fallbacks",
      title: "Skip running native Next chat fallbacks",
      createdBy: "Kent",
    });

    expect(resolved?.created).toBe(false);
    expect(resolved?.workspace.name).toBe(
      `#${number} Skip running native Next chat fallbacks`,
    );
    expect(resolved?.workspace.branch).toBe("skip-running-next-fallbacks");
    expect((await getWorkspace(workspace.id))?.name).toBe(
      `#${number} Skip running native Next chat fallbacks`,
    );
  });

  test("preserves a manually chosen workspace name", async () => {
    const number = 9129;
    const workspace = await createWorkspace({
      name: "Native fallback cleanup",
      repo: repoId,
      key: `ghpr-${prKey(number, ghRepo)}`,
      prNumber: number,
      createdBy: "Kent",
    });

    const resolved = await resolvePrWorkspace({
      repoId,
      number,
      branch: "skip-running-next-fallbacks",
      title: "A newer PR title",
      createdBy: "Kent",
    });

    expect(resolved?.workspace.name).toBe("Native fallback cleanup");
    expect((await getWorkspace(workspace.id))?.name).toBe(
      "Native fallback cleanup",
    );
  });

  test("looks up the branch of a PR number the caches do not know", async () => {
    const number = 9130;
    const asked: Array<[string, number]> = [];
    __setPrLookupForTest(async (repo, n) => {
      asked.push([repo, n]);
      return { branch: "older-change", title: "An older change" };
    });

    const resolved = await resolvePrWorkspace({
      repoId,
      number,
      createdBy: "Kent",
    });

    expect(asked).toEqual([[ghRepo, number]]);
    expect(resolved?.created).toBe(true);
    expect(resolved?.pr).toEqual({
      repo: repoId,
      number,
      branch: "older-change",
    });
    expect(resolved?.workspace.branch).toBe("older-change");
    expect(resolved?.workspace.name).toBe(`#${number} An older change`);
  });

  test("repairs a number-only workspace minted before the branch was known", async () => {
    const number = 9131;
    const workspace = await createWorkspace({
      name: `#${number}`,
      repo: repoId,
      key: `ghpr-${prKey(number, ghRepo)}`,
      prNumber: number,
      createdBy: "Kent",
    });
    __setPrLookupForTest(async () => ({
      branch: "late-branch",
      title: "Late title",
    }));

    const resolved = await resolvePrWorkspace({
      repoId,
      number,
      createdBy: "Kent",
    });

    expect(resolved?.workspace.id).toBe(workspace.id);
    expect(resolved?.workspace.branch).toBe("late-branch");
    expect(resolved?.workspace.name).toBe(`#${number} Late title`);
  });

  test("files a PR under the workspace of the session its footer names", async () => {
    const number = 9133;
    const home = await createWorkspace({
      name: "Cross-repo work",
      repo: "other-repo",
      createdBy: "Kent",
    });
    const now = new Date().toISOString();
    __setSessionLookupForTest(async (id) =>
      id === "os-footer-session"
        ? ({
            id,
            source: "opensession",
            repo: "other-repo",
            branch: "elsewhere",
            worktreeDir: null,
            startedBy: null,
            title: "Cross-repo work",
            workspaceId: home.id,
            createdAt: now,
            lastActivity: now,
            isRunning: false,
          } as never)
        : undefined,
    );
    __setPrLookupForTest(async () => ({
      branch: "footer-branch",
      title: "Footer PR",
      sessionId: "os-footer-session",
    }));

    const resolved = await resolvePrWorkspace({
      repoId,
      number,
      branch: "footer-branch",
      createdBy: "GitHub (automation)",
    });

    expect(resolved?.created).toBe(false);
    expect(resolved?.workspace.id).toBe(home.id);
    // The caller opens the PR in the session that made it.
    expect(resolved?.footerSessionId).toBe("os-footer-session");
    expect(await resolvedPrSessionId(resolved!)).toBe("os-footer-session");
  });

  test("an empty keyed PR workspace still wins without a footer session", async () => {
    const number = 9134;
    const keyed = await createWorkspace({
      name: `#${number}`,
      repo: repoId,
      key: `ghpr-${prKey(number, ghRepo)}`,
      prNumber: number,
      branch: "no-footer",
      createdBy: "GitHub (automation)",
    });

    const resolved = await resolvePrWorkspace({
      repoId,
      number,
      branch: "no-footer",
      createdBy: "Kent",
    });

    expect(resolved?.workspace.id).toBe(keyed.id);
  });

  test("mints nothing for a PR number GitHub does not know", async () => {
    __setPrLookupForTest(async () => null);

    const resolved = await resolvePrWorkspace({
      repoId,
      number: 9132,
      createdBy: "Kent",
    });

    expect(resolved).toBeNull();
  });
});

describe("pickPrSession", () => {
  const pr = { repo: repoId, number: 77, branch: "feature" };
  const at = (minute: number) =>
    new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
  const session = (
    id: string,
    minute: number,
    extra: Record<string, unknown> = {},
  ): UnifiedSession =>
    ({
      id,
      source: "opensession",
      repo: repoId,
      branch: "feature",
      workspaceId: "w1",
      createdAt: at(minute),
      lastActivity: at(minute),
      ...extra,
    }) as unknown as UnifiedSession;
  const pick = (
    sessions: UnifiedSession[],
    footerSession: UnifiedSession | null = null,
    workspace: { prNumber?: number; branch?: string } = {},
  ): string | null =>
    pickPrSession({
      sessions,
      workspace: { id: "w1", repo: repoId, ...workspace },
      pr,
      footerSession,
    });

  test("opens the live session that made the PR before any other", () => {
    const maker = session("os-maker", 1, {
      branch: "elsewhere",
      workspaceId: "w2",
    });
    expect(pick([session("os-later", 5)], maker)).toBe("os-maker");
  });

  test("an automation run that made the PR is its session", () => {
    const run = session("bks-run", 1, {
      automation: "nightly",
      workspaceId: undefined,
    });
    expect(pick([], run)).toBe("bks-run");
  });

  test("falls back to the newest live person session carrying the PR", () => {
    expect(
      pick([
        session("os-old", 1),
        session("os-new", 2),
        session("os-archived", 3, { archived: true }),
        session("os-other-branch", 4, { branch: "unrelated" }),
        session("os-other-workspace", 5, { workspaceId: "w2" }),
        session("bks-run", 6, { automation: "nightly" }),
      ]),
    ).toBe("os-new");
  });

  test("a session started for the PR is reused, even with no branch", () => {
    // A shared-checkout repo's session records no branch of its own.
    const started = session("os-started", 1, { branch: "" });
    expect(pick([started])).toBeNull();
    expect(pick([started], null, { prNumber: 77 })).toBe("os-started");
    expect(pick([started], null, { branch: "feature" })).toBe("os-started");
    // A session on the PR's branch still wins over a later unrelated tab.
    expect(
      pick(
        [session("os-on-branch", 1), session("os-tab", 2, { branch: "" })],
        null,
        {
          prNumber: 77,
        },
      ),
    ).toBe("os-on-branch");
  });

  test("an archived maker beats starting a new empty session", () => {
    const maker = session("os-maker", 1, { archived: true });
    expect(pick([], maker)).toBe("os-maker");
    // Work that continued in a live tab is where the PR opens.
    expect(pick([session("os-live", 2)], maker)).toBe("os-live");
  });

  test("a run on the PR is better than nothing", () => {
    const reviewRun = session(`bks-ghpr-${prKey(77, ghRepo)}-review`, 3, {
      automation: "github-pr-review",
      branch: "feature-os-review",
    });
    const otherPrRun = session(`bks-ghpr-${prKey(78, ghRepo)}-review`, 9, {
      automation: "github-pr-review",
      branch: "other-os-review",
    });
    expect(pick([reviewRun, otherPrRun])).toBe(reviewRun.id);
    expect(pick([session("os-person", 1), reviewRun])).toBe("os-person");
  });

  test("answers null when no session holds the PR, so one is started", () => {
    expect(pick([])).toBeNull();
    expect(pick([session("os-archived", 1, { archived: true })])).toBeNull();
  });
});
