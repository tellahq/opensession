import { noteSessionHumanActivity } from "../sandbox/idle";
import { appFromUserAgent, auditPromptSent } from "../usage-events";
import { handleAgentMessageSummaryRoutes } from "./agent-message-summary";
/**
 * Session listing, transcripts, transcript search/images, archive/title/status/review overrides, delete.
 *
 * Extracted verbatim from the opensession.ts fetch chain. Every handler
 * returns a Response for a matched route or undefined to fall through to the
 * next handler (see routes/index.ts for the dispatch order).
 */

import { executeSessionProjection } from "../session-projection-executor";
import { transcriptSearchWorkerArgv } from "../../runner-host/exe";
import { requestUser, type RouteContext } from "./context";
import { cancelAgentRunAndWait, isAgentSessionBusy } from "../agent-runner";
import { archiveOlderThan, isArchivedId } from "../archive";
import { deleteCanvas } from "../canvas";
import { latestShipped } from "../direct-ship";
import {
  pendingAskAwaitingAnswerSync,
  pendingAskIdsAwaitingAnswer,
  skipPendingAskForMessage,
} from "../asks";
import { asksChangedAt } from "../session-kernel/ask-map";
import { prepareEntriesForWire, transcriptMatchSnippet } from "../jsonl-parser";
import { classifyEntry } from "@tellahq/opensession-protocol/notices";
import {
  pastedTextsFromWire,
  withPastedTexts,
} from "@tellahq/opensession-protocol/pasted-text";
import {
  inWorkspaceGroup,
  type WorkspaceGroup,
} from "@tellahq/opensession-protocol/workspace-group";
import { deleteSessionTranscript, transcript } from "../actor-transcript";

import {
  clientVisibleQueuedCount,
  clientVisibleQueuedCounts,
} from "../queue-state";

import { footerPrsFor, getPrsByRepo, prsBySessionRef } from "../pr-cache";
import { getReviewRequest } from "../review-requests";
import { acceptSessionReview, setSessionReviewer } from "../session-review";
import { getSessionControl, type SandboxRequest } from "../session-control";
import {
  sessionQueueOwnerActive,
  watchExternalRunAndDrain,
} from "../run-session";
import {
  enrichSessionRuntime,
  findSessionAsync,
  getCachedSessionsAsync,
  getSessionListSnapshotAsync,
  invalidateSessionsCache,
  publishSessionChange,
  maybePersistEffort,
  maybePersistSpeed,
  requestedSpeed,
  runErrors,
  sessionRuntimeSnapshot,
  type SessionRuntimeSnapshot,
} from "../session-cache";
import {
  asDataUrlList,
  countImageRefs,
  InvalidUploadError,
  parseImageDataUrls,
} from "../uploads";
import { MAX_PROMPT_IMAGES } from "@tellahq/opensession-protocol/session";
import { SessionKernelActorError } from "../session-kernel/actor-client";
import { notifyMentions } from "../mentions";
import { unarchiveForHumanTurn } from "../session-unarchive";
import { setSessionArchivedState } from "../session-archive-action";
import {
  sessionChangesSince,
  sessionGatewayCommand,
  sessionKernel,
  sessionQuarantines,
  sessionRunStateProjection,
  sessionTombstoneState,
  sessionProjectionOr,
  tombstoneSessionKernel,
} from "../session-kernel";
import { withSessionMutationLock } from "../session-mutation-lock";
import { sessionIdForRequest } from "../session-request-id";
import { suggestBranchName } from "../suggest-branch";
import { removeFromSearchIndex } from "../session-index";
import { callSearchIndex } from "../session-search-client";
import { destroySessionSandbox } from "../session-sandbox";
import { deleteSessionCheckpoint } from "../sandbox/checkpoint";
import { withSessionLifecycleLane } from "../sandbox/lifecycle-lane";
import { stopAllPortalServices } from "../portal-supervisor";
import { dropRunnerPortalRoutes } from "../runner-portals";
import { cleanupRunnerWorkspace } from "../runner-ws";
import {
  deleteSession,
  mergedSessionTranscriptAsync,
  removeTombstonedSessionArtifacts,
} from "../sessions";
import { publicSessionSafety } from "../session-safety";
import { orphanedRunProof, orphanedRunRepairable } from "../orphaned-run-proof";
import type { DurableSessionQuarantine } from "../session-kernel/store";
import {
  getStatusOverride,
  isManualStatus,
  setStatusOverride,
} from "../status-overrides";
import { getSubagentTranscript, listSubagents } from "../subagents";
import { getTitleOverride, setTitleOverride } from "../title-overrides";
import { getGeneratedTitle } from "../generated-titles";
import {
  buildWorkspaceOverview,
  resolveTranscriptImage,
} from "../workspace-overview";
import {
  type Workspace,
  deleteWorkspace,
  getWorkspace,
  peekWorkspace,
  workspaceNameSnapshot,
} from "../workspaces";
import { NO_REPO, removeWorktree, repoForPath } from "../worktree";
import { preparingWorkspaces } from "../ws-hub";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { statePath } from "../paths";
import { writeFileAtomicAsync } from "../shared/atomic-write";
import { githubMutationCredential } from "./github-credential";
import { defaultRepo } from "../config";
import type { UnifiedSession } from "../types";
import {
  enrichSessionPrRefs,
  projectWorkspacePrRefs,
  shareWorkspacePrRefs,
} from "../session-pr-target";
import {
  indexedSessions,
  indexedSidebarSessions,
  indexedWorkspaceMemberSessions,
  indexedWorkspaceSessions,
} from "../session-list-store";
import {
  buildForSessionListRevision,
  sessionListResponseRevision,
  type SessionListBuildSlot,
} from "../session-list-response-revision";
import {
  loadSidebarSessionScopeContext,
  parseSidebarSessionScope,
  scopeSessionsForSidebar,
  sidebarClaimedSessionIds,
  sessionIsRecentTeamActivity,
  sidebarSessionScopeKey,
  type SidebarSessionScope,
} from "../sidebar-session-scope";

const SESSIONS_RESPONSE_TTL_MS = 5_000;
interface SessionsResponseSnapshot {
  text: string;
  hash: string;
  expiresAt: number;
  /** Session list revision its build started at; absent for the disk copy. */
  revision?: number;
  gzip?: Promise<Blob>;
}

/** Unexpired, and no session mutation landed after its build started. */
function snapshotFresh(snapshot: SessionsResponseSnapshot): boolean {
  return (
    snapshot.expiresAt > Date.now() &&
    (snapshot.revision === undefined ||
      snapshot.revision === sessionListResponseRevision())
  );
}

/** Rows enriched or serialized between yields to the event loop. */
const LIST_BUILD_CHUNK = 500;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * `rows.map(fn)` that yields every LIST_BUILD_CHUNK rows. Enriching the whole
 * live list in one pass held the gateway thread for hundreds of milliseconds.
 */
async function mapYielding<T, U>(
  rows: readonly T[],
  fn: (row: T) => U,
): Promise<U[]> {
  const out: U[] = [];
  for (let start = 0; start < rows.length; start += LIST_BUILD_CHUNK) {
    if (start > 0) await yieldToEventLoop();
    const end = Math.min(rows.length, start + LIST_BUILD_CHUNK);
    for (let index = start; index < end; index++) out.push(fn(rows[index]!));
  }
  return out;
}

/**
 * The same text as `JSON.stringify(rows)`, serialized a chunk at a time with
 * yields in between. One stringify of the ~60 MB unscoped live list blocked
 * the gateway for ~350 ms. Exported for tests.
 */
export async function stringifyRowsYielding(
  rows: readonly unknown[],
): Promise<string> {
  const parts: string[] = [];
  for (let start = 0; start < rows.length; start += LIST_BUILD_CHUNK) {
    if (start > 0) await yieldToEventLoop();
    // An array of one chunk minus its brackets is that chunk's elements,
    // comma-separated exactly as they are inside the whole array.
    parts.push(
      JSON.stringify(rows.slice(start, start + LIST_BUILD_CHUNK)).slice(1, -1),
    );
  }
  return `[${parts.join(",")}]`;
}

/**
 * Minimum gap between background rebuilds of the unscoped live list. The web
 * sidebar reads its own scoped projection; this list serves the Chrome side
 * panel (polled every few seconds), the command menu and older native
 * clients, all of which tolerate a slightly old copy. Each rebuild enriches
 * and serializes every live session (~37k rows, ~60 MB on 2026-11-05).
 */
const LIVE_LIST_REFRESH_MIN_MS = 15_000;
let liveListRefreshStartedAt = 0;
let liveListRefreshTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * Which slice of the session list a request asked for.
 *
 * Archived sessions are ~46% of this instance's payload (2,772 of 6,223 rows,
 * 3.9 MB of 8.5 MB raw), and a client that never opens one shouldn't carry
 * them through every poll. Each variant caches its own body, hash and ETag, so
 * the archived slice settles into a near-permanent 304 while the live slice
 * keeps churning on `isRunning` / `lastActivity`.
 */
export type SessionsVariant = "include" | "exclude" | "only" | "only-slim";
type SessionListSignals = {
  /** When this session's work last landed on the default branch directly. */
  shippedAt?: string;
  waitingForInput?: boolean;
  queuedCount?: number;
  workspacePreparing?: boolean;
  /** See sessionRan — the list's stand-in for the engine session ids. */
  ran?: boolean;
  rev?: number;
};

/**
 * A session as list clients consume it: everything a session has, minus the
 * two required fields the list no longer carries.
 *
 * The pair is stated as a type so a consumer that reaches for an engine id or
 * a transcript path off a list row fails to compile rather than reading
 * undefined. GET /api/sessions/:id still answers with the whole session.
 */
export type SessionListRow = Omit<
  UnifiedSession,
  "claudeSessionId" | "transcriptPath"
> &
  SessionListSignals;

/**
 * This session has an engine conversation behind it — it ran at least one turn.
 *
 * Every list surface that reads an engine session id reads it only for this:
 * an untouched "New session" shell should not displace the conversation that
 * started a workspace (web `sessionNeverRan`, Swift `Session.neverRan`), and
 * closing one deletes rather than archives it. The ids themselves are 9% of
 * the list payload and are 26-char strings nobody compares, so the list
 * carries the answer and the detail route carries the ids.
 */
export function sessionRan(
  s: Pick<UnifiedSession, "claudeSessionId" | "codexThreadId" | "piSessionId">,
): boolean {
  return !!(s.claudeSessionId || s.codexThreadId || s.piSessionId);
}

/** Translate the web create sentinel into the control path's explicit flag. */
export function nativeCreateRepoOptions(mode: string, repo: unknown) {
  if (mode === "ask" && repo === NO_REPO) return { repoLess: true as const };
  return typeof repo === "string" && repo ? { repo } : {};
}

/** Read the requested slice off the query. Anything unrecognised means the
 *  whole list, so a typo degrades to today's behaviour rather than to an
 *  empty screen. */
export function sessionsVariant(params: URLSearchParams): SessionsVariant {
  const archived = params.get("archived");
  if (archived === "exclude") return "exclude";
  if (archived !== "only") return "include";
  return params.get("slim") === "1" ? "only-slim" : "only";
}

/**
 * The workspace an archived slice is scoped to, or null for the whole index.
 *
 * Only an archived slice takes a scope: the live list is what the sidebar and
 * the strip poll whole, and narrowing it would be a different feature. An
 * unknown workspace id still scopes (by id alone, matching nothing), so a
 * stale link degrades to an empty history rather than to the whole instance's.
 */
export function archivedScope(
  params: URLSearchParams,
  variant: SessionsVariant,
): WorkspaceGroup | null {
  if (variant !== "only" && variant !== "only-slim") return null;
  const workspaceId = params.get("workspace");
  if (!workspaceId) return null;
  return { workspaceId, worktreeDir: peekWorkspace(workspaceId)?.worktreeDir };
}

// Parked on globalThis so invalidateSessionsCache() can clear it without this
// module and session-cache importing each other (the same cycle-breaker
// session-cache uses to reach promptQueues). Without that, archiving a session
// stayed visible for up to SESSIONS_RESPONSE_TTL_MS after the underlying cache
// had already been invalidated — the response snapshot outlived its source.
const sessionsResponseSnapshots: Map<string, SessionsResponseSnapshot> = ((
  globalThis as any
).__osSessionsResponseSnapshots ??= new Map());
const sessionsResponseRefreshes: Map<
  string,
  SessionListBuildSlot<SessionsResponseSnapshot>
> = ((globalThis as any).__osSessionsResponseBuilds ??= new Map());

// The live list is expensive to rebuild from thousands of source files after a
// process restart. Keep its last complete response as the one cold-start
// fallback, then refresh in the background. The version in the filename is the
// schema boundary: bump it whenever sessionListRow stops being backward
// compatible with the current web client.
const LIVE_LIST_DISK_VERSION = 3;
const LIVE_LIST_DISK_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const LIVE_LIST_DISK_SERVE_MS = 2 * 60_000;
const LIVE_LIST_DISK_PATH = statePath(
  `.opensession-session-list-v${LIVE_LIST_DISK_VERSION}.json`,
);
const LIVE_LIST_DISK_GZIP_PATH = `${LIVE_LIST_DISK_PATH}.gz`;
let diskLiveListRead: Promise<SessionsResponseSnapshot | null> | null = null;
let diskLiveListSettled = false;

/** One-shot: the first caller reads the persisted list; callers that arrive
 * while that read is in flight share its result; later callers get null. */
function readDiskLiveList(): Promise<SessionsResponseSnapshot | null> {
  if (diskLiveListSettled) return Promise.resolve(null);
  diskLiveListRead ??= readDiskLiveListOnce().finally(() => {
    diskLiveListSettled = true;
  });
  return diskLiveListRead;
}

async function mtimeMsOrNull(path: string): Promise<number | null> {
  try {
    return (await stat(path)).mtimeMs;
  } catch {
    return null;
  }
}

async function readDiskLiveListOnce(): Promise<SessionsResponseSnapshot | null> {
  try {
    const sourceMtime = await mtimeMsOrNull(LIVE_LIST_DISK_PATH);
    if (sourceMtime === null) return null;
    if (Date.now() - sourceMtime > LIVE_LIST_DISK_MAX_AGE_MS) return null;
    let text = await readFile(LIVE_LIST_DISK_PATH, "utf8");
    if (!text.startsWith("[")) return null;
    // The snapshot can predate an archive whose refresh never ran — e.g. the
    // archive landed in the previous process's shutdown window, or between
    // its last persist and SIGKILL. Installing it as-is would put
    // just-archived sessions back in the live sidebar until the cold scan
    // finishes (up to LIVE_LIST_DISK_SERVE_MS plus refresh delay), which
    // reads to the person as "I archived this and it came back". The
    // registry is the durable truth, so drop archived rows before serving.
    let rewrote = false;
    try {
      const rows = JSON.parse(text) as Array<{ id?: string }>;
      const live = rows.filter((row) => !row.id || !isArchivedId(row.id));
      if (live.length !== rows.length) {
        text = JSON.stringify(live);
        rewrote = true;
      }
    } catch {}
    const gzipMtime = rewrote
      ? null
      : await mtimeMsOrNull(LIVE_LIST_DISK_GZIP_PATH);
    const haveMatchingGzip = gzipMtime !== null && gzipMtime >= sourceMtime;
    return {
      text,
      hash: Bun.hash(text).toString(16),
      expiresAt: Date.now() + LIVE_LIST_DISK_SERVE_MS,
      ...(haveMatchingGzip
        ? { gzip: Promise.resolve(Bun.file(LIVE_LIST_DISK_GZIP_PATH)) }
        : {}),
    };
  } catch {
    return null;
  }
}

let diskLiveListPersist: Promise<void> = Promise.resolve();

async function persistDiskLiveList(text: string): Promise<void> {
  try {
    await writeFileAtomicAsync(LIVE_LIST_DISK_PATH, text, 0o600);
    // CompressionStream competes with the cold scan on the server thread. Do
    // this once when the fresh snapshot lands, not on the next process's first
    // response, so a warm boot can send ready bytes straight from disk.
    const tmp = `${LIVE_LIST_DISK_GZIP_PATH}.tmp.${process.pid}`;
    try {
      await writeFile(tmp, Bun.gzipSync(Buffer.from(text)), { mode: 0o600 });
      await rename(tmp, LIVE_LIST_DISK_GZIP_PATH);
    } catch (error) {
      await rm(tmp).catch(() => {});
      await rm(LIVE_LIST_DISK_GZIP_PATH).catch(() => {});
      throw error;
    }
  } catch (error) {
    console.warn(
      "[sessions] failed to persist the live-list startup cache:",
      error,
    );
  }
}

async function sessionsListResponse(
  req: Request,
  snapshot: SessionsResponseSnapshot,
): Promise<Response> {
  const gzip = (req.headers.get("Accept-Encoding") || "").includes("gzip");
  const etag = `"${snapshot.hash}${gzip ? "-gzip" : ""}"`;
  const headers = new Headers({
    "Cache-Control": "private, no-cache",
    "Content-Type": "application/json; charset=utf-8",
    ETag: etag,
    Vary: "Accept-Encoding",
  });
  if (gzip) headers.set("Content-Encoding", "gzip");
  if (req.headers.get("If-None-Match") === etag)
    return new Response(null, { status: 304, headers });
  if (!gzip) return new Response(snapshot.text, { headers });
  if (!snapshot.gzip)
    snapshot.gzip = new Response(
      new Blob([snapshot.text])
        .stream()
        .pipeThrough(new CompressionStream("gzip")),
    ).blob();
  return new Response(await snapshot.gzip, { headers });
}

/**
 * Overlay the live, in-process signals that aren't on the cached session
 * objects: whether a run is blocked on a human question (pendingAsks) and how
 * many prompts are queued behind it. Drives the sidebar/tab "needs input"
 * highlight without a second round-trip.
 *
 * Shared by the list and by the single-session route, so a session hydrated on
 * open carries exactly what the list would have handed the client.
 */
type SessionListRuntimeSignals = {
  waitingForInput: Set<string>;
  queuedCounts: Map<string, number>;
  quarantines: Map<string, DurableSessionQuarantine>;
  runtime: SessionRuntimeSnapshot;
};

const RUNTIME_SIGNALS_TTL_MS = 250;
let runtimeSignalsCache:
  | { value: SessionListRuntimeSignals; readAt: number }
  | undefined;
let runtimeSignalsRefresh:
  | { value: Promise<SessionListRuntimeSignals>; readAt: number }
  | undefined;

/** Signals read no earlier than `since` (`performance.now()`): by default a
 * moment ago will do, but a row pushed for a change must not miss it. None
 * predate the last question, so a client that lists right after one was asked
 * hears of it: its push may have gone out before that client was listening. */
async function sessionListRuntimeSignals(
  since?: number,
): Promise<SessionListRuntimeSignals> {
  const oldest = Math.max(since ?? Number.NEGATIVE_INFINITY, asksChangedAt());
  if (
    runtimeSignalsCache &&
    runtimeSignalsCache.readAt >=
      Math.max(oldest, since ?? performance.now() - RUNTIME_SIGNALS_TTL_MS)
  )
    return runtimeSignalsCache.value;
  if (runtimeSignalsRefresh && runtimeSignalsRefresh.readAt >= oldest)
    return runtimeSignalsRefresh.value;
  const readAt = performance.now();
  const reading = (async () => {
    const [waitingForInput, queuedCounts, quarantines] = await Promise.all([
      pendingAskIdsAwaitingAnswer(),
      clientVisibleQueuedCounts(),
      sessionQuarantines(),
    ]);
    const quarantineBySession = new Map(
      quarantines.map((entry) => [entry.sessionId, entry]),
    );
    // Every visible queued prompt has a process owner. Boot restoration and
    // enqueue normally arm it; list reconciliation closes the last crash window.
    for (const [sessionId, count] of queuedCounts) {
      if (count > 0 && !quarantineBySession.has(sessionId))
        watchExternalRunAndDrain(sessionId);
    }
    const value = {
      waitingForInput,
      queuedCounts,
      quarantines: quarantineBySession,
      runtime: sessionRuntimeSnapshot(),
    };
    // A slower, older read must not replace a newer one.
    if (!runtimeSignalsCache || runtimeSignalsCache.readAt < readAt)
      runtimeSignalsCache = { value, readAt };
    return value;
  })().finally(() => {
    if (runtimeSignalsRefresh?.readAt === readAt)
      runtimeSignalsRefresh = undefined;
  });
  runtimeSignalsRefresh = { value: reading, readAt };
  return reading;
}

type SessionEnrichmentContext = {
  defaultRepoId: string;
  prsByRepo: ReturnType<typeof getPrsByRepo>;
  prsBySession: ReturnType<typeof prsBySessionRef>;
  workspaceNames: ReadonlyMap<string, string>;
};

// The footer index walks every cached PR. Row publishes, detail reads and
// list builds each ask for it, often many times a second. The PR cache is
// updated in place as well as replaced, so key on its identity and bound
// staleness with a short TTL rather than trusting identity alone.
const PRS_BY_SESSION_TTL_MS = 1_000;
let prsBySessionMemo:
  | {
      source: ReturnType<typeof getPrsByRepo>;
      value: ReturnType<typeof prsBySessionRef>;
      expiresAt: number;
    }
  | undefined;

function sessionEnrichmentContext(): SessionEnrichmentContext {
  const prsByRepo = getPrsByRepo();
  const now = Date.now();
  if (
    prsBySessionMemo?.source !== prsByRepo ||
    prsBySessionMemo.expiresAt <= now
  )
    prsBySessionMemo = {
      source: prsByRepo,
      value: prsBySessionRef(prsByRepo),
      expiresAt: now + PRS_BY_SESSION_TTL_MS,
    };
  return {
    defaultRepoId: defaultRepo().id,
    prsByRepo,
    prsBySession: prsBySessionMemo.value,
    workspaceNames: workspaceNameSnapshot(),
  };
}

/**
 * Where a row's registry overlays (generated title, rename, manual lane,
 * review request) come from. Rows out of the list index and the assembled
 * list already carry them, resolved with alias fallback when the row was
 * projected (sessions.ts applySessionOverlays), and every registry writer
 * republishes the rows it touched. Re-reading the registries per row would
 * only put synchronous file stats back on the list path, so list readers
 * take the stored values; the detail route still re-reads them for the one
 * session it serves.
 */
type OverlaySource = "row" | "registries";

function registryOverlays(s: UnifiedSession): Partial<UnifiedSession> {
  const generatedTitle =
    getGeneratedTitle(s.id) ??
    s.aliasIds?.map((id) => getGeneratedTitle(id)).find(Boolean);
  const titleOverride =
    getTitleOverride(s.id) ??
    s.aliasIds?.map((id) => getTitleOverride(id)).find(Boolean);
  const manualStatus =
    getStatusOverride(s.id) ??
    s.aliasIds?.map((id) => getStatusOverride(id)).find(Boolean);
  const reviewRequest =
    getReviewRequest(s.id) ??
    s.aliasIds?.map((id) => getReviewRequest(id)).find(Boolean);
  return {
    ...(generatedTitle ? { title: generatedTitle } : {}),
    ...(titleOverride ? { title: titleOverride, titleOverridden: true } : {}),
    ...(manualStatus ? { manualStatus } : {}),
    ...(reviewRequest ? { reviewRequest } : {}),
  };
}

function enrichSession(
  s: UnifiedSession,
  signals?: SessionListRuntimeSignals,
  context = sessionEnrichmentContext(),
  overlays: OverlaySource = "registries",
) {
  // The materialized row may still say a completed run is active. Reconcile
  // both edges from live runtime state before serializing any list or detail.
  enrichSessionRuntime([s], signals?.runtime, {
    repairIndex: overlays === "row",
  });
  const prSession = enrichSessionPrRefs(s, {
    defaultRepoId: context.defaultRepoId,
    prsByRepo: context.prsByRepo,
    footerMatches: footerPrsFor(context.prsBySession, s),
  });
  const quarantine = signals?.quarantines.get(s.id);
  const safety = quarantine
    ? publicSessionSafety(
        quarantine,
        signals?.runtime.claimedJournalSessions,
        orphanedRunRepairable(quarantine, [s.claudeSessionId, s.codexThreadId]),
      )
    : undefined;
  return {
    ...prSession,
    ...(safety
      ? {
          isRunning: false,
          runStartedAt: undefined,
          runState: "paused_for_safety",
          safety,
        }
      : {}),
    ...(overlays === "registries" ? registryOverlays(s) : {}),
    repo: s.repo || context.defaultRepoId,
    // The name of the workspace this session is filed under. A sidebar row
    // names a workspace, never one of its tabs, and the workspace list is
    // a separate (much larger) fetch that lands seconds later on a cold
    // load — so a row that had only session titles to work with showed a
    // tab name until it arrived, then changed under the reader.
    ...(s.workspaceId
      ? { workspaceName: context.workspaceNames.get(s.workspaceId) }
      : {}),
    waitingForInput: signals
      ? signals.waitingForInput.has(s.id)
      : !!sessionProjectionOr(
          () => pendingAskAwaitingAnswerSync(s.id),
          undefined,
        ),
    queuedCount: signals
      ? signals.queuedCounts.get(s.id) || 0
      : sessionProjectionOr(() => clientVisibleQueuedCount(s.id), 0),
    ...(signals && (signals.queuedCounts.get(s.id) || 0) > 0
      ? { queueOwnerActive: sessionQueueOwnerActive(s.id) }
      : {}),
    // Present on the list AND on the detail response, so one rule reads the
    // same either side of a hydrate. `undefined` rather than `false`: it is
    // dropped by JSON.stringify, and a session object a client builds
    // optimistically for a just-created tab is correct by omission.
    ran: sessionRan(s) || undefined,
    // Worktree still being created by this session's create run — the
    // viewer shows "Waiting for workspace" and queues sends meanwhile.
    ...(preparingWorkspaces.has(s.id) ? { workspacePreparing: true } : {}),
    // Terminal failure of the last run (credits/limits/API) — persisted
    // on opensession session files, in-memory for slack/linear sessions.
    lastRunError: runErrors.get(s.id) || s.lastRunError,
  };
}

/**
 * One session as the detail and create responses serialize it: enriched like
 * a list row, plus the PR refs its workspace siblings contribute. A new tab
 * shows the workspace's PR from its first paint this way, instead of waiting
 * for the next list poll to project it.
 */
export async function sessionDetail(
  session: UnifiedSession,
): Promise<UnifiedSession> {
  const signals = await sessionListRuntimeSignals();
  const context = sessionEnrichmentContext();
  const enriched = enrichSession(session, signals, context);
  // List rows use a cheap projection check; the detail view can afford the
  // durable one, which also sees runs left unsettled before a restart.
  if (
    enriched.safety &&
    !enriched.safety.repairAvailable &&
    (await orphanedRunProof(enriched.id, [
      enriched.claudeSessionId,
      enriched.codexThreadId,
    ]))
  )
    enriched.safety = { ...enriched.safety, repairAvailable: true };
  if (!enriched.workspaceId) return enriched;
  return projectWorkspacePrRefs(
    enriched,
    (await indexedWorkspaceMemberSessions(enriched.workspaceId)).map((member) =>
      enrichSessionPrRefs(member, {
        defaultRepoId: context.defaultRepoId,
        prsByRepo: context.prsByRepo,
        footerMatches: footerPrsFor(context.prsBySession, member),
      }),
    ),
  );
}

/**
 * Changed sessions as row frames, plus the enriched rows their sidebar
 * visibility depends on. session-row-events evaluates each subscribed scope
 * against `group` once and sends each row to the sockets whose lens shows
 * it. Every id in `sessionIds` must be a member of `group`.
 */
export async function sidebarRowsProjection(
  sessionIds: readonly string[],
  group: UnifiedSession[],
  /** When the changes these rows report were known (`performance.now()`). */
  since?: number,
): Promise<{
  rows: SessionListRow[];
  group: Array<UnifiedSession & SessionListSignals>;
}> {
  const signals = await sessionListRuntimeSignals(since);
  const context = sessionEnrichmentContext();
  const enrichedGroup = group.map((member) =>
    enrichSession(member, signals, context, "row"),
  );
  shareWorkspacePrRefs(enrichedGroup);
  const byId = new Map(enrichedGroup.map((member) => [member.id, member]));
  const rows = sessionIds.flatMap((id) => {
    const enriched = byId.get(id);
    return enriched ? [sessionListRow(enriched)] : [];
  });
  return { rows, group: enrichedGroup };
}

/**
 * A session as list clients consume it.
 *
 * The detail route keeps the full UnifiedSession. The list drops fields used
 * only to resume or persist a run, drops the ones only the session you have
 * OPEN reads (which it hydrates), then omits values for which every client
 * already treats absence as the same default. Keeping this projection here
 * prevents another stored per-session field from silently becoming list
 * payload weight.
 *
 * `worktreeDir` deliberately stays. It reads like detail, but both sidebars
 * group legacy rows on it and both persist `wt:<dir>` as a row key in the
 * shared hides/pins overlays, so a list without it loses the grouping for
 * every session filed before workspace ids existed.
 */
export function sessionListRow(
  s: UnifiedSession & SessionListSignals,
): SessionListRow {
  const {
    // Resume/persist internals: no client reads them at all.
    lastEngineModel: _lastEngineModel,
    lastEngineProvider: _lastEngineProvider,
    mcpServers: _mcpServers,
    presetNote: _presetNote,
    slackThread: _slackThread,
    slackThreads: _slackThreads,
    // Detail only. The engine ids and the transcript path answer "has this
    // session run?" on a list, which `ran` above now answers in 11 bytes
    // instead of ~105; the model-switch history is drawn as dividers in
    // the open conversation and nowhere else. All four are on
    // GET /api/sessions/:id, which the open session hydrates from.
    claudeSessionId: _claudeSessionId,
    codexThreadId: _codexThreadId,
    piSessionId: _piSessionId,
    modelHistory: _modelHistory,
    transcriptPath: _transcriptPath,
    // The open session's shipped strip reads these. A row only says when the
    // last one landed.
    directShips,
    ...listed
  } = s;
  const row: Partial<SessionListRow> = listed;
  const shippedAt = latestShipped(directShips)?.shippedAt;
  if (shippedAt) row.shippedAt = shippedAt;

  // These values are all represented by a missing optional in the web,
  // Swift, TUI and extension clients. In particular, Swift's hand-written
  // Codable model already makes each one optional.
  if (!row.isRunning) delete row.isRunning;
  if (!row.waitingForInput) delete row.waitingForInput;
  if (!row.queuedCount) delete row.queuedCount;
  if (row.branch == null) delete row.branch;
  if (row.createdBy == null) delete row.createdBy;
  if (row.startedBy == null) delete row.startedBy;
  if (row.workspaceId == null) delete row.workspaceId;
  if (!row.fastMode) delete row.fastMode;
  if (!row.speed) delete row.speed;
  if (!row.prIsDraft) delete row.prIsDraft;
  if (!row.prReviewDecision) delete row.prReviewDecision;
  if (!row.prReviewRequested?.length) delete row.prReviewRequested;
  if (!row.prReviewedBy?.length) delete row.prReviewedBy;
  if (!row.aliasIds?.length) delete row.aliasIds;
  if (!row.attachedRepos?.length) delete row.attachedRepos;
  if (!row.linkedPrs?.length) delete row.linkedPrs;
  if (!row.desk) delete row.desk;
  if (!row.repoLess) delete row.repoLess;
  if (!row.titleOverridden) delete row.titleOverridden;
  if (!row.workspacePreparing) delete row.workspacePreparing;
  // Older hand-written/test session files can violate the current wire type.
  // Do not let one malformed automation id crash clients sorting the list.
  if (typeof row.automation !== "string" || !row.automation.trim())
    delete row.automation;
  else row.automation = row.automation.trim();
  delete row.rev;

  return row as SessionListRow;
}

/**
 * An archived session as the Archived surfaces actually render it: the row's
 * own text, who closed it, when, and enough identity to group and open it.
 *
 * Everything else on a session object is weight nobody reads there — a full
 * row averages ~1,400 bytes on this instance, of which `walkthrough` alone is
 * ~300 and `prs`/`usage` another ~190. Opening one of these rows hydrates the
 * real session (GET /api/sessions/:id), so nothing downstream has to make do
 * with the subset.
 */
const SIDEBAR_AUTOMATION_RUNS = 5;

/**
 * Bound automation history in the live list the web app polls.
 *
 * Automation runs are 4,304 of this instance's 4,707 live sessions, but a
 * collapsed automation heading renders none of them. Keep enough recent runs
 * to make an expanded heading useful, plus any older run that is still live or
 * waiting on a person. Direct links hydrate their session independently.
 * Every retained run carries the complete count so the heading still says how
 * much history exists rather than pretending this bounded window is all of it.
 */
export function sidebarLiveSessions<
  T extends UnifiedSession & SessionListSignals,
>(
  sessions: T[],
  claimedSessionIds: ReadonlySet<string> = new Set(),
): Array<T & { automationRunCount?: number }> {
  const byAutomation = new Map<string, T[]>();
  for (const session of sessions) {
    if (!session.automation) continue;
    const rows = byAutomation.get(session.automation) || [];
    rows.push(session);
    byAutomation.set(session.automation, rows);
  }

  const keep = new Set<T>();
  const now = Date.now();
  for (const rows of byAutomation.values()) {
    const recent = [...rows]
      .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity))
      .slice(0, SIDEBAR_AUTOMATION_RUNS);
    for (const row of recent) keep.add(row);
    for (const row of rows) {
      if (
        sessionIsRecentTeamActivity(row, now) ||
        row.waitingForInput ||
        row.manualStatus ||
        claimedSessionIds.has(row.id)
      )
        keep.add(row);
    }
  }

  return sessions.flatMap((session) => {
    if (!session.automation) return [session];
    if (!keep.has(session)) return [];
    return [
      {
        ...session,
        automationRunCount: byAutomation.get(session.automation)!.length,
      },
    ];
  });
}

export function archivedIndexRow(
  s: UnifiedSession & SessionListSignals,
): SessionListRow {
  return {
    // Every field a LIST row requires, carried verbatim. An index row is a
    // real list row, just a poorer one — a client can merge it into its
    // list and read it like any other row instead of threading a second
    // type through every consumer. What it drops is only ever optional.
    id: s.id,
    source: s.source,
    branch: s.branch,
    worktreeDir: s.worktreeDir,
    startedBy: s.startedBy,
    title: s.title,
    lastActivity: s.lastActivity,
    createdAt: s.createdAt,
    isRunning: s.isRunning,
    // The same summary the live list carries in place of the engine ids, so
    // `sessionNeverRan` reads one rule across both slices. An archived
    // session that ran is what the workspace landing pick falls back to
    // when every live row is an abandoned shell.
    ...(s.ran ? { ran: true } : {}),
    archived: true,
    // Says out loud that this is a summary, so a client that merges it into
    // its list knows to hydrate before reading anything the index doesn't
    // carry. Without it, opening an archived session renders a session
    // that is quietly missing its PRs and its walkthrough.
    slim: true,
    // The optionals the Archived surfaces actually read: the row's own
    // text, the lens the sidebar badge filters by, and enough identity to
    // group it (the tab strip's history menu keys on workspace, falling
    // back to a shared worktree for sessions predating workspaces).
    ...(s.aliasIds?.length ? { aliasIds: s.aliasIds } : {}),
    ...(s.archivedReason ? { archivedReason: s.archivedReason } : {}),
    ...(s.mode ? { mode: s.mode } : {}),
    ...(s.automation ? { automation: s.automation } : {}),
    // Says the row came from an agent action rather than a person's composer.
    // History and sidebar rows keep that origin visible after archival too.
    ...(s.agentStarted ? { agentStarted: true } : {}),
    // Says the row is a worker rather than someone's own conversation.
    // The history menu marks those, so a workspace whose archive is mostly
    // review and worker runs still reads as a list of what PEOPLE closed.
    ...(s.parentSessionId ? { parentSessionId: s.parentSessionId } : {}),
    ...(s.repo ? { repo: s.repo } : {}),
    ...(s.repoLess ? { repoLess: true } : {}),
    ...(s.workspaceId ? { workspaceId: s.workspaceId } : {}),
    // The name the sidebar showed, which is what a person searches the
    // archive for; a session's own title is often a generated tab name.
    ...(s.workspaceName ? { workspaceName: s.workspaceName } : {}),
    // sessionRepo() falls back to the first external ref's kind, so a
    // repo-less feed session files under its feed rather than the default
    // repo. Identity is cheap; the ref's `url` and `title` are not, and
    // nothing on these surfaces reads them.
    ...(s.externalRefs?.length
      ? {
          externalRefs: [
            { kind: s.externalRefs[0].kind, id: s.externalRefs[0].id },
          ],
        }
      : {}),
    // Desk sessions are hidden from every list; clients filter on it.
    ...(s.desk ? { desk: true } : {}),
  };
}

/**
 * List which of `files` contain `query` (case-insensitive, literal) via
 * ripgrep — the cheap first stage of transcript full-text search. rg exits 1
 * when nothing matches, which we treat as "no hits", not an error. Chunked so a
 * very long file list can't overflow the argv limit.
 */
type StoredTranscriptSearchExhaustion =
  | "sessions"
  | "rows"
  | "time"
  | "matches"
  | "error"
  | null;

interface StoredTranscriptSearchResult {
  matches: Array<{ id: string; snippet: string }>;
  searchedSessions: number;
  candidateRows: number;
  exhausted: StoredTranscriptSearchExhaustion;
}

/** Global search uses bounded read-only handles in a child process. It never
 * queues synchronous SQLite scans through authoritative actor mailboxes. */
async function searchStoredTranscripts(
  query: string,
  sessionIds: string[],
  signal?: AbortSignal,
): Promise<StoredTranscriptSearchResult> {
  if (sessionIds.length === 0)
    return {
      matches: [],
      searchedSessions: 0,
      candidateRows: 0,
      exhausted: null,
    };
  const proc = Bun.spawn(
    transcriptSearchWorkerArgv(
      process.execPath,
      `${import.meta.dir}/../transcript-search-worker.ts`,
    ),
    { stdin: "pipe", stdout: "pipe", stderr: "pipe", timeout: 6_000 },
  );
  const abort = () => proc.kill();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  proc.stdin.write(
    JSON.stringify({
      query,
      sessionIds,
      maxMatches: 50,
      maxSessions: LIVE_TRANSCRIPT_SCAN_SESSIONS,
      maxRows: 6_000,
      // The index answers the rest; a slow scan must not hold up the page.
      maxMs: 2_000,
    }),
  );
  proc.stdin.end();
  try {
    const [output, error, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0 || signal?.aborted) {
      if (!signal?.aborted)
        console.warn(
          `[transcript-search] worker failed: ${error.trim().slice(0, 300)}`,
        );
      return {
        matches: [],
        searchedSessions: 0,
        candidateRows: 0,
        exhausted: "error",
      };
    }
    const parsed = JSON.parse(output) as StoredTranscriptSearchResult;
    const exhausted = ["sessions", "rows", "time", "matches"].includes(
      String(parsed.exhausted),
    )
      ? parsed.exhausted
      : null;
    return {
      matches: Array.isArray(parsed.matches) ? parsed.matches.slice(0, 50) : [],
      searchedSessions: Number(parsed.searchedSessions) || 0,
      candidateRows: Number(parsed.candidateRows) || 0,
      exhausted,
    };
  } catch {
    return {
      matches: [],
      searchedSessions: 0,
      candidateRows: 0,
      exhausted: "error",
    };
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

/** Newest sessions scanned directly, ahead of their index update. */
const LIVE_TRANSCRIPT_SCAN_SESSIONS = 25;

async function ripgrepFiles(query: string, files: string[]): Promise<string[]> {
  const hits = new Set<string>();
  const CHUNK = 1000;
  for (let i = 0; i < files.length; i += CHUNK) {
    const chunk = files.slice(i, i + CHUNK);
    const proc = Bun.spawn(
      ["rg", "-l", "-i", "-F", "--no-messages", "--", query, ...chunk],
      { stdout: "pipe", stderr: "ignore" },
    );
    const out = await new Response(proc.stdout).text();
    await proc.exited;
    for (const line of out.split("\n")) {
      const p = line.trim();
      if (p) hits.add(p);
    }
  }
  return [...hits];
}

function sidebarResponseKey(
  scope: SidebarSessionScope,
  compactPrs: boolean,
): string {
  return `${sidebarSessionScopeKey(scope)}${compactPrs ? "\u0000prsFrom" : ""}`;
}

/**
 * Sidebar rows of one workspace usually carry the same shared PR list
 * (shareWorkspacePrRefs), which was over half of the response. A row whose
 * list is identical to an earlier sibling's names that sibling in `prsFrom`
 * instead; the web client restores `prs` before it reads the rows
 * (restoreSharedPrs). Opt-in per request, so an older client still gets
 * whole rows. Exported for tests.
 */
export function compactSharedPrs(
  rows: SessionListRow[],
): Array<SessionListRow & { prsFrom?: string }> {
  const firstByWorkspace = new Map<string, Map<string, string>>();
  return rows.map((row) => {
    if (!row.workspaceId || !row.prs?.length) return row;
    const encoded = JSON.stringify(row.prs);
    let seen = firstByWorkspace.get(row.workspaceId);
    if (!seen) firstByWorkspace.set(row.workspaceId, (seen = new Map()));
    const source = seen.get(encoded);
    if (!source) {
      seen.set(encoded, row.id);
      return row;
    }
    const { prs: _prs, ...rest } = row;
    return { ...rest, prsFrom: source };
  });
}

function refreshSidebarSessionsResponse(
  scope: SidebarSessionScope,
  compactPrs: boolean,
): Promise<SessionsResponseSnapshot> {
  const key = sidebarResponseKey(scope, compactPrs);
  return buildForSessionListRevision(
    sessionsResponseRefreshes,
    key,
    async (revision) => {
      const signals = await sessionListRuntimeSignals();
      const context = sessionEnrichmentContext();
      const claimed = await sidebarClaimedSessionIds(scope.user);
      const indexed = await indexedSidebarSessions(
        scope.selectedSessionId,
        claimed,
      );
      const sliced = await mapYielding(
        indexed ?? (await getCachedSessionsAsync("exclude")),
        (session) => enrichSession(session, signals, context, "row"),
      );
      shareWorkspacePrRefs(sliced);
      const bounded = indexed
        ? sliced
        : sidebarLiveSessions(sliced, new Set(claimed));
      const scoped = scopeSessionsForSidebar(
        bounded,
        scope,
        await loadSidebarSessionScopeContext(scope, bounded),
      );
      const rows = scoped.map(sessionListRow);
      const text = JSON.stringify(compactPrs ? compactSharedPrs(rows) : rows);
      const snapshot: SessionsResponseSnapshot = {
        text,
        hash: Bun.hash(text).toString(16),
        expiresAt: Date.now() + SESSIONS_RESPONSE_TTL_MS,
        revision,
      };
      sessionsResponseSnapshots.set(key, snapshot);
      return snapshot;
    },
  );
}

function refreshSessionsResponse(
  variant: SessionsVariant,
): Promise<SessionsResponseSnapshot> {
  return buildForSessionListRevision(
    sessionsResponseRefreshes,
    variant,
    async (revision) => {
      if (variant === "exclude") liveListRefreshStartedAt = Date.now();
      const signals = await sessionListRuntimeSignals();
      const context = sessionEnrichmentContext();
      const slice =
        variant === "exclude"
          ? "exclude"
          : variant === "include"
            ? "include"
            : "only";
      const indexed = await (variant === "exclude"
        ? indexedSidebarSessions()
        : indexedSessions(slice));
      const sliced = await mapYielding(
        indexed ?? (await getCachedSessionsAsync(slice)),
        (session) => enrichSession(session, signals, context, "row"),
      );
      shareWorkspacePrRefs(sliced);
      const listed =
        variant === "exclude" && !indexed
          ? sidebarLiveSessions(sliced)
          : sliced;
      const text = await stringifyRowsYielding(
        variant === "only-slim"
          ? listed.map(archivedIndexRow)
          : listed.map(sessionListRow),
      );
      const snapshot: SessionsResponseSnapshot = {
        text,
        hash: Bun.hash(text).toString(16),
        expiresAt: Date.now() + SESSIONS_RESPONSE_TTL_MS,
        revision,
      };
      sessionsResponseSnapshots.set(variant, snapshot);
      if (variant === "exclude") {
        // Serialized, so an older snapshot never lands over a newer one.
        diskLiveListPersist = diskLiveListPersist.then(() =>
          persistDiskLiveList(text),
        );
      }
      return snapshot;
    },
  );
}

/** Rebuild the unscoped live list in the background, at most every
 *  LIVE_LIST_REFRESH_MIN_MS, while its pollers keep the last copy. */
function scheduleLiveListRefresh(minDelayMs: number): void {
  if (liveListRefreshTimer || sessionsResponseRefreshes.has("exclude")) return;
  const delay = Math.max(
    minDelayMs,
    liveListRefreshStartedAt + LIVE_LIST_REFRESH_MIN_MS - Date.now(),
  );
  liveListRefreshTimer = setTimeout(() => {
    liveListRefreshTimer = null;
    void refreshSessionsResponse("exclude").catch((error) =>
      console.warn("[sessions] live-list background refresh failed:", error),
    );
  }, delay);
  liveListRefreshTimer.unref?.();
}

export async function handleSessionsRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path, publicPrefix } = ctx;
  const messageSummary = await handleAgentMessageSummaryRoutes(ctx);
  if (messageSummary) return messageSummary;

  // Create a session. REST shape for the native iOS/macOS apps (prompting is
  // WS-only, but creation routes through the same SessionControl path the
  // opensession-sessions MCP tools use — worktree, branch, opening run and
  // all). The web UI keeps its richer create_session WS message.
  if (path === "/api/sessions" && req.method === "POST") {
    const body = (await req.json().catch(() => null)) as {
      prompt?: unknown;
      repo?: unknown;
      mode?: unknown;
      model?: unknown;
      effort?: unknown;
      autoFallback?: unknown;
      fastMode?: unknown;
      speed?: unknown;
      images?: unknown;
      files?: unknown;
      pastedTexts?: unknown;
      branch?: unknown;
      user?: unknown;
      workspaceId?: unknown;
      isolatedWorktree?: unknown;
      coordinator?: unknown;
      sandbox?: unknown;
      sandboxGpu?: unknown;
      forkFrom?: unknown;
      accountId?: unknown;
      fixedSubscription?: unknown;
      requestId?: unknown;
      clientId?: unknown;
    } | null;
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const files = Array.isArray(body?.files) ? body.files : undefined;
    const pastedTexts = pastedTextsFromWire(body?.pastedTexts);
    const imageUrls = Array.isArray(body?.images)
      ? body.images.filter(
          (value): value is string => typeof value === "string",
        )
      : [];
    if (!prompt && !files?.length && !imageUrls.length && !pastedTexts) {
      return Response.json(
        { error: "prompt or attachment required" },
        { status: 400 },
      );
    }
    // Join an existing workspace as a sibling session — the native apps' "new
    // session in this workspace", equivalent to the web tab strip's "+".
    const workspaceId =
      typeof body?.workspaceId === "string" && body.workspaceId
        ? body.workspaceId
        : "";
    const mode =
      body?.mode === "code"
        ? ("code" as const)
        : body?.mode === "scratch"
          ? ("scratch" as const)
          : ("ask" as const);
    let forkFrom: { sourceId: string; messageId?: string } | undefined;
    if (body?.forkFrom !== undefined) {
      const candidate = body.forkFrom;
      if (
        !candidate ||
        typeof candidate !== "object" ||
        Array.isArray(candidate) ||
        !("sourceId" in candidate) ||
        typeof candidate.sourceId !== "string" ||
        !candidate.sourceId.trim()
      ) {
        return Response.json({ error: "invalid forkFrom" }, { status: 400 });
      }
      const messageId =
        "messageId" in candidate ? candidate.messageId : undefined;
      if (
        messageId !== undefined &&
        (typeof messageId !== "string" || !messageId.trim())
      ) {
        return Response.json({ error: "invalid forkFrom" }, { status: 400 });
      }
      forkFrom = {
        sourceId: candidate.sourceId.trim(),
        ...(typeof messageId === "string"
          ? { messageId: messageId.trim() }
          : {}),
      };
    }
    let branch = typeof body?.branch === "string" ? body.branch.trim() : "";
    // A session filed in a workspace on a branch of its own, rather than one
    // more tab on the workspace's worktree: how a project's sessions start.
    const isolatedWorktree =
      mode === "code" && !!workspaceId && body?.isolatedWorktree === true;
    const joinsWorktree =
      !isolatedWorktree &&
      !!(workspaceId && (await getWorkspace(workspaceId))?.worktreeDir);
    if (!forkFrom && mode === "code" && !branch && !joinsWorktree) {
      const attachmentName =
        typeof (files?.[0] as { name?: unknown } | undefined)?.name === "string"
          ? String((files?.[0] as { name: string }).name)
          : imageUrls.length
            ? "image"
            : "session";
      branch =
        (await suggestBranchName(prompt || `Review ${attachmentName}`).catch(
          () => null,
        )) || `session-${Date.now().toString(36)}`;
    }

    try {
      const actor = requestUser(ctx, body?.user);
      const suppliedRequestId =
        typeof body?.requestId === "string" && body.requestId.trim()
          ? body.requestId.trim().slice(0, 200)
          : typeof body?.clientId === "string" && body.clientId.trim()
            ? body.clientId.trim().slice(0, 200)
            : undefined;
      const requestId = suppliedRequestId || crypto.randomUUID();
      const actorScope = ctx.authUser?.login || actor || "anonymous";
      const targetId = sessionIdForRequest(actorScope, requestId);
      const duplicate = !!(await sessionKernel(targetId).creationState());
      const createSpeed = requestedSpeed(body?.speed, body?.fastMode);
      const created = await getSessionControl().createSession({
        id: targetId,
        requestId,
        requestScope: actorScope,
        createdByLogin: ctx.authUser?.login,
        prompt,
        mode,
        ...(mode === "code" && branch ? { branch } : {}),
        ...(workspaceId ? { workspaceId } : {}),
        ...(isolatedWorktree ? { isolatedWorktree } : {}),
        // A project's home chat hands work to sessions of its own.
        ...(body?.coordinator === true ? { coordinator: true } : {}),
        ...(forkFrom ? { forkFrom } : {}),
        ...nativeCreateRepoOptions(mode, body?.repo),
        ...(typeof body?.model === "string" && body.model
          ? { model: body.model }
          : {}),
        ...(typeof body?.effort === "string" && body.effort
          ? { effort: body.effort }
          : {}),
        ...(body?.autoFallback === false ? { autoFallback: false } : {}),
        // Provider account pin, validated against the creator like the web
        // palette's. `fixedSubscription: true` makes it a hard, immutable
        // funding pin (fixed-subscription.ts); the create fails without one.
        ...(typeof body?.accountId === "string" && body.accountId
          ? { accountId: body.accountId }
          : {}),
        ...(body?.fixedSubscription === true
          ? { fixedSubscription: true }
          : {}),
        ...(createSpeed && createSpeed !== "standard"
          ? { fastMode: true, speed: createSpeed }
          : {}),
        // Where the session runs, as the native composer's sandbox chip
        // names it ("local" is the host, chosen explicitly). Omitted, the
        // instance's own default still decides — which is what every
        // caller that doesn't offer the choice wants. Validation stays
        // where the web create's does (resolveRequestedSandbox), so an
        // unavailable provider fails the create with its own message
        // rather than silently running somewhere else.
        ...(typeof body?.sandbox === "string" && body.sandbox
          ? { sandbox: body.sandbox as SandboxRequest }
          : {}),
        ...(body?.sandboxGpu === "T4" || body?.sandboxGpu === "L4"
          ? { sandboxGpu: body.sandboxGpu }
          : {}),
        // Image and file attachments from the native create path.
        ...(imageUrls.length ? { images: imageUrls } : {}),
        ...(files?.length ? { files } : {}),
        ...(pastedTexts ? { pastedTexts } : {}),
        user: actor,
      });
      return Response.json({
        id: created.id,
        ...(duplicate ? { duplicate: true } : {}),
      });
    } catch (e) {
      return Response.json(
        { error: e instanceof Error ? e.message : String(e) },
        { status: 400 },
      );
    }
  }

  // List sessions.
  //
  // `?archived=` slices the payload — `exclude` for the cold-start list,
  // `only` (with `slim=1` for the narrow index) for the Archived surfaces.
  // The default stays the whole list on purpose: os1-ios reads archived rows
  // straight off it (SessionsListViewModel splits the one response into
  // active + archived), so moving the default would empty the Archived
  // screen of every TestFlight build already in the wild. Clients opt in as
  // they learn to fetch the index and hydrate what they open.
  if (path === "/api/sessions" && req.method === "GET") {
    const variant = sessionsVariant(url.searchParams);
    const sidebarScope = parseSidebarSessionScope(
      url.searchParams,
      requestUser(ctx, url.searchParams.get("user")),
    );
    if (variant === "exclude" && sidebarScope) {
      const compactPrs = url.searchParams.get("prsFrom") === "1";
      const cached = sessionsResponseSnapshots.get(
        sidebarResponseKey(sidebarScope, compactPrs),
      );
      return await sessionsListResponse(
        req,
        cached && snapshotFresh(cached)
          ? cached
          : await refreshSidebarSessionsResponse(sidebarScope, compactPrs),
      );
    }
    // `?workspace=<id>` narrows an archived slice to one workspace's group,
    // which is what the tab strip's history menu needs: a few rows instead
    // of the whole index (1,984 KB and growing on this instance), fetched
    // per workspace someone opens. Answered before the shared snapshot
    // cache and never stored in it: that cache exists to amortize a
    // MB-scale stringify across every poller, while a scoped body is a
    // cheap filter over the already-cached session list, and keying it per
    // workspace would grow an entry per workspace forever.
    const scope = archivedScope(url.searchParams, variant);
    if (scope) {
      const indexed = scope.workspaceId
        ? await indexedWorkspaceSessions(scope.workspaceId, scope.worktreeDir)
        : null;
      const selected =
        indexed ??
        (await getCachedSessionsAsync("only")).filter((session) =>
          inWorkspaceGroup(session, scope),
        );
      const signals = await sessionListRuntimeSignals();
      const context = sessionEnrichmentContext();
      const rows = selected.map((session) =>
        enrichSession(session, signals, context, "row"),
      );
      shareWorkspacePrRefs(rows);
      const text = JSON.stringify(
        variant === "only-slim"
          ? rows.map(archivedIndexRow)
          : rows.map(sessionListRow),
      );
      // Still ETagged, so a client polling its workspace settles into 304s.
      return await sessionsListResponse(req, {
        text,
        hash: Bun.hash(text).toString(16),
        expiresAt: 0,
      });
    }
    const cached = sessionsResponseSnapshots.get(variant);
    if (cached && snapshotFresh(cached))
      return await sessionsListResponse(req, cached);
    if (cached && variant === "exclude") {
      // Polling should never make the sidebar wait for a fresh scan of every
      // source file. Keep handing out the last complete, bounded list while
      // one shared refresh catches up. Cache invalidation marks this snapshot
      // stale rather than deleting it for the same reason.
      cached.expiresAt = Date.now() + SESSIONS_RESPONSE_TTL_MS;
      scheduleLiveListRefresh(250);
      return await sessionsListResponse(req, cached);
    }

    // A process restart loses the in-memory list but not the last complete
    // response. Serve that once so the sidebar can paint, while the ordinary
    // cache refresh catches up in the background. In-process invalidations do
    // not reuse disk because readDiskLiveList is intentionally one-shot.
    if (variant === "exclude" && !cached) {
      const disk = await readDiskLiveList();
      if (disk) {
        sessionsResponseSnapshots.set(variant, disk);
        // Starting the cooperative scan still does some synchronous index
        // setup before its first yield. Keep boot quiet long enough for the
        // session, sidebar and workspace shell to finish their own requests;
        // the persisted response keeps the list useful in the meantime.
        scheduleLiveListRefresh(30_000);
        return await sessionsListResponse(req, disk);
      }
    }

    return await sessionsListResponse(
      req,
      await refreshSessionsResponse(variant),
    );
  }

  // Deliver a follow-up prompt to an existing session. REST shape for the
  // native/extension clients (os1-ios, os1-chrome) and the web durable outbox.
  // It accepts the same attachments and sibling-session context as WS.
  // Same semantics as the opensession-sessions MCP send_to_session: steers a
  // busy run by default, `busy: "queue"` waits behind it, idle starts a fresh
  // turn.
  //
  // Unlike the WS frame this one ACKNOWLEDGES: the reply names where the
  // message landed (started/steered/queued/handled), which is what lets the
  // native outbox hold a send until the server has really taken it. Composer
  // parity with the WS path — images, the effort/fast pills, @-mention
  // pushes — lives here so a client can use this as its only send path.
  {
    const m = path.match(/^\/api\/sessions\/([^/]+)\/prompt$/);
    if (m && req.method === "POST") {
      const sessionId = decodeURIComponent(m[1]);
      const body = (await req.json().catch(() => null)) as {
        content?: unknown;
        prompt?: unknown;
        user?: unknown;
        busy?: unknown;
        images?: unknown;
        effort?: unknown;
        fastMode?: unknown;
        speed?: unknown;
        busyMode?: unknown;
        files?: unknown;
        pastedTexts?: unknown;
        contextSessions?: unknown;
        clientId?: unknown;
      } | null;
      const raw =
        typeof body?.content === "string" && body.content.trim()
          ? body.content
          : typeof body?.prompt === "string"
            ? body.prompt
            : "";
      // Pasted blocks fold in at intake, after the message, so every path
      // below (queue, steer, run, persistence) carries one string.
      const content = withPastedTexts(
        raw.trim(),
        pastedTextsFromWire(body?.pastedTexts),
      );
      const images = await parseImageDataUrls(body?.images);
      const imageUrls = asDataUrlList(body?.images);
      // An image-only send is a real message, so only reject an empty one.
      const files = Array.isArray(body?.files) ? body.files : undefined;
      if (!content && !images?.length && !files?.length) {
        return Response.json({ error: "content required" }, { status: 400 });
      }
      // The web composer stages images to disk and sends refs, so a retry can
      // outlive the staged file. Deliver the whole message or none of it: half
      // a message reads as an answered request, and the sender meant to attach
      // the picture. 400 is terminal for the outbox, which parks the item as
      // failed with Edit and Retry rather than looping.
      if ((images?.length ?? 0) < countImageRefs(body?.images)) {
        return Response.json(
          {
            error: "An attached image is no longer available. Attach it again.",
          },
          { status: 400 },
        );
      }
      // Same terminal answer for a list the queue would refuse to stage. Ask
      // before delivery so the kernel never records a receipt for a message
      // that can only ever fail the same way.
      if ((images?.length ?? 0) > MAX_PROMPT_IMAGES) {
        return Response.json(
          { error: `Attach up to ${MAX_PROMPT_IMAGES} images per message.` },
          { status: 400 },
        );
      }
      const clientId =
        typeof body?.clientId === "string" && body.clientId.trim()
          ? body.clientId.trim().slice(0, 200)
          : undefined;
      // No synchronous cache gate: a just-created session may not be visible
      // in the projection yet. Delivery resolves the authoritative target.
      const session = await findSessionAsync(sessionId);
      const user = requestUser(ctx, body?.user);
      const busyMode =
        body?.busyMode === "queue" || body?.busy === "queue"
          ? "queue"
          : body?.busyMode === "steer"
            ? "steer"
            : undefined;
      const contextSessions = Array.isArray(body?.contextSessions)
        ? body.contextSessions.filter(
            (id): id is string => typeof id === "string",
          )
        : undefined;
      if (session) {
        maybePersistEffort(
          session,
          typeof body?.effort === "string" ? body.effort : undefined,
        );
        maybePersistSpeed(session, body?.speed, body?.fastMode);
      }
      let result: Awaited<
        ReturnType<ReturnType<typeof getSessionControl>["deliverToSession"]>
      >;
      try {
        result = await getSessionControl().deliverToSession(
          sessionId,
          content,
          user,
          {
            busy: busyMode,
            hold: busyMode === "queue",
            images,
            imageUrls,
            files,
            contextSessions,
            ...(clientId ? { deliveryId: clientId } : {}),
          },
        );
      } catch (error) {
        // A rejected attachment list, or the kernel replaying the failure it
        // recorded for this client id, will not change on retry. Say so with
        // a 4xx: a 500 reads as transient and keeps the outbox looping on a
        // message nobody can edit or discard.
        if (error instanceof InvalidUploadError)
          return Response.json(
            { error: error.message },
            { status: error.status },
          );
        if (error instanceof SessionKernelActorError && !error.retryable)
          return Response.json({ error: error.message }, { status: 409 });
        throw error;
      }
      if (result.status === "error") {
        return Response.json(
          { ...result, error: result.message },
          { status: /no session/i.test(result.message) ? 404 : 400 },
        );
      }
      if (session && result.status !== "handled") {
        await unarchiveForHumanTurn(session);
        // A person's turn keeps the session's Sandboxes around (sandbox/idle.ts).
        noteSessionHumanActivity(session.id);
      }
      // A message sent while the run waits on its question skips the
      // question, so the run takes the message instead of hanging on the card.
      if (
        !result.duplicate &&
        (result.status === "steered" || result.status === "queued")
      ) {
        await skipPendingAskForMessage(
          sessionId,
          result.status === "steered",
        ).catch((error) =>
          console.error(`[ask] Skip on send failed for ${sessionId}:`, error),
        );
      }
      if (session && !result.duplicate) {
        await notifyMentions(content, String(user || ""), sessionId, "prompt");
        // Analytics → Weekly: which app this message came from.
        if (result.status !== "handled" && !ctx.authUser?.automation)
          auditPromptSent({
            sessionId: session.id,
            user,
            login: ctx.authUser?.login,
            app: appFromUserAgent(req.headers.get("user-agent")),
          });
      }
      const payload = {
        ...result,
        ...(clientId ? { clientId } : {}),
      };
      return Response.json(payload);
    }
  }

  // Durable lifecycle and metadata changes for a thin gateway or diagnostic
  // client. Transcript bodies keep using the transcript changeSeq endpoint;
  // this stream names ownership decisions, queue changes, asks and metadata.
  {
    const m = path.match(/^\/api\/sessions\/([^/]+)\/state-changes$/);
    if (m && req.method === "GET") {
      const sessionId = decodeURIComponent(m[1]);
      if (!(await findSessionAsync(sessionId)))
        return Response.json({ error: "Session not found" }, { status: 404 });
      const after = Math.max(
        0,
        Number(url.searchParams.get("after") || 0) || 0,
      );
      const limit = Math.min(
        500,
        Math.max(1, Number(url.searchParams.get("limit") || 200) || 200),
      );
      const runState = sessionRunStateProjection(sessionId);
      return Response.json({
        sessionId,
        changeSeq: runState.changeSeq,
        changes: await sessionChangesSince(sessionId, after, limit),
      });
    }
  }

  // Get transcript for a session
  if (
    path.match(/^\/api\/sessions\/(.+)\/transcript$/) &&
    req.method === "GET"
  ) {
    const sessionId = decodeURIComponent(
      path.match(/^\/api\/sessions\/(.+)\/transcript$/)![1],
    );
    const session = await findSessionAsync(sessionId);
    if (!session)
      return Response.json({ error: "Session not found" }, { status: 404 });
    // Engine-spanning read: the transcript file plus, for sessions with
    // pi history, the pi store (covers legacy pi
    // sessions from before transcript persistence, and migrated
    // sessions whose history spans engines). Classified on the way out,
    // like every other send site — this is what the native clients read.
    return Response.json(
      prepareEntriesForWire(await mergedSessionTranscriptAsync(session)),
    );
  }

  // One transcript entry, unclamped. The WS wire clamps giant entry contents
  // (clampEntriesForWire) — the bubble's "Show full message" fetches the real
  // thing here.
  {
    const m = path.match(/^\/api\/sessions\/(.+)\/entry\/([^/]+)$/);
    if (m && req.method === "GET") {
      const session = await findSessionAsync(decodeURIComponent(m[1]));
      if (!session)
        return Response.json({ error: "Session not found" }, { status: 404 });
      const entryId = decodeURIComponent(m[2]);
      // Transcript v2 (docs/transcripts.md §8): the store keeps the
      // full unstripped entry (blob when the stored row was bounded) —
      // consult it first; unknown ids and store failures fall through to
      // the legacy merged-transcript scan unchanged.
      try {
        const full = await transcript.getFullEntry(session.id, entryId);
        // content keeps its exact legacy shape; toolInput/images are
        // additive (existing clients ignore them) — they carry the
        // unstripped fields the bounded store row summarized away.
        if (full) {
          // Same stripping the wire path applies, so expanding a
          // clamped notice doesn't suddenly reveal the sentinel and
          // "[Name] " prefix its folded form hid. The store row
          // carries no type; a user turn is the only kind that
          // arrives with delivery plumbing, and the detectors are
          // conservative enough to leave anything else alone. Pasted
          // blocks lift the same way, whole: this is where a card
          // whose block the wire clamped fetches the rest.
          const classified = classifyEntry({
            id: entryId,
            type: "user",
            content: full.content,
            timestamp: "",
          });
          return Response.json({
            content: classified.content,
            ...(classified.pastedTexts
              ? { pastedTexts: classified.pastedTexts }
              : {}),
            toolInput: full.toolInput,
            images: full.images,
            featuredMedia: full.featuredMedia,
          });
        }
      } catch {
        // store read failed — the legacy scan below still serves the entry
      }
      const found = (await mergedSessionTranscriptAsync(session)).find(
        (e) => e.id === entryId,
      );
      if (!found)
        return Response.json({ error: "Entry not found" }, { status: 404 });
      const entry = classifyEntry(found);
      return Response.json({
        content: entry.content,
        ...(entry.pastedTexts ? { pastedTexts: entry.pastedTexts } : {}),
        toolInput: entry.toolInput,
        images: entry.images,
        featuredMedia: entry.featuredMedia,
      });
    }
  }

  // Workspace overview: the opening prompt + all media (screenshots,
  // videos) across the workspace's member sessions — feeds the floating
  // preview panel in the session viewer. Images come back as
  // transcript-image refs (below), not inline base64.
  {
    const m = path.match(/^\/api\/workspaces\/([^/]+)\/overview$/);
    if (m && req.method === "GET") {
      const wsId = decodeURIComponent(m[1]);
      const members = (await getCachedSessionsAsync()).filter(
        (s) => s.workspaceId === wsId,
      );
      return Response.json(await buildWorkspaceOverview(members));
    }
  }

  // The same overview for ONE session, which is what a session's hover card
  // shows: its latest message and its own media. Scoping matters here. A
  // workspace overview answers with whichever member session spoke last, and
  // on a card headed by one session's title that is the wrong session's story.
  {
    const m = path.match(/^\/api\/sessions\/(.+)\/overview$/);
    if (m && req.method === "GET") {
      const session = await findSessionAsync(decodeURIComponent(m[1]));
      if (!session)
        return Response.json({ error: "session not found" }, { status: 404 });
      return Response.json(await buildWorkspaceOverview([session]));
    }
  }

  // One image out of a transcript entry, served as real bytes (decoded
  // from the base64 block) so the overview panel can lazy-load and the
  // browser can cache thumbnails instead of shipping data URLs in JSON.
  {
    const m = path.match(
      /^\/api\/sessions\/(.+)\/transcript-image\/([^/]+)\/(\d+)$/,
    );
    if (m && req.method === "GET") {
      const session = await findSessionAsync(decodeURIComponent(m[1]));
      if (!session)
        return Response.json({ error: "Session not found" }, { status: 404 });
      const entryId = decodeURIComponent(m[2]);
      const idx = parseInt(m[3], 10);
      let img = session.transcriptPath
        ? await resolveTranscriptImage(session.transcriptPath, entryId, idx)
        : null;
      // Transcript v2 fallback (docs/transcripts.md §1): entries
      // >32KB are stored with images[] replaced by "os-blob:<uuid>/<i>"
      // markers; the real data-URLs live in the store's full entry. When the
      // mirror can't resolve the image, decode it from there. Guarded on the
      // DB file existing — not the flag — so images keep serving through
      // kill-switch windows.
      if (!img) {
        try {
          const src = (await transcript.getFullEntry(session.id, entryId))
            ?.images?.[idx];
          if (typeof src === "string") {
            if (!src.startsWith("data:")) {
              img = { redirect: src };
            } else {
              const dm = src.match(/^data:([^;,]+);base64,(.*)$/s);
              if (dm) {
                const buf = Buffer.from(dm[2], "base64");
                img = {
                  bytes: buf.buffer.slice(
                    buf.byteOffset,
                    buf.byteOffset + buf.byteLength,
                  ) as ArrayBuffer,
                  contentType: dm[1],
                };
              }
            }
          }
        } catch {
          // store read failed — fall through to the 404 below
        }
      }
      if (!img)
        return Response.json({ error: "Image not found" }, { status: 404 });
      if ("redirect" in img) return Response.redirect(img.redirect, 302);
      return new Response(img.bytes, {
        headers: {
          "Content-Type": img.contentType,
          "Content-Length": String(img.bytes.byteLength),
          // A transcript entry never changes once written — cache hard.
          "Cache-Control": "private, max-age=86400, immutable",
        },
      });
    }
  }

  // Full-text search across session transcripts (the ⌘K palette's
  // "search in conversations"). Every session's text lives in the derived
  // FTS5 index on the search worker (transcript-text-index.ts), updated when
  // each turn ends. The few most recent sessions are also scanned directly
  // in a read-only child process, so a turn still running, or one that ended
  // moments ago, is found before its index update lands. Legacy transcripts
  // retain the ripgrep pre-pass and clean-snippet validation.
  if (path === "/api/sessions/search" && req.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim();
    if (q.length < 2) return Response.json({ matches: [] });
    const sessions = await getCachedSessionsAsync();
    const recentIds = sessions
      .slice()
      .sort(
        (a, b) =>
          (Date.parse(b.lastActivity || "") || 0) -
          (Date.parse(a.lastActivity || "") || 0),
      )
      .slice(0, LIVE_TRANSCRIPT_SCAN_SESSIONS)
      .map((session) => session.id);
    const [stored, indexed] = await Promise.all([
      searchStoredTranscripts(q, recentIds, req.signal),
      callSearchIndex("searchTranscripts", q, { limit: 50 }).catch(
        (error: unknown) => {
          console.warn(
            `[transcript-search] index unavailable: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        },
      ),
    ]);
    const matches = stored.matches.slice(0, 50);
    const matchedIds = new Set(matches.map((match) => match.id));
    for (const match of indexed ?? []) {
      if (matches.length >= 50) break;
      if (matchedIds.has(match.id)) continue;
      matches.push(match);
      matchedIds.add(match.id);
    }

    const byPath = new Map<string, string>(); // transcriptPath → sessionId
    for (const session of sessions) {
      if (
        session.transcriptPath &&
        !byPath.has(session.transcriptPath) &&
        (await mtimeMsOrNull(session.transcriptPath)) !== null
      )
        byPath.set(session.transcriptPath, session.id);
    }
    if (matches.length < 50) {
      for (const file of await ripgrepFiles(q, [...byPath.keys()])) {
        const id = byPath.get(file);
        if (!id || matchedIds.has(id)) continue;
        const snippet = await transcriptMatchSnippet(file, q);
        if (snippet) {
          matches.push({ id, snippet });
          matchedIds.add(id);
        }
        if (matches.length >= 50) break;
      }
    }
    return Response.json({
      matches,
      // An unavailable index searched only the newest sessions; a full page
      // may have more behind it.
      truncated: indexed === null || matches.length >= 50,
    });
  }

  // Every sub-agent this session spawned (pi task-tool children +
  // Claude-SDK subagent layout) — feeds the Agents tab's sub-agents card.
  {
    const m = path.match(/^\/api\/sessions\/(.+)\/subagents$/);
    if (m && req.method === "GET") {
      const session = await findSessionAsync(decodeURIComponent(m[1]));
      if (!session)
        return Response.json({ error: "Session not found" }, { status: 404 });
      return Response.json({
        subagents: session.transcriptPath
          ? await listSubagents(session.transcriptPath)
          : [],
        sessionRunning: session.isRunning,
      });
    }
  }

  // Sub-agent (Task/Agent) conversation for a session. The agentId is either
  // a Task tool_result's `agentId` (Claude SDK layout) or an pi child
  // session id (ses_…) from the task tool / the subagents list above.
  {
    const m = path.match(/^\/api\/sessions\/(.+)\/subagent\/([^/]+)$/);
    if (m && req.method === "GET") {
      const session = await findSessionAsync(decodeURIComponent(m[1]));
      if (!session)
        return Response.json({ error: "Session not found" }, { status: 404 });
      const agentId = decodeURIComponent(m[2]);
      const sub = session.transcriptPath
        ? await getSubagentTranscript(session.transcriptPath, agentId)
        : null;
      if (!sub)
        return Response.json({ error: "Sub-agent not found" }, { status: 404 });
      return Response.json({ ...sub, sessionRunning: session.isRunning });
    }
  }

  // Bulk-archive idle sessions
  if (path === "/api/sessions/archive-old" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const days = Math.max(1, parseInt(body.days) || 7);
    const count = await archiveOlderThan(
      await getSessionListSnapshotAsync(),
      days,
    );
    invalidateSessionsCache();
    return Response.json({ archived: count });
  }

  // Archive / unarchive a single session
  const archiveMatch = path.match(/^\/api\/sessions\/(.+)\/archive$/);
  if (archiveMatch && req.method === "POST") {
    const sessionId = decodeURIComponent(archiveMatch[1]);
    const session = await findSessionAsync(sessionId);
    if (!session)
      return Response.json({ error: "Session not found" }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    const archived = body.archived !== false;
    const { stoppedRun } = await setSessionArchivedState(session, archived);
    return Response.json({ ok: true, stoppedRun });
  }

  // Rename a session (manual display title; empty/blank clears it back to
  // the derived title). Works for any source via the override registry.
  const titleMatch = path.match(/^\/api\/sessions\/(.+)\/title$/);
  if (titleMatch && req.method === "PUT") {
    const sessionId = decodeURIComponent(titleMatch[1]);
    const session = await findSessionAsync(sessionId);
    if (!session)
      return Response.json({ error: "Session not found" }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    const title =
      typeof body?.title === "string" ? body.title.trim().slice(0, 80) : "";
    await executeSessionProjection(sessionId, "title_override", () =>
      setTitleOverride(sessionId, title || null),
    );
    await publishSessionChange(sessionId);
    return Response.json({ ok: true });
  }

  // Set (or clear) a session's manual sidebar-lane. `status` is one of the
  // lane keys (needsinput/inprogress/review/merged/pending); null/invalid
  // clears the override back to the derived lane.
  const statusMatch = path.match(/^\/api\/sessions\/(.+)\/status$/);
  if (statusMatch && req.method === "PUT") {
    const sessionId = decodeURIComponent(statusMatch[1]);
    const session = await findSessionAsync(sessionId);
    if (!session)
      return Response.json({ error: "Session not found" }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    const status = isManualStatus(body?.status) ? body.status : null;
    await executeSessionProjection(sessionId, "status_override", () =>
      setStatusOverride(sessionId, status),
    );
    await publishSessionChange(sessionId);
    return Response.json({ ok: true });
  }

  // Set (or clear) a session's review request — the info panel's Reviewer
  // picker. `reviewer` is a teammate display name or configured review-team
  // GitHub spec; null/empty clears the
  // request. Setting one sends the reviewer a "needs your review"
  // notification (src/server/notifications.ts).
  const reviewMatch = path.match(/^\/api\/sessions\/(.+)\/review$/);
  if (reviewMatch && req.method === "PUT") {
    const sessionId = decodeURIComponent(reviewMatch[1]);
    const session = await findSessionAsync(sessionId);
    if (!session)
      return Response.json({ error: "Session not found" }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    const by = requestUser(ctx, body?.by).slice(0, 40);
    const result =
      typeof body?.accept === "boolean"
        ? await acceptSessionReview(session, sessionId, body.accept, by)
        : await setSessionReviewer({
            session,
            sessionId,
            reviewer:
              typeof body?.reviewer === "string"
                ? body.reviewer.trim().slice(0, 120)
                : "",
            by,
            repo: body?.repo,
            credential: githubMutationCredential(ctx),
          });
    if (!result.ok)
      return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ ok: true });
  }

  // One session, in the shape the list would have given it.
  //
  // Until now the list WAS the only source of a session object, which is why
  // dropping rows from it (the ?archived= slices above) needs somewhere else
  // to go: a client that no longer carries every archived session can still
  // open one and get the whole thing. Alias-aware, because a session keeps
  // its historical ids and a link may name one of those.
  //
  // Last in the family on purpose — every more specific /api/sessions/…
  // route, here and in the modules ahead of this one, has already had its
  // refusal.
  {
    const m = path.match(/^\/api\/sessions\/([^/]+)$/);
    if (m && req.method === "GET") {
      const sessionId = decodeURIComponent(m[1]);
      const session = await findSessionAsync(sessionId);
      if (!session)
        return Response.json({ error: "Session not found" }, { status: 404 });
      return Response.json(await sessionDetail(session), {
        headers: { "Cache-Control": "private, no-cache" },
      });
    }
  }

  // Delete a session (+ optional worktree cleanup)
  if (path.match(/^\/api\/sessions\/(.+)$/) && req.method === "DELETE") {
    const sessionId = decodeURIComponent(
      path.match(/^\/api\/sessions\/(.+)$/)![1],
    );
    const session = await findSessionAsync(sessionId);
    if (!session)
      return Response.json({ error: "Session not found" }, { status: 404 });

    const cleanWorktree = url.searchParams.get("worktree") === "true";
    // Purge any transcript-v2 store rows for a deleted session. Guarded on
    // the DB file existing — NOT the flag — so a kill-switch window can't
    // leave resurrectable rows behind for deterministic session ids
    // (bks-ghpr-*). Best-effort: a store hiccup must never block deletion.
    const purgeTranscriptRows = async (id: string) => {
      try {
        await deleteSessionTranscript(id);
      } catch {}
      try {
        await removeFromSearchIndex(`session:${id}`);
      } catch {}
      try {
        await callSearchIndex("removeTranscript", id);
      } catch {}
      await deleteCanvas(id).catch(() => {});
    };
    // Every deletion step works on the record as it stands once the lifecycle
    // lane is held, not on the one this request found before it waited: a
    // checkpoint that finished meanwhile recorded its ref on the session,
    // and a deletion still holding the earlier copy would leave that ref,
    // uncommitted files included, on origin for good.
    const finishDeletion = async (session: UnifiedSession) => {
      // Runner workspace deletion is opt-in on the Runner. It remains
      // best-effort so an offline machine never blocks deleting a session.
      if (session.runner && session.repo && session.worktreeDir) {
        void cleanupRunnerWorkspace({
          runnerId: session.runner.id,
          sessionId: session.id,
          repo: session.repo,
          workspacePath: session.worktreeDir,
          user: session.createdBy || undefined,
        }).catch((error) =>
          console.warn(
            `[runners] Workspace retained after deleting ${session.id}:`,
            error,
          ),
        );
      }
      await purgeTranscriptRows(session.id);
      // Deletion already owns this session lock. Publish after it releases.
      void publishSessionChange(session.id);
      // Tear down the session's sandbox (container + engine-state volumes,
      // and in volume-workspace mode the workspace volume itself; that data
      // loss is the mode's documented contract). Best-effort and detached:
      // a docker hiccup must never block the delete.
      destroySessionSandbox(session, "delete");
      // A setup still installing into this checkout would otherwise outlive
      // the session (and race the worktree removal below). The reaper
      // retries when this fails.
      await import("../worktree-setup")
        .then(({ stopSessionWorktreeSetup }) =>
          stopSessionWorktreeSetup(session),
        )
        .catch((error) =>
          console.warn(
            `[worktree-setup] delete cleanup failed for ${session.id}:`,
            error,
          ),
        );
      // The hidden checkpoint ref on origin goes with the session; an
      // archived session keeps it because it may be the only copy of its work.
      // Awaited on the lifecycle lane this deletion holds, so no checkpoint
      // still queued behind the last turn can push the ref back afterwards
      // (it finds no session and skips). Best-effort: a refused push is
      // logged there and never blocks the delete.
      await deleteSessionCheckpoint(session).catch(() => {});
      // If that was the workspace's last session, delete the workspace too.
      // Otherwise auto-wrapped 1:1 workspaces linger as undeletable empty
      // sidebar rows. PR-backed workspaces (`key`) stay because they regroup new
      // sessions for the same PR.
      if (session.workspaceId) {
        const ws = await getWorkspace(session.workspaceId);
        const members = (await getSessionListSnapshotAsync()).filter(
          (s) => s.id !== session.id && s.workspaceId === session.workspaceId,
        );
        if (ws && !ws.key && members.length === 0) await deleteWorkspace(ws.id);
      }
      if (cleanWorktree && session.worktreeDir && session.branch) {
        await removeWorktree(
          session.branch,
          (await repoForPath(session.worktreeDir)).id,
        );
        // A session can span repos, and each one it spans has a checkout
        // of its own. Cleaning up only the first would leave the rest on
        // disk for the reaper to find days later.
        for (const attached of session.attachedRepos || [])
          if (attached.branch)
            await removeWorktree(attached.branch, attached.repo);
      }
    };

    // An older delete path could write the permanent tombstone before removing
    // the session file. That leaves a visible ghost which the mailbox correctly
    // refuses to mutate. Finish that already-authorized deletion without trying
    // to re-enter its permanently closed mailbox.
    const recoverTombstonedDeletion = () =>
      withSessionLifecycleLane(session.id, async () => {
        try {
          const ghost = (await findSessionAsync(session.id)) ?? session;
          await removeTombstonedSessionArtifacts(ghost);
          await finishDeletion(ghost);
          return Response.json({ ok: true });
        } catch (e: any) {
          return Response.json({ error: e.message }, { status: 500 });
        }
      });
    if (await sessionTombstoneState(session.id))
      return recoverTombstonedDeletion();

    const deleteRequestId = `delete:${session.id}`;
    let deleteExecuting = false;
    let deletePhysicalFinished = false;
    try {
      const plan = await sessionGatewayCommand({
        op: "request",
        sessionId: session.id,
        requestId: deleteRequestId,
        operation: "delete_session",
        identity: { cleanWorktree },
      });
      if (plan.status === "in_progress")
        throw Object.assign(
          new Error("Session deletion is already in progress"),
          {
            retryable: true,
          },
        );
      if (plan.status === "completed") {
        const replay = plan.result as { status: number; body: unknown };
        return Response.json(replay.body, { status: replay.status });
      }
      deleteExecuting = true;
      // Deletion is a Sandbox lifecycle operation like a move or a rebuild:
      // it runs on the session's lifecycle lane so it waits for a checkpoint
      // or move already in flight, and one queued behind it finds no session
      // and refuses instead of acting on the deleted one. The mutation lock
      // is taken inside the lane, the same order every lifecycle operation
      // uses when it writes the session record.
      const result = await withSessionLifecycleLane(session.id, () =>
        withSessionMutationLock(session.id, async () => {
          try {
            // The lane may have been held by a checkpoint or a move; what
            // they wrote is what gets deleted. A session gone meanwhile has
            // been deleted by someone else, which is the outcome asked for.
            const current = await findSessionAsync(session.id);
            if (!current) return { status: 200, body: { ok: true } };
            const runIds = [
              current.claudeSessionId,
              current.codexThreadId,
              current.id,
            ];
            if (
              runIds.some((id) => !!id && isAgentSessionBusy(id!)) &&
              !(await cancelAgentRunAndWait(runIds))
            ) {
              return {
                status: 409,
                body: {
                  error:
                    "The session is still stopping. Retry deletion shortly.",
                },
              };
            }
            // Local Portals are their own detached process groups. Stop them before
            // deleting session metadata or optionally removing the worktree.
            if (current.runner)
              await dropRunnerPortalRoutes(
                current.id,
                current.runner.id,
                current.startedBy || undefined,
              );
            else if (current.worktreeDir && !current.sandbox?.sandboxId)
              await stopAllPortalServices({
                sessionId: current.id,
                worktreeDir: current.worktreeDir,
              });
            // The serialized delete must remove the file before its permanent tombstone.
            // Tombstoning first drops this active kernel from the map, so deleteSession's
            // nested compatibility write re-enters through a fresh kernel and is fenced
            // as a late writer, leaving a visible but immutable ghost session behind.
            await deleteSession(current);
            await tombstoneSessionKernel(current.id);
            await finishDeletion(current);
            return { status: 200, body: { ok: true } };
          } catch (e: any) {
            return { status: 500, body: { error: e.message } };
          }
        }),
      );
      deletePhysicalFinished = true;
      await sessionGatewayCommand({
        op: "complete",
        sessionId: session.id,
        requestId: deleteRequestId,
        operation: "delete_session",
        result,
      });
      return Response.json(result.body, { status: result.status });
    } catch (error) {
      if (deleteExecuting && !deletePhysicalFinished)
        await sessionGatewayCommand({
          op: "fail",
          sessionId: session.id,
          requestId: deleteRequestId,
          operation: "delete_session",
          error: error instanceof Error ? error.message : String(error),
          retryable: true,
        });
      // A concurrent delete can write the tombstone after the check above but
      // before this request reaches the mailbox. Treat that race as the same
      // idempotent recovery instead of surfacing a false failure.
      if (await sessionTombstoneState(session.id))
        return recoverTombstonedDeletion();
      throw error;
    }
  }

  return undefined;
}
