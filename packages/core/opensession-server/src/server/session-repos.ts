/**
 * Session ↔ repo derivations: which repos a session spans, the per-run
 * system-prompt notes built from that (branch discipline, multi-repo map,
 * memory), PR-target resolution, and the attach/switch-primary repo
 * operations behind the RepoBar + opensession-repos tools.
 */

import {
  createWorktree,
  canonicalPath,
  getRepo,
  listWorktrees,
  prepareAttachedWorktree,
  repoForPath,
  REPOS,
  sessionRepoId,
  sharedCheckoutForNewSessions,
  worktreeHasWork,
} from "./worktree";
import { hasRemoteWorkspace } from "./sandbox";
import type { WorkspaceExecSession } from "./sandbox/workspace-exec";
import { pathExists } from "./shared/path-exists";
import {
  findWorkspaceByWorktree,
  getWorkspace,
  restampWorkspaceWorktree,
  type Workspace,
} from "./workspaces";
import { sessionPrBranch } from "./session-pr-target";
import {
  renderSessionMemoryNote,
  snapshotMemoryNote,
  sessionMemoryScopes,
} from "./session-memory";
import {
  memoryRolloutMode,
  renderAmbientMemoryForPrompt,
  retrieveMemoryForPrompt,
  v2IsRecord,
} from "./memory-v2";
import {
  memoryCheckoutRoot,
  prepareSessionMemory,
  renderMemoryEntryPoints,
  renderRepoMemoryNote,
  retrievalScopeKeys,
  retrieveRepoMemoryForPrompt,
} from "./memory-repo/session";
import { sessionLink } from "./run-instructions";
import { DESK_NOTE } from "./desk";
import { deskBriefingFor } from "./desk-state";
import { personalOutputStyleNoteFor } from "./personal-output-style";
import { personalPromptNoteFor } from "./personal-prompts";
import { PSTACK_MODE_NOTE } from "./pstack-mode";
import {
  findSession,
  getCachedSessionsAsync,
  touchNativeSession,
  updateSessionFile,
} from "./session-cache";
import type {
  AttachedRepo,
  LinkedPr,
  StackedOn,
  UnifiedSession,
} from "./types";
import { defaultRepo, type Repo } from "./config";
import {
  buildStackPublicationNote,
  buildWorktreePublicationNote,
  MERGE_CLAIM_FILE,
  resolveShipMode,
  type ResolvedShipMode,
  type ShipMode,
} from "./ship-mode";
import { hostRepoId } from "./pr-host";
import { resolveRegisteredPr } from "./pr-labels";
import { isNoPrError, prMetaForBranch } from "./pr-info";
import {
  resolveGithubCredential,
  serviceGithubCredential,
  type GithubCredential,
} from "./github-auth";
import {
  cachedPrNumberByBranch,
  footerPrsFor,
  getPrsByRepo,
  prsBySessionRef,
} from "./pr-cache";
import {
  assessPrMergeReadiness,
  fetchPrReadinessSource,
  type PrMergeVerdict,
  type PrReadinessTarget,
} from "./pr-merge-readiness";

export interface SessionRepoContext {
  repo: string;
  dir: string;
  branch?: string;
  primary: boolean;
}

type SessionRepoCarrier = Pick<
  UnifiedSession,
  "repo" | "worktreeDir" | "branch" | "attachedRepos" | "mode"
>;

/**
 * Resolve a repo worktree carried by a session.
 *
 * Child sessions and workflow agents used to inherit only `worktreeDir`, which
 * is the primary repo. That made an attached-repo review start in the primary
 * checkout and then hit ask-mode's external-directory deny when its prompt
 * referenced the attached worktree. An explicit repo wins; otherwise a prompt
 * that names exactly one carried worktree selects it; ambiguous/no hint keeps
 * the primary for backwards compatibility.
 */
export async function resolveSessionRepoContext(
  session: SessionRepoCarrier,
  repoId?: string,
  hint?: string,
): Promise<SessionRepoContext | null> {
  const primaryRepo = (await sessionRepoId(session)) ?? defaultRepo().id;
  const contexts: SessionRepoContext[] = [
    ...(session.worktreeDir
      ? [
          {
            repo: primaryRepo,
            dir: session.worktreeDir,
            ...(session.branch ? { branch: session.branch } : {}),
            primary: true,
          },
        ]
      : []),
    ...(session.attachedRepos || []).map((attached) => ({
      repo: attached.repo,
      dir: attached.dir,
      branch: attached.branch,
      primary: false,
    })),
  ];

  if (repoId)
    return contexts.find((context) => context.repo === repoId) || null;

  if (hint) {
    const mentioned = contexts.filter(
      (context) =>
        hint.includes(context.dir) || hint.includes(`@${context.repo}:`),
    );
    if (mentioned.length === 1) return mentioned[0];
  }

  return contexts.find((context) => context.primary) || null;
}

/**
 * Branch discipline for interactive code sessions in isolated worktrees. Sessions
 * in one workspace share a single worktree + branch, so each agent must treat
 * that branch as THE branch — sibling commits included. Without this, each
 * sibling session decided the extra commits on the shared branch weren't its own
 * and cherry-picked onto a fresh branch, producing one PR per session instead of
 * one per workspace. The text itself, in the session's effective ship mode,
 * comes from ship-mode.ts.
 */
export async function buildBranchNote(session: {
  mode?: "ask" | "code" | "scratch";
  branch?: string | null;
  worktreeDir?: string | null;
  prUrl?: string;
  prNumber?: number;
  prs?: Readonly<UnifiedSession["prs"]>;
  stackedOn?: StackedOn;
  existingBranch?: boolean;
  pstackMode?: boolean;
  automation?: string;
  automationDescendantPolicy?: UnifiedSession["automationDescendantPolicy"];
  /** The session's or workspace's ship-mode choice; absent = the repo's. */
  shipMode?: ShipMode;
}): Promise<string | undefined> {
  if (session.mode === "ask" || !session.branch || !session.worktreeDir)
    return undefined;
  const repo = await repoForPath(session.worktreeDir);
  // Use the actual checkout, not the default for NEW sessions: changing that
  // default must not remove branch discipline from an existing worktree.
  if (
    (await canonicalPath(session.worktreeDir)) ===
    (await canonicalPath(repo.repo))
  )
    return undefined;
  const { mode } = sessionShipMode(session, repo);
  return buildWorktreePublicationNote({
    repo,
    mode,
    worktreeDir: session.worktreeDir,
    branch: session.branch,
    stacked: !!session.stackedOn,
  });
}

/** The effective ship mode of a session's branch in `repo`. */
export function sessionShipMode(
  session: {
    branch?: string | null;
    prUrl?: string;
    prNumber?: number;
    prs?: Readonly<UnifiedSession["prs"]>;
    stackedOn?: StackedOn;
    existingBranch?: boolean;
    pstackMode?: boolean;
    automation?: string;
    automationDescendantPolicy?: UnifiedSession["automationDescendantPolicy"];
    shipMode?: ShipMode;
  },
  repo: Repo,
): ResolvedShipMode {
  return resolveShipMode({
    repo,
    override: session.shipMode,
    openPr:
      !!session.prUrl ||
      !!session.prNumber ||
      !!session.prs?.some(
        (pr) =>
          pr.repo === repo.id &&
          pr.branch === session.branch &&
          pr.state !== "MERGED" &&
          pr.state !== "CLOSED",
      ),
    stacked: !!session.stackedOn,
    existingBranch: !!session.existingBranch,
    pstackMode: !!session.pstackMode,
    automation: !!session.automation || !!session.automationDescendantPolicy,
  });
}

export { MERGE_CLAIM_FILE };

/**
 * System-prompt note for a session whose worktree was branched off ANOTHER session's
 * branch rather than the trunk (the "stacked worktree" session mode). Its diff is
 * only reviewable against that branch, so its PR must target it — and GitHub's
 * stacked PRs (public preview, 2026-07-30) then give the pair a real stack:
 * each layer reviewed on its own diff, lower layers rebased automatically as
 * they merge. See pr-stack.ts for the read/link surface behind the UI.
 */
export async function buildStackNote(session: {
  mode?: "ask" | "code" | "scratch";
  branch?: string | null;
  worktreeDir?: string | null;
  stackedOn?: StackedOn;
}): Promise<string | undefined> {
  const base = session.stackedOn?.branch;
  if (!base || session.mode !== "code" || !session.branch) return undefined;
  let codeStorage = false;
  if (session.worktreeDir) {
    try {
      codeStorage =
        (await repoForPath(session.worktreeDir)).host === "codestorage";
    } catch {}
  }
  return buildStackPublicationNote({
    base,
    branch: session.branch,
    codeStorage,
  });
}

/**
 * System-prompt note describing a session's repos when it spans more than one.
 * Lists the primary worktree + every attached repo with its path/branch and how
 * `@<project>:path` mentions resolve. Returns undefined for single-repo sessions
 * so the prompt stays clean.
 */
export async function buildReposNote(
  session: UnifiedSession & { existingBranch?: boolean },
): Promise<string | undefined> {
  const branchNote = [
    await buildBranchNote(session),
    await buildStackNote(session),
  ]
    .filter(Boolean)
    .join("\n\n");
  const attached = session.attachedRepos || [];
  if (!attached.length) return branchNote || undefined;
  const primaryRepo = (await sessionRepoId(session)) ?? defaultRepo().id;
  const lines = [
    "## Repos in this session",
    "This session spans multiple repos. Each is an isolated git worktree — `cd` into the right one to read or edit its files and follow that repository's publication policy independently (don't edit another repo's shared main checkout).",
    // Canonicalized for the note only — the stored worktreeDir stays literal
    // (see canonicalPath) — so a session that predates a checkout rename
    // points the agent at the path that exists today.
    `- **${primaryRepo}** (primary): ${await canonicalPath(session.worktreeDir!)}${session.branch ? ` — branch \`${session.branch}\`` : ""}`,
  ];
  for (const r of attached)
    lines.push(`- **${r.repo}**: ${r.dir} — branch \`${r.branch}\``);
  lines.push(
    "A file mentioned from an attached repo arrives as `@<project>:<path>` — resolve it under that repo's worktree dir above.",
  );
  // A session's ship-mode choice is about its primary repository; an
  // attached repository keeps its own configured mode.
  const attachedNotes = await Promise.all(
    attached.map((repo) =>
      buildBranchNote({
        mode: session.mode,
        branch: repo.branch,
        worktreeDir: repo.dir,
        prs: session.prs,
        pstackMode: session.pstackMode,
        automation: session.automation,
        automationDescendantPolicy: session.automationDescendantPolicy,
      }),
    ),
  );
  return [branchNote, lines.join("\n"), ...attachedNotes]
    .filter(Boolean)
    .join("\n\n");
}

/** Repo ids a session spans, primary first — memory scopes + repos note agree on this. */
export async function sessionRepoIds(
  session: UnifiedSession,
): Promise<string[]> {
  const primary = (await sessionRepoId(session)) ?? defaultRepo().id;
  return [primary, ...(session.attachedRepos || []).map((r) => r.repo)];
}

/** `owner/name` of each attached repository hosted on GitHub. A run's App
 * token covers these beside its own repository, so a turn nobody typed (a
 * review handoff, a worker report) reaches them as an owner turn does. */
export function attachedGithubRepos(
  session: Pick<UnifiedSession, "attachedRepos">,
): string[] {
  return githubNamesOf((session.attachedRepos || []).map((att) => att.repo));
}

/** `owner/name` of every GitHub repository an interactive session works in
 * beyond its own checkout: attached repositories, PRs linked by hand, and PRs
 * whose attribution footer names the session (the agent opened them in a
 * repository it never attached, often from a clone). A turn nobody typed, such
 * as a review handoff for one of those PRs, holds the App token, and without
 * these GitHub refuses every comment and PR call for the PR it was asked to
 * fix. Automation sessions keep attached repositories only. */
export async function sessionGithubRepos(
  session: UnifiedSession,
): Promise<string[]> {
  const ids = (session.attachedRepos || []).map((att) => att.repo);
  if (!session.automationId) {
    for (const linked of session.linkedPrs || []) ids.push(linked.repo);
    for (const found of footerPrsFor(prsBySessionRef(getPrsByRepo()), session))
      ids.push(found.repo);
  }
  const primary = await sessionRepoId(session);
  return githubNamesOf(ids.filter((id) => id !== primary));
}

function githubNamesOf(repoIds: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of repoIds) {
    let repo: ReturnType<typeof getRepo>;
    try {
      repo = getRepo(id);
    } catch {
      continue;
    }
    if (
      repo.host !== "codestorage" &&
      repo.ghRepo &&
      !out.includes(repo.ghRepo)
    )
      out.push(repo.ghRepo);
  }
  return out;
}

/**
 * The full per-session system-prompt note for an interactive run: repos/branch
 * discipline (buildReposNote) + the session's repo/user/team memory. Memory
 * failures never block a run — the note just goes out without it.
 */
export async function buildSessionNote(
  session: UnifiedSession,
  user?: string,
): Promise<string | undefined> {
  return (
    [
      session.pstackMode ? PSTACK_MODE_NOTE : "",
      // The standing Desk session gets its coordinator charter first — role
      // discipline for the session pinned atop the list (see desk.ts) — then the
      // user's live state, rebuilt per turn (desk-state.ts) so it can
      // answer "what's happening" without a tool round-trip and won't
      // spawn a worker onto work that's already running.
      session.desk ? DESK_NOTE : "",
      session.desk ? await deskBriefingFor(user) : "",
      await buildReposNote(session),
      // GPU jobs the repository declares, for a session without a GPU.
      await (await import("./gpu-jobs")).gpuJobsNote(session).catch(() => ""),
      await memoryNoteFor(
        user,
        await sessionRepoIds(session),
        session.id,
        sessionWorkspaceIsRemote(session),
      ),
    ]
      .filter(Boolean)
      .join("\n\n") || undefined
  );
}

/** The per-user prompt sections for a run: output style, personal system
 *  prompt, and repo/user/team memory (with tool guidance). Callers are
 *  interactive paths only; automations pass no user and skip this.
 *  Never throws: a store failure must not block a run, the note just goes out
 *  without that piece. */
export async function memoryNoteFor(
  user: string | undefined,
  repos: string[],
  /** Session the note is for. Given one, the rendered memory block is
   *  snapshotted and the SAME BYTES are reused every turn, so a parallel
   *  session storing a fact in a shared scope cannot invalidate this
   *  session's cached prompt prefix mid-conversation. The session's own
   *  memory writes refresh it (invalidateMemorySnapshot). */
  sessionId?: string,
  /** The agent's shell runs in a Sandbox or on a Runner, not on this host. */
  remote = false,
): Promise<string> {
  const parts: string[] = [
    personalOutputStyleNoteFor(user),
    personalPromptNoteFor(user),
  ];
  try {
    const scopes = sessionMemoryScopes({ user, repos });
    const mode = memoryRolloutMode();
    if (mode === "repo") {
      parts.push(
        await repoMemoryNoteFor(
          scopes.map((s) => s.key),
          user,
          sessionId,
          remote,
        ),
      );
    } else if (v2IsRecord(mode)) {
      parts.push(
        await snapshotMemoryNote(
          sessionId,
          async () =>
            (
              await renderAmbientMemoryForPrompt({
                scopeKeys: scopes.map((scope) => scope.key),
                primaryRepoKey: scopes.find((scope) => scope.kind === "repo")
                  ?.key,
              })
            ).text,
        ),
      );
    } else {
      parts.push(
        await snapshotMemoryNote(sessionId, () =>
          renderSessionMemoryNote(scopes, { tools: true }),
        ),
      );
      if (mode === "shadow") {
        void renderAmbientMemoryForPrompt({
          scopeKeys: scopes.map((scope) => scope.key),
          primaryRepoKey: scopes.find((scope) => scope.kind === "repo")?.key,
        }).catch(() => {});
      }
    }
  } catch (e) {
    console.warn("[memory] failed to render session memory note:", e);
  }
  return parts.filter(Boolean).join("\n\n");
}

/**
 * Prompt-matched memory belongs to this turn, not the stable system prefix.
 * It is fenced and context-logged by retrieveMemoryForPrompt.
 */
export async function retrievedMemoryNoteFor(
  query: string,
  user: string | undefined,
  repos: string[],
  sessionId?: string,
  /** The agent's shell runs in a Sandbox or on a Runner, not on this host. */
  remote = false,
): Promise<string> {
  const mode = memoryRolloutMode();
  if (mode === "legacy") return "";
  try {
    const scopes = sessionMemoryScopes({ user, repos });
    if (mode === "repo") {
      const present = sessionId ? (presentRepos.get(sessionId) ?? []) : [];
      const scopeKeys = retrievalScopeKeys(
        scopes.map((scope) => scope.key),
        present,
      );
      // Which entry points apply, and whose memory is whose, changes with the
      // prompter and with who has joined, so it is turn context and never
      // system prompt (renderRepoMemoryNote).
      const entryPoints = await renderMemoryEntryPoints({
        scopeKeys,
        root: sessionId && !remote ? memoryCheckoutRoot(sessionId) : undefined,
        present,
        user,
      }).catch((e) => {
        console.warn("[memory] failed to list memory entry points:", e);
        return "";
      });
      return (
        await retrieveRepoMemoryForPrompt(
          query,
          scopeKeys,
          scopes.find((scope) => scope.kind === "repo")?.key,
          entryPoints,
        )
      ).text;
    }
    const result = await retrieveMemoryForPrompt(query, {
      scopeKeys: scopes.map((scope) => scope.key),
      primaryRepoKey: scopes.find((scope) => scope.kind === "repo")?.key,
    });
    return v2IsRecord(mode) ? result.text : "";
  } catch (e) {
    console.warn("[memory] failed to retrieve turn memory:", e);
    return "";
  }
}

/** Memory repositories checked out per session (other participants'
 *  personal memory included), for retrieval scopes. */
const presentRepos = new Map<string, string[]>();

export function presentMemoryRepos(sessionId: string): string[] {
  return presentRepos.get(sessionId) ?? [];
}

export function sessionWorkspaceIsRemote(session: {
  sandbox?: { provider?: string } | null;
  runner?: unknown;
}): boolean {
  return !!session.sandbox?.provider || !!session.runner;
}

/**
 * Repo-mode memory section. The checkouts are refreshed every turn (clone or
 * pull); the text is the same on every turn of a session, because it names
 * no memory content and no person (renderRepoMemoryNote).
 */
async function repoMemoryNoteFor(
  scopeKeys: string[],
  user: string | undefined,
  sessionId: string | undefined,
  remote: boolean,
): Promise<string> {
  if (!sessionId) return renderRepoMemoryNote({ tools: true });
  const prepared = await prepareSessionMemory({
    sessionId,
    scopeKeys,
    user,
    remote,
  });
  presentRepos.set(sessionId, prepared.present);
  if (presentRepos.size > 2000) {
    const oldest = presentRepos.keys().next().value;
    if (oldest) presentRepos.delete(oldest);
  }
  return renderRepoMemoryNote({
    root: prepared.root,
    sessionLink: sessionLink(sessionId),
    tools: remote,
  });
}

export interface WorktreeTarget {
  repoId: string;
  dir: string;
  primary: boolean;
  defaultBranch: string;
  /**
   * Whether git can actually act on this checkout: the dir exists on the
   * host, or it's the primary repo of a remote workspace (volume-mode
   * sandbox or runner), where commands route through the session's exec
   * instead of a host path. Attached repos are always host worktrees.
   */
  reachable: boolean;
}

interface ProjectedPrTarget {
  repoId: string;
  branch: string;
  source: "primary" | "attached" | "linked" | "discovered";
}

/**
 * Project every session shape onto one ordered set of PR targets. `prs` is the
 * current derived shape and owns each primary/attached slot it carries. The
 * persisted branch, attached repos, and links fill gaps for legacy sessions
 * and branches that do not have a cached PR yet.
 */
async function projectPrTargets(
  session: UnifiedSession,
): Promise<ProjectedPrTarget[]> {
  const targets: ProjectedPrTarget[] = (session.prs || [])
    .filter((ref) => ref.repo && ref.branch)
    .map((ref) => ({
      repoId: ref.repo,
      branch: ref.branch,
      source: ref.source,
    }));
  const primaryBranch = sessionPrBranch(session);
  if (primaryBranch && !targets.some((target) => target.source === "primary")) {
    targets.unshift({
      repoId: (await sessionRepoId(session)) ?? defaultRepo().id,
      branch: primaryBranch,
      source: "primary",
    });
  }
  for (const attached of session.attachedRepos || []) {
    if (
      !targets.some(
        (target) =>
          target.source === "attached" && target.repoId === attached.repo,
      )
    )
      targets.push({
        repoId: attached.repo,
        branch: attached.branch,
        source: "attached",
      });
  }
  for (const linked of session.linkedPrs || []) {
    if (
      !targets.some(
        (target) =>
          target.repoId === linked.repo && target.branch === linked.branch,
      )
    )
      targets.push({
        repoId: linked.repo,
        branch: linked.branch,
        source: "linked",
      });
  }
  return targets;
}

/**
 * Resolve which of a session's checkouts a worktree operation targets. With no
 * `repoId` (or the primary project's id) it's the session's own worktree; an
 * attached project id targets that repo's isolated worktree. Returns null when
 * the session carries no checkout for that id.
 *
 * Every worktree route resolves through here so "which repo, which dir, can I
 * reach it" is answered once: the routes used to inline the same lookup and
 * apply the remote-workspace exception inconsistently, so a volume-mode session
 * had a worktree for diff/status/push/pull and none for image/file reads.
 */
export async function resolveWorktreeTarget(
  session: Pick<UnifiedSession, "repo" | "worktreeDir" | "attachedRepos"> &
    WorkspaceExecSession,
  repoId?: string | null,
): Promise<WorktreeTarget | null> {
  const primaryRepo = (await sessionRepoId(session)) ?? defaultRepo().id;
  const primary = !repoId || repoId === primaryRepo;
  const dir = primary
    ? session.worktreeDir
    : (session.attachedRepos || []).find((r) => r.repo === repoId)?.dir;
  if (!dir) return null;
  const id = primary ? primaryRepo : repoId!;
  return {
    repoId: id,
    dir,
    primary,
    defaultBranch: getRepo(id).defaultBranch,
    reachable:
      (await pathExists(dir)) || (primary && hasRemoteWorkspace(session)),
  };
}

/**
 * Resolve which host repo + branch a PR operation targets. With no `repo`
 * query (or the primary project's id) it's the session's primary branch; an
 * attached project id targets that repo on its attached branch. Returns null
 * when there's no branch to act on. `ghRepo` is the host-side repo identifier
 * (hostRepoId — GitHub owner/name, or the code.storage repo id).
 */
export async function resolvePrTarget(
  session: UnifiedSession,
  repoId?: string | null,
  branch?: string | null,
): Promise<{ ghRepo: string; branch: string; repoId: string } | null> {
  const targets = await projectPrTargets(session);
  const target =
    repoId && branch
      ? targets.find(
          (candidate) =>
            candidate.repoId === repoId && candidate.branch === branch,
        )
      : repoId
        ? targets.find(
            (candidate) =>
              candidate.repoId === repoId && candidate.source === "primary",
          ) ||
          targets.find(
            (candidate) =>
              candidate.repoId === repoId && candidate.source === "attached",
          ) ||
          targets.find((candidate) => candidate.repoId === repoId)
        : targets.find((candidate) => candidate.source === "primary");
  if (!target) return null;
  return {
    ghRepo: hostRepoId(getRepo(target.repoId)),
    branch: target.branch,
    repoId: target.repoId,
  };
}

/**
 * The workspace that already owns this worktree, or null. Adopt-don't-duplicate:
 * every create path that's about to wrap a session in a fresh workspace checks here
 * first, so landing on an already-owned worktree joins the existing workspace
 * instead of minting a second one over it. Repo main checkouts never match —
 * they're shared by every native/ask session, so ownership is meaningless there.
 */
export async function workspaceOwningWorktree(
  worktreeDir: string | null | undefined,
): Promise<Workspace | null> {
  if (!worktreeDir) return null;
  const cd = await canonicalPath(worktreeDir);
  for (const r of Object.values(REPOS))
    if ((await canonicalPath(r.repo)) === cd) return null;
  return findWorkspaceByWorktree(worktreeDir);
}

/**
 * Attach a secondary repo to a session: create (or reuse) an isolated worktree
 * for `repoId` and record it on the session. The attached branch defaults to
 * the session's primary branch so cross-repo work shares one branch name (and
 * the PRs line up). Re-attaching the same project just updates its entry. Only
 * code sessions on a real worktree can attach — Ask/main-checkout sessions and
 * the primary project itself are rejected.
 */
export async function attachRepo(
  sessionId: string,
  repoId: string,
  branch?: string,
  gitEnv?: Record<string, string>,
): Promise<{ attached: AttachedRepo; all: AttachedRepo[] }> {
  const session = findSession(sessionId);
  if (!session) throw new Error("Session not found");
  if (session.mode === "ask")
    throw new Error("Can't attach a repo to an Ask (read-only) session");
  if (hasRemoteWorkspace(session))
    throw new Error(
      "This session's workspace lives inside its sandbox volume — attached repos aren't supported in volume mode yet (use a bind-mode sandbox or a plain worktree session for multi-repo work)",
    );
  if (!REPOS[repoId]) throw new Error(`Unknown repo "${repoId}"`);
  if (session.repo === repoId)
    throw new Error(`${repoId} is this session's primary repo`);

  const effectiveBranch = (branch || session.branch || "").trim();
  if (!effectiveBranch) {
    throw new Error("No branch to attach on — pass a branch name");
  }

  const attached = await prepareAttachedWorktree(
    repoId,
    effectiveBranch,
    gitEnv,
  );
  // Read-modify-write inside the session-file lock rather than from the
  // snapshot above: cutting the worktree takes as long as a fetch, and a
  // create attaching several repos in a row must not have the last one's list
  // overwrite the ones before it.
  let all: AttachedRepo[] = [];
  await updateSessionFile(sessionId, (data) => {
    all = [
      ...(data.attachedRepos || []).filter((r) => r.repo !== repoId),
      attached,
    ];
    return {
      ...data,
      attachedRepos: all,
      lastActivity: new Date().toISOString(),
    };
  });
  return { attached, all };
}

/**
 * The repos a create asked to work in BESIDES its own — the New-session repo
 * picker's ⌘-click. Validated up front, before anything is persisted, so a
 * pick that can't work fails on the sender's transport instead of birthing a
 * session that quietly does less than it was asked for.
 *
 * Returns the ids in pick order, deduped, with the session's own repo dropped
 * (picking it again is a no-op, not an error). Everything else throws with a
 * message a person can act on. The preparation itself is `attachRepo`, once
 * the session file exists.
 */
export function planCreateAttachRepos(
  requested: unknown,
  primary: string,
  branch: string,
  lookup: (id: string) => AttachCandidate | null = registeredAttachCandidate,
): string[] {
  const wanted = [
    ...new Set(
      (Array.isArray(requested) ? requested : [])
        .map((id) => String(id).trim())
        .filter((id) => id && id !== primary),
    ),
  ];
  if (!wanted.length) return [];
  if (!branch)
    throw new Error(
      "A session that spans repos needs a branch: each extra repo is checked out on it.",
    );
  for (const id of wanted) {
    const candidate = lookup(id);
    if (!candidate) throw new Error(`Unknown repo "${id}"`);
    // Same refusal prepareAttachedWorktree makes, made early: there is no
    // isolated worktree to hand out, only the live checkout every session
    // of that repo is already working in.
    if (candidate.sharedCheckout)
      throw new Error(
        `${candidate.id} shares one checkout, so it can only be a session's own repo — not a second one.`,
      );
    if (branch === candidate.defaultBranch)
      throw new Error(
        `${candidate.id} can't be checked out on ${branch}: that is its own mainline. Give this session a branch name of its own.`,
      );
  }
  return wanted;
}

/** What the plan above needs to know about a repo someone asked to add. */
export interface AttachCandidate {
  id: string;
  defaultBranch: string;
  /** One live checkout shared by every session, so nothing to attach. */
  sharedCheckout: boolean;
}

function registeredAttachCandidate(id: string): AttachCandidate | null {
  if (!REPOS[id]) return null;
  const repo = getRepo(id);
  return {
    id: repo.id,
    defaultBranch: repo.defaultBranch,
    sharedCheckout: sharedCheckoutForNewSessions(repo),
  };
}

/**
 * Switch a session's PRIMARY repo — for when the wrong repo was picked at
 * creation. Clean-only by design: allowed only while the session's worktree has
 * no uncommitted changes and no commits beyond its base, so no work is ever
 * silently stranded (a session that already committed keeps its old repo). The
 * session's branch name is reused in the target repo (keeping any cross-repo
 * PRs aligned); the next prompt runs from the new worktree because
 * runSessionPrompt re-reads `cwd` from `worktreeDir` each turn.
 */
export async function switchPrimaryRepo(
  sessionId: string,
  repoId: string,
  force = false,
  gitEnv?: Record<string, string>,
): Promise<{ repo: string; branch: string; worktreeDir: string }> {
  const session = findSession(sessionId);
  if (!session) throw new Error("Session not found");
  if (session.mode === "ask")
    throw new Error("Ask sessions read the main checkout — nothing to switch");
  if (!REPOS[repoId]) throw new Error(`Unknown repo "${repoId}"`);
  if (session.repo === repoId)
    throw new Error(`${repoId} is already this session's primary repo`);
  // A switch just repoints the session at a different worktree — the old one
  // (branch, commits, uncommitted edits) stays on disk, so nothing is ever
  // destroyed. We still block by default when there's work so the agent-facing
  // switch_repo tool can't silently abandon it; the human UI passes force=true
  // after confirming, since fixing a wrong-repo choice is exactly that case.
  if (
    !force &&
    session.worktreeDir &&
    session.branch &&
    (await worktreeHasWork(session.worktreeDir, session.branch, session.repo))
  )
    throw new Error(
      "This session already has work — switching repos is only allowed on a fresh session",
    );

  const target = getRepo(repoId);
  let wtPath: string;
  let branch: string;
  if (sharedCheckoutForNewSessions(target)) {
    // Open Session: sessions edit the live main checkout on its default branch.
    wtPath = target.repo;
    branch = target.defaultBranch;
  } else {
    branch = (session.branch || "").trim();
    if (!branch) throw new Error("Session has no branch to carry over");
    const worktrees = await listWorktrees(target.id);
    wtPath =
      worktrees.find((w) => w.branch === branch)?.path ||
      (await createWorktree(
        branch,
        target.id,
        gitEnv ? { gitEnv } : undefined,
      ));
  }

  // Drop the target from attached repos if it was attached — it's the primary now.
  const attachedRepos = (session.attachedRepos || []).filter(
    (r) => r.repo !== repoId,
  );
  touchNativeSession(sessionId, {
    repo: target.id,
    worktreeDir: wtPath,
    branch,
    attachedRepos,
  });
  // The session's workspace was minted around the repo we're leaving, and its repo
  // is what the sidebar bands the row under (wsRowRepo) while its branch +
  // worktreeDir are the template a sibling session inherits. Left stamped, the row
  // files under the abandoned repo — the session's own header showing the new one —
  // and a new session in the workspace starts in a worktree the work has left.
  // Re-stamp only when this session is the workspace's sole member and the
  // workspace still points at the worktree being left: with siblings still
  // there, or on a PR/ticket workspace that deliberately names another repo,
  // the stamp isn't ours to move.
  const workspaceId = session.workspaceId;
  if (workspaceId) {
    const ws = await getWorkspace(workspaceId);
    const soleMember = !(await getCachedSessionsAsync()).some(
      (s) => s.workspaceId === workspaceId && s.id !== sessionId,
    );
    if (
      ws &&
      soleMember &&
      ws.repo === session.repo &&
      (!ws.worktreeDir || ws.worktreeDir === session.worktreeDir)
    )
      await restampWorkspaceWorktree(workspaceId, {
        repo: target.id,
        // A shared-checkout repo has no per-session worktree, so the template
        // clears instead of pointing siblings at the live main checkout.
        ...(sharedCheckoutForNewSessions(target)
          ? {}
          : { branch, worktreeDir: wtPath }),
      });
  }
  return { repo: target.id, branch, worktreeDir: wtPath };
}

export type GhPrViewResult =
  | {
      ok: true;
      pr: { branch: string; number: number; url: string; title: string };
    }
  | { ok: false; notFound: boolean; reason: string };

export interface GhPrViewDeps {
  credential?: (ghRepo: string) => Promise<GithubCredential>;
  spawn?: (
    args: string[],
    env: Record<string, string>,
  ) => {
    stdout: ReadableStream;
    stderr: ReadableStream;
    exited: Promise<number>;
  };
}

/** gh's own last error line, bounded, for a message a person can act on. */
function ghErrorLine(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return (lines.at(-1) || "").slice(0, 300);
}

/**
 * `gh pr view` for one PR: resolves a number or branch to its head branch +
 * label fields. Runs as the bot with a token minted for that repository's
 * installation, never the machine's ambient gh login (which may be a
 * narrower personal token that cannot see every registered repo). Failures
 * keep gh's reason instead of collapsing into "not found".
 */
export async function ghPrView(
  ghRepo: string,
  selector: string,
  deps: GhPrViewDeps = {},
): Promise<GhPrViewResult> {
  let credential: GithubCredential;
  try {
    credential = await (deps.credential
      ? deps.credential(ghRepo)
      : resolveGithubCredential(serviceGithubCredential, { repo: ghRepo }));
  } catch (error) {
    return {
      ok: false,
      notFound: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
  const args = [
    "pr",
    "view",
    selector,
    "--repo",
    ghRepo,
    "--json",
    "headRefName,number,url,title",
  ];
  try {
    const proc = deps.spawn
      ? deps.spawn(args, credential.env)
      : Bun.spawn(["gh", ...args], {
          stdout: "pipe",
          stderr: "pipe",
          env: { ...process.env, ...credential.env },
        });
    const [raw, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0 || !raw.trim()) {
      const reason = ghErrorLine(err) || `gh exited with code ${code}`;
      console.warn(
        `[session-repos] gh pr view ${selector} --repo ${ghRepo} failed: ${reason}`,
      );
      return { ok: false, notFound: isNoPrError(err), reason };
    }
    const pr = JSON.parse(raw);
    return {
      ok: true,
      pr: {
        branch: pr.headRefName,
        number: pr.number,
        url: pr.url,
        title: pr.title || "",
      },
    };
  } catch (error) {
    return {
      ok: false,
      notFound: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Link a PR to a session, beyond the ones derived from its branch and attached
 * repos — a follow-up PR on another branch, a related PR in another repo, or
 * one opened outside the session. Accepts a GitHub PR URL, or repo id +
 * number/branch; the PR is resolved via gh so the stored link carries the head
 * branch (the key the whole PR pipeline uses) plus number/url/title for
 * labels. Re-linking an already-linked PR refreshes its entry.
 */
export async function linkPr(
  sessionId: string,
  input: { url?: string; repo?: string; number?: number; branch?: string },
): Promise<{ linked: LinkedPr; all: LinkedPr[] }> {
  const session = findSession(sessionId);
  if (!session) throw new Error("Session not found");

  let repoId = input.repo?.trim();
  let number = input.number;
  let branch = input.branch?.trim();

  if (input.url) {
    const m = input.url.match(
      /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/i,
    );
    if (!m)
      throw new Error("Not a GitHub PR URL (…github.com/owner/repo/pull/N)");
    const ghRepo = `${m[1]}/${m[2]}`.toLowerCase();
    const match = Object.values(REPOS).find(
      (r) => r.ghRepo?.toLowerCase() === ghRepo,
    );
    if (!match)
      throw new Error(
        `${m[1]}/${m[2]} isn't a registered repo (known: ${Object.values(REPOS)
          .filter((r) => r.ghRepo)
          .map((r) => r.id)
          .join(", ")})`,
      );
    repoId = match.id;
    number = parseInt(m[3], 10);
  }

  if (!repoId) throw new Error("Pass a PR URL or a repo id");
  const repo = REPOS[repoId];
  const hostRepo = repo ? hostRepoId(repo) : "";
  if (!repo || !hostRepo) throw new Error(`Unknown repo "${repoId}"`);
  if (!number && !branch)
    throw new Error("Pass a PR URL, a PR number, or a branch");

  // Resolve through the host: number → head branch (required — the PR
  // pipeline is branch-keyed), branch → number/url/title (best-effort label
  // enrichment). GitHub asks gh; code.storage resolves the branch (or its
  // synthetic number) against the live branch list.
  let resolved: {
    branch: string;
    number: number;
    url: string;
    title: string;
  } | null;
  let failure = "";
  if (repo.host === "codestorage") {
    resolved = await import("./codestorage/pr-host").then((m) =>
      m.csPrView(hostRepo, number ? { number } : { branch: branch! }),
    );
  } else {
    const view = await ghPrView(hostRepo, number ? String(number) : branch!);
    resolved = view.ok ? view.pr : null;
    // A number must resolve to its head branch; a branch lookup only enriches
    // the label, and a branch with no PR yet is still a valid link.
    if (!view.ok && number) failure = view.reason;
  }
  if (failure)
    throw new Error(`Couldn't find PR #${number} in ${hostRepo}: ${failure}`);
  if (number && !resolved)
    throw new Error(`Couldn't find PR #${number} in ${hostRepo}`);
  if (resolved) {
    branch = resolved.branch;
    number = resolved.number;
  }

  const primaryRepo = (await sessionRepoId(session)) ?? defaultRepo().id;
  if (repoId === primaryRepo && branch === session.branch)
    throw new Error("That's this session's own PR — it's already shown");
  if (
    (session.attachedRepos || []).some(
      (r) => r.repo === repoId && r.branch === branch,
    )
  )
    throw new Error(
      `That's the attached ${repoId} repo's PR — it's already shown`,
    );

  const linked: LinkedPr = {
    repo: repoId,
    branch: branch!,
    ...(number ? { number } : {}),
    ...(resolved?.url ? { url: resolved.url } : {}),
    ...(resolved?.title ? { title: resolved.title } : {}),
  };
  const all = [
    ...(session.linkedPrs || []).filter(
      (r) => !(r.repo === repoId && r.branch === branch),
    ),
    linked,
  ];
  // Awaited so the ownership index (review handoff) sees the link on return.
  await touchNativeSession(sessionId, { linkedPrs: all });
  return { linked, all };
}

/**
 * The PR a merge-readiness question is about. A URL or repo id + number
 * names it outright. Otherwise it is the PR of a session: the given one, or
 * the caller's own. The session's PR targets are the ones its Review tab
 * shows (primary branch, attached repos, linked PRs, in that order); the
 * first target with an open PR wins, else the first with any PR. `repo`
 * narrows a session lookup to that repo.
 */
export async function resolvePrReadinessTarget(
  sessionId: string,
  input: { url?: string; repo?: string; number?: number; session?: string },
): Promise<PrReadinessTarget> {
  if (input.url || input.number) {
    const { repo, number } = resolveRegisteredPr(input);
    return { repoId: repo.id, ghRepo: repo.ghRepo, number };
  }
  const targetSession = (input.session || sessionId).trim();
  const session = findSession(targetSession);
  if (!session) throw new Error(`Session ${targetSession} not found`);
  const repoFilter = input.repo?.trim();
  if (repoFilter && !REPOS[repoFilter])
    throw new Error(`Unknown repo "${repoFilter}"`);
  const targets = (await projectPrTargets(session)).filter(
    (t) =>
      (!repoFilter || t.repoId === repoFilter) &&
      REPOS[t.repoId] &&
      REPOS[t.repoId].host !== "codestorage" &&
      REPOS[t.repoId].ghRepo,
  );
  if (!targets.length)
    throw new Error(
      repoFilter
        ? `Session ${targetSession} has no branch or linked PR in ${repoFilter}`
        : `Session ${targetSession} has no branch or linked PR to check`,
    );
  let fallback: PrReadinessTarget | null = null;
  for (const t of targets) {
    const ghRepo = REPOS[t.repoId].ghRepo;
    const cached = cachedPrNumberByBranch(ghRepo, t.branch);
    if (cached !== undefined)
      return { repoId: t.repoId, ghRepo, number: cached };
    const meta = await prMetaForBranch(t.branch, ghRepo);
    if (!meta) continue;
    const found = { repoId: t.repoId, ghRepo, number: meta.number };
    if (meta.state === "OPEN") return found;
    fallback ??= found;
  }
  if (fallback) return fallback;
  throw new Error(
    `Session ${targetSession} has no pull request yet (${targets
      .map((t) => `${t.repoId}:${t.branch}`)
      .join(", ")})`,
  );
}

/** The interactive entrypoint behind check_pr_ready: resolve, fetch, judge. */
export async function checkPrMergeReadiness(
  sessionId: string,
  input: { url?: string; repo?: string; number?: number; session?: string },
): Promise<PrMergeVerdict> {
  const target = await resolvePrReadinessTarget(sessionId, input);
  const { countOpenReviewThreads } =
    await import("../agents/github/github-rest");
  const [source, openReviewThreads] = await Promise.all([
    fetchPrReadinessSource(target),
    countOpenReviewThreads(target.number, target.ghRepo).catch(() => null),
  ]);
  return assessPrMergeReadiness({ ...source, openReviewThreads });
}

/** Remove a linked PR from a session (the link only — the PR is untouched). */
export function unlinkPr(
  sessionId: string,
  repoId: string,
  branch: string,
): LinkedPr[] {
  const session = findSession(sessionId);
  if (!session) throw new Error("Session not found");
  const all = (session.linkedPrs || []).filter(
    (r) => !(r.repo === repoId && r.branch === branch),
  );
  touchNativeSession(sessionId, { linkedPrs: all });
  return all;
}
