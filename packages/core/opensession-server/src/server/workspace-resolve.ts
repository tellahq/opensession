/**
 * Shared PR/ticket → Workspace resolution (adopt-don't-duplicate).
 *
 * A PR or Plain support ticket always resolves to exactly ONE workspace, but a
 * workspace can carry MANY PRs (one session can open several: primary branch +
 * attached repos + linked PRs) — so resolution never relies on the `ghpr-` /
 * `plain-` dedupe key alone: it also matches member sessions' PR refs and
 * worktree ownership before minting anything. The key marks provenance of
 * workspaces minted session-less from a PR/ticket (and hides them from the
 * Workspaces band until they gain a session); an adopted user workspace is
 * key-stamped only if it has no key yet.
 *
 * Used by the HTTP resolve endpoint (routes/workspace.ts), create_session /
 * automation session filing, and the github agent's per-PR grouping (run.ts)
 * so the UI and agents can never mint diverging workspaces for the same PR.
 */
import {
  createWorkspace,
  findWorkspaceByKey,
  getWorkspace,
  stampWorkspaceIdentity,
  updateWorkspace,
  type Workspace,
} from "./workspaces";
import {
  findSessionAsync,
  getCachedSessions,
  updateSessionFile,
} from "./session-cache";
import { getOpenPrSummaries, getRecentPrs } from "./sessions";
import { getPrsByRepo, trustedPrSessionId } from "./pr-cache";
import { indexedWorkspaceMembers } from "./session-list-store";
import { workspaceOwningWorktree } from "./session-repos";
import { getRepo, listWorktrees } from "./worktree";
import { prKey } from "../agents/github/constants";
import type { ExternalRef, UnifiedSession } from "./types";

/** What a PR number resolves to on GitHub: its head branch and title, and
 *  the session its trusted attribution footer names. */
type PrLookup = (
  ghRepo: string,
  number: number,
) => Promise<{ branch: string; title: string; sessionId?: string } | null>;

// Loaded lazily so resolving a known PR never pulls the GitHub client in.
const githubPrLookup: PrLookup = async (ghRepo, number) => {
  const { getPrAutomationDetails } = await import("./pr-info");
  const { sessionRefFromPrBody, trustedPrSessionId } =
    await import("./pr-cache");
  const pr = await getPrAutomationDetails(String(number), ghRepo);
  if (!pr?.headRefName) return null;
  const sessionId = trustedPrSessionId({
    author: pr.author,
    sessionRef: sessionRefFromPrBody(pr.body),
  });
  return {
    branch: pr.headRefName,
    title: pr.title,
    ...(sessionId ? { sessionId } : {}),
  };
};
let lookupPr: PrLookup = githubPrLookup;

export function __setPrLookupForTest(lookup: PrLookup | undefined): void {
  lookupPr = lookup ?? githubPrLookup;
}

type SessionLookup = (id: string) => Promise<UnifiedSession | undefined>;
let lookupSession: SessionLookup = findSessionAsync;

export function __setSessionLookupForTest(
  lookup: SessionLookup | undefined,
): void {
  lookupSession = lookup ?? findSessionAsync;
}
import { isNativeSessionId } from "./paths";

/** Does this session carry the PR (primary branch, attached repo, or link)? */
function sessionMatchesPr(
  s: UnifiedSession,
  repoId: string,
  branch: string,
  number?: number,
): boolean {
  if ((s.repo || getRepo().id) === repoId && !!s.branch && s.branch === branch)
    return true;
  const refMatch = (r: { repo: string; branch?: string; number?: number }) =>
    r.repo === repoId &&
    (r.branch === branch || (number !== undefined && r.number === number));
  return (
    (s.prs || []).some(refMatch) ||
    (s.attachedRepos || []).some(
      (r) => r.repo === repoId && r.branch === branch,
    ) ||
    (s.linkedPrs || []).some(refMatch)
  );
}

/** Newest-first by createdAt (resolution prefers the most recent linkage). */
function newestFirst(sessions: UnifiedSession[]): UnifiedSession[] {
  return [...sessions].sort(
    (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
  );
}

function prWorkspaceName(
  number: number | undefined,
  branch: string | undefined,
  title: string | undefined,
): string {
  return number !== undefined
    ? `#${number} ${(title || "").trim()}`.trim().slice(0, 120)
    : `PR ${branch}`.slice(0, 120);
}

/** Upgrade only the exact placeholder minted when PR metadata was incomplete.
 * A person may rename any other PR workspace, and later resolves must preserve it. */
async function repairPrWorkspaceName(
  workspace: Workspace,
  number: number | undefined,
  branch: string | undefined,
  title: string | undefined,
): Promise<Workspace> {
  if (!title?.trim()) return workspace;
  const placeholders = [
    number !== undefined ? `#${number}` : null,
    branch ? `PR ${branch}`.slice(0, 120) : null,
  ];
  if (!placeholders.includes(workspace.name)) return workspace;
  return (
    (await updateWorkspace(workspace.id, {
      name: prWorkspaceName(number, branch, title),
    })) || workspace
  );
}

/**
 * Backfill `workspaceId` onto matching sessions that aren't filed under any
 * workspace yet (serialized field-scoped writes — a concurrent filing wins;
 * see the transcript-v2 §6 note in session-cache). Best-effort, never throws.
 */
function adoptSiblingSessions(
  workspaceId: string,
  predicate: (s: UnifiedSession) => boolean,
): void {
  for (const s of getCachedSessions()) {
    if (!isNativeSessionId(s.id) || s.workspaceId || s.archived) continue;
    if (!predicate(s)) continue;
    void updateSessionFile(s.id, (data) =>
      data.workspaceId ? data : { ...data, workspaceId },
    ).catch(() => {});
  }
}

/** A session a person works in, as opposed to a PR review/fix run. */
function personSession(s: UnifiedSession): boolean {
  return !s.archived && !s.automation && !s.id.startsWith("bks-ghpr-");
}

function hasPersonSession(workspaceId: string): boolean {
  return getCachedSessions().some(
    (s) => s.workspaceId === workspaceId && personSession(s),
  );
}

/**
 * The workspace of the session a PR's attribution footer names. A session
 * that opens a PR in a repo it never attached records no link to it, so the
 * footer is the only thing that says where the PR came from. Only a live
 * session filed under a workspace answers.
 */
async function footerSessionWorkspace(
  sessionId: string | undefined,
): Promise<Workspace | null> {
  if (!sessionId) return null;
  const session = await lookupSession(sessionId);
  if (!session?.workspaceId || !personSession(session)) return null;
  return getWorkspace(session.workspaceId);
}

/** Serialize concurrent resolves for the same target (double-click guard). */
const inflight = new Map<string, Promise<unknown>>();
async function serialized<T>(
  lockKey: string,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = inflight.get(lockKey) || Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  inflight.set(lockKey, tail);
  try {
    return await run;
  } finally {
    if (inflight.get(lockKey) === tail) inflight.delete(lockKey);
  }
}

export interface ResolvedWorkspace {
  workspace: Workspace;
  created: boolean;
  /**
   * The PR this resolve was about, normalized against the PR caches (a caller
   * with only a number gets the branch back, and the other way round). A
   * workspace carries many PRs, so the caller has to be told WHICH one it
   * asked for to open the review on it: the workspace record's own
   * branch/prNumber is the first PR filed here, not the one just clicked.
   */
  pr?: { repo: string; number?: number; branch?: string };
  /** The session the PR's trusted attribution footer names: the one that
   *  opened it. Absent for a PR made outside Open Session. */
  footerSessionId?: string;
}

/**
 * The session a PR opens in, or null when its workspace has none to show and
 * the caller starts one. A session is the unit of work, so a PR lands in the
 * conversation that holds its work, in this order:
 *
 * 1. the session that opened the PR (its footer), while it is live;
 * 2. the newest live session a person drove in the PR's workspace that
 *    carries it, or any they drove there when the workspace is the PR's own
 *    (a session started for the PR in a shared checkout records no branch);
 * 3. the session that opened the PR, archived: it still holds the work, and
 *    a new empty session beside it would hide that;
 * 4. the latest live run on the PR (an automation's, or a review run).
 */
export function pickPrSession(input: {
  sessions: UnifiedSession[];
  workspace: Pick<Workspace, "id" | "repo" | "prNumber" | "branch">;
  pr: { repo: string; number?: number; branch?: string };
  footerSession?: UnifiedSession | null;
}): string | null {
  const { sessions, workspace, pr, footerSession } = input;
  if (footerSession && !footerSession.archived) return footerSession.id;
  const carries = (s: UnifiedSession) =>
    !!pr.branch && sessionMatchesPr(s, pr.repo, pr.branch, pr.number);
  const people = newestFirst(
    sessions.filter((s) => s.workspaceId === workspace.id && personSession(s)),
  );
  const ownWorkspace =
    getRepo(workspace.repo).id === pr.repo &&
    ((pr.number !== undefined && workspace.prNumber === pr.number) ||
      (!!pr.branch && workspace.branch === pr.branch));
  const person = people.find(carries) ?? (ownWorkspace ? people[0] : undefined);
  if (person) return person.id;
  if (footerSession) return footerSession.id;
  // A review or fix run checks the PR out on a branch of its own, so its id
  // is what ties it to the PR.
  const runPrefix =
    pr.number !== undefined
      ? `bks-ghpr-${prKey(pr.number, getRepo(pr.repo).ghRepo)}-`
      : null;
  const run = sessions
    .filter(
      (s) =>
        !s.archived &&
        !personSession(s) &&
        (carries(s) || (!!runPrefix && s.id.startsWith(runPrefix))),
    )
    .sort((a, b) =>
      (b.lastActivity || "").localeCompare(a.lastActivity || ""),
    )[0];
  return run?.id ?? null;
}

/**
 * One open at a time per PR workspace: the second of two overlapping opens
 * waits for the first, and lands in the session it started.
 */
export function serializedPrOpen<T>(
  workspaceId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return serialized(`open:${workspaceId}`, fn);
}

/** `pickPrSession` for a resolved PR workspace, read from the live caches. */
export async function resolvedPrSessionId(
  resolved: ResolvedWorkspace,
): Promise<string | null> {
  if (!resolved.pr) return null;
  const footerSession = resolved.footerSessionId
    ? await lookupSession(resolved.footerSessionId)
    : null;
  // The workspace's own sessions come from the index, which a session
  // started a moment ago is already in; the cached list trails by its TTL
  // and would start a second one for the next click.
  const members = await indexedWorkspaceMembers(resolved.workspace.id);
  const memberIds = new Set(members.map((s) => s.id));
  return pickPrSession({
    sessions: [
      ...members,
      ...getCachedSessions().filter((s) => !memberIds.has(s.id)),
    ],
    workspace: resolved.workspace,
    pr: resolved.pr,
    // A review or fix run names the PR it works on, not one it opened.
    footerSession:
      footerSession && !footerSession.id.startsWith("bks-ghpr-")
        ? footerSession
        : null,
  });
}

/**
 * A session-less PR workspace still belongs in the active workspace payload
 * while its PR is open. The sidebar resolves a bare PR row before navigating;
 * without this exception the active-only workspace fetch immediately hid the
 * new record and the destination rendered “Workspace not found.”
 */
export function workspaceBacksOpenPr(
  workspace: Pick<Workspace, "repo" | "prNumber" | "branch" | "branches">,
  openPrs: Array<{ repo: string; number: number; branch: string }>,
  defaultRepoId: string,
): boolean {
  return openPrWorkspaceMatcher(openPrs, defaultRepoId)(workspace);
}

/**
 * workspaceBacksOpenPr for many workspaces against one open-PR list: index
 * the PRs once instead of scanning them per workspace. The sidebar's active
 * workspace list asked this of every workspace without live sessions, and the
 * nested scan held the gateway for 0.3-0.55 s per request (2026-11-05).
 */
export function openPrWorkspaceMatcher(
  openPrs: Array<{ repo: string; number: number; branch: string }>,
  defaultRepoId: string,
): (
  workspace: Pick<Workspace, "repo" | "prNumber" | "branch" | "branches">,
) => boolean {
  const byNumber = new Set<string>();
  const byBranch = new Set<string>();
  for (const pr of openPrs) {
    byNumber.add(`${pr.repo}\u0000${pr.number}`);
    byBranch.add(`${pr.repo}\u0000${pr.branch}`);
  }
  return (workspace) => {
    const repo = workspace.repo || defaultRepoId;
    // A thread's or stacked tab's branch (workspace.branches) keeps the
    // workspace active while its PR is open, as the primary's does.
    if (
      workspace.branches?.some((b) =>
        byBranch.has(`${b.repo || repo}\u0000${b.branch}`),
      )
    )
      return true;
    if (workspace.prNumber === undefined && !workspace.branch) return false;
    return workspace.prNumber !== undefined
      ? byNumber.has(`${repo}\u0000${workspace.prNumber}`)
      : byBranch.has(`${repo}\u0000${workspace.branch}`);
  };
}

/**
 * Resolve the one workspace for a PR. Lookup order (adopt before create):
 * dedupe key → newest PR-matching session's workspace → worktree owner →
 * the workspace of the session the PR's footer names → mint a session-less
 * `ghpr-` workspace. A keyed workspace with no session of its own (minted
 * by a review run before anything knew where the PR came from) gives way to
 * the footer session's workspace. Returns null when the PR can't be
 * normalized (unknown to the PR cache and the caller gave no branch).
 */
export async function resolvePrWorkspace(input: {
  repoId: string;
  number?: number;
  branch?: string;
  title?: string;
  createdBy: string;
}): Promise<ResolvedWorkspace | null> {
  const repoId = getRepo(input.repoId).id;
  return serialized(
    `pr:${repoId}:${input.number ?? ""}:${input.branch ?? ""}`,
    async () => {
      // Normalize number+branch+title from the PR caches when incomplete.
      let { number, branch, title } = input;
      const match = (p: { repo: string; number: number; branch: string }) =>
        p.repo === repoId &&
        (number !== undefined ? p.number === number : p.branch === branch);
      if (number === undefined || !branch) {
        const pr =
          getOpenPrSummaries().find(match) || getRecentPrs().find(match);
        if (pr) {
          number = pr.number;
          branch = pr.branch;
          title = title || pr.title;
        }
      }
      // The session named in the PR's footer, read lazily: most resolves
      // never need it. The PR caches parse it from the body; a PR they have
      // not seen yet (a review run starting as the PR opens) asks GitHub.
      let lookedUp: Awaited<ReturnType<PrLookup>> | undefined;
      // Read from the PR cache's own index: every resolve asks this, and
      // the recent-PR list is rebuilt and sorted on each call.
      const cachedFooterSession = () => {
        const byBranch = getPrsByRepo().get(repoId);
        if (!byBranch) return undefined;
        if (branch) {
          const cached = byBranch.get(branch);
          return cached && (number === undefined || cached.number === number)
            ? trustedPrSessionId(cached)
            : undefined;
        }
        if (number === undefined) return undefined;
        for (const cached of byBranch.values())
          if (cached.number === number) return trustedPrSessionId(cached);
        return undefined;
      };
      // A number the caches have never seen (an older PR, or one named in
      // prose) still needs its branch: without it the workspace has no Review
      // to show and opens on an empty composer. Ask GitHub; a PR it does not
      // know is not one to mint a workspace for.
      if (number !== undefined && !branch) {
        const ghRepo = getRepo(repoId).ghRepo;
        const found = ghRepo
          ? await lookupPr(ghRepo, number).catch(() => undefined)
          : undefined;
        if (found === null) return null;
        lookedUp = found;
        if (found) {
          branch = found.branch;
          title = title || found.title;
        }
      }
      if (number === undefined && !branch) return null;

      // Handed back to the caller so it can open the review on THIS PR rather
      // than on whichever one the workspace was minted from.
      const pr = {
        repo: repoId,
        ...(number !== undefined ? { number } : {}),
        ...(branch ? { branch } : {}),
      };
      // Every answer names the session that opened the PR when one is known,
      // so the caller can open the PR in it.
      const done = (workspace: Workspace, created: boolean) => {
        const footerSessionId = cachedFooterSession() ?? lookedUp?.sessionId;
        return {
          workspace,
          created,
          pr,
          ...(footerSessionId ? { footerSessionId } : {}),
        };
      };

      const key =
        number !== undefined
          ? `ghpr-${prKey(number, getRepo(repoId).ghRepo)}`
          : null;
      const stamp = {
        ...(key ? { key } : {}),
        ...(number !== undefined ? { prNumber: number } : {}),
        ...(branch ? { branch } : {}),
        // The PR's repo travels with its branch. A workspace minted by a session
        // in another repo (cross-repo work through an attached repo) keeps that
        // session's repo otherwise, and the pair then describes a branch that
        // does not exist where it says it does.
        repo: repoId,
      };
      const matches = (s: UnifiedSession) =>
        !!branch && sessionMatchesPr(s, repoId, branch, number);

      // 1. Provenance key (workspaces minted from this PR before).
      const byKey = key ? await findWorkspaceByKey(key) : null;
      if (byKey && !hasPersonSession(byKey.id)) {
        const footer = await footerSessionWorkspace(cachedFooterSession());
        if (footer && footer.id !== byKey.id) return done(footer, false);
      }
      if (byKey) {
        const stamped =
          (await stampWorkspaceIdentity(byKey.id, stamp)) || byKey;
        const named = await repairPrWorkspaceName(
          stamped,
          number,
          branch,
          title,
        );
        adoptSiblingSessions(named.id, matches);
        return done(named, false);
      }

      // 2. A session already carrying this PR that's filed under a workspace.
      if (branch) {
        for (const s of newestFirst(
          getCachedSessions().filter((x) => !x.archived),
        )) {
          if (!s.workspaceId || !matches(s)) continue;
          const ws = await getWorkspace(s.workspaceId);
          if (!ws) continue;
          const stamped = (await stampWorkspaceIdentity(ws.id, stamp)) || ws;
          adoptSiblingSessions(stamped.id, matches);
          return done(stamped, false);
        }
        // 3. A workspace owning the PR head branch's worktree.
        const wt = (await listWorktrees(repoId)).find(
          (w) => w.branch === branch,
        );
        const owner = wt ? await workspaceOwningWorktree(wt.path) : null;
        if (owner) {
          const stamped =
            (await stampWorkspaceIdentity(owner.id, stamp)) || owner;
          adoptSiblingSessions(stamped.id, matches);
          return done(stamped, false);
        }
      }

      // 4. The workspace of the session that opened the PR, per its footer.
      // Consulted after the branch-based matches because a session that opened
      // a PR elsewhere (another repo, a second branch) is not on its branch.
      let footerSessionId = cachedFooterSession();
      if (!footerSessionId && number !== undefined && lookedUp === undefined) {
        const ghRepo = getRepo(repoId).ghRepo;
        lookedUp = ghRepo
          ? await lookupPr(ghRepo, number).catch(() => undefined)
          : undefined;
      }
      footerSessionId ??= lookedUp?.sessionId;
      const footer = await footerSessionWorkspace(footerSessionId);
      if (footer) return done(footer, false);

      // 5. Mint a session-less PR workspace (no worktreeDir — the first session
      // materializes it via the create_session fromPr path).
      const workspace = await createWorkspace({
        name: prWorkspaceName(number, branch, title),
        repo: repoId,
        createdBy: input.createdBy,
        ...(key ? { key } : {}),
        ...(number !== undefined ? { prNumber: number } : {}),
        ...(branch ? { branch } : {}),
      });
      adoptSiblingSessions(workspace.id, matches);
      return done(workspace, true);
    },
  );
}

/**
 * Resolve the one workspace for a Plain support thread. No Plain API
 * round-trip — the title comes from the clicked sidebar row / automation
 * event. Only the workspace catalog is awaited, so automation filing can
 * still use it inline.
 */
export async function resolvePlainWorkspace(input: {
  threadId: string;
  title?: string;
  createdBy: string;
}): Promise<ResolvedWorkspace> {
  const { threadId } = input;
  const key = `plain-${threadId}`;
  const matches = (s: UnifiedSession) => s.plainThreadId === threadId;

  const byKey = await findWorkspaceByKey(key);
  if (byKey) {
    adoptSiblingSessions(byKey.id, matches);
    return { workspace: byKey, created: false };
  }

  // A session already triaging this thread that's filed under a workspace
  // (prefer live sessions, newest first — matches resolvePlainTriageSession).
  const all = getCachedSessions().filter(matches);
  for (const s of newestFirst([
    ...all.filter((x) => !x.archived),
    ...all.filter((x) => x.archived),
  ])) {
    if (!s.workspaceId) continue;
    const ws = await getWorkspace(s.workspaceId);
    if (!ws) continue;
    const stamped =
      (await stampWorkspaceIdentity(ws.id, { key, plainThreadId: threadId })) ||
      ws;
    adoptSiblingSessions(stamped.id, matches);
    return { workspace: stamped, created: false };
  }

  const workspace = await createWorkspace({
    name: (input.title || "").trim().slice(0, 120) || "Support ticket",
    repo: getRepo().id,
    createdBy: input.createdBy,
    key,
    plainThreadId: threadId,
  });
  adoptSiblingSessions(workspace.id, matches);
  return { workspace, created: true };
}

/**
 * Resolve the one workspace for a generic feed item (a video, …) by its
 * ExternalRef. The generic sibling of resolvePlainWorkspace: dedupe key
 * `<kind>-<id>`, adopt a filed session already carrying the ref, else mint a
 * session-less workspace stamped with the ref (the feeds design).
 */
export async function resolveExternalWorkspace(input: {
  ref: ExternalRef;
  createdBy: string;
}): Promise<ResolvedWorkspace> {
  const { ref } = input;
  const key = `${ref.kind}-${ref.id}`;
  const matches = (s: UnifiedSession) =>
    (s.externalRefs || []).some((r) => r.kind === ref.kind && r.id === ref.id);

  const byKey = await findWorkspaceByKey(key);
  if (byKey) {
    adoptSiblingSessions(byKey.id, matches);
    return { workspace: byKey, created: false };
  }

  const all = getCachedSessions().filter(matches);
  for (const s of newestFirst([
    ...all.filter((x) => !x.archived),
    ...all.filter((x) => x.archived),
  ])) {
    if (!s.workspaceId) continue;
    const ws = await getWorkspace(s.workspaceId);
    if (!ws) continue;
    const stamped =
      (await stampWorkspaceIdentity(ws.id, { key, externalRef: ref })) || ws;
    adoptSiblingSessions(stamped.id, matches);
    return { workspace: stamped, created: false };
  }

  // Deliberately repo-less: feed-item workspaces start their sessions in
  // scratch mode (repo-less scratch dir), not in a repo checkout.
  const workspace = await createWorkspace({
    name: (ref.title || "").trim().slice(0, 120) || `${ref.kind} ${ref.id}`,
    createdBy: input.createdBy,
    key,
    externalRefs: [ref],
  });
  adoptSiblingSessions(workspace.id, matches);
  return { workspace, created: true };
}
