/**
 * opensession-sessions — an in-process MCP server that lets the agent see and steer
 * every other Open Session session from Slack: what's running, what's waiting on a
 * question, and the controls to answer / message / cancel / spin up sessions.
 *
 * Like opensession-admin and opensession-github, this is an in-process SDK MCP wired
 * ONLY into interactive Slack runs (handlers.ts processMessage). Its tools call
 * the session-control registry (src/server/session-control.ts), which opensession.ts
 * populates at startup with the same live state + helpers the WebSocket handlers
 * use — so steering a run from here behaves exactly like a human typing in the
 * web UI. It is never wired into automation runs (untrusted ticket text must not
 * be able to puppet other sessions).
 *
 * Gating: the read tools (list/get) are available to any whitelisted user who
 * can talk to the bot; the control tools (answer/send/cancel/create, the
 * spawn_task/task_status/cancel_task task primitives, and the reviewer and
 * collaborator tools in collaboration-tools.ts, and the archive tools in
 * archive-tools.ts) are gated to the trusted user
 * via `isAdmin`, matching opensession-admin. The spawn suite and the
 * background waits (wait_for without its timer kind) also reach the
 * `humanResume` and `automationSelf` shapes, and the waits plus task_status
 * reach `waitContinuation`, the turn a `humanResume` wait wakes.
 */
import { audit } from "../../server/audit";
import { archiveTools } from "./archive-tools";
import { collaborationTools } from "./collaboration-tools";
import {
  cancelAgentWait,
  getAgentWait,
  registerPrChecksAgentWait,
  registerSessionTurnAgentWait,
  registerTimerAgentWait,
  registerWorkflowRunAgentWait,
  describeWorkflowRunTarget,
} from "../../server/agent-waits";
import {
  configuredServer,
  defaultRepo,
  personaName,
  productName,
} from "../../server/config";
import { createSdkMcpServer, tool } from "../../server/inprocess-mcp";
import {
  suggestedTaskLink,
  suggestedTaskOf,
} from "@tellahq/opensession-protocol/tool-presentation";
import { z } from "zod";
import {
  pathExists,
  readJsonOrUndefined,
  readTextIfExists,
} from "../../server/shared/async-fs";
import {
  getSessionControl,
  type SessionControl,
  type SessionState,
  type SessionSummary,
} from "../../server/session-control";
import { OPENSESSION_SESSIONS_DIR } from "../../server/paths";
import {
  agentActor,
  isWorkerActor,
  workerActor,
} from "../../server/session-actors";
import { userMatchesAny } from "../../server/shared/user-mappings";
import { migrateSessionEngine } from "../../server/session-model-migration";
import { resolveSessionRepoContext } from "../../server/session-repos";
import { transferSessionFile } from "../../server/session-file-transfer";
import type { NativeSessionFile, TranscriptEntry } from "../../server/types";

export interface SessionsToolContext {
  /** Display name credited when this session messages/creates others. */
  createdBy: string;
  /** Verified login inherited by child sessions; never supplied by tool args. */
  createdByLogin?: string;
  /** Trusted user — gates the control tools (answer/send/cancel/create). */
  isAdmin: boolean;
  /** The session using these tools, so worker sessions can report back to it. */
  currentSessionId?: string;
  /**
   * Self-improving automation (automation.selfImprove, human-set): grants the
   * task primitives (spawn_task/task_status/cancel_task) WITHOUT isAdmin — the
   * spawn suite only, never answer/send/cancel/create on other sessions. Also
   * lifts spawnTaskImpl's automation refusal for this server instance. The
   * blast radius stays PR-gated: children open PRs, humans merge.
   */
  automationSelf?: boolean;
  /**
   * A person is prompting an automation-owned session (an interactive resume
   * with a human sender). Lifts spawnTaskImpl's automation refusal and makes
   * waits registered on the turn wake as that person (`waitContinuation`).
   * Grants the spawn suite on its own; automationSessionMcp also sets
   * isAdmin, so the person's turn carries the full control set as in any
   * session they drive. Sessions it creates belong to that person
   * (`createdBy`), so they are ordinary interactive sessions in the person's
   * workspaces, not automation-owned ones.
   */
  humanResume?: boolean;
  /**
   * The wake of a background wait that a `humanResume` turn (or an earlier
   * continuation) registered, in an automation-owned session. No person is
   * present, so it grants only the read tools, task_status and the waits
   * (without the timer kind), never spawning or cancelling: enough to re-arm
   * a wait or move on to the next child the person asked it to watch.
   * `createdBy` is that person.
   */
  waitContinuation?: boolean;
  /**
   * Who owns a session these tools create, resolved at call time. The turn's
   * sender (`createdBy`) may be a webhook or a scheduled check-back while a
   * person owns or is steering the calling session; see
   * `sessionCreationOwner`. Defaults to `createdBy`.
   */
  creationOwner?: () => Promise<string>;
}

/** Owner of a session created from this context (create_session, spawn_task). */
async function creationOwnerOf(ctx: SessionsToolContext): Promise<string> {
  if (!ctx.creationOwner) return ctx.createdBy;
  try {
    return (await ctx.creationOwner()) || ctx.createdBy;
  } catch {
    return ctx.createdBy;
  }
}

function text(s: string) {
  return { content: [{ type: "text" as const, text: s }] };
}

function durableToolRequestId(
  ctx: SessionsToolContext,
  toolName: string,
  extra:
    | {
        requestId?: string | number;
        _meta?: { opensessionToolCallId?: unknown };
      }
    | undefined,
  args?: unknown,
): string {
  const durableCallId =
    typeof extra?._meta?.opensessionToolCallId === "string"
      ? extra._meta.opensessionToolCallId
      : undefined;
  // The JSON-RPC requestId restarts from 1 on every MCP connection, so on
  // its own it is not unique across callers. Mix the tool arguments into
  // the fallback id: two different calls that happen to share a requestId
  // can no longer collide ("command id was reused with another payload"),
  // while true retries (same requestId, same payload) still deduplicate.
  const stableCallId =
    durableCallId ??
    (extra?.requestId != null
      ? `${String(extra.requestId)}:${new Bun.CryptoHasher("sha256").update(JSON.stringify(args) ?? "null").digest("hex")}`
      : crypto.randomUUID());
  const raw = `${ctx.currentSessionId || ctx.createdBy}:${toolName}:${stableCallId}`;
  const digest = new Bun.CryptoHasher("sha256").update(raw).digest("hex");
  return `mcp-${digest}`;
}

const STATE_ICON: Record<SessionState, string> = {
  running: "🟢",
  waiting_question: "❓",
  queued: "⏳",
  idle: "⚪",
  archived: "🗄️",
};

function relTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (!t) return "?";
  const secs = Math.round((Date.now() - t) / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Pull the human-readable headers out of a pending AskUserQuestion. */
function questionHeaders(questions: unknown[]): string {
  return questions
    .map((q) => {
      const o = q as {
        header?: string;
        question?: string;
        options?: { label?: string }[];
      };
      const opts = (o.options || []).map((opt) => opt.label).filter(Boolean);
      const head = o.header || o.question || "question";
      return `“${head}”${opts.length ? ` (${opts.join(" / ")})` : ""}`;
    })
    .join(", ");
}

function normalizedCreator(s: SessionSummary): string | null {
  return s.createdBy || s.startedBy || null;
}

/** Case-insensitive creator match against persisted display identity or
 * verified GitHub login, resolving configured aliases through the shared
 * identity table. Exported for the MCP contract tests. */
export function sessionMatchesCreatedBy(
  s: SessionSummary,
  query: string,
): boolean {
  if (!query.trim()) return true;
  return [normalizedCreator(s), s.createdByLogin]
    .filter((value): value is string => Boolean(value))
    .some((value) => userMatchesAny(value, [query]));
}

/** Stable, explicitly-labelled identity/timestamp fields keep callers from
 * guessing either value from a title or relative activity text. */
export function formatSessionLine(s: SessionSummary): string {
  const bits: string[] = [
    `${STATE_ICON[s.state]} *${s.title || "(untitled)"}*  \`${s.id}\``,
  ];
  const meta: string[] = [s.state];
  if (s.source) meta.push(s.source);
  if (s.mode) meta.push(s.mode);
  if (s.model) meta.push(s.model);
  if (s.branch) meta.push(`branch ${s.branch}`);
  if (s.parentSessionId) meta.push(`child of ${s.parentSessionId}`);
  meta.push(`createdBy=${JSON.stringify(normalizedCreator(s))}`);
  if (s.createdByLogin)
    meta.push(`createdByLogin=${JSON.stringify(s.createdByLogin)}`);
  if (s.createdAt) meta.push(`createdAt=${s.createdAt}`);
  meta.push(relTime(s.lastActivity));
  if (!s.controllable) meta.push("observe-only");
  bits.push(`   ${meta.join(" · ")}`);
  if (s.prUrl) bits.push(`   PR ${s.prState || ""} ${s.prUrl}`.trimEnd());
  if (s.queuedCount > 0) bits.push(`   ${s.queuedCount} message(s) queued`);
  if (s.state === "waiting_question" && s.pendingQuestion) {
    bits.push(
      `   ⚠️ waiting on: ${questionHeaders(s.pendingQuestion.questions)}`,
    );
  }
  return bits.join("\n");
}

function fmtTranscriptTail(entries: TranscriptEntry[]): string {
  if (!entries.length) return "_(no transcript yet)_";
  return entries
    .map((e) => {
      const who =
        e.type === "user"
          ? "user"
          : e.type === "assistant"
            ? "assistant"
            : e.type === "tool_use"
              ? `tool:${e.toolName || "?"}`
              : e.type;
      const body = (e.content || "").replace(/\s+/g, " ").slice(0, 280);
      // An errored tool call rendering identically to a successful one is
      // actively misleading in a status view.
      return `• ${who}${e.isError ? " ✗" : ""}: ${body}`;
    })
    .join("\n");
}

export function buildChildSessionPrompt(input: {
  prompt: string;
  parentSessionId?: string;
  reportBack?: boolean;
}): string {
  const parts = [
    input.prompt.trim(),
    `You are a worker session delegated by another ${personaName()} session. Keep the work narrow: execute the requested investigation/implementation, run relevant checks when practical, and do not broaden scope or make product/taste decisions unless explicitly asked.`,
  ];
  if (input.reportBack && input.parentSessionId) {
    // The facts (files changed, commands run, tool failures, PR, usage) are
    // appended to the report mechanically by handoff-evidence.ts, so the model
    // is asked for the part a server cannot compute — judgement, and the dead
    // ends a summary always drops first.
    parts.push(
      `When finished — as your LAST action, after any commit/PR — report back to the parent/orchestrator session \`${input.parentSessionId}\` with the opensession-sessions send_to_session tool. A factual evidence block (files changed, commands run, tool failures, PR, usage) is appended to your report automatically: do not re-list those. Write what the server cannot compute: whether the result meets the acceptance criteria and how confident you are, what you tried that did NOT work and why you abandoned it, assumptions you made, remaining uncertainty, and follow-ups needed.`,
    );
  }
  return parts.join("\n\n");
}

/**
 * The public `/new` link for a suggested task: what the tool result carries so
 * a Slack reader (or any client without the card) can still start it. Exported
 * for the MCP contract tests.
 */
export function suggestedTaskUrl(
  input: Record<string, unknown>,
): string | null {
  const task = suggestedTaskOf("opensession-sessions_suggest_task", input);
  if (!task) return null;
  const base =
    process.env.OPENSESSION_UI_BASE || configuredServer().publicBaseUrl;
  return `${base}${suggestedTaskLink(task)}`;
}

/** Hard ceiling on the appended evidence block — a handoff must inform the
 *  parent, not refill its context window. */
const EVIDENCE_MAX_CHARS = 4000;

/**
 * Marks the delivered report as agent-authored so the UI renders it as a
 * worker card rather than a message the human appears to have typed. Kept in
 * sync with WORKER_SENTINEL_RE in packages/core/protocol/src/notices.ts, which also
 * falls back to the "worker <id>" attribution so reports sent before this
 * sentinel shipped still render as cards.
 */
const WORKER_REPORT_SENTINEL = "<!--os:worker-report-->";

const SESSION_NOTICE_SENTINEL = "<!--os:session-notice-->";

/** Mark an agent-authored cross-session message for notice rendering. The
 * payload still drives the target's next turn, but it must never read as words
 * the session owner typed. */
export function sessionMessagePayload(message: string): string {
  return `${SESSION_NOTICE_SENTINEL}\n${message}`;
}

/**
 * A worker reporting to its parent gets the server's facts stapled to its
 * prose, and is attributed as a worker rather than as the human whose name it
 * inherited (a report arriving as "[Alex] …" reads to the parent model like
 * a human instruction, which it is not).
 *
 * The evidence is snapshotted HERE, at send time, not inside deliverToSession:
 * a queued message that gets requeued must redeliver what the worker actually
 * sent, not a diff recomputed minutes later.
 */
export async function workerReportPayload(
  targetId: string,
  message: string,
  ctx: Pick<SessionsToolContext, "createdBy" | "currentSessionId">,
  deps?: {
    parentOf?: (id: string) => string | undefined;
    evidence?: (id: string) => Promise<string | null>;
    stampReported?: (id: string) => void;
  },
): Promise<{ content: string; user: string }> {
  const me = ctx.currentSessionId;
  // Provenance is part of the transport contract: a message emitted by an
  // agent must never arrive looking like a human instruction merely because
  // the session inherited that human's display name.
  const fallback = {
    content: message,
    user: me && me !== targetId ? agentActor(me) : ctx.createdBy,
  };
  if (!me || me === targetId) return fallback;
  try {
    const parentOf =
      deps?.parentOf ??
      ((id: string) => {
        try {
          return getSessionControl().getSession(id)?.parentSessionId;
        } catch {
          return undefined;
        }
      });
    if (parentOf(me) !== targetId) return fallback;

    const evidence =
      deps?.evidence ??
      (async (id: string) => {
        const { collectHandoffEvidence, formatHandoffEvidence } =
          await import("../../server/handoff-evidence");
        const ev = await collectHandoffEvidence(id);
        return ev ? formatHandoffEvidence(ev) : null;
      });
    const stamp =
      deps?.stampReported ??
      ((id: string) => {
        void import("../../server/session-cache")
          .then(({ touchNativeSession }) =>
            touchNativeSession(id, {
              lastReportToParentAt: new Date().toISOString(),
            }),
          )
          .catch(() => {});
      });

    const block = await evidence(me);
    stamp(me);
    const body = block
      ? `${message}\n\n${block.slice(0, EVIDENCE_MAX_CHARS)}`
      : message;
    return {
      content: `${WORKER_REPORT_SENTINEL}\n${body}`,
      user: workerActor(me),
    };
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// spawn_task / task_status / cancel_task — the fire-and-forget child-task
// primitive (background-agents' spawn-task pattern). spawn_task rides the SAME
// SessionControl.createSession code path as create_session (never a parallel
// implementation); what it adds is the task contract: return {taskId, url}
// immediately, poll with task_status, stop with cancel_task — plus a spawn-
// depth loop guard and an automation refusal (defense-in-depth: opensession-
// sessions is never wired into automation runs in the first place; opensession.ts
// gates inProcessMcp on !isAutomationSession and admin-tools/handlers wire it
// only for interactive Slack runs).
// ---------------------------------------------------------------------------

/** A session at this spawn depth may not spawn further (root = 0, so one
 *  spawned child may spawn one grandchild; the grandchild is the floor). */
export const MAX_SPAWN_DEPTH = 2;

/** Injection seam so the depth guard / automation refusal / file stamping are
 *  unit-testable without a live server or real session files. */
export interface SpawnTaskDeps {
  control: SessionControl;
  /** Read a opensession session file by id; null when absent/unreadable. */
  readSessionFile: (
    id: string,
  ) =>
    | Partial<NativeSessionFile>
    | null
    | Promise<Partial<NativeSessionFile> | null>;
  /** Persist spawnDepth onto the child's session file (async, best-effort). */
  stampSpawnDepth: (id: string, depth: number) => void | Promise<void>;
}

async function defaultReadSessionFile(
  id: string,
): Promise<Partial<NativeSessionFile> | null> {
  return (
    (await readJsonOrUndefined<Partial<NativeSessionFile>>(
      `${OPENSESSION_SESSIONS_DIR}/${id}.json`,
    )) ?? null
  );
}

/**
 * Persist spawnDepth on the child's session. The session document is first
 * committed at the opening run's `init` event (opensession.ts persist(), which
 * builds it from scratch — anything written earlier would be clobbered), so
 * poll until its derived file exists and then MERGE the field through the
 * metadata facade, the only writer of session documents. The in-memory depth
 * map (below) covers the guard in the meantime.
 */
async function defaultStampSpawnDepth(
  id: string,
  depth: number,
): Promise<void> {
  const path = `${OPENSESSION_SESSIONS_DIR}/${id}.json`;
  for (let i = 0; i < 240; i++) {
    const text = await readTextIfExists(path).catch(() => undefined);
    if (text !== undefined) {
      try {
        const data = JSON.parse(text);
        if (data?.id) {
          if (data.spawnDepth !== depth) {
            // Lazy: session-cache pulls in the run stack, which this MCP
            // module must not load at import time.
            const { updateSessionFile } =
              await import("../../server/session-cache");
            await updateSessionFile(id, (current) => ({
              ...current,
              spawnDepth: depth,
            }));
          }
          return;
        }
      } catch {}
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.warn(
    `[spawn_task] could not stamp spawnDepth on ${id} — session file never appeared`,
  );
}

function defaultSpawnDeps(): SpawnTaskDeps {
  return {
    control: getSessionControl(),
    readSessionFile: defaultReadSessionFile,
    stampSpawnDepth: defaultStampSpawnDepth,
  };
}

/** Depths of children spawned by THIS process, so the guard holds in the
 *  window before the child's session file exists (parked on globalThis to
 *  survive `bun --hot` reloads, capped so it never grows unbounded). */
function spawnDepthMap(): Map<string, number> {
  const g = globalThis as { __bksSpawnDepths?: Map<string, number> };
  return (g.__bksSpawnDepths ??= new Map());
}

/** A session's spawn depth: session file first (authoritative + fresh), then
 *  the in-process map (pre-init window), then the control registry's summary. */
export async function resolveSpawnDepth(
  sessionId: string | undefined,
  deps: Pick<SpawnTaskDeps, "control" | "readSessionFile">,
): Promise<number> {
  if (!sessionId) return 0;
  const file = await deps.readSessionFile(sessionId);
  if (typeof file?.spawnDepth === "number") return file.spawnDepth;
  const mem = spawnDepthMap().get(sessionId);
  if (typeof mem === "number") return mem;
  try {
    const s = deps.control.getSession(sessionId);
    if (typeof s?.spawnDepth === "number") return s.spawnDepth;
  } catch {}
  return 0;
}

async function isAutomationOwned(
  sessionId: string,
  deps: Pick<SpawnTaskDeps, "control" | "readSessionFile">,
): Promise<boolean> {
  const file = await deps.readSessionFile(sessionId);
  if (file?.automation) return true;
  if (file?.createdBy?.endsWith(" (automation)")) return true;
  try {
    return Boolean(deps.control.getSession(sessionId)?.automation);
  } catch {
    return false;
  }
}

export interface SpawnTaskArgs {
  prompt: string;
  repo?: string;
  branch?: string;
  model?: string;
  mode?: "ask" | "code" | "scratch";
  /** Give the child its own worktree/branch instead of sharing the parent's. */
  isolatedWorktree?: boolean;
  /** true = config default provider; or an explicit configured provider id. */
  sandbox?: boolean | "daytona" | "box" | "tart" | "usecomputer" | "modal";
  sandboxGpu?: "T4" | "L4";
}

export type SpawnTaskResult =
  | {
      ok: true;
      taskId: string;
      url: string;
      createdBy: string;
      createdAt: string;
    }
  | { ok: false; error: string };

export async function spawnTaskImpl(
  args: SpawnTaskArgs,
  ctx: SessionsToolContext,
  deps: SpawnTaskDeps = defaultSpawnDeps(),
  requestId?: string,
): Promise<SpawnTaskResult> {
  if (!args.prompt?.trim())
    return { ok: false, error: "Need a prompt to spawn a task." };
  const mode = args.mode || "code";
  const caller = ctx.currentSessionId;
  // Defense-in-depth: opensession-sessions is withheld from automation runs at the
  // wiring layer already; refuse anyway if the calling session is
  // automation-owned (interactive resumes of automation sessions included).
  // Exception: a self-improving automation (automation.selfImprove, human-set)
  // gets a server instance built with `automationSelf` — spawning is the point
  // there, and the depth guard below still applies.
  if (
    caller &&
    !ctx.automationSelf &&
    !ctx.humanResume &&
    (await isAutomationOwned(caller, deps))
  ) {
    return {
      ok: false,
      error: "spawn_task is not available from automation sessions.",
    };
  }
  const myDepth = await resolveSpawnDepth(caller, deps);
  if (myDepth >= MAX_SPAWN_DEPTH) {
    return {
      ok: false,
      error:
        `spawn_task refused: this session is already ${myDepth} spawn hops from a human-created session ` +
        `(max ${MAX_SPAWN_DEPTH}). Do the work here, or report back to your parent instead of delegating further.`,
    };
  }
  // Code mode needs somewhere to work: an explicit branch, or a parent code
  // session whose worktree the child will share (createSession's same-
  // workspace = same-worktree rule; only when the repo matches). An ask or
  // scratch parent has nothing to share, so its code children get their own
  // generated branch and worktree instead of a refusal.
  let isolatedWorktree = args.isolatedWorktree;
  if (mode === "code" && !args.branch?.trim() && !isolatedWorktree) {
    let sharable = false;
    if (caller) {
      try {
        const parent = deps.control.getSession(caller);
        sharable = Boolean(
          parent &&
          parent.mode === "code" &&
          (await resolveSessionRepoContext(parent, args.repo, args.prompt))
            ?.dir,
        );
      } catch {}
    }
    if (!sharable) isolatedWorktree = true;
  }
  const prompt = buildChildSessionPrompt({
    prompt: args.prompt,
    parentSessionId: caller,
    reportBack: Boolean(caller),
  });
  const { id, createdBy, createdAt } = await deps.control.createSession({
    requestId,
    requestScope: caller || ctx.createdBy,
    createdByLogin: ctx.createdByLogin,
    prompt,
    repo: args.repo,
    mode,
    branch: args.branch,
    model: args.model,
    isolatedWorktree,
    parentSessionId: caller,
    invokingSessionId: ctx.currentSessionId || undefined,
    reportBack: Boolean(caller),
    user: await creationOwnerOf(ctx),
    sandbox: args.sandbox,
    ...(args.sandboxGpu ? { sandboxGpu: args.sandboxGpu } : {}),
  });
  const depth = myDepth + 1;
  const map = spawnDepthMap();
  map.set(id, depth);
  if (map.size > 500) map.delete(map.keys().next().value!);
  void Promise.resolve(deps.stampSpawnDepth(id, depth)).catch((e) =>
    console.warn(`[spawn_task] stamping spawnDepth on ${id} failed:`, e),
  );
  const base =
    process.env.OPENSESSION_UI_BASE || configuredServer().publicBaseUrl;
  return {
    ok: true,
    taskId: id,
    url: `${base}/session/${id}`,
    createdBy,
    createdAt,
  };
}

export interface RequestReviewArgs {
  /** What to look at especially, on top of the reviewer's usual bar. */
  focus?: string;
  /** Ref the change is measured from; defaults to origin/<default branch>. */
  base?: string;
  /** Which of this session's repos to review; defaults to the primary. */
  repo?: string;
}

/** What the shared reviewer brings to an on-request review. */
export interface ChangeReviewer {
  /** In a checkout other sessions share (a shared main clone), the files the
   *  requesting session wrote; undefined for a checkout of its own. */
  ownPaths?: string[];
  /** The owner-edited PR review prompt (or the shipped default). */
  prompt: string;
  /** The model the review runs on, already inverted from the author's. */
  model?: string;
  learnedRules: string;
  defaultBranch: string;
}

async function defaultChangeReviewer(
  session: SessionSummary,
  checkout: { repo: string; dir: string },
): Promise<ChangeReviewer> {
  const [
    { resolveReviewConfig },
    { learnedRulesSection },
    inversion,
    wt,
    { sessionTouchedPaths },
  ] = await Promise.all([
    import("../github/webhook"),
    import("../github/learned-rules"),
    import("../github/model-inversion"),
    import("../../server/worktree"),
    import("../../server/session-touched"),
  ]);
  const authorModel = session.model;
  const repo = wt.getRepo(checkout.repo);
  const { config } = await resolveReviewConfig();
  const family = inversion.familyOf(authorModel);
  const inverted = inversion.inverseReviewModel(
    family ? { family, source: "requesting session" } : null,
    config.model,
  );
  return {
    // Same scoping as the Changes tab: in a shared clone only this
    // session's own files are its change.
    ownPaths: (await wt.isSharedCheckoutDir(checkout.dir))
      ? await sessionTouchedPaths(session, checkout.dir)
      : undefined,
    prompt: config.prompt,
    model: inverted?.model ?? config.model,
    learnedRules: await learnedRulesSection(repo.ghRepo),
    defaultBranch: repo.defaultBranch,
  };
}

/**
 * Run the PR reviewer on this session's own change: a read-only child that
 * shares the session's checkout, reads the committed and uncommitted diff, and
 * reports a verdict and findings back here. One reviewer (prompt, learned rules, model
 * inversion) instead of a review brief written fresh in every session.
 */
export async function requestReviewImpl(
  args: RequestReviewArgs,
  ctx: SessionsToolContext,
  deps: SpawnTaskDeps = defaultSpawnDeps(),
  requestId?: string,
  loadReviewer: typeof defaultChangeReviewer = defaultChangeReviewer,
): Promise<SpawnTaskResult> {
  const caller = ctx.currentSessionId;
  const parent = caller ? deps.control.getSession(caller) : undefined;
  const checkout =
    parent?.mode === "code"
      ? await resolveSessionRepoContext(parent, args.repo).catch(() => null)
      : null;
  if (!parent || !checkout)
    return {
      ok: false,
      error:
        "request_review reviews this session's own change, so it needs a Code session with a checkout" +
        (args.repo ? ` in ${args.repo}.` : "."),
    };
  // The reviewer reads the checkout on this host. A Runner's or a volume
  // Sandbox's files live on that machine, and a missing directory would drop
  // the child onto the default-branch ask checkout: refuse rather than review
  // some other tree.
  const { hasRemoteWorkspace } =
    await import("../../server/sandbox/workspace-exec");
  if (hasRemoteWorkspace(parent) || !(await pathExists(checkout.dir)))
    return {
      ok: false,
      error:
        "request_review can't reach this session's checkout from here (it lives on a Runner or in a Sandbox, or is missing), so it would review another tree.",
    };
  const reviewer = await loadReviewer(parent, checkout);
  if (reviewer.ownPaths && !reviewer.ownPaths.length)
    return {
      ok: false,
      error:
        "This session shares its checkout with other sessions and has not changed any files there yet, so there is nothing of its own to review.",
    };
  const { buildChangeReviewPrompt } = await import("../github/prompts");
  const { familyOf } = await import("../github/model-inversion");
  const prompt = buildChangeReviewPrompt({
    base: reviewer.prompt,
    baseRef: args.base?.trim() || `origin/${reviewer.defaultBranch}`,
    focus: args.focus,
    checkoutDir: checkout.dir,
    paths: reviewer.ownPaths,
    authorFamily: familyOf(parent.model),
    learnedRules: reviewer.learnedRules,
  });
  return spawnTaskImpl(
    // Ask mode is the read-only tool policy, and an ask child of a code
    // session shares the parent's checkout (session-control-wiring.ts), so
    // the reviewer sees uncommitted work and cannot change it. No Sandbox:
    // the reviewer has to stand on the host that holds that checkout.
    {
      prompt,
      repo: checkout.repo,
      mode: "ask",
      model: reviewer.model,
      sandbox: false,
    },
    ctx,
    deps,
    requestId,
  );
}

/** Task-facing state view: running / waiting (blocked on a question) / done /
 *  error (last run died on a terminal failure). */
export function taskStateOf(
  s: SessionSummary,
): "running" | "waiting" | "done" | "error" {
  if (s.state === "running" || s.state === "queued") return "running";
  if (s.state === "waiting_question") return "waiting";
  return s.lastRunError ? "error" : "done";
}

export async function taskStatusImpl(
  args: { taskId: string; transcript_lines?: number },
  deps: SpawnTaskDeps = defaultSpawnDeps(),
): Promise<string> {
  const s = deps.control.getSession(args.taskId);
  if (!s) return `No task/session with id \`${args.taskId}\`.`;
  const state = taskStateOf(s);
  const parts = [
    `Task \`${s.id}\` — *${state}* (${s.state})`,
    formatSessionLine(s),
  ];
  if (state === "error" && s.lastRunError)
    parts.push(`*Error:* ${s.lastRunError.message}`);
  if (s.state === "waiting_question" && s.pendingQuestion) {
    parts.push(
      `*Waiting on:* ${questionHeaders(s.pendingQuestion.questions)} — answer with answer_session_question (questionId \`${s.pendingQuestion.questionId}\`).`,
    );
  }
  // The facts, computed rather than summarized: diff (labelled when the
  // worktree is shared with the parent), PR, tool-reported failures, commands,
  // usage. Same block the child's report-back carries, so a poll and a handoff
  // agree instead of telling two different stories.
  let evidenced = false;
  try {
    const { collectHandoffEvidence, formatHandoffEvidence } =
      await import("../../server/handoff-evidence");
    const ev = await collectHandoffEvidence(args.taskId);
    if (ev) {
      parts.push(
        formatHandoffEvidence(ev, { title: "*Evidence* (server-computed):" }),
      );
      evidenced = true;
    }
  } catch {}
  if (!evidenced && s.prUrl)
    parts.push(`*PR:* ${s.prState || ""} ${s.prUrl}`.trim());
  const tail = await deps.control.transcriptTail(
    args.taskId,
    args.transcript_lines ?? 12,
  );
  parts.push(`*Recent transcript:*\n${fmtTranscriptTail(tail)}`);
  return parts.join("\n");
}

/** Whether `taskId` is a child spawned by `caller` (its persisted
 *  parentSessionId), read from the live summary or the session file. */
async function spawnedByCaller(
  taskId: string,
  caller: string | undefined,
  deps: SpawnTaskDeps,
): Promise<boolean> {
  if (!caller) return false;
  const parent =
    (await deps.control.getSession(taskId))?.parentSessionId ??
    (await deps.readSessionFile(taskId))?.parentSessionId;
  return parent === caller;
}

export async function cancelTaskImpl(
  args: { taskId: string },
  ctx: Pick<SessionsToolContext, "isAdmin" | "currentSessionId">,
  deps: SpawnTaskDeps = defaultSpawnDeps(),
  requestId?: string,
): Promise<string> {
  // Without isAdmin (automationSelf, humanResume) this is not cancel_session
  // in disguise: only the caller's own spawned children may be cancelled,
  // however many other sessions list_sessions shows.
  if (
    !ctx.isAdmin &&
    !(await spawnedByCaller(args.taskId, ctx.currentSessionId, deps))
  )
    return `\`${args.taskId}\` was not spawned by this session; cancel_task only cancels tasks this session started with spawn_task.`;
  const ok = await deps.control.cancelSession(args.taskId, { requestId });
  return ok
    ? `Cancelled task \`${args.taskId}\`.`
    : `Nothing to cancel on \`${args.taskId}\` (idle, done, or an external run this server doesn't own).`;
}

export function createSessionsMcpServer(
  ctx: SessionsToolContext,
  deps: { branchNameFromPrompt?: (prompt: string) => Promise<string> } = {},
) {
  const tools: any[] = [
    // -----------------------------------------------------------------------
    // Observe (any whitelisted user)
    // -----------------------------------------------------------------------
    tool(
      "list_sessions",
      `List ${productName()} sessions with their live state and explicit creator metadata. Every row includes createdBy (null when the origin did not record one) and createdAt, so callers can answer who created sessions in a time window without guessing from titles or transcripts. Use createdBy for a case-insensitive display-name, verified-login, or configured-alias filter. Use filter 'waiting' to see only sessions blocked on a question (the ones that need a human), 'active' for running+waiting+queued, or 'all' (default, hides archived).`,
      {
        filter: z
          .enum(["all", "active", "waiting"])
          .optional()
          .describe(
            "'all' (default, excludes archived), 'active' (running/waiting/queued), or 'waiting' (blocked on a question).",
          ),
        createdBy: z
          .string()
          .optional()
          .describe(
            "Case-insensitive creator display name, verified GitHub login, or configured alias. Uses persisted session identity; never title/content inference.",
          ),
      },
      async (args: {
        filter?: "all" | "active" | "waiting";
        createdBy?: string;
      }) => {
        const filter = args.filter || "all";
        let sessions = getSessionControl().listSessions();
        if (filter === "waiting") {
          sessions = sessions.filter((s) => s.state === "waiting_question");
        } else if (filter === "active") {
          sessions = sessions.filter((s) =>
            ["running", "waiting_question", "queued"].includes(s.state),
          );
        } else {
          sessions = sessions.filter((s) => s.state !== "archived");
        }
        if (args.createdBy?.trim()) {
          sessions = sessions.filter((s) =>
            sessionMatchesCreatedBy(s, args.createdBy!),
          );
        }
        if (!sessions.length)
          return text(`No ${filter === "all" ? "" : filter + " "}sessions.`);
        const waiting = sessions.filter(
          (s) => s.state === "waiting_question",
        ).length;
        const header = `${sessions.length} session(s)${waiting ? ` — ⚠️ ${waiting} waiting on input` : ""}:`;
        return text(
          [header, "", ...sessions.map(formatSessionLine)].join("\n"),
        );
      },
    ),
    tool(
      "get_session",
      "Get detail on one session by id, including explicit createdBy and createdAt metadata (createdBy is null when the origin did not record identity), state, any pending question, queue depth, and transcript tail.",
      {
        id: z
          .string()
          .describe(
            "The session id, e.g. 'bks-…' or 'slack-…' from list_sessions.",
          ),
        transcript_lines: z
          .number()
          .optional()
          .describe(
            "How many trailing transcript entries to include (default 12).",
          ),
      },
      async (args: { id: string; transcript_lines?: number }) => {
        const ctrl = getSessionControl();
        const s = ctrl.getSession(args.id);
        if (!s) return text(`No session with id \`${args.id}\`.`);
        const parts = [formatSessionLine(s)];
        if (s.goal) parts.push(`\n*Pinned goal:* ${s.goal}`);
        if (s.pendingQuestion) {
          parts.push(
            `\n*Waiting for an answer* (questionId \`${s.pendingQuestion.questionId}\`):\n` +
              questionHeaders(s.pendingQuestion.questions) +
              `\nUse answer_session_question to respond.`,
          );
        }
        const tail = await ctrl.transcriptTail(
          args.id,
          args.transcript_lines ?? 12,
        );
        parts.push(`\n*Recent transcript:*\n${fmtTranscriptTail(tail)}`);
        return text(parts.join("\n"));
      },
    ),
    // Delegation the person keeps control of: the agent proposes, the card
    // offers "Start session", nothing runs until they press it. No
    // control surface, so it sits with the observe tools rather than behind
    // isAdmin, and a Slack reader gets the same link in the result text.
    tool(
      "suggest_task",
      `Propose a drive-by finding for a person to start in a new ${productName()} session, without starting it. Use it rarely: only for a self-contained piece of work unrelated to the current request that this session will not pick up, such as a bug spotted on the way in another area, a missing test elsewhere, or a docs gap you passed. Do not use it for the work you were asked to do, for follow-ups or next steps of that work, or for anything the person is likely to ask this session to do next; those belong in your reply as a plain suggestion so the person decides. Suggest each task at most once. The suggestion renders as a card in this session with a "Start session" button that creates a new session from your instructions; nothing runs until they press it. Write instructions a fresh session can act on with no access to this conversation: goal, relevant files, constraints, acceptance criteria, what to report. In your reply mention the suggestion in one line and do not repeat its instructions. Do not start the task yourself (spawn_task, create_session) unless asked.`,
      {
        title: z
          .string()
          .max(120)
          .describe(
            "Imperative one-line title, e.g. 'Avoid false failure after subagent yield handoff'.",
          ),
        description: z
          .string()
          .max(600)
          .describe(
            "One to three sentences: what is wrong or possible, and what done looks like.",
          ),
        instructions: z
          .string()
          .max(8000)
          .describe(
            "The complete prompt the new session starts on. Self-contained: file paths, constraints, acceptance criteria, what to report.",
          ),
        repo: z
          .string()
          .optional()
          .describe(
            "Registered repo id the task belongs to. Defaults to this session's repo.",
          ),
        mode: z
          .enum(["ask", "code"])
          .optional()
          .describe(
            "'code' (default) can edit files and open PRs; 'ask' is read-only investigation.",
          ),
        branch: z
          .string()
          .optional()
          .describe("Optional branch name for a code task."),
      },
      async (args: {
        title: string;
        description: string;
        instructions: string;
        repo?: string;
        mode?: "ask" | "code";
        branch?: string;
      }) => {
        const input: Record<string, unknown> = { ...args };
        if (!args.repo?.trim() && ctx.currentSessionId) {
          try {
            const repo = getSessionControl().getSession(
              ctx.currentSessionId,
            )?.repo;
            if (repo) input.repo = repo;
          } catch {}
        }
        const url = suggestedTaskUrl(input);
        if (!url)
          return text(
            "A suggested task needs a title and self-contained instructions.",
          );
        audit({
          msg: "task_suggested",
          session_id: ctx.currentSessionId,
          title: args.title.trim(),
          repo: input.repo,
          mode: args.mode || "code",
          user: ctx.createdBy,
        });
        return text(
          `Suggested task recorded: "${args.title.trim()}". It appears as a card in this session with a "Start session" button; nothing runs until a person presses it. Link: ${url}\nMention the suggestion in one line in your reply and do not repeat its instructions.`,
        );
      },
    ),
  ];

  // Background waits. Every shape that can start other sessions (the
  // trusted user, a person prompting an automation-owned session, a
  // self-improving automation) can also wait on them, and so can the turn
  // such a person's wait wakes (waitContinuation): the run instructions
  // and the sessions capability line tell any run carrying this server to use
  // wait_for, so withholding it left those runs told to call a tool they did
  // not have. A wait only reads state and wakes this same session. The timer
  // kind stays with the trusted user: elsewhere it would be a self-wake that
  // the opensession-schedule server (withheld from automation-owned
  // sessions) is deliberately not there to provide.
  if (
    ctx.isAdmin ||
    ctx.automationSelf ||
    ctx.humanResume ||
    ctx.waitContinuation
  ) {
    tools.push(
      tool(
        "wait_for",
        "End this turn cleanly and wake this same session later without sleeping in a tool call. Register the wait, then write the human a normal status/final message and STOP the turn. " +
          (ctx.isAdmin ? "A timer wakes after the requested delay. " : "") +
          "A pr_checks wait polls durably outside the model turn and starts a new turn as soon as a check fails or once the whole check set stays settled; it also wakes on PR close/merge or timeout. A check waiting on a person (an approval gate) never wakes it early, and a new pr_checks wait does not re-report checks an earlier wake already reported: it waits until they change (new head, new failure, rerun, approval). Use it for CI instead of polling gh pr checks, gh run watch, or a sleep loop. A workflow_run wait watches one GitHub Actions run that need not belong to a PR (a release started by a tag push, a deploy, a workflow_dispatch): pass run_id, or workflow plus ref (branch, tag, or commit sha) to find a run that may not exist yet, so it can be registered right after the push. It wakes when the run completes, as soon as one of its jobs fails, or on timeout, with the conclusion, run URL, and failed jobs and steps; webhooks wake it within seconds and a durable poll covers the rest. A session_turn wait wakes when ANOTHER session's turn ends (it goes idle, stops on a question for a human, fails, or is cancelled); the wake-up carries that session's final state and last assistant message, so use it after send_to_session instead of guessing a delay. An already idle target wakes you right away. One wait may be active per session, and a new one replaces it. Never call sleep after this tool succeeds.",
        {
          kind: z
            .enum(
              ctx.isAdmin
                ? ["timer", "pr_checks", "workflow_run", "session_turn"]
                : ["pr_checks", "workflow_run", "session_turn"],
            )
            .describe(
              (ctx.isAdmin ? "timer for a one-shot delay, " : "") +
                "pr_checks to wake when this branch's PR checks settle or one fails, workflow_run to wake when one GitHub Actions run (with or without a PR) completes or a job fails, or session_turn to wake when another session finishes its current turn.",
            ),
          run_id: z
            .number()
            .optional()
            .describe(
              "GitHub Actions run id for kind=workflow_run (the number in .../actions/runs/<id>). Alternative to workflow plus ref.",
            ),
          workflow: z
            .string()
            .optional()
            .describe(
              "Workflow file name (such as release.yml) or numeric id for kind=workflow_run without run_id. The newest run for ref started from shortly before registration on is watched.",
            ),
          ref: z
            .string()
            .optional()
            .describe(
              "Branch, tag, or full commit sha the run was started for, with workflow for kind=workflow_run. Defaults to this session's primary branch.",
            ),
          session_id: z
            .string()
            .optional()
            .describe(
              "The session to watch, required for kind=session_turn. Must be visible to this session (same rules as get_session).",
            ),
          seconds: z
            .number()
            .optional()
            .describe(
              "Timer delay in seconds, required for kind=timer. Minimum 10 seconds, maximum 24 hours.",
            ),
          repo: z
            .string()
            .optional()
            .describe(
              "Registered repo id (or GitHub owner/name) for kind=pr_checks and kind=workflow_run. Defaults to this session's primary repo.",
            ),
          branch: z
            .string()
            .optional()
            .describe(
              "PR branch for kind=pr_checks. Defaults to this session's primary branch.",
            ),
          timeout_seconds: z
            .number()
            .optional()
            .describe(
              "Maximum wait before waking anyway, for kind=pr_checks, kind=workflow_run, and kind=session_turn. Defaults to 2 hours, maximum 24 hours.",
            ),
          prompt: z
            .string()
            .optional()
            .describe(
              "Instructions for the new turn after wake-up. Keep them self-contained. A sensible continuation is supplied by default.",
            ),
        },
        async (
          args: {
            kind: "timer" | "pr_checks" | "workflow_run" | "session_turn";
            session_id?: string;
            run_id?: number;
            workflow?: string;
            ref?: string;
            seconds?: number;
            repo?: string;
            branch?: string;
            timeout_seconds?: number;
            prompt?: string;
          },
          extra: any,
        ) => {
          const sessionId = ctx.currentSessionId;
          if (!sessionId)
            return text(
              "This run has no Open Session id, so it cannot register a background wait.",
            );
          if (args.kind === "timer" && !ctx.isAdmin)
            return text(
              "A timer wait is not available in this session. Use kind pr_checks, workflow_run, or session_turn.",
            );
          const waitId = durableToolRequestId(ctx, "wait_for", extra, args);
          // In an automation-owned session a person's own turn (or the wake
          // of their earlier wait) registers this wait, so its wake keeps
          // their wait tools; see waitContinuationOwner.
          const wakeAs =
            ctx.humanResume || ctx.waitContinuation ? ctx.createdBy : undefined;
          const current = getSessionControl().getSession(sessionId);
          const result =
            args.kind === "timer"
              ? await registerTimerAgentWait({
                  sessionId,
                  user: ctx.createdBy,
                  wakeAs,
                  seconds: args.seconds ?? Number.NaN,
                  prompt: args.prompt,
                  waitId,
                })
              : args.kind === "workflow_run"
                ? await registerWorkflowRunAgentWait({
                    sessionId,
                    user: ctx.createdBy,
                    wakeAs,
                    repo: args.repo || current?.repo || "",
                    runId: args.run_id,
                    workflow: args.workflow,
                    ref:
                      args.run_id == null
                        ? args.ref || current?.branch || ""
                        : args.ref,
                    timeoutSeconds: args.timeout_seconds,
                    prompt: args.prompt,
                    waitId,
                  })
                : args.kind === "session_turn"
                  ? await registerSessionTurnAgentWait({
                      sessionId,
                      user: ctx.createdBy,
                      wakeAs,
                      targetSessionId: args.session_id || "",
                      timeoutSeconds: args.timeout_seconds,
                      prompt: args.prompt,
                      waitId,
                    })
                  : await registerPrChecksAgentWait({
                      sessionId,
                      user: ctx.createdBy,
                      wakeAs,
                      repo: args.repo || current?.repo || "",
                      branch: args.branch || current?.branch || "",
                      timeoutSeconds: args.timeout_seconds,
                      prompt: args.prompt,
                      waitId,
                    });
          if (!result.ok) return text(result.error);
          audit({
            msg: "agent_wait_registered",
            session_id: sessionId,
            wait_id: result.wait.id,
            wait_kind: result.wait.kind,
            replaced: result.replaced,
          });
          const when =
            result.wait.kind === "timer"
              ? new Date(result.wait.dueAt).toISOString()
              : result.wait.kind === "workflow_run"
                ? `when ${describeWorkflowRunTarget(result.wait)} completes or a job fails (timeout ${new Date(result.wait.deadlineAt).toISOString()})`
                : result.wait.kind === "session_turn"
                  ? result.wait.observedEndAt != null
                    ? `right away: session ${result.wait.targetSessionId} is not running`
                    : `when session ${result.wait.targetSessionId} finishes its turn (timeout ${new Date(result.wait.deadlineAt).toISOString()})`
                  : `when ${result.wait.repo}/${result.wait.branch} checks settle (timeout ${new Date(result.wait.deadlineAt).toISOString()})`;
          return text(
            `Background wait \`${result.wait.id}\` registered for ${when}. ` +
              `${result.replaced ? "It replaced the previous wait. " : ""}` +
              "Now write the human a concise status message and end this turn. If this turn only re-armed a wait after a wake that changed nothing, one short line is enough. Do not poll or sleep; this session will be triggered automatically.",
          );
        },
      ),
      tool(
        "wait_status",
        "Inspect the background wait registered by this session.",
        {},
        async () => {
          const sessionId = ctx.currentSessionId;
          if (!sessionId) return text("This run has no Open Session id.");
          const wait = await getAgentWait(sessionId);
          if (!wait)
            return text("No background wait is registered for this session.");
          if (wait.kind === "timer")
            return text(
              `Timer wait \`${wait.id}\` wakes at ${new Date(wait.dueAt).toISOString()}.`,
            );
          if (wait.kind === "workflow_run")
            return text(
              `Workflow run wait \`${wait.id}\` watches ${describeWorkflowRunTarget(wait)}` +
                (wait.runUrl ? ` (${wait.runUrl})` : "") +
                (wait.lastStatus ? `, last seen ${wait.lastStatus}` : "") +
                (wait.lastError ? `; last check: ${wait.lastError}` : "") +
                `; timeout ${new Date(wait.deadlineAt).toISOString()}.`,
            );
          if (wait.kind === "session_turn")
            return text(
              `Session turn wait \`${wait.id}\` watches session ${wait.targetSessionId}; timeout ${new Date(wait.deadlineAt).toISOString()}.`,
            );
          return text(
            `PR wait \`${wait.id}\` watches ${wait.repo}/${wait.branch}; timeout ${new Date(wait.deadlineAt).toISOString()}.`,
          );
        },
      ),
      tool(
        "cancel_wait",
        "Cancel this session's registered background wait. This does not stop a currently running turn.",
        {},
        async () => {
          const sessionId = ctx.currentSessionId;
          if (!sessionId) return text("This run has no Open Session id.");
          const cancelled = await cancelAgentWait(sessionId);
          if (cancelled)
            audit({ msg: "agent_wait_cancelled", session_id: sessionId });
          return text(
            cancelled
              ? "Background wait cancelled."
              : "No background wait was registered.",
          );
        },
      ),
    );
  }

  if (ctx.isAdmin) {
    tools.push(
      // ---------------------------------------------------------------------
      // Control (trusted user only)
      // ---------------------------------------------------------------------
      tool(
        "answer_session_question",
        "Answer a session that's paused on a question (state 'waiting_question'). Provide answers as a map from each question's header to the chosen option label (see get_session for the headers and options). This unblocks the run so it continues.",
        {
          id: z.string().describe("The waiting session's id."),
          answers: z
            .record(z.string(), z.string())
            .describe(
              'Map of question header → chosen option label, e.g. { "Auth method": "OAuth" }.',
            ),
        },
        async (
          args: { id: string; answers: Record<string, string> },
          extra: any,
        ) => {
          const ok = await getSessionControl().answerQuestion(
            args.id,
            args.answers,
            {
              requestId: durableToolRequestId(
                ctx,
                "answer_question",
                extra,
                args,
              ),
            },
          );
          return text(
            ok
              ? `Answered \`${args.id}\` — the run continues with your choice.`
              : `\`${args.id}\` isn't waiting on a question right now.`,
          );
        },
      ),
      tool(
        "send_to_session",
        "Send a message to another session. If it's mid-run it's folded into the current turn (picked up at the next stopping point); if it's idle it starts a new turn; external runs (CLI/tmux) get the message queued. Use this to redirect or follow up on a session without opening it. To wait for the reply, register wait_for kind=session_turn with that session's id and end your turn; do not schedule a timer and guess. Slash commands are handled by opensession itself instead of being delivered as prompt text: `/loop <interval> <prompt>` sets a recurring self-prompt on the TARGET session (fires only while it is idle; min 5m), `/loop status` / `/loop stop` inspect or clear it — works on your own session id too, so a monitor session can stop its own loop when the work is done.",
        {
          id: z.string().describe("The target session's id."),
          message: z.string().describe("The message to deliver."),
          delivery_id: z
            .string()
            .max(128)
            .optional()
            .describe(
              "Optional caller-generated correlation id. Omit to receive a generated delivery receipt.",
            ),
        },
        async (
          args: { id: string; message: string; delivery_id?: string },
          extra: any,
        ) => {
          if (!args.message?.trim())
            return text("Nothing to send (empty message).");
          // Reporting to my own parent gets a worker card with server-computed
          // evidence. Every other agent-authored delivery gets a session notice.
          // Both still drive the target's next turn; neither is human prose.
          const payload = await workerReportPayload(args.id, args.message, ctx);
          const content = isWorkerActor(payload.user)
            ? payload.content
            : sessionMessagePayload(payload.content);
          const deliveryId =
            args.delivery_id?.trim() ||
            durableToolRequestId(ctx, "send_to_session", extra, args);
          const res = await getSessionControl().deliverToSession(
            args.id,
            content,
            payload.user,
            { deliveryId },
          );
          audit({
            kind: "agent_message_delivery",
            delivery_id: res.deliveryId || deliveryId,
            source_session_id: ctx.currentSessionId,
            target_session_id: args.id,
            outcome: res.status,
            user: ctx.createdBy,
          });
          return text(
            `Delivery \`${res.deliveryId || deliveryId}\` status=${res.status}: ${res.message}`,
          );
        },
      ),
      tool(
        "send_file_to_session",
        "Copy one file from this session to another session and notify that agent. The source may be a relative path in this session's workspace (including a sandbox-only workspace) or in this session's Assets folder. The binary-safe copy lands in the recipient's Assets inbox, where its agent can read it with opensession-assets and humans can open/download it from the Assets tab. Paths are relative; host paths and traversal are refused; maximum size is 4 MiB.",
        {
          id: z.string().describe("The recipient session id."),
          path: z
            .string()
            .describe(
              "Relative source path in this session's workspace or Assets folder.",
            ),
          source: z
            .enum(["workspace", "assets"])
            .optional()
            .describe("Source area; defaults to workspace."),
          destination: z
            .string()
            .optional()
            .describe(
              "Optional relative path in the recipient's Assets folder. Defaults to inbox/<sender-session>/<filename>.",
            ),
          message: z
            .string()
            .optional()
            .describe(
              "Optional context for the recipient. The file location is appended automatically.",
            ),
        },
        async (
          args: {
            id: string;
            path: string;
            source?: "workspace" | "assets";
            destination?: string;
            message?: string;
          },
          extra: any,
        ) => {
          const fromId = ctx.currentSessionId;
          if (!fromId)
            return text(
              "File sending needs a current Open Session session id.",
            );
          const ctrl = getSessionControl();
          const from = ctrl.getSession(fromId);
          if (!from)
            return text(`The sending session \`${fromId}\` no longer exists.`);
          const to = ctrl.getSession(args.id);
          if (!to) return text(`No session with id \`${args.id}\`.`);
          try {
            const file = await transferSessionFile({
              fromSession: from,
              toSession: to,
              path: args.path,
              source: args.source,
              destination: args.destination,
              description: args.message,
            });
            const download =
              `/api/sessions/${encodeURIComponent(to.id)}/assets/raw/` +
              `${file.path.split("/").map(encodeURIComponent).join("/")}?download=1`;
            const notification = [
              args.message?.trim() || `Session ${fromId} sent you a file.`,
              `Received asset: \`${file.path}\` (${file.size} bytes). Read it with the opensession-assets tools or open ${download}.`,
            ].join("\n\n");
            const deliveryId = durableToolRequestId(
              ctx,
              "send_file_to_session",
              extra,
              args,
            );
            const delivered = await ctrl.deliverToSession(
              to.id,
              notification,
              workerActor(fromId),
              { deliveryId },
            );
            audit({
              msg: "session_file_sent",
              session_id: fromId,
              target_session_id: to.id,
              source: file.source,
              asset_path: file.path,
              bytes: file.size,
              user: ctx.createdBy,
              delivery: delivered.status,
              delivery_id: delivered.deliveryId || deliveryId,
            });
            return text(
              `Sent \`${file.path}\` (${file.size} bytes) to \`${to.id}\` as delivery \`${delivered.deliveryId || deliveryId}\`; ${delivered.message}`,
            );
          } catch (error) {
            return text(
              `Could not send the file: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        },
      ),
      tool(
        "cancel_session",
        "Cancel a session's in-flight run and drop any queued messages. Only works for runs this server owns (web UI / Slack / automation sessions) — external CLI/tmux sessions are observe-only.",
        { id: z.string().describe("The session id to cancel.") },
        async (args: { id: string }, extra: any) => {
          const ok = await getSessionControl().cancelSession(args.id, {
            requestId: durableToolRequestId(ctx, "cancel_session", extra, args),
          });
          if (ok) {
            audit({
              msg: "run_cancelled",
              session_id: args.id,
              source: "sessions_mcp",
              user: ctx.createdBy,
              cancelled_from: ctx.currentSessionId,
            });
          }
          return text(
            ok
              ? `Cancelled the run on \`${args.id}\`.`
              : `Nothing to cancel on \`${args.id}\` (idle, or an external run this server doesn't own).`,
          );
        },
      ),
      tool(
        "reparent_session",
        "Change a native Open Session session's parent/orchestrator link, or detach it by passing null. This changes child/report routing only: it does not move the session to another workspace or worktree, and it does not rewrite prompts already in the transcript. Cycles and unknown session ids are rejected. If the child needs new instructions, send them separately with send_to_session.",
        {
          id: z.string().trim().min(1).describe("The session to reparent."),
          parentSessionId: z
            .string()
            .trim()
            .min(1)
            .nullable()
            .describe(
              "The new parent session id, or null to remove the current parent link.",
            ),
        },
        async (args: { id: string; parentSessionId: string | null }) => {
          const result = await getSessionControl().reparentSession(
            args.id,
            args.parentSessionId ?? undefined,
          );
          if (!result.ok) return text(`Could not reparent: ${result.error}`);

          audit({
            msg: "session_reparented",
            session_id: args.id,
            previous_parent_session_id: result.previousParentSessionId,
            parent_session_id: result.parentSessionId,
            changed: result.changed,
            user: ctx.createdBy,
            source_session_id: ctx.currentSessionId,
          });
          if (!result.changed) {
            return text(
              result.parentSessionId
                ? `Session \`${args.id}\` is already a child of \`${result.parentSessionId}\`.`
                : `Session \`${args.id}\` is already detached.`,
            );
          }
          return text(
            result.parentSessionId
              ? `Reparented \`${args.id}\` to \`${result.parentSessionId}\`. Its workspace and worktree are unchanged.`
              : `Removed the parent link from \`${args.id}\`. Its workspace and worktree are unchanged.`,
          );
        },
      ),
      tool(
        "create_session",
        `Spin up a visible ${productName()} session and start it on a prompt. When a PERSON asks for a new session ("start a new session", "open a new session", "kick off a session for X", "spin one up on Y"), they mean a new TOP-LEVEL session: call this tool with standalone true. That creates a detached session with no parent link and no report-back that appears in their sidebar and outlives the current run; never an in-process subagent or task agent. Reply with the new session's URL. Only create a child session (standalone omitted) when YOU are delegating for yourself, such as fanning out focused sub-tasks whose results this session will consume, or when the person explicitly asks for a worker, child, or sub-session. A child defaults to this session as its parent, shares its workspace, and is instructed to report back here. mode 'ask' (default) runs read-only on the selected repo checkout; mode 'code' can edit files / open PRs (never merges). A child targeting one of the parent's repos shares that exact primary or attached worktree, so reviewers see current/uncommitted work; pass repo explicitly for attached-repo tasks. Pass isolatedWorktree true to instead give the child its own worktree and branch (child/report-back linkage is kept); use it when fanning work out across separate workspaces. \`branch\` is only used when there is nothing to share, a standalone session or a child targeting a repo the parent does not carry, and is generated from the prompt when omitted. Repo defaults to the parent session's repo (${defaultRepo().id} when standalone); pass another registered repo id to override. For sessions that only need filesystem/code access, pass mcpServers: [] to avoid unrelated MCP startup cost/failures.`,
        {
          prompt: z
            .string()
            .describe("The task/prompt to start the session on."),
          repo: z
            .string()
            .optional()
            .describe(
              `Registered repo id to run in. Defaults to ${defaultRepo().id}.`,
            ),
          mode: z
            .enum(["ask", "code"])
            .optional()
            .describe(
              "'ask' = read-only (default), 'code' = worktree with write access.",
            ),
          branch: z
            .string()
            .optional()
            .describe(
              "Optional fallback branch for code mode. When the worker can't share the parent workspace's worktree, an omitted branch is generated from the prompt. Ignored for ask.",
            ),
          model: z
            .string()
            .optional()
            .describe(
              "Optional model id or unambiguous visible slug (e.g. 'claude-opus-5' or 'glm-5.3').",
            ),
          mcpServers: z
            .array(z.string())
            .optional()
            .describe(
              "Optional MCP server allowlist for the opening run. Use [] for no MCP servers.",
            ),
          parentSessionId: z
            .string()
            .optional()
            .describe(
              "Session id the child should report back to. Defaults to the current session when available. Ignored when standalone is true.",
            ),
          reportBack: z
            .boolean()
            .optional()
            .describe(
              "Whether to append report-back instructions to the child's prompt. Defaults true when a parent session id is available. Ignored when standalone is true.",
            ),
          standalone: z
            .boolean()
            .optional()
            .describe(
              "Create a new top-level session with no parent link and no report-back instead of a child of the current session. This is the answer when the person asked for a new session. parentSessionId and reportBack are ignored when set.",
            ),
          isolatedWorktree: z
            .boolean()
            .optional()
            .describe(
              "Code mode: give the worker its own worktree and branch instead of sharing the parent workspace's worktree, while keeping child/report-back linkage. Use when fanning work out across separate workspaces so each child produces its own diff. Branch is generated from the prompt when omitted.",
            ),
          sandbox: z
            .union([
              z.boolean(),
              z.enum(["daytona", "box", "tart", "usecomputer", "modal"]),
            ])
            .optional()
            .describe(
              "Run the session in an isolated sandbox: true = the server's default provider, or an explicit provider id (must be configured server-side, else the create fails with a clear error). Omit for a host run.",
            ),
          sandboxGpu: z
            .enum(["T4", "L4"])
            .optional()
            .describe(
              'A GPU for the Sandbox: NVIDIA T4 (16 GB) or L4 (24 GB), with CUDA and Vulkan. Needs sandbox "modal". Use it for GPU work such as GPU render tests; it costs more than a plain Sandbox.',
            ),
          accountId: z
            .string()
            .optional()
            .describe(
              "Pin a Claude/Codex provider account id for the session's runs (soft pin; invalid/foreign ids fall back to the pool).",
            ),
          forkFrom: z
            .object({
              sourceId: z.string().describe("Session id to fork."),
              messageId: z
                .string()
                .optional()
                .describe("Fork from this past message instead of the tip."),
            })
            .optional()
            .describe(
              "Fork an existing session: the new session shares its worktree/branch/model, cloning the conversation when the engine supports it (Claude) and handing off the transcript otherwise. mode/branch/model/sandbox inputs are ignored.",
            ),
        },
        async (
          args: {
            prompt: string;
            repo?: string;
            mode?: "ask" | "code" | "scratch";
            branch?: string;
            model?: string;
            mcpServers?: string[];
            parentSessionId?: string;
            reportBack?: boolean;
            standalone?: boolean;
            isolatedWorktree?: boolean;
            sandbox?:
              | boolean
              | "daytona"
              | "box"
              | "tart"
              | "usecomputer"
              | "modal";
            sandboxGpu?: "T4" | "L4";
            accountId?: string;
            forkFrom?: { sourceId: string; messageId?: string };
          },
          extra: any,
        ) => {
          if (!args.prompt?.trim())
            return text("Need a prompt to start a session.");
          const parentSessionId = args.standalone
            ? undefined
            : args.parentSessionId || ctx.currentSessionId;
          // No parent means nothing to report back to: standalone ignores an
          // explicit reportBack the same way it ignores parentSessionId.
          const shouldReportBack =
            Boolean(parentSessionId) && (args.reportBack ?? true);
          const prompt = parentSessionId
            ? buildChildSessionPrompt({
                prompt: args.prompt,
                parentSessionId,
                reportBack: shouldReportBack,
              })
            : args.prompt;
          const branch = args.branch;
          const { id, createdBy, createdAt } =
            await getSessionControl().createSession({
              requestId: durableToolRequestId(
                ctx,
                "create_session",
                extra,
                args,
              ),
              requestScope: ctx.currentSessionId || ctx.createdBy,
              createdByLogin: ctx.createdByLogin,
              prompt,
              repo: args.repo,
              mode: args.mode,
              branch,
              model: args.model,
              mcpServers: args.mcpServers,
              isolatedWorktree: args.isolatedWorktree,
              parentSessionId,
              reportBack: shouldReportBack,
              user: await creationOwnerOf(ctx),
              sandbox: args.sandbox,
              ...(args.sandboxGpu ? { sandboxGpu: args.sandboxGpu } : {}),
              accountId: args.accountId,
              forkFrom: args.forkFrom,
              // A fixed-subscription caller's policy follows the work even
              // into a standalone session (fixed-subscription.ts).
              invokingSessionId: ctx.currentSessionId || undefined,
            });
          return text(
            [
              `Started session \`${id}\` (${args.mode === "code" ? (branch ? `code on ${branch}` : "code session") : "ask"}). Metadata: createdBy=${JSON.stringify(createdBy)} · createdAt=${createdAt}. It'll appear in list_sessions as it boots.`,
              parentSessionId && shouldReportBack
                ? `It is linked to \`${parentSessionId}\` and has instructions to report back there.`
                : parentSessionId
                  ? `It is linked to \`${parentSessionId}\` without report-back instructions.`
                  : "It is a top-level session with no parent link.",
            ]
              .filter(Boolean)
              .join(" "),
          );
        },
      ),
      tool(
        "migrate_session_engine",
        "Migrate an existing session onto the Pi engine by flipping its model to a pi/* id (e.g. pi/anthropic/claude-sonnet-5-5). Does NOT start a run: the session's NEXT prompt builds a transcript handoff from its claude/codex history and continues on a fresh Pi session — file, workspace, branch, title and UI history all stay. Automation-owned sessions may migrate to Pi but not to a non-Pi engine; sessions with an in-flight run are refused.",
        {
          sessionId: z
            .string()
            .describe("The opensession session id to migrate, e.g. 'bks-…'."),
          model: z
            .string()
            .describe(
              "Target pi model id: pi/<provider>/<model>, e.g. pi/anthropic/claude-sonnet-5-5.",
            ),
        },
        async (args: { sessionId: string; model: string }) => {
          // Belt-and-braces busy check through the live registry (the helper
          // re-checks via the run journal): a running/queued session's model
          // must not be flipped under its in-flight turn.
          try {
            const s = getSessionControl().getSession(args.sessionId);
            if (
              s &&
              (s.state === "running" || s.state === "waiting_question")
            ) {
              return text(
                `\`${args.sessionId}\` is ${s.state} — let the run finish (or cancel it) before migrating.`,
              );
            }
          } catch {}
          const res = await migrateSessionEngine(
            args.sessionId,
            args.model,
            ctx.createdBy,
          );
          if (!res.ok) return text(res.error);
          return text(
            `Migrated \`${res.sessionId}\` to ${res.to}` +
              (res.from ? ` (was ${res.from})` : "") +
              ". The next prompt hands its history to the Pi engine and continues there.",
          );
        },
      ),
    );
  }

  const taskStatusTool = tool(
    "task_status",
    "Status of a spawned task (or any session id): running / waiting (blocked on a question) / done / error, plus the recent transcript tail, a diff stat when it changed code, and its PR when one exists.",
    {
      taskId: z
        .string()
        .describe("The task/session id returned by spawn_task."),
      transcript_lines: z
        .number()
        .optional()
        .describe("Trailing transcript entries to include (default 12)."),
    },
    async (args: { taskId: string; transcript_lines?: number }) =>
      text(await taskStatusImpl(args)),
  );

  // Tasks — fire-and-forget child sessions (spawn / poll / cancel). Available
  // to the trusted user, and to self-improving automations (automationSelf):
  // there the spawn suite is the ONLY control surface — no answer/send/cancel/
  // create on arbitrary sessions — and children stay PR-gated + depth-guarded.
  if (ctx.isAdmin || ctx.automationSelf || ctx.humanResume) {
    tools.push(
      tool(
        "spawn_task",
        "Delegate a self-contained task to a child session and return IMMEDIATELY with {taskId, url} — the lightweight alternative to create_session + send_to_session choreography when you just want work done and a handle to poll. The child is created through the same code path as create_session (it shares this session's worktree in code mode when repos match, inherits your user, is linked as a child, and is told to report back here); poll it with task_status and stop it with cancel_task. Mode defaults to 'code' (pass a branch, or isolatedWorktree true for a generated one, unless the child can share this session's code worktree); use 'ask' for read-only investigation. Loop guard: spawned children may delegate one further level, then spawn_task refuses (depth ≥ 2). This tool ALWAYS creates a child of this session, so it is not the tool for a person's \"start a new session\" request; that means a top-level session, which is create_session with standalone true wherever create_session is offered." +
          (ctx.automationSelf
            ? " Children may edit code and open PRs but NEVER merge — a human reviews every PR."
            : ctx.humanResume && !ctx.isAdmin
              ? ` Exception: create_session is not offered in this session, so when ${ctx.createdBy}, the person prompting this session, asks for "a new session", this is the only way to start it. The child is created for them and appears in their sidebar; reply with its URL.`
              : ctx.humanResume
                ? ""
                : " Not available from automation sessions."),
        {
          prompt: z
            .string()
            .describe(
              "Self-contained task prompt: scope, relevant files, constraints, acceptance criteria, and what to report.",
            ),
          repo: z
            .string()
            .optional()
            .describe("Registered repo id. Defaults to this session's repo."),
          branch: z
            .string()
            .optional()
            .describe(
              "Branch for code mode when the child can't share this session's worktree (standalone or different repo).",
            ),
          isolatedWorktree: z
            .boolean()
            .optional()
            .describe(
              "Code mode: give the child its own worktree and branch instead of sharing this session's worktree, keeping child/report-back linkage. Branch is generated from the prompt when omitted.",
            ),
          model: z
            .string()
            .optional()
            .describe(
              "Optional model id or unambiguous visible slug (e.g. 'gpt-6.2-sol', 'claude-opus-5', or 'glm-5.3').",
            ),
          mode: z
            .enum(["ask", "code", "scratch"])
            .optional()
            .describe(
              "'code' (default) can edit files / open PRs; 'ask' is read-only.",
            ),
          sandbox: z
            .union([
              z.boolean(),
              z.enum(["daytona", "box", "tart", "usecomputer", "modal"]),
            ])
            .optional()
            .describe(
              "Run the child in an isolated sandbox: true = the server's default provider, or an explicit configured provider id.",
            ),
          sandboxGpu: z
            .enum(["T4", "L4"])
            .optional()
            .describe(
              'A GPU for the Sandbox: NVIDIA T4 (16 GB) or L4 (24 GB), with CUDA and Vulkan. Needs sandbox "modal". Use it for GPU work such as GPU render tests; it costs more than a plain Sandbox.',
            ),
        },
        async (args: SpawnTaskArgs, extra: any) => {
          const res = await spawnTaskImpl(
            args,
            ctx,
            undefined,
            durableToolRequestId(ctx, "spawn_task", extra, args),
          );
          if (!res.ok) return text(res.error);
          return text(
            `Spawned task \`${res.taskId}\` — ${res.url}\nMetadata: createdBy=${JSON.stringify(res.createdBy)} · createdAt=${res.createdAt}. It runs in the background. To wait for it, register wait_for kind=session_turn with session_id=${res.taskId} and end your turn; read its state with task_status(taskId)${ctx.isAdmin ? ", answer questions with answer_session_question," : ""} and stop it with cancel_task.`,
          );
        },
      ),
      tool(
        "request_review",
        "Have the team's code reviewer review this session's own change before it ships: the commits on this branch plus edits not committed yet. It is the same reviewer that reviews pull requests (its prompt, the calibration it learned in this repo, and a model from another family than this session's), run as a read-only child on this checkout that reports back here with a verdict and findings by severity. Code sessions only. Use it instead of writing your own review brief for spawn_task. Returns {taskId, url} at once; wait with wait_for kind=session_turn, then address the findings.",
        {
          focus: z
            .string()
            .optional()
            .describe(
              "What to look at especially, e.g. 'parity with the Node handler' or 'the migration's rollback'. Leave out for a general review.",
            ),
          base: z
            .string()
            .optional()
            .describe(
              "Ref the change is measured from. Defaults to origin/<default branch>; pass a commit to review only what came after it.",
            ),
          repo: z
            .string()
            .optional()
            .describe(
              "Which of this session's repos to review, for a multi-repo session. Defaults to the primary.",
            ),
        },
        async (args: RequestReviewArgs, extra: any) => {
          const res = await requestReviewImpl(
            args,
            ctx,
            undefined,
            durableToolRequestId(ctx, "request_review", extra, args),
          );
          if (!res.ok) return text(res.error);
          return text(
            `Review started \`${res.taskId}\`: ${res.url}\nTo wait for it, register wait_for kind=session_turn with session_id=${res.taskId} and end your turn. It reports a verdict and findings by severity.`,
          );
        },
      ),
      taskStatusTool,
      tool(
        "cancel_task",
        "Cancel a spawned task's in-flight run (drops queued messages too). Only runs this server owns" +
          (ctx.isAdmin
            ? "."
            : ", and only tasks this session started with spawn_task."),
        {
          taskId: z
            .string()
            .describe("The task/session id returned by spawn_task."),
        },
        async (args: { taskId: string }, extra: any) =>
          text(
            await cancelTaskImpl(
              args,
              ctx,
              undefined,
              durableToolRequestId(ctx, "cancel_task", extra, args),
            ),
          ),
      ),
      // Reviewers and workspace collaborators: they notify other people.
      ...collaborationTools({
        createdBy: ctx.createdBy,
        currentSessionId: ctx.currentSessionId,
      }),
    );
  }

  // Archive and unarchive sessions or whole workspaces: trusted user only.
  if (ctx.isAdmin)
    tools.push(
      ...archiveTools({
        createdBy: ctx.createdBy,
        currentSessionId: ctx.currentSessionId,
      }),
    );

  // The wake of a person's wait (waitContinuation) checks on the children
  // that person's turn spawned, but spawns and cancels nothing itself.
  if (
    ctx.waitContinuation &&
    !(ctx.isAdmin || ctx.automationSelf || ctx.humanResume)
  )
    tools.push(taskStatusTool);

  // The tool names ride along so the run prompt's guidance names only tools
  // this shape really has (sessionsGuidance in mcp-capabilities.ts).
  return Object.assign(
    createSdkMcpServer({
      name: "opensession-sessions",
      version: "1.0.0",
      tools,
    }),
    { toolNames: tools.map((t) => t.name as string) },
  );
}
