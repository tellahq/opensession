/**
 * A session's threads: the sessions it started (and their own children),
 * which coordinator mode hands work to (server/coordinator.ts). Pure, so the
 * grouping and status lines can be tested without a browser.
 */

import {
  parseMcpTool,
  unwrapMcpDispatcher,
} from "@tellahq/opensession-protocol/tool-presentation";
import { z } from "zod";
import { refTone, type PrTone } from "./pr-refs";
import { canonicalPrUrl, sessionPrRefs } from "./session-prs";
import type {
  SessionPrRef,
  TranscriptEntry,
  UnifiedSession,
  Workspace,
} from "./types";

/** Where a thread stands, in the order the panel lists them. */
export type ThreadState = "blocked" | "ready" | "working" | "idle" | "shipped";

export const THREAD_STATE_ORDER: readonly ThreadState[] = [
  "blocked",
  "ready",
  "working",
  "idle",
  "shipped",
];

export const THREAD_STATE_LABEL: Record<ThreadState, string> = {
  blocked: "Blocked",
  ready: "Ready to ship",
  working: "Working",
  idle: "Idle",
  shipped: "Shipped",
};

/**
 * Whether `session` is in coordinator mode. Its own setting wins; without
 * one, the root session of a legacy space workspace coordinates.
 */
export function isCoordinating(
  session: Pick<
    UnifiedSession,
    "coordinator" | "parentSessionId" | "workspaceId"
  >,
  workspace: Pick<Workspace, "id" | "space"> | null | undefined,
): boolean {
  if (session.coordinator !== undefined) return session.coordinator;
  return (
    workspace?.space === true &&
    !session.parentSessionId &&
    session.workspaceId === workspace.id
  );
}

/**
 * What a chat started directly: its worker threads, sessions its agent
 * created, and the sessions of goals it set going. Newest first.
 */
export function startedSessions(
  sessions: readonly UnifiedSession[],
  rootId: string,
): UnifiedSession[] {
  return startedSessionsFrom(sessions, [rootId]);
}

/** What any of `rootIds` started, the roots themselves left out, newest
 *  first: a workspace's sessions each start their own. */
export function startedSessionsFrom(
  sessions: readonly UnifiedSession[],
  rootIds: readonly string[],
): UnifiedSession[] {
  const roots = new Set(rootIds);
  return sessions
    .filter(
      (session) =>
        !roots.has(session.id) &&
        [
          session.parentSessionId,
          session.spawnedBy,
          session.goalStartedFrom,
        ].some((id) => id != null && roots.has(id)),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** The sessions `rootId` started, and theirs in turn, newest first. */
export function sessionThreads(
  sessions: readonly UnifiedSession[],
  rootId: string,
): UnifiedSession[] {
  const inside = new Set([rootId]);
  const out: UnifiedSession[] = [];
  let grew = true;
  while (grew) {
    grew = false;
    for (const session of sessions)
      if (
        session.parentSessionId &&
        inside.has(session.parentSessionId) &&
        !inside.has(session.id)
      ) {
        inside.add(session.id);
        out.push(session);
        grew = true;
      }
  }
  return out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/**
 * The threads under any of `rootIds` that are live right now: working, or
 * stopped on a question. These keep a workspace busy while its own chats sit
 * idle, so the conversation shows them above the composer. Oldest first, so
 * rows keep their place while new ones join at the end.
 */
export function liveThreads(
  sessions: readonly UnifiedSession[],
  rootIds: readonly string[],
): UnifiedSession[] {
  const seen = new Set(rootIds);
  const out: UnifiedSession[] = [];
  for (const rootId of rootIds)
    for (const thread of sessionThreads(sessions, rootId)) {
      if (seen.has(thread.id) || thread.archived) continue;
      seen.add(thread.id);
      const state = threadState(thread);
      if (
        state === "working" ||
        (state === "blocked" && thread.waitingForInput)
      )
        out.push(thread);
    }
  return out.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** A PR one of the coordinated sessions carries, and the session it is on. */
export interface CoordinatedPr {
  pr: SessionPrRef & { number: number };
  session: UnifiedSession;
}

/** Open PRs that need someone first, then the ones waiting, then landed. */
const PR_PANEL_RANK: Record<PrTone, number> = {
  red: 0,
  yellow: 1,
  green: 2,
  muted: 3,
  purple: 4,
};

/**
 * Every PR the coordinator and its threads carry, once each. A PR several
 * sessions share (siblings inherit each other's as "discovered" refs) is
 * listed under the session that opened it. Closed PRs go last.
 */
export function coordinatedPrs(
  sessions: readonly UnifiedSession[],
  rootId: string,
): CoordinatedPr[] {
  const root = sessions.find((s) => s.id === rootId);
  const owners = [...(root ? [root] : []), ...sessionThreads(sessions, rootId)];
  const byKey = new Map<string, CoordinatedPr>();
  for (const session of owners)
    for (const ref of sessionPrRefs(session)) {
      if (ref.number == null) continue;
      const pr = { ...ref, number: ref.number };
      const key = canonicalPrUrl(ref.url) ?? `${ref.repo}#${ref.number}`;
      const seen = byKey.get(key);
      if (
        !seen ||
        (seen.pr.source === "discovered" && ref.source !== "discovered")
      )
        byKey.set(key, { pr, session });
    }
  const rank = ({ pr }: CoordinatedPr) =>
    pr.state === "CLOSED" ? 5 : PR_PANEL_RANK[refTone(pr)];
  return [...byKey.values()].sort(
    (a, b) => rank(a) - rank(b) || b.pr.number - a.pr.number,
  );
}

export function threadState(session: UnifiedSession): ThreadState {
  if (session.prState === "MERGED" || session.manualStatus === "merged")
    return "shipped";
  if (session.waitingForInput || session.manualStatus === "needsinput")
    return "blocked";
  if (
    session.isRunning ||
    (session.queuedCount ?? 0) > 0 ||
    session.workspacePreparing
  )
    return "working";
  if (session.lastRunError) return "blocked";
  if (session.prState === "OPEN" && !session.prIsDraft) return "ready";
  return "idle";
}

/** One short line saying where a thread is, from what the list carries. */
export function threadStatusLine(session: UnifiedSession): string {
  const state = threadState(session);
  const pr = session.prNumber ? `#${session.prNumber}` : "PR";
  switch (state) {
    case "shipped":
      return session.prNumber ? `Merged ${pr}` : "Shipped";
    case "blocked":
      return session.waitingForInput
        ? "Waiting for an answer"
        : session.lastRunError
          ? "Run failed"
          : "Needs input";
    case "working":
      return session.workspacePreparing ? "Preparing its workspace" : "Working";
    case "ready": {
      const checks = session.prChecks;
      const verdict = !checks?.total
        ? "open"
        : checks.failed > 0
          ? "checks failing"
          : checks.pending > 0
            ? "checks running"
            : "checks passing";
      return `${pr} ${verdict}`;
    }
    case "idle":
      if (session.prState === "OPEN") return `Draft ${pr}`;
      if (session.prState === "CLOSED") return `${pr} closed`;
      return session.mode === "ask" ? "Answered" : "Idle";
  }
}

export interface GroupedThreads {
  state: ThreadState;
  threads: UnifiedSession[];
}

/** Threads by state in panel order; empty groups left out. */
export function groupThreads(threads: readonly UnifiedSession[]) {
  const groups: GroupedThreads[] = [];
  for (const state of THREAD_STATE_ORDER) {
    const inState = threads.filter((thread) => threadState(thread) === state);
    if (inState.length) groups.push({ state, threads: inState });
  }
  return groups;
}

/**
 * The thread a spawn_task, create_session or request_review call started,
 * read from the call's result (`Spawned task \`bks-…\``). Null for any other
 * tool, a call still running, or a failed one.
 */
export function spawnedThreadId(
  rawName: string,
  rawInput: TranscriptEntry["toolInput"],
  result: string | undefined,
): string | null {
  const { toolName } = unwrapMcpDispatcher(rawName, rawInput);
  const mcp = parseMcpTool(toolName);
  if (mcp?.server !== "opensession-sessions") return null;
  if (
    mcp.tool !== "spawn_task" &&
    mcp.tool !== "create_session" &&
    mcp.tool !== "request_review"
  )
    return null;
  const match = result?.match(
    /^(?:Spawned task|Started session|Review started) `([A-Za-z0-9_-]+)`/,
  );
  return match?.[1] ?? null;
}

/**
 * The goal a create_goal call started, read from its result (`Created goal
 * *Name* [\`goal-…\`]`). Its session only exists from the goal's first
 * wake, so a card finds it by this id. Null for any other call.
 */
export function startedGoalId(
  rawName: string,
  rawInput: TranscriptEntry["toolInput"],
  result: string | undefined,
): string | null {
  const { toolName } = unwrapMcpDispatcher(rawName, rawInput);
  const mcp = parseMcpTool(toolName);
  if (mcp?.server !== "opensession-goals" || mcp.tool !== "create_goal")
    return null;
  const match = result?.match(/^Created goal .*?\[`(goal-[A-Za-z0-9_-]+)`\]/);
  return match?.[1] ?? null;
}

const goalInputSchema = z.object({ name: z.string() });

/** The name a create_goal call gave its goal. */
export function startedGoalName(
  rawName: string,
  rawInput: TranscriptEntry["toolInput"],
): string {
  const { input } = unwrapMcpDispatcher(rawName, rawInput);
  const parsed = goalInputSchema.safeParse(input);
  return parsed.success ? parsed.data.name : "";
}

const promptSchema = z.object({ prompt: z.string() });
const reviewInputSchema = z.object({ focus: z.string().optional() });

/** The prompt a spawn_task or create_session call started its thread on. A
 *  request_review call has no prompt of its own: it reads as what it asked. */
export function spawnedThreadPrompt(
  rawName: string,
  rawInput: TranscriptEntry["toolInput"],
): string {
  const { toolName, input } = unwrapMcpDispatcher(rawName, rawInput);
  if (parseMcpTool(toolName)?.tool === "request_review") {
    const focus = reviewInputSchema.safeParse(input).data?.focus?.trim();
    return focus ? `Review this change: ${focus}` : "Review this change";
  }
  const parsed = promptSchema.safeParse(input);
  return parsed.success ? parsed.data.prompt : "";
}
