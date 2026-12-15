/**
 * Which files belong in one session's Changes diff.
 *
 * A worktree one session owns needs no scoping: its diff is the session's
 * work. A checkout several conversations edit at once is different. The repo's
 * shared main checkout is the old case; a workspace whose chats share one
 * branch worktree is the common one now. There the raw diff is everyone's,
 * and a chat that changed nothing showed another chat's edits as its own.
 *
 * In a shared tree the diff is scoped to the files this session's tool calls
 * wrote (sessionTouchedPaths), plus those of the workers it started in the
 * same tree, since an orchestrator's work is its workers' edits.
 */
import { resolve } from "path";
import { getCachedSessionsAsync } from "./session-cache";
import { sessionTouchedPaths, type TouchedSessionRef } from "./session-touched";
import type { UnifiedSession } from "./types";
import { isSharedCheckoutDir } from "./worktree";

type ScopeRow = Pick<
  UnifiedSession,
  "id" | "worktreeDir" | "attachedRepos" | "parentSessionId" | "archived"
>;

function worksIn(row: ScopeRow, dir: string): boolean {
  if (row.worktreeDir && resolve(row.worktreeDir) === dir) return true;
  return !!row.attachedRepos?.some((r) => r.dir && resolve(r.dir) === dir);
}

/**
 * Whose writes count for `sessionId` in `dir`: null when no one else works
 * there (the whole diff is this session's), else the session and its
 * descendants that work in the same tree.
 */
export function diffAuthors(
  sessionId: string,
  dir: string,
  rows: readonly ScopeRow[],
): string[] | null {
  const target = resolve(dir);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const descends = (row: ScopeRow): boolean => {
    const seen = new Set<string>();
    for (let id = row.parentSessionId; id && !seen.has(id); ) {
      if (id === sessionId) return true;
      seen.add(id);
      id = byId.get(id)?.parentSessionId;
    }
    return false;
  };
  const authors = [sessionId];
  let shared = false;
  for (const row of rows) {
    if (row.id === sessionId || row.archived || !worksIn(row, target))
      continue;
    if (descends(row)) authors.push(row.id);
    else shared = true;
  }
  return shared ? authors : null;
}

/**
 * Repo-relative paths to scope `session`'s diff of `dir` to, or undefined for
 * the whole diff.
 */
export async function sessionDiffScope(
  session: TouchedSessionRef,
  dir: string,
): Promise<string[] | undefined> {
  if (await isSharedCheckoutDir(dir))
    return sessionTouchedPaths(session, dir);
  // No list (catalog unavailable): show the whole diff, as before scoping.
  const rows = await getCachedSessionsAsync("exclude").catch(() => null);
  if (!rows) return undefined;
  const authors = diffAuthors(session.id, dir, rows);
  if (!authors) return undefined;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const paths = await Promise.all(
    authors.map((id) =>
      sessionTouchedPaths(id === session.id ? session : byId.get(id)!, dir),
    ),
  );
  return [...new Set(paths.flat())];
}
