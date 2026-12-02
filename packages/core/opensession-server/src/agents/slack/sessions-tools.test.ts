import { describe, expect, it } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  buildChildSessionPrompt,
  cancelTaskImpl,
  createSessionsMcpServer,
  formatSessionLine,
  requestReviewImpl,
  resolveSpawnDepth,
  sessionMatchesCreatedBy,
  sessionMessagePayload,
  spawnTaskImpl,
  taskStateOf,
  taskStatusImpl,
  workerReportPayload,
  MAX_SPAWN_DEPTH,
  type SpawnTaskDeps,
  type SessionsToolContext,
} from "./sessions-tools";
import {
  registerSessionControl,
  type SessionControl,
  type SessionSummary,
} from "../../server/session-control";

describe("buildChildSessionPrompt", () => {
  it("adds parent report-back instructions for visible worker sessions", () => {
    const prompt = buildChildSessionPrompt({
      prompt: "Inspect the failing tests and summarize the fix.",
      parentSessionId: "bks-parent",
      reportBack: true,
    });

    expect(prompt).toContain("Inspect the failing tests");
    expect(prompt).toContain("worker session delegated by another");
    expect(prompt).toContain(
      "report back to the parent/orchestrator session `bks-parent`",
    );
    expect(prompt).toContain("send_to_session");
  });

  it("asks for judgement and dead ends, not the file list the server computes", () => {
    const prompt = buildChildSessionPrompt({
      prompt: "Fix the flaky test.",
      parentSessionId: "bks-parent",
      reportBack: true,
    });

    expect(prompt).toContain("appended to your report automatically");
    expect(prompt).toContain("do not re-list");
    expect(prompt).toContain("did NOT work");
    // The old prompt asked the model to enumerate facts it would only be
    // paraphrasing — that job moved to handoff-evidence.ts.
    expect(prompt).not.toContain("produce a concise result with files changed");
  });

  it("omits report-back instructions for standalone sessions", () => {
    const prompt = buildChildSessionPrompt({
      prompt: "Run a standalone investigation.",
      parentSessionId: "bks-parent",
      reportBack: false,
    });

    expect(prompt).toContain("Run a standalone investigation.");
    expect(prompt).not.toContain("send_to_session");
  });
});

describe("sessionMessagePayload", () => {
  it("marks every agent-authored delivery for notice rendering", () => {
    for (const message of [
      "Heads-up from another session: a commit landed.",
      "Please continue with the implementation.",
    ]) {
      expect(sessionMessagePayload(message)).toBe(
        `<!--os:session-notice-->\n${message}`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// spawn_task / task_status / cancel_task
// ---------------------------------------------------------------------------

interface Harness {
  deps: SpawnTaskDeps;
  created: Parameters<SessionControl["createSession"]>[0][];
  files: Map<string, Record<string, unknown>>;
  sessions: Map<string, Partial<SessionSummary>>;
  stamped: Array<{ id: string; depth: number }>;
  cancelled: string[];
  reparented: Array<{ id: string; parentSessionId?: string }>;
  deliveries: Array<{
    id: string;
    content: string;
    user?: string;
    opts?: Parameters<SessionControl["deliverToSession"]>[3];
  }>;
}

let uniq = 0;

/** Fully stubbed deps: no live server, no real session files, no real runs.
 *  createSession resolves instantly with a fresh id and NEVER signals run
 *  completion — spawnTaskImpl resolving at all proves it doesn't wait. */
function makeHarness(childId?: string): Harness {
  const created: Harness["created"] = [];
  const files = new Map<string, Record<string, unknown>>();
  const sessions = new Map<string, Partial<SessionSummary>>();
  const stamped: Harness["stamped"] = [];
  const cancelled: string[] = [];
  const reparented: Harness["reparented"] = [];
  const deliveries: Harness["deliveries"] = [];
  const id = childId ?? `bks-test-child-${++uniq}`;
  const control = {
    listSessions: () => [...sessions.values()] as SessionSummary[],
    getSession: (sid: string) =>
      sessions.get(sid) as SessionSummary | undefined,
    transcriptTail: async () => [],
    answerQuestion: () => false,
    deliverToSession: async (sid, content, user, opts) => {
      deliveries.push({ id: sid, content, user, opts });
      return {
        status: "started" as const,
        message: "Started.",
        deliveryId: opts?.deliveryId,
      };
    },
    cancelSession: (sid: string) => {
      cancelled.push(sid);
      return true;
    },
    reparentSession: async (sid: string, parentSessionId?: string) => {
      reparented.push({ id: sid, parentSessionId });
      return {
        ok: true as const,
        previousParentSessionId: "bks-old-parent",
        parentSessionId,
        changed: true,
      };
    },
    createSession: async (opts: Harness["created"][0]) => {
      created.push(opts);
      return {
        id,
        createdBy: opts.user || "Open Session",
        createdAt: "2026-08-06T10:00:00.000Z",
      };
    },
  } satisfies SessionControl;
  return {
    deps: {
      control,
      readSessionFile: (sid) => files.get(sid) ?? null,
      stampSpawnDepth: (sid, depth) => {
        stamped.push({ id: sid, depth });
      },
    },
    created,
    files,
    sessions,
    stamped,
    cancelled,
    reparented,
    deliveries,
  };
}

const ctx = (currentSessionId?: string): SessionsToolContext => ({
  createdBy: "Alex",
  createdByLogin: "alex-two",
  isAdmin: true,
  currentSessionId,
});

async function settle() {
  // stampSpawnDepth is fired without being awaited; let microtasks drain.
  await new Promise((r) => setTimeout(r, 0));
}

describe("spawnTaskImpl", () => {
  it("returns {taskId, url} immediately via the createSession code path, without waiting for the run", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    const started = Date.now();
    const res = await spawnTaskImpl(
      { prompt: "Investigate the flaky test.", mode: "ask" },
      ctx(parent),
      h.deps,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Date.now() - started).toBeLessThan(500);
    expect(res.taskId).toStartWith("bks-test-child-");
    expect(res.url).toContain(`/session/${res.taskId}`);
    // Same code path as create_session: worker preamble + report-back, child
    // linked to the parent, user inherited.
    expect(h.created).toHaveLength(1);
    expect(h.created[0].prompt).toContain("Investigate the flaky test.");
    expect(h.created[0].prompt).toContain(
      "worker session delegated by another",
    );
    expect(h.created[0].prompt).toContain(
      `report back to the parent/orchestrator session \`${parent}\``,
    );
    expect(h.created[0].parentSessionId).toBe(parent);
    expect(h.created[0].user).toBe("Alex");
    expect(h.created[0].createdByLogin).toBe("alex-two");
    expect(h.created[0].mode).toBe("ask");
    expect(res.createdBy).toBe("Alex");
    expect(res.createdAt).toBe("2026-08-06T10:00:00.000Z");
  });

  it("tags the child with spawnDepth = parent depth + 1", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent, spawnDepth: 1 });
    const res = await spawnTaskImpl(
      { prompt: "Do a thing.", mode: "ask" },
      ctx(parent),
      h.deps,
    );
    expect(res.ok).toBe(true);
    await settle();
    expect(h.stamped).toEqual([
      { id: (res as { taskId: string }).taskId, depth: 2 },
    ]);
  });

  it(`refuses at depth ≥ ${MAX_SPAWN_DEPTH} (loop guard)`, async () => {
    const h = makeHarness();
    const grandchild = `bks-test-grandchild-${++uniq}`;
    h.files.set(grandchild, { id: grandchild, spawnDepth: MAX_SPAWN_DEPTH });
    const res = await spawnTaskImpl(
      { prompt: "Delegate further.", mode: "ask" },
      ctx(grandchild),
      h.deps,
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("spawn_task refused");
    expect(res.error).toContain("spawn hops");
    expect(h.created).toHaveLength(0);
  });

  it("refuses from an automation-owned session unless a person is prompting it", async () => {
    const h = makeHarness();
    const parent = `bks-test-auto-${++uniq}`;
    h.files.set(parent, { id: parent, automation: "Editor Agent review" });
    const refused = await spawnTaskImpl(
      { prompt: "Fix the validator.", mode: "ask" },
      ctx(parent),
      h.deps,
    );
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.error).toContain("not available from automation sessions");
    expect(h.created).toHaveLength(0);

    // The same session on a person's turn: the humanResume shape spawns, and
    // the child belongs to that person rather than to the automation.
    const res = await spawnTaskImpl(
      { prompt: "Fix the validator.", mode: "ask" },
      {
        createdBy: "Michiel",
        isAdmin: false,
        humanResume: true,
        currentSessionId: parent,
      },
      h.deps,
    );
    expect(res.ok).toBe(true);
    expect(h.created).toHaveLength(1);
    expect(h.created[0].user).toBe("Michiel");
    expect(h.created[0].parentSessionId).toBe(parent);
    expect(h.created[0].reportBack).toBe(true);
  });

  it("bounds depth through the in-memory map before the child's file exists", async () => {
    // parent (depth 0) → child (1) → grandchild (2) → refused, with NO child
    // session files at all: the in-process map alone must carry the guard.
    const h1 = makeHarness(`bks-test-c1-${++uniq}`);
    const parent = `bks-test-root-${++uniq}`;
    const r1 = await spawnTaskImpl(
      { prompt: "level 1", mode: "ask" },
      ctx(parent),
      h1.deps,
    );
    expect(r1.ok).toBe(true);
    const child = (r1 as { taskId: string }).taskId;
    expect(await resolveSpawnDepth(child, h1.deps)).toBe(1);

    const h2 = makeHarness(`bks-test-c2-${++uniq}`);
    const r2 = await spawnTaskImpl(
      { prompt: "level 2", mode: "ask" },
      ctx(child),
      h2.deps,
    );
    expect(r2.ok).toBe(true);
    const grandchild = (r2 as { taskId: string }).taskId;
    expect(await resolveSpawnDepth(grandchild, h2.deps)).toBe(2);

    const h3 = makeHarness();
    const r3 = await spawnTaskImpl(
      { prompt: "level 3", mode: "ask" },
      ctx(grandchild),
      h3.deps,
    );
    expect(r3.ok).toBe(false);
    expect(h3.created).toHaveLength(0);
  });

  it("refuses when the calling session is automation-owned (all three detection paths)", async () => {
    // automation field on the session file
    const h1 = makeHarness();
    const a1 = `bks-test-auto-${++uniq}`;
    h1.files.set(a1, { id: a1, automation: "plain-triage" });
    const r1 = await spawnTaskImpl(
      { prompt: "x", mode: "ask" },
      ctx(a1),
      h1.deps,
    );
    expect(r1.ok).toBe(false);
    expect((r1 as { error: string }).error).toContain("automation");

    // legacy createdBy "(automation)" suffix
    const h2 = makeHarness();
    const a2 = `bks-test-auto-${++uniq}`;
    h2.files.set(a2, { id: a2, createdBy: "triage (automation)" });
    const r2 = await spawnTaskImpl(
      { prompt: "x", mode: "ask" },
      ctx(a2),
      h2.deps,
    );
    expect(r2.ok).toBe(false);

    // automation on the registry summary (non-file sources)
    const h3 = makeHarness();
    const a3 = `bks-test-auto-${++uniq}`;
    h3.sessions.set(a3, { id: a3, automation: "sweeper" });
    const r3 = await spawnTaskImpl(
      { prompt: "x", mode: "ask" },
      ctx(a3),
      h3.deps,
    );
    expect(r3.ok).toBe(false);
    expect(h1.created.length + h2.created.length + h3.created.length).toBe(0);
  });

  it("isolates a code child when the parent's worktree is not sharable", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    // ask-mode parent → no worktree to share → the child gets its own
    // generated branch and worktree instead of a refusal
    h.sessions.set(parent, { id: parent, mode: "ask" });
    const r1 = await spawnTaskImpl({ prompt: "x" }, ctx(parent), h.deps);
    expect(r1.ok).toBe(true);
    expect(h.created[0].mode).toBe("code");
    expect(h.created[0].branch).toBeUndefined();
    expect(h.created[0].isolatedWorktree).toBe(true);
    // code-mode parent in the same repo → sharable → shares without a branch
    h.sessions.set(parent, {
      id: parent,
      mode: "code",
      worktreeDir: "/home/ubuntu/worktrees/x",
      repo: "tella-fusion",
    });
    const r2 = await spawnTaskImpl({ prompt: "x" }, ctx(parent), h.deps);
    expect(r2.ok).toBe(true);
    expect(h.created[1].mode).toBe("code");
    expect(h.created[1].isolatedWorktree).toBeUndefined();
    // explicit branch always works
    const r3 = await spawnTaskImpl(
      { prompt: "x", branch: "task/foo" },
      ctx(parent),
      h.deps,
    );
    expect(r3.ok).toBe(true);
  });

  it("allows a branchless code task to share an attached parent repo", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.sessions.set(parent, {
      id: parent,
      mode: "code",
      worktreeDir: "/home/ubuntu/projects/opensession",
      repo: "opensession",
      attachedRepos: [
        {
          repo: "tella-fusion",
          dir: "/home/ubuntu/worktrees/tella-fusion-task",
          branch: "task",
        },
      ],
    });

    const explicit = await spawnTaskImpl(
      { prompt: "Review the implementation.", repo: "tella-fusion" },
      ctx(parent),
      h.deps,
    );
    expect(explicit.ok).toBe(true);

    const inferred = await spawnTaskImpl(
      { prompt: "Review /home/ubuntu/worktrees/tella-fusion-task." },
      ctx(parent),
      h.deps,
    );
    expect(inferred.ok).toBe(true);
  });

  it("accepts isolatedWorktree: a branchless code task gets its own worktree instead of sharing the parent's", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    h.sessions.set(parent, {
      id: parent,
      mode: "code",
      worktreeDir: "/home/ubuntu/projects/opensession",
      repo: "opensession",
    });

    const res = await spawnTaskImpl(
      { prompt: "Fan out: fix module B.", isolatedWorktree: true },
      ctx(parent),
      h.deps,
    );
    expect(res.ok).toBe(true);
    // Forwarded so the wiring mints a per-branch worktree (branch generated
    // from the prompt by the durable create plan) while keeping child linkage.
    expect(h.created[0].isolatedWorktree).toBe(true);
    expect(h.created[0].branch).toBeUndefined();
    expect(h.created[0].parentSessionId).toBe(parent);
  });
});

describe("requestReviewImpl", () => {
  // A real directory: the reviewer refuses a checkout that is not there.
  const checkoutDir = mkdtempSync(join(tmpdir(), "request-review-"));
  const reviewer = async () => ({
    prompt: "TEAM REVIEW PROMPT",
    model: "pi/openai/gpt-6.2-sol",
    learnedRules: "## Learned calibration\n- (focus) check retries",
    defaultBranch: "main",
  });

  it("runs the team reviewer as a read-only child on this session's checkout", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    h.sessions.set(parent, {
      id: parent,
      mode: "code",
      repo: "acme",
      worktreeDir: checkoutDir,
      model: "pi/anthropic/claude-opus-5-5",
    });
    const res = await requestReviewImpl(
      { focus: "the retry loop" },
      ctx(parent),
      h.deps,
      undefined,
      reviewer,
    );
    expect(res.ok).toBe(true);
    expect(h.created).toHaveLength(1);
    const child = h.created[0];
    expect(child.mode).toBe("ask");
    expect(child.sandbox).toBe(false);
    expect(child.repo).toBe("acme");
    expect(child.isolatedWorktree).toBeUndefined();
    expect(child.parentSessionId).toBe(parent);
    expect(child.reportBack).toBe(true);
    expect(child.model).toBe("pi/openai/gpt-6.2-sol");
    expect(child.prompt).toContain("TEAM REVIEW PROMPT");
    expect(child.prompt).toContain("check retries");
    expect(child.prompt).toContain("the retry loop");
    expect(child.prompt).toContain(
      "git diff --find-renames origin/main...HEAD",
    );
    expect(child.prompt).toContain("Claude-family agent");
    expect(child.prompt).toContain(`The change is in \`${checkoutDir}\``);
  });

  it("measures from the base it is given", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    h.sessions.set(parent, {
      id: parent,
      mode: "code",
      repo: "acme",
      worktreeDir: checkoutDir,
    });
    await requestReviewImpl(
      { base: "abc1234" },
      ctx(parent),
      h.deps,
      undefined,
      reviewer,
    );
    expect(h.created[0].prompt).toContain(
      "git diff --find-renames abc1234...HEAD",
    );
  });

  it("reviews only the session's own files in a shared checkout", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    h.sessions.set(parent, {
      id: parent,
      mode: "code",
      repo: "acme",
      worktreeDir: checkoutDir,
    });
    const shared = async () => ({
      ...(await reviewer()),
      ownPaths: ["src/retry.ts", "docs/it's.md"],
    });
    await requestReviewImpl({}, ctx(parent), h.deps, undefined, shared);
    const prompt = h.created[0].prompt;
    expect(prompt).toContain(
      `git diff HEAD -- 'src/retry.ts' 'docs/it'\\''s.md'`,
    );
    expect(prompt).toContain("Other sessions edit this checkout too.");

    const untouched = async () => ({ ...(await reviewer()), ownPaths: [] });
    const res = await requestReviewImpl(
      {},
      ctx(parent),
      h.deps,
      undefined,
      untouched,
    );
    expect(res.ok).toBe(false);
    expect(h.created).toHaveLength(1);
  });

  it("refuses a checkout it cannot reach from this host", async () => {
    for (const where of [
      { worktreeDir: checkoutDir, runner: { id: "mac-mini" } },
      { worktreeDir: join(checkoutDir, "gone") },
    ]) {
      const h = makeHarness();
      const parent = `bks-test-parent-${++uniq}`;
      h.files.set(parent, { id: parent });
      h.sessions.set(parent, {
        id: parent,
        mode: "code",
        repo: "acme",
        ...where,
      } as Partial<SessionSummary>);
      const res = await requestReviewImpl(
        {},
        ctx(parent),
        h.deps,
        undefined,
        reviewer,
      );
      expect(res.ok).toBe(false);
      if (res.ok) continue;
      expect(res.error).toContain("would review another tree");
      expect(h.created).toHaveLength(0);
    }
  });

  it("refuses without a code checkout to review", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    h.files.set(parent, { id: parent });
    h.sessions.set(parent, {
      id: parent,
      mode: "ask",
      repo: "acme",
      worktreeDir: "/worktrees/acme-ask",
    });
    const res = await requestReviewImpl(
      {},
      ctx(parent),
      h.deps,
      undefined,
      reviewer,
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("needs a Code session");
    expect(h.created).toHaveLength(0);
  });
});

describe("session creator metadata", () => {
  const session = {
    id: "bks-test-session",
    title: "Creator metadata",
    state: "idle",
    queuedCount: 0,
    controllable: true,
    createdBy: "Alex Rivera",
    createdByLogin: "arivera",
    startedBy: "legacy-alias",
    createdAt: "2026-08-06T09:30:00.000Z",
    lastActivity: new Date().toISOString(),
  } as SessionSummary;

  it("renders explicit persisted identity and creation timestamp fields", () => {
    const line = formatSessionLine(session);
    expect(line).toContain('createdBy="Alex Rivera"');
    expect(line).toContain('createdByLogin="arivera"');
    expect(line).toContain("createdAt=2026-08-06T09:30:00.000Z");
    expect(line).not.toContain("legacy-alias");
  });

  it("matches display identity or verified login exactly and case-insensitively", () => {
    expect(sessionMatchesCreatedBy(session, "alex rivera")).toBe(true);
    expect(sessionMatchesCreatedBy(session, "ARIVERA")).toBe(true);
    expect(sessionMatchesCreatedBy(session, "Alex")).toBe(false);
  });

  it("falls back to the legacy alias but never guesses from title", () => {
    const legacy = {
      ...session,
      createdBy: null,
      createdByLogin: undefined,
      startedBy: "Kent",
      title: "Michiel's session",
    } as SessionSummary;
    expect(sessionMatchesCreatedBy(legacy, "Kent")).toBe(true);
    expect(sessionMatchesCreatedBy(legacy, "Michiel")).toBe(false);
    expect(
      formatSessionLine({ ...legacy, startedBy: null } as SessionSummary),
    ).toContain("createdBy=null");
  });

  it("exposes and applies createdBy on the shared interactive MCP surface", async () => {
    const h = makeHarness();
    h.sessions.set(session.id, session);
    h.sessions.set("bks-other", {
      ...session,
      id: "bks-other",
      createdBy: "Other Person",
      createdByLogin: "other",
    });
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx());
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const listedTools = await client.listTools();
      const listTool = listedTools.tools.find(
        (tool) => tool.name === "list_sessions",
      );
      expect(listTool?.inputSchema.properties).toHaveProperty("createdBy");
      expect(listedTools.tools.map((tool) => tool.name)).toEqual(
        expect.arrayContaining(["wait_for", "wait_status", "cancel_wait"]),
      );

      const result = await client.callTool({
        name: "list_sessions",
        arguments: { createdBy: "ARIVERA" },
      });
      const output = (
        result as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(output).toContain("bks-test-session");
      expect(output).toContain('createdBy="Alex Rivera"');
      expect(output).toContain('createdByLogin="arivera"');
      expect(output).toContain("createdAt=2026-08-06T09:30:00.000Z");
      expect(output).not.toContain("bks-other");
    } finally {
      await client.close();
      await server.instance.close();
    }
  });

  it("exposes reparent_session and forwards attach and detach changes", async () => {
    const h = makeHarness();
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx("bks-caller"));
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const listedTools = await client.listTools();
      const reparentTool = listedTools.tools.find(
        (tool) => tool.name === "reparent_session",
      );
      expect(reparentTool?.inputSchema.properties).toHaveProperty(
        "parentSessionId",
      );

      const attached = await client.callTool({
        name: "reparent_session",
        arguments: {
          id: "bks-child",
          parentSessionId: "bks-new-parent",
        },
      });
      const attachedText = (
        attached as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(attachedText).toContain("Reparented `bks-child`");
      expect(attachedText).toContain("`bks-new-parent`");

      const detached = await client.callTool({
        name: "reparent_session",
        arguments: { id: "bks-child", parentSessionId: null },
      });
      const detachedText = (
        detached as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(detachedText).toContain("Removed the parent link");
      expect(h.reparented).toEqual([
        { id: "bks-child", parentSessionId: "bks-new-parent" },
        { id: "bks-child", parentSessionId: undefined },
      ]);
    } finally {
      await client.close();
      await server.instance.close();
    }
  });

  it("delegates omitted branch generation to the durable create plan", async () => {
    const h = makeHarness();
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx("bks-parent"), {
      branchNameFromPrompt: async () => "fix-session-branch-ux",
    });
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const listedTools = await client.listTools();
      const createTool = listedTools.tools.find(
        (tool) => tool.name === "create_session",
      );
      const branchSchema = createTool?.inputSchema.properties?.branch as
        | { description?: string }
        | undefined;
      expect(branchSchema?.description).toContain("generated from the prompt");

      const result = await client.callTool({
        name: "create_session",
        arguments: {
          prompt: "Fix branch generation for Desk child sessions",
          mode: "code",
          repo: "tella-fusion",
        },
      });
      const output = (
        result as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(h.created[0].branch).toBeUndefined();
      expect(output).toContain("code session");
    } finally {
      await client.close();
      await server.instance.close();
    }
  });

  it("exposes isolatedWorktree on create_session and forwards it to createSession", async () => {
    const h = makeHarness();
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx("bks-parent"));
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const listedTools = await client.listTools();
      const createTool = listedTools.tools.find(
        (tool) => tool.name === "create_session",
      );
      // The server capability exists (SessionControlCreateInput); the MCP
      // adapter must expose it or matching-repo children always share the
      // parent worktree from the agent's perspective.
      expect(createTool?.inputSchema.properties).toHaveProperty(
        "isolatedWorktree",
      );

      await client.callTool({
        name: "create_session",
        arguments: {
          prompt: "Fan out: fix the lint errors in module A.",
          mode: "code",
          isolatedWorktree: true,
        },
      });
      // Forwarded to SessionControl.createSession, with child linkage intact.
      expect(h.created[0].isolatedWorktree).toBe(true);
      expect(h.created[0].parentSessionId).toBe("bks-parent");
      expect(h.created[0].reportBack).toBe(true);
    } finally {
      await client.close();
      await server.instance.close();
    }
  });

  it("keeps create_session results in the user's workspaces", async () => {
    const h = makeHarness();
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx("bks-parent"));
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      await client.callTool({
        name: "create_session",
        arguments: { prompt: "Write a throwaway fixture.", standalone: true },
      });
      // Standalone controls workspace linkage, not sidebar ownership: a
      // visible create_session result is still work created for the user.
      expect(h.created[0].parentSessionId).toBeUndefined();
      expect(h.created[0].spawnedBy).toBeUndefined();

      await client.callTool({
        name: "create_session",
        arguments: { prompt: "Delegate the migration." },
      });
      expect(h.created[1].parentSessionId).toBe("bks-parent");
      expect(h.created[1].spawnedBy).toBeUndefined();
    } finally {
      await client.close();
      await server.instance.close();
    }
  });

  it("documents a person's new session as top-level and makes standalone ignore parent linkage", async () => {
    const h = makeHarness();
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx("bks-parent"));
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const { tools } = await client.listTools();
      const createTool = tools.find((tool) => tool.name === "create_session");
      // A human's "start a new session" is a top-level session, not a child;
      // an agent reading only the descriptions must land on standalone true.
      expect(createTool?.description).toContain("TOP-LEVEL session");
      expect(createTool?.description).toContain("standalone true");
      const standaloneSchema = createTool?.inputSchema.properties
        ?.standalone as { description?: string } | undefined;
      expect(standaloneSchema?.description).toContain(
        "parentSessionId and reportBack are ignored",
      );
      const spawnTool = tools.find((tool) => tool.name === "spawn_task");
      expect(spawnTool?.description).toContain(
        "ALWAYS creates a child of this session",
      );

      const result = await client.callTool({
        name: "create_session",
        arguments: {
          prompt: "Investigate the flaky build.",
          standalone: true,
          parentSessionId: "bks-other",
          reportBack: true,
        },
      });
      expect(h.created[0].parentSessionId).toBeUndefined();
      expect(h.created[0].reportBack).toBe(false);
      expect(h.created[0].prompt).toBe("Investigate the flaky build.");
      const resultText = (
        result as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(resultText).toContain("top-level session with no parent link");
    } finally {
      await client.close();
      await server.instance.close();
    }
  });

  it("gives cross-session messages agent provenance and a stable receipt", async () => {
    const h = makeHarness();
    registerSessionControl(h.deps.control);
    const server = createSessionsMcpServer(ctx("bks-sender"));
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const result = await client.callTool({
        name: "send_to_session",
        arguments: {
          id: "bks-target",
          message: "Please inspect the failing test.",
          delivery_id: "delivery-test-1",
        },
      });
      const output = (
        result as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(output).toContain("delivery-test-1");
      expect(output).toContain("status=started");
      expect(h.deliveries).toHaveLength(1);
      expect(h.deliveries[0]).toMatchObject({
        id: "bks-target",
        content: "<!--os:session-notice-->\nPlease inspect the failing test.",
        user: "agent bks-sender",
        opts: { deliveryId: "delivery-test-1" },
      });
    } finally {
      await client.close();
      await server.instance.close();
    }
  });
});

describe("task_status / cancel_task", () => {
  const summary = (over: Partial<SessionSummary>): Partial<SessionSummary> => ({
    id: "bks-test-task",
    title: "Test task",
    state: "idle",
    queuedCount: 0,
    controllable: true,
    lastActivity: new Date().toISOString(),
    ...over,
  });

  it("maps session states onto task states", () => {
    expect(taskStateOf(summary({ state: "running" }) as SessionSummary)).toBe(
      "running",
    );
    expect(taskStateOf(summary({ state: "queued" }) as SessionSummary)).toBe(
      "running",
    );
    expect(
      taskStateOf(summary({ state: "waiting_question" }) as SessionSummary),
    ).toBe("waiting");
    expect(taskStateOf(summary({ state: "idle" }) as SessionSummary)).toBe(
      "done",
    );
    expect(
      taskStateOf(
        summary({
          state: "idle",
          lastRunError: { message: "boom", at: "" },
        }) as SessionSummary,
      ),
    ).toBe("error");
  });

  it("reports state, PR and transcript tail; unknown ids are a clear miss", async () => {
    const h = makeHarness();
    h.sessions.set(
      "bks-test-task",
      summary({
        state: "running",
        prUrl: "https://github.com/x/y/pull/1",
        prState: "OPEN",
      }),
    );
    const out = await taskStatusImpl({ taskId: "bks-test-task" }, h.deps);
    expect(out).toContain("*running*");
    expect(out).toContain("https://github.com/x/y/pull/1");
    expect(out).toContain("Recent transcript");
    expect(await taskStatusImpl({ taskId: "bks-nope" }, h.deps)).toContain(
      "No task/session",
    );
  });

  it("cancel_task cancels through the registry", async () => {
    const h = makeHarness();
    expect(
      await cancelTaskImpl(
        { taskId: "bks-test-task" },
        ctx("bks-test-parent"),
        h.deps,
      ),
    ).toContain("Cancelled");
    expect(h.cancelled).toEqual(["bks-test-task"]);
  });

  it("cancel_task without isAdmin only reaches the caller's own spawned children", async () => {
    const h = makeHarness();
    const parent = `bks-test-parent-${++uniq}`;
    const child = `bks-test-child-${++uniq}`;
    const stranger = `bks-test-stranger-${++uniq}`;
    h.sessions.set(child, {
      id: child,
      state: "running",
      parentSessionId: parent,
    } as SessionSummary);
    h.sessions.set(stranger, {
      id: stranger,
      state: "running",
    } as SessionSummary);
    const scoped = {
      createdBy: "Michiel",
      isAdmin: false,
      humanResume: true,
      currentSessionId: parent,
    };
    // An unrelated session listed by list_sessions is not cancellable: that
    // would be the withheld cancel_session under another name.
    expect(
      await cancelTaskImpl({ taskId: stranger }, scoped, h.deps),
    ).toContain("not spawned by this session");
    expect(h.cancelled).toEqual([]);
    // The caller's own child is.
    expect(await cancelTaskImpl({ taskId: child }, scoped, h.deps)).toContain(
      "Cancelled",
    );
    expect(h.cancelled).toEqual([child]);
    // A child whose summary is gone still resolves through its session file.
    const finished = `bks-test-finished-${++uniq}`;
    h.files.set(finished, { id: finished, parentSessionId: parent });
    expect(
      await cancelTaskImpl({ taskId: finished }, scoped, h.deps),
    ).toContain("Cancelled");
    // No caller session at all never clears the gate.
    expect(
      await cancelTaskImpl(
        { taskId: child },
        { isAdmin: false, currentSessionId: undefined },
        h.deps,
      ),
    ).toContain("not spawned by this session");
  });
});

// ---------------------------------------------------------------------------
// Worker → parent handoff
// ---------------------------------------------------------------------------

describe("workerReportPayload", () => {
  const ctx = { createdBy: "Alex", currentSessionId: "bks-child" };
  const deps = {
    parentOf: (id: string) => (id === "bks-child" ? "bks-parent" : undefined),
    evidence: async () => "— evidence —\nfiles changed: 1 file(s)",
    stampReported: () => {},
  };

  it("staples the server's evidence onto a report to the parent", async () => {
    const out = await workerReportPayload(
      "bks-parent",
      "Done; the fix holds.",
      ctx,
      deps,
    );
    expect(out.content).toContain("Done; the fix holds.");
    expect(out.content).toContain("files changed: 1 file(s)");
  });

  it("attributes the report to the worker, not to the human it inherited", async () => {
    // "[Alex] ..." reads to the parent model like a human instruction.
    const out = await workerReportPayload("bks-parent", "Done.", ctx, deps);
    expect(out.user).toBe("worker bks-child");
  });

  it("records the report so the failure beacon stays quiet", async () => {
    const stamped: string[] = [];
    await workerReportPayload("bks-parent", "Done.", ctx, {
      ...deps,
      stampReported: (id) => stamped.push(id),
    });
    expect(stamped).toEqual(["bks-child"]);
  });

  it("leaves messages to any other session untouched", async () => {
    const out = await workerReportPayload(
      "bks-someone-else",
      "ping",
      ctx,
      deps,
    );
    expect(out).toEqual({ content: "ping", user: "agent bks-child" });
  });

  it("preserves provenance for a non-worker agent's messages", async () => {
    const out = await workerReportPayload(
      "bks-parent",
      "ping",
      { createdBy: "Alex", currentSessionId: "bks-root" },
      deps,
    );
    expect(out).toEqual({ content: "ping", user: "agent bks-root" });
  });

  it("still delivers the prose when evidence can't be computed", async () => {
    const out = await workerReportPayload("bks-parent", "Done.", ctx, {
      ...deps,
      evidence: async () => {
        throw new Error("git blew up");
      },
    });
    expect(out.content).toBe("Done.");
    expect(out.user).toBe("agent bks-child");
  });

  it("caps the appended block so a handoff can't refill the parent's context", async () => {
    const out = await workerReportPayload("bks-parent", "Done.", ctx, {
      ...deps,
      evidence: async () => "x".repeat(20_000),
    });
    expect(out.content.length).toBeLessThan(4200);
  });
});

describe("suggest_task", () => {
  it("is offered without admin and answers with a prefilled /new link", async () => {
    const previousBase = process.env.OPENSESSION_UI_BASE;
    process.env.OPENSESSION_UI_BASE = "https://os.example";
    const server = createSessionsMcpServer({
      createdBy: "Reader",
      isAdmin: false,
    });
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      expect(names).toContain("suggest_task");
      // Proposing is not controlling: the control tools stay behind isAdmin.
      expect(names).not.toContain("create_session");
      expect(names).not.toContain("spawn_task");

      const result = await client.callTool({
        name: "suggest_task",
        arguments: {
          title: "Avoid false failure after subagent yield handoff",
          description: "Shown as a failed main turn.",
          instructions: "Handle a & b",
          repo: "opensession",
          mode: "ask",
        },
      });
      const output = (
        result as { content: Array<{ type: string; text: string }> }
      ).content[0].text;
      expect(output).toContain(
        "https://os.example/new?prompt=Handle+a+%26+b&repo=opensession&mode=ask",
      );
      expect(output).toContain("nothing runs until a person presses it");

      const empty = await client.callTool({
        name: "suggest_task",
        arguments: { title: " ", description: "", instructions: " " },
      });
      expect(
        (empty as { content: Array<{ text: string }> }).content[0].text,
      ).toContain("needs a title and self-contained instructions");
    } finally {
      await client.close();
      if (previousBase === undefined) delete process.env.OPENSESSION_UI_BASE;
      else process.env.OPENSESSION_UI_BASE = previousBase;
    }
  });
});

describe("wait_for availability", () => {
  async function listed(input: Parameters<typeof createSessionsMcpServer>[0]) {
    const server = createSessionsMcpServer(input);
    const client = new Client({
      name: "sessions-tools-test",
      version: "1.0.0",
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      return (await client.listTools()).tools;
    } finally {
      await client.close();
      await server.instance.close();
    }
  }
  const kindsOf = (tools: Awaited<ReturnType<typeof listed>>) =>
    (
      tools.find((t) => t.name === "wait_for")?.inputSchema.properties as
        | { kind?: { enum?: string[] } }
        | undefined
    )?.kind?.enum;

  // Every shape that can spawn a child can wait on it: the run instructions
  // tell any run carrying opensession-sessions to use wait_for.
  it.each([
    [
      "the bare humanResume shape (no isAdmin)",
      { createdBy: "Michiel", isAdmin: false, humanResume: true },
    ],
    [
      "a self-improving automation",
      {
        createdBy: "Editor Agent review (automation)",
        isAdmin: false,
        automationSelf: true,
      },
    ],
  ])("is offered to %s, without the timer kind", async (_label, shape) => {
    const tools = await listed({ ...shape, currentSessionId: "bks-parent" });
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "spawn_task",
        "wait_for",
        "wait_status",
        "cancel_wait",
      ]),
    );
    expect(kindsOf(tools)).toEqual([
      "pr_checks",
      "workflow_run",
      "session_turn",
    ]);
    // The control tools stay with the trusted user.
    expect(names).not.toContain("send_to_session");
    expect(names).not.toContain("create_session");
  });

  it("keeps the waits and task_status, but not spawning, on the wake of a person's wait", async () => {
    const tools = await listed({
      createdBy: "Michiel",
      isAdmin: false,
      waitContinuation: true,
      currentSessionId: "bks-parent",
    });
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "wait_for",
        "wait_status",
        "cancel_wait",
        "task_status",
      ]),
    );
    expect(kindsOf(tools)).toEqual([
      "pr_checks",
      "workflow_run",
      "session_turn",
    ]);
    for (const withheld of [
      "spawn_task",
      "cancel_task",
      "send_to_session",
      "create_session",
    ])
      expect(names).not.toContain(withheld);
  });

  it("keeps the timer kind for the trusted user", async () => {
    const tools = await listed({
      createdBy: "Michiel",
      isAdmin: true,
      currentSessionId: "bks-parent",
    });
    expect(kindsOf(tools)).toEqual([
      "timer",
      "pr_checks",
      "workflow_run",
      "session_turn",
    ]);
  });

  it("is not offered to a read-only shape that cannot spawn", async () => {
    const names = (await listed({ createdBy: "Reader", isAdmin: false })).map(
      (t) => t.name,
    );
    expect(names).not.toContain("wait_for");
    expect(names).not.toContain("spawn_task");
  });
});
