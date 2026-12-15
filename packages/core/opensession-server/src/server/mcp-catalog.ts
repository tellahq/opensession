/**
 * The in-process MCP surface as data: every opensession-* server, who builds
 * it, which runs can see it, and a placeholder-context factory that returns
 * the REAL server so its tools can be listed over MCP.
 *
 * Why this exists: which tools an agent gets, and why, was only ever readable
 * by tracing interactive-mcp.ts, automations.ts, handlers.ts and goal-runner.ts
 * by hand. scripts/gen-catalogs.ts walks this table, talks tools/list to each
 * built server, and writes docs/generated/mcp-tools.md; a test regenerates the
 * catalog and fails when the committed file is stale, and wiring tests assert
 * this table still matches the interactive and automation server sets.
 *
 * Two rules keep it honest:
 *
 *  - `build()` returns the SAME server the runtime builds, with placeholder
 *    context. Nothing here re-declares a tool, so a tool cannot be added to a
 *    server without appearing in the catalog. Handlers are never invoked by the
 *    generator (tools/list only), so the placeholder callbacks throw.
 *  - `runClasses` and `condition` are DECLARED, because "which runs get this
 *    server" lives in call sites, not in the server object.
 *    mcp-catalog.test.ts checks the declarations against the interactive and
 *    automation wiring, so a new server in either set fails until it is listed.
 *
 * This module deliberately does NOT import interactive-mcp.ts: that module
 * starts the run-rpc socket server as a load-time side effect, which a doc
 * generator must never do (it would unlink the live instance's socket).
 */

import type { InProcessMcpServer } from "./inprocess-mcp";
import { INTERNAL_MCP_CAPABILITIES } from "./mcp-capabilities";
import { createAdminMcpServer } from "../agents/slack/admin-tools";
import { createAskUserMcpServer } from "../agents/slack/ask-tools";
import { createAssetsMcpServer } from "../agents/slack/assets-tools";
import { createGithubMcpServer } from "../agents/slack/github-tools";
import {
  createGoalSelfMcpServer,
  createGoalsMcpServer,
} from "../agents/slack/goal-tools";
import { createHumansMcpServer } from "../agents/slack/humans-tools";
import { createKeychainMcpServer } from "../agents/slack/keychain-tools";
import { createMemoryMcpServer } from "../agents/slack/memory-tools";
import { createPapercutsMcpServer } from "../agents/slack/papercuts-tools";
import { createPublishMcpServer } from "../agents/slack/publish-tools";
import { createReportMcpServer } from "../agents/slack/report-tools";
import { createDatabasesMcpServer } from "../agents/slack/databases-tools";
import { createDocsMcpServer } from "../agents/slack/docs-tools";
import { createReposMcpServer } from "../agents/slack/repos-tools";
import { createSearchMcpServer } from "../agents/slack/search-tools";
import { createSelfImproveMcpServer } from "../agents/slack/self-improve-tools";
import { createSessionsMcpServer } from "../agents/slack/sessions-tools";
import { createSlackComposeMcpServer } from "../agents/slack/slack-compose-tools";
import { createLocalFilesMcpServer } from "../agents/slack/local-files-tools";
import { createPlainDiscussionMcpServer } from "../agents/plain/discussion-tools";
import { createTodosMcpServer } from "../agents/slack/todos-tools";
import { createTurnMcpServer } from "../agents/slack/turn-tools";
import { createWalkthroughMcpServer } from "../agents/slack/walkthrough-tools";
import { createWorkflowsMcpServer } from "../agents/slack/workflow-tools";
import { createAuditMcpServer } from "./audit-mcp";
import { createHealthMcpServer } from "./health-mcp";
import { createUsageMcpServer } from "./usage-mcp";
import { createRunnersMcpServer } from "./runners-mcp";
import { createLocalFoldersMcpServer } from "./local-folders-mcp";
import { createScheduleMcpServer } from "./schedule-mcp";
import { createScriptsMcpServer } from "./scripts-mcp";
import { createGpuMcpServer } from "./gpu-mcp";
import { createPortalsMcpServer } from "./portals-mcp";
import { createChartsMcpServer } from "./charts-mcp";
import { createChartMogulMcpServer } from "./chartmogul-mcp";
import { createMcpAnalyticsMcpServer } from "./mcp-analytics-mcp";
import { createRoadmapMcpServer } from "../agents/slack/roadmap-tools";
import { createHtmlMcpServer } from "./html-mcp";
import { createCommentsMcpServer } from "./comments-mcp";
import { createDesktopMcpServer } from "./desktop-mcp";
import { createSelfDeployMcpServer } from "./self-deploy";
import { createWebMcpServer } from "./web-mcp";

/**
 * The classes of run that carry in-process servers. One entry per wiring site,
 * because that is the granularity the security model reasons about.
 */
export type RunClass =
  /** Web UI + native clients: interactiveMcpServers (interactive-mcp.ts). */
  | "interactive"
  /** Automation runs, and interactive resumes of automation-owned sessions. */
  | "automation"
  /** The Slack agent loop's per-run set (agents/slack/handlers.ts). */
  | "slack"
  /** Goal wakes (goal-runner.ts). */
  | "goal"
  /** Built here, wired into no run — a live registration with no call site. */
  | "unwired";

export interface CatalogVariant {
  /** How this build differs from the primary one, in one line. */
  label: string;
  runClasses: RunClass[];
  build: () => InProcessMcpServer;
}

export interface McpServerCatalogEntry {
  /** MCP server name; the model sees `mcp__<name>__<tool>`. */
  name: string;
  /** What it is for, one line. */
  summary: string;
  /** Module owning the tool definitions. */
  source: string;
  /** Call sites that hand the server to a run. */
  wiring: string[];
  runClasses: RunClass[];
  /** Availability condition beyond the run class (a flag, a toggle, a mode). */
  condition?: string;
  /** Anything a reader of the catalog would otherwise have to discover. */
  note?: string;
  /** The server as its PRIMARY run class builds it. */
  build: () => InProcessMcpServer;
  /** Other contexts that build a DIFFERENT tool set from the same module. */
  variants?: CatalogVariant[];
}

// ── Placeholder context ──────────────────────────────────────────────────────
//
// Fixed values, never the live instance's: the generated catalog has to be
// byte-identical on every checkout, so nothing here may read machine state.
// (Tool descriptions that interpolate config — the persona name, the default
// repo — are pinned by the generator's hermetic config instead; see
// scripts/gen-catalogs.ts.)

const SESSION_ID = "os-00000000-0000-7000-0000-000000000000";
const USER = "You";
const AUTOMATION = "Example automation";

/** Placeholder callbacks: the generator lists tools, it never calls them. */
function unused(what: string): never {
  throw new Error(`mcp-catalog placeholder context: ${what} is never called`);
}

export const MCP_SERVER_CATALOG: McpServerCatalogEntry[] = [
  {
    name: "opensession-sessions",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-sessions"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/sessions-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/agents/slack/handlers.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "slack", "automation"],
    condition:
      "Automation runs get it ONLY with the human-set `selfImprove` flag, and then in the `automationSelf` build below. A person's own turn in an automation-owned session gets the full build (`isAdmin` + `humanResume`).",
    note: "The control tools (answer/send/cancel/create) are gated on `isAdmin`; Slack passes isAdmin only for the configured trusted user.",
    build: () =>
      createSessionsMcpServer({
        createdBy: USER,
        isAdmin: true,
        currentSessionId: SESSION_ID,
      }),
    variants: [
      {
        label: "selfImprove automation (isAdmin: false, automationSelf: true)",
        runClasses: ["automation"],
        build: () =>
          createSessionsMcpServer({
            createdBy: `${AUTOMATION} (automation)`,
            isAdmin: false,
            automationSelf: true,
            currentSessionId: SESSION_ID,
          }),
      },
      {
        label:
          "wake of a person's wait in an automation-owned session (isAdmin: false, waitContinuation: true)",
        runClasses: ["automation"],
        build: () =>
          createSessionsMcpServer({
            createdBy: USER,
            isAdmin: false,
            waitContinuation: true,
            currentSessionId: SESSION_ID,
          }),
      },
    ],
  },
  {
    name: "opensession-admin",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-admin"].summary,
    source: "packages/core/opensession-server/src/agents/slack/admin-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/agents/slack/handlers.ts",
    ],
    runClasses: ["interactive", "slack"],
    note: "Automation and MCP-connection tools are gated on `isAdmin`; channel memory is not.",
    build: () =>
      createAdminMcpServer({
        channel: "opensession",
        userId: "opensession",
        isDM: false,
        isPrivate: false,
        createdBy: USER,
        isAdmin: true,
      }),
  },
  {
    name: "opensession-runners",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-runners"].summary,
    source: "packages/core/opensession-server/src/server/runners-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Only on an Owner's or Admin's turn (roles.ts): a Runner is a trusted machine.",
    build: () => createRunnersMcpServer({ user: USER, sessionId: SESSION_ID }),
  },
  {
    name: "opensession-goals",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-goals"].summary,
    source: "packages/core/opensession-server/src/agents/slack/goal-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    note: "create/update/delete/steer are gated on `isAdmin`.",
    build: () => createGoalsMcpServer({ createdBy: USER, isAdmin: true }),
  },
  {
    name: "opensession-search",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-search"].summary,
    source: "packages/core/opensession-server/src/agents/slack/search-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    note: "Automation runs get it only as a memory Dreaming run, to review past sessions.",
    build: () => createSearchMcpServer(),
  },
  {
    name: "opensession-self-deploy",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-self-deploy"].summary,
    source: "packages/core/opensession-server/src/server/self-deploy.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Withheld from dev instances (isDevInstance()) — the script targets the production service and state. Also withheld from a Member's turn (roles.ts).",
    build: () => createSelfDeployMcpServer({ user: USER }),
  },
  {
    name: "opensession-humans",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-humans"].summary,
    source: "packages/core/opensession-server/src/agents/slack/humans-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/agents/slack/handlers.ts",
      "packages/core/opensession-server/src/server/goal-runner.ts",
    ],
    runClasses: ["interactive", "slack", "goal"],
    condition:
      "Interactive runs need a session id (the answer routes back to it).",
    build: () =>
      createHumansMcpServer({
        sessionId: SESSION_ID,
        createdBy: USER,
        isAdmin: true,
      }),
  },
  {
    name: "opensession-keychain",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-keychain"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/keychain-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () => createKeychainMcpServer({ sessionId: SESSION_ID, user: USER }),
  },
  {
    name: "opensession-publish",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-publish"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/publish-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () =>
      createPublishMcpServer({
        sessionId: SESSION_ID,
        user: USER,
        worktreeDir: () => undefined,
      }),
  },
  {
    name: "opensession-repos",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-repos"].summary,
    source: "packages/core/opensession-server/src/agents/slack/repos-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () =>
      createReposMcpServer({
        sessionId: SESSION_ID,
        attach: () => unused("attach"),
        switchPrimary: () => unused("switchPrimary"),
        snapshot: () => null,
        repos: () => [
          { id: "example", defaultBranch: "main", sharedCheckout: false },
        ],
        linkPr: () => unused("linkPr"),
        labelPr: () => unused("labelPr"),
        checkPrReady: () => unused("checkPrReady"),
        forceMerge: () => unused("forceMerge"),
      }),
  },
  {
    name: "opensession-memory",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-memory"].summary,
    source: "packages/core/opensession-server/src/agents/slack/memory-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition: "Needs a session id.",
    note: "Memory lives in git repositories (docs/memory-repos.md). Sessions with a local checkout edit and push it and get only search_memory; automations, Sandbox and Runner sessions also get the file tools, which commit on the server.",
    build: () =>
      createMemoryMcpServer({
        user: USER,
        repos: () => ["example"],
        fileTools: () => true,
      }),
  },
  {
    name: "opensession-web",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-web"].summary,
    source: "packages/core/opensession-server/src/server/web-mcp.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/goal-runner.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "goal", "automation"],
    condition:
      "Needs a session id. Automations get it only when their MCP allowlist names it.",
    build: () => createWebMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-portals",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-portals"].summary,
    source: "packages/core/opensession-server/src/server/portals-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Needs a session id. Not in an Ask session: it runs commands in the checkout.",
    build: () =>
      createPortalsMcpServer({
        sessionId: SESSION_ID,
        worktreeDir: () => undefined,
        verifyEditorFixture: async () => {
          throw new Error("catalog-only fixture verifier");
        },
        setDefaultPath: async () => ({}),
        sandbox: async () => null,
        hasSandbox: () => false,
        runner: () => undefined,
      }),
  },
  {
    name: "opensession-desktop",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-desktop"].summary,
    source: "packages/core/opensession-server/src/server/desktop-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a sandboxed session.",
    build: () =>
      createDesktopMcpServer({
        sessionId: SESSION_ID,
        control: async () => null,
      }),
  },
  {
    name: "opensession-walkthrough",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-walkthrough"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/walkthrough-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition:
      "Needs a session id. Automation runs get it in code mode only, with publish_walkthrough alone: it writes to the run's own session and PR.",
    build: () =>
      createWalkthroughMcpServer({ sessionId: SESSION_ID, by: USER }),
  },
  {
    name: "opensession-slack",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-slack"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/slack-compose-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () => createSlackComposeMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-scripts",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-scripts"].summary,
    source: "packages/core/opensession-server/src/server/scripts-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Needs a session id. Not in an Ask session: it runs commands in the checkout.",
    build: () => createScriptsMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-gpu",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-gpu"].summary,
    source: "packages/core/opensession-server/src/server/gpu-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () => createGpuMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-local-files",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-local-files"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/local-files-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () => createLocalFilesMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-local-folders",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-local-folders"].summary,
    source: "packages/core/opensession-server/src/server/local-folders-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    build: () =>
      createLocalFoldersMcpServer({
        sessionId: SESSION_ID,
        user: USER,
        workspace: () => null,
      }),
  },
  {
    name: "opensession-plain-discussion",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-plain-discussion"].summary,
    source:
      "packages/core/opensession-server/src/agents/plain/discussion-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/session-create.ts",
      "packages/core/opensession-server/src/server/run-session.ts",
    ],
    runClasses: ["interactive"],
    condition:
      "Only a session that answers a Plain discussion (plainDiscussionId): an Ask Sidekick session carries this server alone instead of the interactive set; an auto-triage session that reports into a discussion carries it beside the automation-bar set on its later turns.",
    build: () =>
      createPlainDiscussionMcpServer({
        sessionId: SESSION_ID,
        discussionId: "disc_00000000000000000000000000",
      }),
  },
  {
    name: "opensession-ask",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-ask"].summary,
    source: "packages/core/opensession-server/src/agents/slack/ask-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/agents/slack/handlers.ts",
    ],
    runClasses: ["interactive", "slack"],
    condition: "Needs a session id.",
    build: () => createAskUserMcpServer({ ask: () => unused("ask") }),
  },
  {
    name: "opensession-workflows",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-workflows"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/workflow-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition:
      "Automation runs get it ONLY with the human-set `workflows` flag. Not in an interactive Ask session: merge() lands write agents on its checkout.",
    note: "An automation's build passes its own mcpAllowlist + AUTOMATION_DENIED_TOOLS, so a script's mcp.* calls cannot widen the run's least-privilege surface. Same tools either way.",
    build: () =>
      createWorkflowsMcpServer({
        sessionId: SESSION_ID,
        user: USER,
        workspace: () => undefined,
      }),
  },
  {
    name: "opensession-assets",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-assets"].summary,
    source: "packages/core/opensession-server/src/agents/slack/assets-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Needs a session id. Works in read-only Ask mode — assets land outside the checkout.",
    build: () => createAssetsMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-charts",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-charts"].summary,
    source: "packages/core/opensession-server/src/server/charts-mcp.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition:
      "Needs a session id. Held to the automation bar: its only write is offloaded chart data into the calling session's own assets.",
    build: () => createChartsMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-html",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-html"].summary,
    source: "packages/core/opensession-server/src/server/html-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Needs a session id and Chrome on the host for previews and measuring. Interactive-only: its browser loads remote resources, through a proxy that reaches only public addresses.",
    build: () => createHtmlMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-comments",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-comments"].summary,
    source: "packages/core/opensession-server/src/server/comments-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Needs a session id. Reads and replies only within the run's own session.",
    build: () => createCommentsMcpServer({ sessionId: SESSION_ID }),
  },
  {
    name: "opensession-todos",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-todos"].summary,
    source: "packages/core/opensession-server/src/agents/slack/todos-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    note: "Reminder times are described in the list owner's configured timezone.",
    build: () => createTodosMcpServer({ sessionId: SESSION_ID, user: USER }),
  },
  {
    name: "opensession-schedule",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-schedule"].summary,
    source: "packages/core/opensession-server/src/server/schedule-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition: "Needs a session id.",
    note: "Delivery is a SessionKernel timer (scheduled-prompts.ts), so it survives restarts. Delivery times are described in the user's configured timezone.",
    build: () => createScheduleMcpServer({ sessionId: SESSION_ID, user: USER }),
  },
  {
    name: "opensession-papercuts",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-papercuts"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/papercuts-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition:
      "Dropped when the session's repo opted out (Settings → Papercuts).",
    note: "Automation-safe friction log: append-only, reads nothing sensitive, and exposes no control surface.",
    build: () =>
      createPapercutsMcpServer({
        sessionId: SESSION_ID,
        runKind: "prompt",
        by: USER,
        defaults: () => ({}),
      }),
  },
  {
    name: "opensession-report",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-report"].summary,
    source: "packages/core/opensession-server/src/agents/slack/report-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/automations.ts"],
    runClasses: ["automation"],
    build: () =>
      createReportMcpServer({
        automationId: "example",
        automationName: AUTOMATION,
        sessionId: SESSION_ID,
      }),
  },
  {
    name: "opensession-databases",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-databases"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/databases-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition: "Needs a session id.",
    note: "Automation runs get it scoped to the automation's own databases, the way opensession-report only publishes into its own group. Every statement is screened (database-sql-guard.ts) and runs on the databases worker, never on the gateway thread.",
    build: () =>
      createDatabasesMcpServer({
        sessionId: SESSION_ID,
        user: USER,
      }),
  },
  {
    name: "opensession-docs",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-docs"].summary,
    source: "packages/core/opensession-server/src/agents/slack/docs-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    note: "The team space only: a shared session's turn can come from anyone and its transcript is shared, so private pages stay out. Writes go through the docs worker, so an open page updates live; automations get none.",
    build: () => createDocsMcpServer({ sessionId: SESSION_ID, user: USER }),
  },
  {
    name: "opensession-chartmogul",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-chartmogul"].summary,
    source: "packages/core/opensession-server/src/server/chartmogul-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Only once the instance has a ChartMogul API key (the ChartMogul page in Library connects one).",
    note: "Read-only: every tool is a GET with the instance key, which the agent never sees. Interactive-only because revenue and customer names are company data.",
    build: () => createChartMogulMcpServer(),
  },
  {
    name: "opensession-mcp-analytics",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-mcp-analytics"].summary,
    source: "packages/core/opensession-server/src/server/mcp-analytics-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/interactive-mcp.ts"],
    runClasses: ["interactive"],
    condition:
      "Only once the instance has a PostHog connection (the PostHog page in Library connects one).",
    note: "Queries are read-only HogQL with the instance key, which the agent never sees. Saved charts land on the PostHog page; people add them to its dashboard. Interactive-only because product analytics are company data.",
    build: () =>
      createMcpAnalyticsMcpServer({ sessionId: SESSION_ID, user: USER }),
  },
  {
    name: "opensession-roadmap",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-roadmap"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/roadmap-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    condition:
      "Automations get it only when their MCP allowlist names it, and then the automation build below.",
    note: "It writes the shared company plan, so an automation's build cannot change a direction, an initiative's shape or a product: it reads the plan and meeting notes, files ideas, links work and posts progress. Workflow scripts may read it and file ideas, nothing else.",
    build: () => createRoadmapMcpServer({ sessionId: SESSION_ID, user: USER }),
    variants: [
      {
        label:
          "automation opted in by its allowlist (reads, meetings, suggest_idea, link_work, post_initiative_update)",
        runClasses: ["automation"],
        build: () =>
          createRoadmapMcpServer({
            sessionId: SESSION_ID,
            automation: AUTOMATION,
            repos: () => ["example"],
          }),
      },
    ],
  },
  {
    name: "opensession-turn",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-turn"].summary,
    source: "packages/core/opensession-server/src/agents/slack/turn-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/automations.ts"],
    runClasses: ["automation"],
    note: "Held to the papercuts bar: reads nothing, controls nothing.",
    build: () => createTurnMcpServer({ turnKey: SESSION_ID }),
  },
  {
    name: "opensession-health",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-health"].summary,
    source: "packages/core/opensession-server/src/server/health-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/automations.ts"],
    runClasses: ["automation"],
    note: "The only way a monitor can see its own host: loopback fetches are refused and unattended ask runs have no shell. One argument-less read, no writes.",
    build: () => createHealthMcpServer(),
  },
  {
    name: "opensession-usage",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-usage"].summary,
    source: "packages/core/opensession-server/src/server/usage-mcp.ts",
    wiring: [
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
      "packages/core/opensession-server/src/server/automations.ts",
    ],
    runClasses: ["interactive", "automation"],
    note: "Lists only accounts the run may use (shared pool, plus the run user's personal ones), with no tokens or credential paths. Its one lever, refresh, re-polls each provider at most once per 5 minutes per instance.",
    build: () => createUsageMcpServer({ user: USER }),
  },
  {
    name: "opensession-audit",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-audit"].summary,
    source: "packages/core/opensession-server/src/server/audit-mcp.ts",
    wiring: ["packages/core/opensession-server/src/server/automations.ts"],
    runClasses: ["automation"],
    note: "One optional UTC date selects a rolled-up daily digest; it exposes no raw audit files or writes.",
    build: () => createAuditMcpServer(),
  },
  {
    name: "opensession-self",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-self"].summary,
    source:
      "packages/core/opensession-server/src/agents/slack/self-improve-tools.ts",
    wiring: ["packages/core/opensession-server/src/server/automations.ts"],
    runClasses: ["automation"],
    condition: "Only with the human-set `selfImprove` flag on that automation.",
    build: () =>
      createSelfImproveMcpServer({
        automationName: AUTOMATION,
        getOwn: async () => null,
        updateOwnPrompt: async () => unused("updateOwnPrompt"),
      }),
  },
  {
    name: "opensession-github",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-github"].summary,
    source: "packages/core/opensession-server/src/agents/slack/github-tools.ts",
    wiring: ["packages/core/opensession-server/src/agents/slack/handlers.ts"],
    runClasses: ["slack"],
    note: "Slack-loop only: it reports back into the originating Slack thread. Open Session sessions use the PR panel instead.",
    build: () => createGithubMcpServer({ requestedBy: "U0EXAMPLE" }),
  },
  {
    name: "opensession-goal-self",
    summary: INTERNAL_MCP_CAPABILITIES["opensession-goal-self"].summary,
    source: "packages/core/opensession-server/src/agents/slack/goal-tools.ts",
    wiring: [
      "packages/core/opensession-server/src/server/goal-runner.ts",
      "packages/core/opensession-server/src/server/interactive-mcp.ts",
    ],
    runClasses: ["goal"],
    condition: "Only on a session that carries a goalId.",
    note: "Deliberately NOT in SHARED_INPROCESS_SERVERS: goal wakes keep per-session engine servers, because the tool list is discovered once per directory instance.",
    build: () => createGoalSelfMcpServer("goal-example"),
  },
];

/** Catalog entries whose server a given run class can see. */
export function catalogFor(runClass: RunClass): McpServerCatalogEntry[] {
  return MCP_SERVER_CATALOG.filter(
    (e) =>
      e.runClasses.includes(runClass) ||
      e.variants?.some((v) => v.runClasses.includes(runClass)),
  );
}
