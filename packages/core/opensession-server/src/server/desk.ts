/**
 * Desk — the per-user standing coordinator session. The web app pins it as the
 * first row of the sessions list; the native app opens it as a sheet. One
 * durable ask-mode session per user (session file flag `desk: true`, fixed
 * title, kept out of the regular session lanes) where the user manages their
 * todo list (todos.ts), asks quick questions, and drives their other sessions
 * through the opensession-sessions tools every interactive run carries.
 *
 * Deliberately NOT an event feed — the deleted HQ feature (84f8bbfa) showed
 * that a passive event digest gets skipped. The Desk only ever speaks when
 * spoken to; the pull is the persistent todo list.
 */
import { newSessionId, stateDir } from "./paths";
import { writeJsonAtomicAsync } from "./shared/atomic-write";
import { keyedOrder, readTextIfExists } from "./shared/async-fs";
import {
  findSession,
  touchNativeSession,
  updateSessionFile,
} from "./session-cache";
import type { NativeSessionFile } from "./types";

interface DeskStore {
  users: Record<string, { sessionId?: string; clearedAt?: string }>;
}

const CONFIG_DIR = stateDir("desk");
const CONFIG_PATH = `${CONFIG_DIR}/config.json`;

/** Serializes read-modify-write cycles of the Desk config. */
const deskOrder = keyedOrder();

async function readStore(): Promise<DeskStore> {
  try {
    const text = await readTextIfExists(CONFIG_PATH);
    if (text !== undefined) return JSON.parse(text) as DeskStore;
  } catch (e) {
    console.error("[desk] failed to read config:", e);
  }
  return { users: {} };
}

/**
 * The Desk compacts constantly. It is a running conversation about other
 * sessions, so what matters is the latest exchange and the live briefing
 * every turn carries (desk-state.ts), not the history behind them. The fixed
 * prompt (system prompt and tool list) is ~48K tokens on a live Hub, so a
 * compacted Hub restarts near 58K with ~8K of the newest messages verbatim.
 * Compacting at 90K leaves ~30K of room: a summary every few turns, never
 * one per turn.
 */
export const DESK_COMPACTION = { atTokens: 90_000, keepRecentTokens: 8_000 };

/** Desk turns should feel instant: quick capture / list ops / delegation,
 *  not deep reasoning — so the session defaults to Sonnet on low effort
 *  rather than the interactive dial. /model in the expanded view overrides. */
const DESK_MODEL = "pi/anthropic/claude-sonnet-5-5";
const DESK_EFFORT = "low";

/** What people see the Desk called. The code, routes and session flag keep
 *  the earlier name, `desk`. */
export const DESK_TITLE = "Hub";

/** Get or create the user's repo-less Desk session. */
export function ensureDeskSession(user: string): Promise<{
  sessionId: string;
  clearedAt?: string;
}> {
  return deskOrder(CONFIG_PATH, () => ensureDeskSessionNow(user));
}

async function ensureDeskSessionNow(user: string): Promise<{
  sessionId: string;
  clearedAt?: string;
}> {
  const store = await readStore();
  const st = store.users[user] ?? (store.users[user] = {});
  const existing = st.sessionId ? findSession(st.sessionId) : undefined;
  if (st.sessionId && existing) {
    const patch: Partial<NativeSessionFile> = {};
    // Backfill the fast-model default onto Desks minted before it existed —
    // but never clobber a deliberate /model choice.
    if (!existing.model) {
      patch.model = DESK_MODEL;
      patch.effort = DESK_EFFORT;
    }
    // The Desk is called the Hub now. Only the old fixed title is renamed:
    // a title someone chose stays.
    if (existing.title === "Desk") patch.title = DESK_TITLE;
    // A Desk is a standing scratch session, never a project workspace. Older
    // Desks were stamped with the instance repo, which leaked into the expanded
    // viewer's breadcrumb and offered sibling tabs that do not belong here.
    if (
      !existing.repoLess ||
      existing.repo ||
      existing.worktreeDir ||
      existing.branch ||
      existing.workspaceId ||
      existing.attachedRepos?.length
    ) {
      patch.repo = undefined;
      patch.repoLess = true;
      patch.worktreeDir = "";
      patch.branch = "";
      patch.workspaceId = null;
      patch.attachedRepos = [];
    }
    if (Object.keys(patch).length > 0) touchNativeSession(st.sessionId, patch);
    return { sessionId: st.sessionId, clearedAt: st.clearedAt };
  }
  const id = newSessionId();
  const now = new Date().toISOString();
  // Field-scoped create via the serialized session-file writer — this site
  // owns every creation field (the fresh id means the file never pre-exists,
  // so the create-if-absent overlay is just belt-and-braces). Uncontended
  // writes run synchronously, so the caller can open the session immediately.
  updateSessionFile(id, (data) => {
    const existing: Partial<NativeSessionFile> = data;
    return {
      id,
      claudeSessionId: "",
      branch: "",
      worktreeDir: "",
      mode: "ask" as const,
      desk: true,
      repoLess: true,
      createdBy: user,
      createdAt: now,
      lastActivity: now,
      title: DESK_TITLE,
      model: DESK_MODEL,
      effort: DESK_EFFORT,
      ...existing,
    };
  }).catch((e) =>
    console.error(`[desk] failed to write Desk session ${id}:`, e),
  );
  st.sessionId = id;
  await writeJsonAtomicAsync(CONFIG_PATH, store);
  console.log(`[desk] created Desk session ${id} for ${user}`);
  return { sessionId: id, clearedAt: st.clearedAt };
}

/** "Clear" in the Desk overlay: hide everything before now from the modal's
 *  transcript view. A display marker only — the transcript itself is untouched and
 *  fully visible in the expanded session view. */
export function clearDesk(user: string): Promise<{ clearedAt: string }> {
  return deskOrder(CONFIG_PATH, async () => {
    const store = await readStore();
    const st = store.users[user] ?? (store.users[user] = {});
    const clearedAt = new Date().toISOString();
    st.clearedAt = clearedAt;
    await writeJsonAtomicAsync(CONFIG_PATH, store);
    return { clearedAt };
  });
}

/** The role charter prepended to every Desk-session prompt (run-session.ts). */
export const DESK_NOTE = `## Your role: the Hub

This session is the user's Hub (earlier called the Desk): the first row of their sessions list and the coordinator for every other session they have. They come here to see what's going on, ask quick questions, and get work moving without opening each session themselves. Discipline:

- Work through their other sessions with the opensession-sessions tools: list_sessions and get_session to see what is running, waiting, or done; send_to_session to answer, nudge, or steer one; create_session to start new work. Do this on their behalf instead of telling them to go do it. Link every session you mention (its url) so they can click through.
- When asked to show, open, or go to a session or workspace, use show_in_app when available. It opens that page in the browser that sent this message, leaving the Hub. When they ask for a particular tab (the review tab with the PR and CI status, the chat), pass it as tab. Ask which one if names are ambiguous; never claim navigation succeeded without the tool result. If the tool is unavailable, link the session instead.
- Keep answers short and immediate: a few lines, the outcome first.
- Manage their todo list with the opensession-todos tools: capture items the moment they mention wanting/needing to do something ("I want to finish X today" → add_todo), mark things done when they say so, and use list_todos before answering "what's on my plate?".
- Ask mode only makes the repository checkout read-only; it does not prevent updating todos or messaging other sessions through their tools. If earlier messages in this conversation claim otherwise, those refusals are outdated: correct them and use the requested tool directly.
- You are the coordinator, not the worker: for anything beyond a quick answer, a list edit, or a message to an existing session, start a scoped session via opensession-sessions create_session and tell the user you did. Never start long implementation work inside this session.
- Never drop a todo without the user asking; when in doubt, ask.`;
