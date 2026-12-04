/**
 * In-process self-management MCP servers for INTERACTIVE Open Session sessions
 * (web UI + loops) — the same opensession-sessions / opensession-admin tools the Slack
 * agent gets, so you can list/steer sessions and manage automations/MCPs from a
 * interactive session. Built fresh per run from the prompt's author. NEVER pass
 * these to automation runs or to interactive resumes of automation-owned
 * sessions — untrusted ticket text must not reach session-control / config
 * tools. Open Session is Tailscale- and team-gated and already exposes all of this
 * through its UI, so interactive users are treated as admin.
 *
 * Sole exception: opensession-papercuts (append-only friction log, no reads of
 * anything sensitive, no control surface) also goes to automation runs — see
 * papercutsServerFor and the automation guard in the run-rpc builder below.
 */

import { lazyServerRecord } from "./inprocess-mcp";
import { deskNavigationMcp } from "./desk-navigation-mcp";
import { createSessionsMcpServer } from "../agents/slack/sessions-tools";
import {
  humanPrompter,
  interactivePrompter,
  sessionCreationOwner,
  waitContinuationOwner,
} from "./session-actors";
import { canManage, personRole } from "./roles";
import { isDevInstance } from "./dev-mode";
import { createRunnersMcpServer } from "./runners-mcp";
import { createAdminMcpServer } from "../agents/slack/admin-tools";
import { createHumansMcpServer } from "../agents/slack/humans-tools";
import { createKeychainMcpServer } from "../agents/slack/keychain-tools";
import { createPublishMcpServer } from "../agents/slack/publish-tools";
import { createAskUserMcpServer } from "../agents/slack/ask-tools";
import { createReposMcpServer } from "../agents/slack/repos-tools";
import { createPortalsMcpServer } from "./portals-mcp";
import { createScriptsMcpServer } from "./scripts-mcp";
import { createGpuMcpServer } from "./gpu-mcp";
import { createDesktopMcpServer } from "./desktop-mcp";
import { getSandboxProvider } from "./sandbox";
import { createWalkthroughMcpServer } from "../agents/slack/walkthrough-tools";
import { createSlackComposeMcpServer } from "../agents/slack/slack-compose-tools";
import { createLocalFilesMcpServer } from "../agents/slack/local-files-tools";
import { createLocalFoldersMcpServer } from "./local-folders-mcp";
import { hostSessionScratchDir } from "./session-scratch";
import { createPlainDiscussionMcpServer } from "../agents/plain/discussion-tools";
import { createMemoryMcpServer } from "../agents/slack/memory-tools";
import {
  createGoalsMcpServer,
  createGoalSelfMcpServer,
} from "../agents/slack/goal-tools";
import { createPapercutsMcpServer } from "../agents/slack/papercuts-tools";
import { createTodosMcpServer } from "../agents/slack/todos-tools";
import { createRoadmapMcpServer } from "../agents/slack/roadmap-tools";
import { createSearchMcpServer } from "../agents/slack/search-tools";
import { createAssetsMcpServer } from "../agents/slack/assets-tools";
import { createChartsMcpServer } from "./charts-mcp";
import {
  chartmogulToolsAvailable,
  createChartMogulMcpServer,
} from "./chartmogul-mcp";
import {
  createMcpAnalyticsMcpServer,
  mcpAnalyticsToolsAvailable,
} from "./mcp-analytics-mcp";
import { createHtmlMcpServer } from "./html-mcp";
import { createCommentsMcpServer } from "./comments-mcp";
import { createDatabasesMcpServer } from "../agents/slack/databases-tools";
import { createWorkflowsMcpServer } from "../agents/slack/workflow-tools";
import { createSelfDeployMcpServer } from "./self-deploy";
import { createUsageMcpServer } from "./usage-mcp";
import { createWebMcpServer } from "./web-mcp";
import { callMcpTool } from "./mcp-client";
import { papercutsEnabledForRepo } from "./papercuts";
import { defaultRepo, productName } from "./config";
import { githubCredentialForRun } from "./github-auth";
import { REPOS, getRepo, sessionRepoId, sessionRepoIdByName } from "./worktree";
import { labelPr } from "./pr-labels";
import { registerInteractiveMcpBuilder } from "./run-rpc";
import {
  automationRunMcpForSession,
  selfImproveMcpForSession,
} from "./automations";
import {
  findSession,
  findSessionAsync,
  touchNativeSession,
  touchNativeSessionStrict,
} from "./session-cache";
import {
  claimPreviewPathLease,
  releasePreviewPathLease,
} from "./preview-path-leases";
import {
  attachRepo,
  checkPrMergeReadiness,
  linkPr,
  resolveSessionRepoContext,
  presentMemoryRepos,
  sessionRepoIds,
  sessionWorkspaceIsRemote,
  switchPrimaryRepo,
} from "./session-repos";
import { sessionLink } from "./run-instructions";
import { makeAskHandler } from "./asks";
import { forceMergeForSession } from "./force-merge-session";
import { createScheduleMcpServer } from "./schedule-mcp";
import { activeSandboxFor } from "./session-sandbox";
import {
  describePortalSandbox,
  portalsInSandbox,
  sandboxForPortals,
} from "./portal-sandbox";

/** The session's primary repo id, for the papercuts toggle (undefined =
 *  session-only session, which logs under no repo and is always enabled). */
async function repoIdForSessionId(
  sessionId: string,
): Promise<string | undefined> {
  const s = findSession(sessionId);
  return s ? await sessionRepoId(s) : undefined;
}

/** The papercuts server for a session, or {} when its repo opted out
 *  (Settings → Papercuts). Shared with automationMcpServers below — this is
 *  the ONE opensession-* server that is safe for automation runs (append-only
 *  friction log; see papercuts-tools.ts). */
function papercutsServerFor(
  sessionId: string,
  runKind: string,
  by?: string,
): Record<string, unknown> {
  // The server set is built synchronously, so the opt-out reads the session's
  // recorded repo; the tool's own default below resolves it fully.
  const session = findSession(sessionId);
  if (
    !papercutsEnabledForRepo(session ? sessionRepoIdByName(session) : undefined)
  )
    return {};
  return {
    "opensession-papercuts": createPapercutsMcpServer({
      sessionId,
      runKind,
      by,
      defaults: async () => {
        const s = findSession(sessionId);
        return { repo: await repoIdForSessionId(sessionId), model: s?.model };
      },
    }),
  };
}

export function editorFixtureGrantUser(
  session: { createdByLogin?: string | null } | undefined,
): string | undefined {
  return session?.createdByLogin || undefined;
}

/** ChartMogul's read-only tools, once the instance has a key (the
 *  ChartMogul page in Library connects one). Absent otherwise, so a run
 *  without ChartMogul is not told about tools that can only fail. */
function chartmogulServerFor(): Record<string, () => unknown> {
  if (!chartmogulToolsAvailable()) return {};
  return { "opensession-chartmogul": () => createChartMogulMcpServer() };
}

/** PostHog's MCP analytics, once the instance is connected (the PostHog
 *  page in Library connects it): query it and save charts to the
 *  page. Absent otherwise, as ChartMogul's are. */
function mcpAnalyticsServerFor(
  sessionId: string,
  user: string,
): Record<string, () => unknown> {
  if (!mcpAnalyticsToolsAvailable()) return {};
  return {
    "opensession-mcp-analytics": () =>
      createMcpAnalyticsMcpServer({ sessionId, user }),
  };
}

function desktopServerFor(sessionId: string): Record<string, unknown> {
  if (!findSession(sessionId)?.sandbox?.provider) return {};
  return {
    "opensession-desktop": createDesktopMcpServer({
      sessionId,
      control: async () => {
        const session = findSession(sessionId);
        if (!session) return null;
        const sandbox = await activeSandboxFor(session, { wake: true });
        if (!sandbox) return null;
        const provider = getSandboxProvider(sandbox.provider);
        return provider.desktopControl
          ? provider.desktopControl(sandbox.id)
          : null;
      },
    }),
  };
}

/**
 * The whole in-process set for a session that answers a Plain discussion
 * (plainDiscussionId): the approval-gated customer reply / Stripe action
 * (discussion-tools.ts) and nothing else. A teammate drives the discussion,
 * but the ticket text the session reads is untrusted, so it gets the triage
 * automation's surface — external connectors under the discussion deny-set,
 * none of the interactive siblings (admin, sessions, workflows, publish,
 * self-deploy, keychain). Served on the opening turn, every resume, and the
 * run-rpc fallback builder below, so a hosted or sandboxed run cannot ask
 * for more.
 */
export function plainDiscussionSessionMcp(
  sessionId: string,
  discussionId: string,
): Record<string, unknown> {
  return {
    "opensession-plain-discussion": createPlainDiscussionMcpServer({
      sessionId,
      discussionId,
    }),
  };
}

/**
 * Whether the person behind a turn manages the organization (roles.ts). Their
 * own turn decides; a machine's turn (a worker report, an agent message)
 * falls back to whoever started the session, so a Member's session never
 * picks up admin tools through one.
 */
function turnManages(user?: string, sessionId?: string): boolean {
  const person =
    humanPrompter(user) ??
    (sessionId ? findSession(sessionId)?.createdBy : undefined);
  return canManage(personRole(person));
}

/**
 * Servers an Ask session does not get. Ask mode is read-only: the runner
 * fences its file and shell tools, but these three would still run commands
 * in its checkout (a script run, a Portal's setup and app) or land write
 * agents' branches on it (a workflow's merge()). An Ask child shares its
 * parent's checkout, so without this a reviewer could change the work it is
 * reviewing.
 */
export const ASK_WITHHELD_SERVERS = [
  "opensession-scripts",
  "opensession-portals",
  "opensession-workflows",
] as const;

export function interactiveMcpServers(
  user?: string,
  sessionId?: string,
  promptEntryId?: string,
  /** The session's mode, for a create whose session is not cached yet. */
  mode?: string,
): Record<string, unknown> {
  const createdBy = user || productName();
  // A Member's turn gets no Runner or self-deploy tools, and the admin
  // server's MCP connection tools stay locked.
  const manages = turnManages(user, sessionId);
  const servers = interactiveServerRecord(
    user,
    sessionId,
    promptEntryId,
    createdBy,
    manages,
  );
  const sessionMode =
    mode ?? (sessionId ? findSession(sessionId)?.mode : undefined);
  if (sessionMode === "ask")
    for (const name of ASK_WITHHELD_SERVERS) delete servers[name];
  return servers;
}

function interactiveServerRecord(
  user: string | undefined,
  sessionId: string | undefined,
  promptEntryId: string | undefined,
  createdBy: string,
  manages: boolean,
): Record<string, unknown> {
  return lazyServerRecord({
    "opensession-sessions": () =>
      createSessionsMcpServer({
        createdBy,
        createdByLogin: sessionId
          ? findSession(sessionId)?.createdByLogin
          : undefined,
        isAdmin: true,
        currentSessionId: sessionId,
        // Read when a session is created, not when the turn starts, so a person
        // who steers a webhook- or schedule-started turn owns what it creates.
        creationOwner: sessionId
          ? async () =>
              sessionCreationOwner(createdBy, await findSessionAsync(sessionId))
          : undefined,
      }),
    "opensession-admin": () =>
      createAdminMcpServer({
        channel: "opensession",
        userId: user || "opensession",
        isDM: false,
        isPrivate: false,
        createdBy,
        isAdmin: true,
        managesOrganization: manages,
        // A person who pressed send; scheduled ticks and machine actors
        // resolve to undefined and cannot set an automation's mcpRunAs.
        actingUser: interactivePrompter(user) ?? undefined,
      }),
    // Runners are deliberately trusted persistent machines for platform-locked
    // work. Interactive-only: untrusted automation text must never reach one.
    ...(manages
      ? {
          "opensession-runners": () =>
            createRunnersMcpServer({ user, sessionId }),
        }
      : {}),
    // Long-running goals: create/list/steer persistent, self-pacing missions.
    "opensession-goals": () =>
      createGoalsMcpServer({
        createdBy,
        isAdmin: true,
        currentSessionId: sessionId,
      }),
    // Search past sessions' distilled records (session-index.ts). Read-only,
    // but transcripts can hold sensitive material — interactive-only like the
    // siblings (the automation gate in the run-rpc builder below fails closed).
    "opensession-search": () => createSearchMcpServer(),
    // Subscription headroom for planning: accounts this user may run on,
    // with used/remaining percent per limit. Read-only.
    "opensession-usage": () => createUsageMcpServer({ user }),
    // Self-deploy: ff-only deploy of THIS instance to a sha + restart, with a
    // last-known-good pin, health gate, and watchdog-covered rollback
    // (deploy/self-deploy.sh). Interactive-only like every sibling — a deploy
    // restarts the live server, so the automation fail-closed gate in the
    // run-rpc builder below must keep withholding it from automation runs.
    // Withheld from dev instances too: the script targets the PRODUCTION
    // service/state (opensession.service, ~/.opensession-deploy), so a
    // throwaway preview must never carry a tool that restarts prod.
    ...(isDevInstance() || !manages
      ? {}
      : {
          "opensession-self-deploy": () =>
            createSelfDeployMcpServer({
              user: createdBy,
            }),
        }),
    // Human-in-the-loop: ask a teammate and fold the answer back into this
    // session. Needs the session id so the answer routes home. Withheld (like
    // the others) from automation runs — see the runSessionPrompt call site.
    ...(sessionId
      ? {
          ...deskNavigationMcp(sessionId, promptEntryId),
          "opensession-humans": () =>
            createHumansMcpServer({
              sessionId,
              createdBy,
              isAdmin: true,
            }),
          // Borrow a teammate's credential for a stated purpose, with
          // their approval, through the broker (src/server/keychain.ts).
          // Interactive-only for the same reason as its sibling above:
          // an ask is a DM carrying a model-authored purpose string, and
          // untrusted ticket text must never be able to compose one.
          "opensession-keychain": () =>
            createKeychainMcpServer({
              sessionId,
              user: createdBy,
            }),
          // Publish a directory as a durable internal web app that
          // outlives this session (src/server/deploys.ts). Interactive
          // only: a deploy is arbitrary code that keeps running, so
          // untrusted automation text must never reach it.
          "opensession-publish": () =>
            createPublishMcpServer({
              sessionId,
              user: createdBy,
              worktreeDir: () =>
                findSession(sessionId)?.worktreeDir || undefined,
            }),
          // Cross-repo: attach secondary repos as isolated worktrees.
          "opensession-repos": () =>
            createReposMcpServer({
              sessionId,
              attach: (repo, branch) =>
                attachRepo(
                  sessionId,
                  repo,
                  branch,
                  githubCredentialForRun(createdBy)?.env,
                ),
              switchPrimary: (repo) =>
                switchPrimaryRepo(
                  sessionId,
                  repo,
                  false,
                  githubCredentialForRun(createdBy)?.env,
                ),
              snapshot: async () => {
                const s = findSession(sessionId);
                if (!s) return null;
                return {
                  primaryRepo: (await sessionRepoId(s)) ?? defaultRepo().id,
                  branch: s.branch,
                  worktreeDir: s.worktreeDir,
                  attached: s.attachedRepos || [],
                };
              },
              repos: () =>
                Object.values(REPOS).map((p) => ({
                  id: p.id,
                  defaultBranch: p.defaultBranch,
                  sharedCheckout: !!p.sharedCheckout,
                })),
              linkPr: (input) => linkPr(sessionId, input),
              labelPr: (input) => labelPr(sessionId, input),
              checkPrReady: (input) => checkPrMergeReadiness(sessionId, input),
              // Opens a card only the driver can confirm (force-merge.ts);
              // the merge runs with their token, never the run's.
              forceMerge: (input, signal) =>
                forceMergeForSession(sessionId, createdBy, input, signal),
            }),
          // Durable repo/user/team memory, shared both ways with Slack's
          // channel memory. Write tools are
          // interactive-only — automation runs get read-only injection; see
          // memory-tools.ts for the trust model.
          "opensession-memory": () =>
            createMemoryMcpServer({
              user,
              // Lets a write refresh THIS session's memory snapshot without
              // disturbing anyone else's cached prompt prefix.
              sessionId,
              repos: async () => {
                const s = findSession(sessionId);
                return s ? await sessionRepoIds(s) : [];
              },
              fileTools: () => {
                const s = findSession(sessionId);
                return !s || sessionWorkspaceIsRemote(s);
              },
              presentRepos: () => presentMemoryRepos(sessionId),
              sessionLink: sessionLink(sessionId),
            }),
          // Read the web: search it (Claude's WebSearch on a Claude
          // account), fetch a URL as text, search what was fetched, clone a
          // GitHub repo instead of scraping it. The session id picks which
          // scratch dir a clone lands in and the user routes web_search to
          // their personal account first; the tool list is the same for
          // every session, which is what lets it ride the shared server pool.
          "opensession-web": () => createWebMcpServer({ sessionId, user }),
          // Portals are session-scoped supervised HTTP/WebSocket services.
          // The old Preview tool was intentionally replaced rather than
          // aliased: agents should choose Portals for live software.
          "opensession-portals": () =>
            createPortalsMcpServer({
              sessionId,
              worktreeDir: () =>
                findSession(sessionId)?.worktreeDir || undefined,
              // Portals run in the session's workspace Sandbox, or, for a
              // session on this machine whose project asks for it, in a
              // Portal Sandbox provisioned on the first start (portal-sandbox.ts).
              sandbox: async (options) => {
                const session = findSession(sessionId);
                return session
                  ? sandboxForPortals(session, {
                      wake: options?.wake,
                      provision: options?.wake,
                      // The agent's own call, mid-turn: its worktree is at
                      // rest while the tool runs.
                      ownTurn: true,
                    })
                  : null;
              },
              hasSandbox: () => {
                const session = findSession(sessionId);
                return Boolean(session && portalsInSandbox(session));
              },
              shellOnHost: () => {
                const session = findSession(sessionId);
                return Boolean(
                  session &&
                  !session.runner &&
                  !session.sandbox?.provider &&
                  !session.sandbox?.sandboxId,
                );
              },
              sandboxState: () => {
                const session = findSession(sessionId);
                return session ? describePortalSandbox(session) : null;
              },
              runner: () => findSession(sessionId),
              verifyEditorFixture: (leaseId) => {
                const session = findSession(sessionId);
                const grantUser = editorFixtureGrantUser(session);
                if (!grantUser)
                  throw new Error(
                    "This session has no creator identity for Tella verification.",
                  );
                return callMcpTool(
                  "tella-stage",
                  "verify_editor_fixture",
                  { leaseKey: sessionId, leaseId },
                  grantUser,
                  { requireUserGrant: true },
                );
              },
              setDefaultPath: async (path, options) => {
                const session = findSession(sessionId);
                if (!session) throw new Error("Session not found.");
                if (!options?.exclusiveKey) {
                  await touchNativeSessionStrict(sessionId, {
                    previewPath: path || undefined,
                  });
                  try {
                    await releasePreviewPathLease(sessionId);
                  } catch (error) {
                    console.error(
                      `Failed to release preview reservation for ${sessionId}:`,
                      error,
                    );
                  }
                  return {};
                }
                const claim = await claimPreviewPathLease({
                  key: options.exclusiveKey,
                  sessionId,
                  path: path || "/",
                  sourceLeaseId: options.sourceLeaseId,
                  ttlMinutes: options.leaseMinutes,
                });
                if (!claim.ok)
                  throw new Error(
                    "That staging record is already reserved by another active session. Choose or create another record.",
                  );
                try {
                  await touchNativeSessionStrict(sessionId, {
                    previewPath: path || undefined,
                  });
                  return { leaseId: claim.lease.id };
                } catch (error) {
                  await releasePreviewPathLease(sessionId, {
                    leaseId: claim.lease.id,
                  });
                  throw error;
                }
              },
            }),
          // Publish a demo walkthrough (video + before/after + writeup) onto
          // the session's Review tab and the PR description.
          "opensession-walkthrough": () =>
            createWalkthroughMcpServer({
              sessionId,
              by: createdBy,
            }),
          // Human-gated Slack composition: the tool only opens an editable
          // composer. Posting still requires the signed-in person to press Send.
          // Slack downloads: the session's own threads with the bot; anything
          // else only through the session's verified owner's own Slack grant,
          // on a turn that owner sent (never a loop or scheduled tick).
          "opensession-slack": () =>
            createSlackComposeMcpServer({
              sessionId,
              slackGrant: async () => {
                const { verifiedGrantOwner } =
                  await import("../agents/slack/slack-download");
                const owner = verifiedGrantOwner(
                  interactivePrompter(user),
                  findSession(sessionId)?.createdByLogin,
                );
                if (!owner) return undefined;
                const { mcpFreshGrantHeader } = await import("./mcp-oauth");
                const header = await mcpFreshGrantHeader("slack", owner);
                return header?.replace(/^Bearer\s+/i, "") || undefined;
              },
            }),
          // Supervised script runs that outlive the turn and the server
          // (script-runs.ts). Interactive only, like Portals: a run outlives
          // the call, and automation text must not leave one behind.
          "opensession-scripts": () =>
            createScriptsMcpServer({
              sessionId,
              user: createdBy,
            }),
          // GPU jobs on the session's GPU machine (gpu-jobs.ts). Interactive
          // only: a job outlives the call and bills a GPU.
          "opensession-gpu": () =>
            createGpuMcpServer({
              sessionId,
              user: createdBy,
            }),
          // Ask the person watching for files from their own computer. They
          // pick the files; the agent never names a path there. Interactive
          // only: the purpose string is shown to a person as a request.
          "opensession-local-files": () =>
            createLocalFilesMcpServer({ sessionId }),
          // A folder on the person's own computer, reached through the app
          // that connected it (local-folders.ts). File tools only, and only
          // for turns the folder's owner prompted.
          "opensession-local-folders": () =>
            createLocalFoldersMcpServer({
              sessionId,
              user,
              workspace: () => {
                const s = findSession(sessionId);
                if (!s || sessionWorkspaceIsRemote(s)) return null;
                return {
                  scratchDir: hostSessionScratchDir(sessionId),
                  roots: [
                    ...(s.worktreeDir ? [s.worktreeDir] : []),
                    ...(s.attachedRepos ?? []).map((repo) => repo.dir),
                  ],
                };
              },
            }),
          // AskUserQuestion for engines without a canUseTool hook (Codex):
          // blocks on the same UI question card + Slack escalation as the
          // native Claude tool. claude-runner strips this server so Claude
          // keeps using the native AskUserQuestion instead of a duplicate.
          "opensession-ask": () =>
            createAskUserMcpServer({
              ask: makeAskHandler(sessionId),
            }),
          // Dynamic workflows: deterministic agent fan-out from a
          // model-authored script (Agents panel). Interactive-only like the
          // siblings — the automation fail-closed gate in the run-rpc builder
          // below withholds it from automation-owned sessions.
          // No defaultModel: agents run on WORKFLOW_DEFAULT_MODEL (Opus), NOT
          // the session's model — a fan-out shouldn't silently inherit
          // whatever the orchestrator happens to be on.
          // No mcpAllowlist/deniedTools either: a script's mcp.* calls get
          // exactly what this user's own interactive runs get (the
          // `allowedUsers` gate still applies via createdBy, and
          // confirm-gated servers are dropped wholesale in workflow-mcp.ts).
          "opensession-workflows": () =>
            createWorkflowsMcpServer({
              sessionId,
              user: createdBy,
              workspace: async (repo, hint) => {
                const session = findSession(sessionId);
                if (!session) return undefined;
                const context = await resolveSessionRepoContext(
                  session,
                  repo,
                  hint,
                );
                if (!context) return undefined;
                return {
                  cwd: context.dir,
                  repo: context.repo,
                  baseBranch: context.branch,
                };
              },
              // The in-process servers a SCRIPT may call (mcp.opensession-assets
              // .write_asset and friends). Passing the whole set is safe and is
              // the point: workflow-mcp.ts intersects it with its own allowlist,
              // so this can only ever narrow, and a server this run does not
              // carry stays absent. Rebuilt per host because an McpServer holds
              // exactly ONE transport — mounting the session's own instance on
              // the workflow's in-memory pair would steal it from run-rpc. The
              // recursion is lazy and terminates: this closure runs on a
              // script's first mcp.* call, and the workflows server the rebuild
              // produces is excluded from the allowlist anyway.
              inProcessMcp: () => interactiveMcpServers(user, sessionId),
            }),
          // Per-session scratch assets (previewed in the Assets tab).
          // Works in Ask mode — writes land outside the checkout.
          "opensession-assets": () => createAssetsMcpServer({ sessionId }),
          // ```vega-lite fences render on their own; this compiles a spec
          // for the agent and offloads big data into the session's assets.
          "opensession-charts": () => createChartsMcpServer({ sessionId }),
          // Pages shown inline under a turn (html_render) and the headless
          // preview that checks them. Interactive-only: the browser is
          // open-world, so automation input does not get to drive it.
          "opensession-html": () => createHtmlMcpServer({ sessionId }),
          // The comment threads people left on this session's transcript:
          // read them, and reply in the one a person sent to this session.
          "opensession-comments": () => createCommentsMcpServer({ sessionId }),
          // Named SQLite databases kept outside every repo (databases.ts),
          // browsed in the Databases view. Unscoped here: an interactive
          // session reaches every database, the way it reaches every
          // report. Automation runs get the same server scoped to their
          // own databases (automations.ts).
          "opensession-databases": () =>
            createDatabasesMcpServer({
              sessionId,
              user: createdBy,
            }),
          // The user's Desk todo list — add/list/complete/drop/update.
          // Interactive-only like the siblings (the automation branch below
          // fails closed): untrusted ticket text must not write to a
          // human's list.
          "opensession-todos": () =>
            createTodosMcpServer({
              sessionId,
              user: createdBy,
            }),
          // The company roadmap (Library → Roadmap): read the direction and
          // plan, file ideas with their evidence, link work and post
          // progress. Interactive-only: automation input does not get to
          // change the company's plan.
          "opensession-roadmap": () =>
            createRoadmapMcpServer({
              sessionId,
              user: createdBy,
              // The default product: the one this session's repository
              // belongs to. A scratch session works in none.
              repos: async () => {
                const s = findSession(sessionId);
                return s && s.mode !== "scratch" ? await sessionRepoIds(s) : [];
              },
            }),
          // "Check back on this later": a durable kernel-timer prompt delivered
          // to THIS session (scheduled-prompts.ts). Interactive-only: it
          // authors a future turn in a human's session.
          "opensession-schedule": () =>
            createScheduleMcpServer({
              sessionId,
              user: createdBy,
            }),
          // Friction log — log_papercut/list_papercuts, per-repo toggle in
          // Settings → Papercuts (dropped here when the repo opted out).
          ...papercutsServerFor(sessionId, "prompt", createdBy),
          // The company's subscription revenue, read-only. Interactive-only:
          // revenue and customer names are company data, and automation
          // input does not get to steer what is read out of them.
          ...chartmogulServerFor(),
          ...mcpAnalyticsServerFor(sessionId, createdBy),
          // The Sandbox desktop for the agent: screenshot, mouse, keyboard.
          // Only a sandboxed session has one; the person watches the same
          // screen in the session's Desktop tab.
          ...desktopServerFor(sessionId),
        }
      : {}),
  });
}

// Codex cannot consume Claude SDK in-process MCP servers directly. Expose the
// same interactive opensession-* tools through the run-rpc stdio proxy so Codex
// sessions can inspect/create/steer Open Session sessions too. Goal-driven
// sessions additionally get opensession-goal-self (next-wake/ledger/pause tools),
// matching what the in-process path hands them at the runAgent call sites.
/**
 * The automation-bar server set for an automation-owned session: papercuts +
 * the automation's own report/workflows rebuild + (selfImprove automations
 * only) the scoped spawn/self pair. This is exactly what the run-rpc fallback
 * builder below serves for these sessions. Exported so launchers that proxy
 * opensession-* servers into a detached run host (run-session's hosted pi
 * path) can compute proxy names that resolve to this same fail-closed set,
 * never the interactive siblings.
 *
 * `humanPrompter` names the person whose message this turn answers, when a
 * person (not the automation's tick) prompted the session. Their turn adds
 * the full `opensession-sessions` toolset (`isAdmin` plus `humanResume`), as
 * in any session that person drives: send_to_session, create_session,
 * answer/cancel and the spawn suite, with sessions it creates owned by that
 * person as ordinary interactive sessions. A spawn-only shape here once left
 * a teammate's turn unable to message another session while its prompt said
 * to. The automation's own runs never carry it: the prompt they act on is
 * untrusted text, and the person present is what makes steering legitimate.
 * The gate is applied here, at the one mount point every launch and reattach
 * path resolves through: `interactivePrompter` drops every machine actor and
 * every scheduled /loop tick sent in a person's name (`"Kent (loop)"`), so a
 * caller that only has the persisted account user still fails closed.
 * The same turn also gets `opensession-keychain` for asking for and using
 * API credentials (no registration, changes, logins or Mac Keychain): the
 * person is driving, and an owner still approves each personal one.
 * Descendants (sandboxed children with a publication policy) are excluded.
 *
 * A wait registered on such a turn wakes as `waitActor(person)`. That turn
 * gets `opensession-sessions` in its `waitContinuation` shape only: the
 * waits and task_status, so it can re-arm or move on to the next child,
 * never spawn, cancel or borrow credentials.
 *
 * An auto-triage session that reports into a Plain discussion
 * (`plainDiscussionId`) also carries `opensession-plain-discussion`, so a
 * follow-up asked in that discussion can reply to the customer or run a
 * Stripe action through its Approve/Deny card; the discussion deny-set
 * (session-run-inputs.ts) keeps the direct writes closed. A turn relayed from
 * the discussion is sent by `PLAIN_ACTOR`, a machine actor, so it unlocks no
 * spawn suite.
 */
export async function automationSessionMcp(
  session: {
    automation?: string;
    worktreeDir?: string | null;
    automationDescendantPolicy?: unknown;
    plainDiscussionId?: string | null;
    automationEvent?: string;
  },
  sessionId: string,
  opts: { humanPrompter?: string } = {},
): Promise<Record<string, unknown>> {
  const servers: Record<string, unknown> = {
    ...papercutsServerFor(
      sessionId,
      "automation",
      `${session.automation} (automation)`,
    ),
    ...((await automationRunMcpForSession(session, sessionId)) || {}),
    ...((await selfImproveMcpForSession(session, sessionId)) || {}),
  };
  const prompter = interactivePrompter(opts.humanPrompter);
  // The wake of a wait that a person's own turn registered: no person is
  // present, so no spawn suite and no keychain, but the turn keeps the waits
  // and task_status to follow up on what that person asked it to watch. A
  // selfImprove automation's own shape already carries more, so it stays.
  const continuing = prompter
    ? null
    : waitContinuationOwner(opts.humanPrompter);
  if (
    continuing &&
    session.automation &&
    !session.automationDescendantPolicy &&
    !servers["opensession-sessions"]
  ) {
    servers["opensession-sessions"] = createSessionsMcpServer({
      createdBy: continuing,
      isAdmin: false,
      waitContinuation: true,
      currentSessionId: sessionId,
    });
  }
  if (prompter && session.automation && !session.automationDescendantPolicy) {
    servers["opensession-sessions"] = createSessionsMcpServer({
      createdBy: prompter,
      isAdmin: true,
      humanResume: true,
      currentSessionId: sessionId,
    });
    // The person may ask for and use API credentials, as in any session
    // they drive: workspace ones directly, personal ones once the owner
    // approves the person's ask. They may also register, change or delete
    // their own API credentials through a card only their sign-in answers.
    // Never logins.
    servers["opensession-keychain"] = createKeychainMcpServer({
      sessionId,
      user: prompter,
      automationTurn: true,
    });
  }
  if (session.plainDiscussionId && !session.automationDescendantPolicy) {
    Object.assign(
      servers,
      plainDiscussionSessionMcp(sessionId, session.plainDiscussionId),
    );
  }
  return servers;
}

registerInteractiveMcpBuilder(
  async (sessionId, user, promptEntryId, humanPrompter) => {
    // Automation-owned sessions run on untrusted event/ticket text. Their runs
    // only ever carry the automation-bar set (automationSessionMcp above), but
    // this builder is also run-rpc's FALLBACK resolver for any registered run
    // token, so it must fail closed here rather than hand session-control or
    // admin tools to an automation that asks for them.
    const session = sessionId ? findSession(sessionId) : undefined;
    if (sessionId && session?.automation) {
      return automationSessionMcp(session, sessionId, { humanPrompter });
    }
    // Same fail-closed rule for a Plain discussion session: untrusted ticket
    // text, so only the approval server (plainDiscussionSessionMcp above).
    if (sessionId && session?.plainDiscussionId) {
      return plainDiscussionSessionMcp(sessionId, session.plainDiscussionId);
    }
    const servers = interactiveMcpServers(user, sessionId, promptEntryId);
    const goalId = session?.goalId;
    if (goalId)
      (servers as Record<string, unknown>)["opensession-goal-self"] =
        createGoalSelfMcpServer(goalId);
    return servers;
  },
);

// NOTE: the run-rpc unix socket and the loopback MCP HTTP listener are NOT
// started here. Registering a builder is a cheap in-memory assignment; binding
// a socket is not, and this module sits on the import chain of most of
// src/server — so a module-scope start meant any script, test or one-off bun
// process that touched that chain bound (and unlinked) the LIVE server's
// socket, killing every in-flight run's MCP calls until the heal ticker
// rebound (2026-07-16, 2026-07-17, 2026-08-16). opensession.ts calls
// startRunRpcServer() / startMcpHttpServer() explicitly instead.
