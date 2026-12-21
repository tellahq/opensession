/**
 * Automations: cron-scheduled agent sessions, Devin-style.
 * Definitions live in the central application catalog (catalog-documents.ts,
 * namespace `automations`, keyed by automation id); every read and write here
 * is an awaited kernel RPC, never a synchronous file read. Each run creates a
 * normal opensession session so it shows up in the sessions list and UI.
 */
import { randomUUIDv7 } from "bun";
import { automationBranchName } from "./automation-branch";
import { OPENSESSION_SESSIONS_DIR, newSessionId } from "./paths";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "path";
import { writeJsonAtomicAsync } from "./shared/atomic-write";
import { pathExists, readTextIfExists } from "./shared/async-fs";
import { catalogDocuments } from "./catalog-documents";
import {
  RequestBodyTooLargeError,
  readRequestTextWithinLimit,
  webhookBodyTooLargeResponse,
} from "./shared/bounded-body";
import { labelIdentity } from "./shared/user-mappings";
import { isShuttingDown } from "./shutdown-state";
import { parseCron, cronMatches, nextRun } from "./cron";
import {
  STRIPE_CONFIRM_TOOLS,
  declaredRunFailure,
  filterMcpServers,
} from "./runner-shared";
import { getAccountById } from "./claude-accounts";
import { getCodexAccountById } from "./codex-accounts";
import { getXaiAccountById } from "./xai-accounts";
import { isAgentLiveEngineBusy, runAgent } from "./agent-runner";
import { activeRunRecords, hasActiveRunFor } from "./run-journal";
import {
  decideRunStateTransition,
  getRunState,
  isRunStateUnsettled,
} from "./run-state";
import { runAgentHosted } from "./host-client";
import {
  providerFor,
  resolveModel,
  automaticFallbackModel,
  modelLabel,
  toPiModel,
} from "./models";
import {
  createWorktree,
  ensureAskCheckout,
  getRepo,
  listWorktrees,
  REPOS,
  worktreeHeadBranch,
} from "./worktree";
import { engineSessionPatch } from "./sessions";
import { githubRepoOwner } from "./github-app";
import { recordRunOutcome, updateSessionFile } from "./session-cache";
import { sessionKernel } from "./session-kernel";
import { resolvePlainWorkspace } from "./workspace-resolve";
import { getWorkspace } from "./workspaces";
import type { AttachedRepo, NativeSessionFile } from "./types";
import { stateDir } from "./paths";
import { linkThreadInIndex, createSlackPostScanner } from "./slack-links";
import {
  createIncidentDeclarationRecorder,
  incidentsInEvent,
} from "./incident-declarations";
import { createIncidentMcpServer } from "./incident-mcp";
import { createPapercutsMcpServer } from "../agents/slack/papercuts-tools";
import { createReportMcpServer } from "../agents/slack/report-tools";
import { createWalkthroughMcpServer } from "../agents/slack/walkthrough-tools";
import { createDatabasesMcpServer } from "../agents/slack/databases-tools";
import { createRoadmapMcpServer } from "../agents/slack/roadmap-tools";
import { createWorkflowsMcpServer } from "../agents/slack/workflow-tools";
import type { WorkflowAutomationSessionPolicy } from "../shared/workflow-types";
import { createTurnMcpServer } from "../agents/slack/turn-tools";
import { createAuditMcpServer } from "./audit-mcp";
import { createChartsMcpServer } from "./charts-mcp";
import { createWebMcpServer } from "./web-mcp";
import { createHealthMcpServer } from "./health-mcp";
import { createUsageMcpServer } from "./usage-mcp";
import { AUTOMATIONS_ACCOUNT_OWNER } from "./account-owner";
import { papercutsEnabledForRepo } from "./papercuts";
import {
  registerRunToken,
  registerSessionMcpServers,
  unregisterRunToken,
  unregisterSessionMcpServers,
} from "./run-rpc";
import { createSessionsMcpServer } from "../agents/slack/sessions-tools";
import { createSelfImproveMcpServer } from "../agents/slack/self-improve-tools";
import { AUTOMATION_DENIED_TOOLS } from "./automation-denied-tools";
import { audit } from "./audit";
import { getSandboxProvider, type Sandbox } from "./sandbox";
import {
  sandboxAutomationAvailability,
  sandboxAutomationConfig,
} from "./sandbox/config";
import { disposeAutomationSandbox } from "./sandbox/automation-disposal";
import { remoteGuestOsForProvider } from "./sandbox/adapters/bootstrap";
import { primeWorkspaceSandbox } from "./sandbox/workspace-rpc";
import { sandboxSessionScratchDir } from "./session-scratch";
import { configuredIntegration, defaultRepo, personaName } from "./config";
import { shouldPersistModelSwitch, type StreamEvent } from "./run-events";
import {
  deleteAutomationInputState,
  prepareAutomationInputs,
  sanitizeAutomationInputs,
  type AutomationInput,
} from "./automation-inputs";
import {
  automationOutputInstructions,
  deleteAutomationOutputState,
  deliverAutomationOutputs,
  sanitizeAutomationOutputs,
  type AutomationOutput,
} from "./automation-outputs";
import { automationIntentAlreadySettled } from "./automation-intent-recovery";
import {
  CLEAR_MCP_RUN_AS,
  authorizeMcpRunAs,
  mcpRunAsForAutomationTurn,
  parseMcpRunAsInput,
  type AutomationMcpRunAs,
  type McpRunAs,
} from "./automation-mcp-run-as";
import {
  openTriageDiscussion,
  triageDiscussionThread,
} from "../agents/plain/discussions";
import {
  forgetPlainDiscussionRun,
  plainDiscussionToolResult,
  plainDiscussionToolUse,
  settlePlainDiscussionTurn,
} from "../agents/plain/discussion-mirror";

const SESSIONS_DIR = OPENSESSION_SESSIONS_DIR;

/**
 * Config for an automation that is driven by polling a Grafana Loki failure
 * signal: a generic poller (src/agents/grafana-poller) re-runs `lokiQuery` on a
 * timer, collapses the result series to one row per distinct `dedupLabel` value,
 * and fires one run of this automation per fresh failure (deduped over
 * `dedupDays`). The matched Loki labels are handed to the run as the triggering
 * event. Adding a new failure-signal investigator is therefore data — create an
 * automation with this config; no code change or restart.
 */
export interface GrafanaPollConfig {
  /** LogQL instant query. The literal token `$LOOKBACK` is replaced with `lookback`. */
  lokiQuery: string;
  /** Label whose distinct values define one failure (e.g. "story_id", "streaming_upload_id"). */
  dedupLabel: string;
  /** Slack channel id for the control card + investigation thread. Empty
   *  string posts no card: the run gets a null slackThreadTs and decides
   *  itself what, if anything, to post. */
  slackChannel: string;
  /** Human label for the card, e.g. "export failure" / "upload processing failure". */
  cardTitle: string;
  /** Range vector for the query, default "20m". */
  lookback?: string;
  /** Poll cadence in minutes, default 15. */
  pollMinutes?: number;
  /** Dedup window in days, default 7. */
  dedupDays?: number;
  /** Only fire for this namespace label, default "prod". Empty string disables the filter. */
  namespace?: string;
}

/**
 * Config for a channel-watch automation: the Slack agent fires one run per
 * top-level message posted in `channel` (thread replies don't re-trigger).
 * The bot must be a member of the channel to receive its messages — invite
 * the bot first. Runs get the channel's memory (read-only) appended to the
 * prompt, so "remember ..." facts taught interactively steer the triage.
 */
export interface SlackWatchConfig {
  /** Slack channel id (C…/G…). */
  channel: string;
}

/** One entry in an automation's run ledger (newest first, capped). */
export interface AutomationRun {
  at: string; // start time, ISO
  sessionId: string;
  trigger: "cron" | "webhook" | "manual" | "event";
  status: "running" | "ok" | "error";
  error?: string;
  durationMs?: number;
}

/**
 * What a run's workspace allows. "ask" reads the repo's pinned checkout with a
 * read-only shell; "code" gets an isolated worktree to edit, commit and open
 * PRs; "scratch" gets an empty per-run directory with a full shell (curl,
 * scripts, downloads) and no repository checkout.
 */
export type AutomationMode = "ask" | "code" | "scratch";

export function automationMode(value: unknown): AutomationMode {
  return value === "code" || value === "scratch" ? value : "ask";
}

export interface Automation {
  id: string;
  name: string;
  prompt: string;
  schedule: string; // 5-field cron, UTC; "" = webhook/manual only
  /**
   * One-off scheduled run: ISO8601 instant. When set, the scheduler fires this
   * automation once at/after this time and then deletes it (auto-cleanup).
   * Mutually exclusive with `schedule` (recurring cron) — setting it forces
   * `schedule` to "". Used for reminders, "run this again later", and any
   * one-time scheduled prompt (see schedule_once in admin-tools.ts).
   */
  runOnceAt?: string;
  mode: AutomationMode;
  /**
   * Registered repo id (see worktree.ts REPOS) this automation works against.
   * Omitted = the instance default repo. Ask mode reads the repo's
   * main checkout; code mode gets an isolated worktree — for shared-checkout
   * repos (opensession) explicitly isolated, never the live checkout.
   * Scratch mode gets no checkout at all: an empty per-run directory.
   */
  repo?: string;
  /**
   * Reviewer to request on PRs this automation opens — a GitHub login
   * (`octocat`), an `org/team` slug (`acme/reviewers`), or a
   * comma-separated list of either. Unattended PRs are otherwise opened with
   * no reviewer, so nothing surfaces them: the review-requested push
   * (pr-review-notifications.ts) is edge-triggered off GitHub's own
   * `reviewRequested`, and a team slug is expanded to its members there.
   * The target must be a collaborator on the repo or GitHub rejects the
   * request (422), so a team needs repo access before it works here.
   */
  prReviewer?: string;
  /**
   * Sibling GitHub repositories (`owner/name`) this automation's runs may
   * READ in addition to their own. The run's `GH_TOKEN` stays the
   * one-repository code set; these are covered by a second, read-only
   * installation token in `GH_READ_TOKEN` (github-app.ts
   * githubServiceReadReposEnv), so a script can run
   * `GH_TOKEN=$GH_READ_TOKEN gh pr list --repo owner/name`. Every entry must
   * share the owner of the automation's own repo (one installation mints
   * one token) and the App must be installed on each of them, or the mint
   * is refused and the run gets no read token at all: it never falls back
   * to a wider one. Validated by {@link sanitizeReadRepos}.
   */
  readRepos?: string[];
  /**
   * Other registered repos (worktree.ts REPOS ids) each code-mode run works
   * in beside its own: the run attaches them on its branch exactly as an
   * interactive session's attach_repo does (session-repos.ts attachRepo), so
   * it gets an isolated worktree of each, its write token covers them, and
   * its prompt lists their paths. For an automation whose job spans repos,
   * e.g. a fix in one and its reproduction in another. Host code mode only:
   * a sandbox run has no attached worktrees. Validated by
   * {@link sanitizeAttachRepos}.
   */
  attachRepos?: string[];
  /**
   * The person accountable for this automation. A person key in the same
   * space as a session's `startedBy` (a display name or a verified login), so
   * the sidebar's person lens can ask "is this one mine?" the same way it asks
   * it of a session.
   *
   * An automation edits the codebase on a schedule nobody is watching, so
   * someone has to be the one who reviews what it did. Absent means nobody
   * has taken it: a house routine that stays in everyone's band until a
   * person claims it. Read it through {@link automationOwner}.
   */
  owner?: string;
  /** Set on the built-in Dreaming automations (memory-repo/dreaming.ts):
   *  the one memory repository this automation consolidates. */
  memoryDreaming?: { repo: string };
  /**
   * Workspace this automation files under. The automation belongs to the
   * workspace; its RUNS stay in the Automations band rather than becoming
   * workspace rows, because a daily cron would otherwise add a row a day to a
   * folder meant for work you are doing (see the band's note in Sidebar.tsx).
   * Promoting one run into the workspace lanes is already a per-user action
   * (claiming it).
   */
  workspaceId?: string;
  enabled: boolean;
  createdBy: string;
  createdAt: string;
  webhookSecret: string;
  /** False removes the public trigger route while retaining the rotatable secret. */
  webhookEnabled?: boolean;
  /**
   * How many webhook runs of this automation may be in flight at once. Unset
   * means 1: a webhook call while a run is going is answered with
   * `skipped: "already running"`. Raise it when every call is its own piece
   * of work that must not be dropped (one incident per call). Capped at
   * {@link WEBHOOK_MAX_CONCURRENT_LIMIT} because the route is public and the
   * secret in the path is its only auth.
   */
  webhookMaxConcurrent?: number;
  eventKey?: string; // internal event subscription, e.g. "plain:thread_created"
  /**
   * MCP server allowlist for this automation's runs (least privilege).
   * Omitted = all configured servers, for automations created before this
   * existed. Prefer naming just what the automation actually uses.
   */
  mcpServers?: string[];
  /**
   * "Run MCP sign-ins as": one teammate whose personal MCP OAuth grants this
   * automation's own runs use, for the pinned servers that are still in
   * `mcpServers`. Unset = no personal grant (the workspace grant only). Only
   * that teammate can set it, to themselves; see automation-mcp-run-as.ts.
   * Never written by the generic field validators: create/update take it
   * from an explicit verified `actor`.
   */
  mcpRunAs?: AutomationMcpRunAs;
  /**
   * Human-set only: give this automation's runs the opensession-workflows
   * tools (run_workflow fan-outs — model-authored scripts in a contained
   * Worker, agents in ask mode). Safe for cron/introspective automations
   * whose prompt is our own text (morning support digest); NEVER set it on
   * automations triggered by untrusted event/ticket text (Plain triage,
   * channel watches) — model-authored code execution must not be steerable
   * from a ticket. See workflow-tools.ts's module doc.
   */
  workflows?: boolean;
  /** Human-set separately from workflows: permits durable code children. */
  workflowSessions?: boolean;
  /** Repositories durable workflow children may target. Required for opt-in. */
  workflowSessionRepos?: string[];
  /** Persistent Runners those children may target. Empty denies all Runners. */
  workflowSessionRunners?: string[];
  /**
   * Provision the run's env with a Claude-CLI credential from the
   * claude-accounts pool (CLAUDE_CODE_OAUTH_TOKEN, via the pi runner —
   * see RunAgentOpts.claudeCliEnv). For automations whose tooling spawns its
   * own `claude` CLI (the deepsec scans): the scan must run on Open Session's
   * account pool, never on the host CLI's own login (which logged out
   * 2026-08-08 and left every scan analyzing zero batches while recording
   * ok). Same env-exposure class as a meridian-backed run.
   */
  claudeCliEnv?: boolean;
  /**
   * Codex sibling of claudeCliEnv: CODEX_HOME (ChatGPT-subscription account)
   * or OPENAI_API_KEY (api-key account) from the codex-accounts pool, for
   * run-spawned tooling using `--agent codex`. Independent flags — grant an
   * automation only the pools its tooling actually uses.
   */
  codexCliEnv?: boolean;
  /**
   * Self-improving automation (human-set only — e.g. the nightly Dreaming
   * reflection). Runs (and thread-reply resumes) additionally get two scoped
   * in-process servers: opensession-sessions in `automationSelf` shape (the
   * spawn_task/task_status/cancel_task suite ONLY — no answer/send/cancel/
   * create on other sessions) and opensession-self (read own record + update
   * OWN prompt, with timestamped backup + audit event). Children it spawns
   * stay PR-gated and depth-guarded; schedule/model/mode/repo changes remain
   * human-only. See selfImproveMcpServers below.
   */
  selfImprove?: boolean;
  /**
   * Incident responder (human-set only). Runs, and thread-reply resumes, get
   * `opensession-incident`: a read of the Open Session session that declared
   * the incident their triggering event names, and nothing else. See
   * incident-mcp.ts.
   */
  readIncidentDeclarer?: boolean;
  /**
   * If set, this automation is poll-triggered off a Grafana Loki signal by the
   * generic grafana-poller agent (one run per fresh failure). See GrafanaPollConfig.
   */
  grafanaPoll?: GrafanaPollConfig;
  /**
   * If set, this automation watches a Slack channel: one run per top-level
   * message (see SlackWatchConfig). Fired from the Slack agent's event intake.
   */
  slackWatch?: SlackWatchConfig;
  /** Scheduled/pulled source material collected and reduced before the run. */
  inputs?: AutomationInput[];
  /** Durable report plus optional downstream sinks fed from that report. */
  outputs?: AutomationOutput[];
  /**
   * Model for new runs (claude-* / gpt-* / pi/…; see models.ts).
   * Omitted = the Pi automation default. Dispatch maps engine-neutral and
   * legacy Pi ids onto Pi while preserving the model tier.
   */
  model?: string;
  /**
   * Model to switch to when the primary's whole account pool is exhausted.
   * Unset = no fallback; "none" also disables fallback.
   */
  fallbackModel?: string;
  /**
   * Pinned account in the model provider's Claude or Codex pool. By default a HARD pin:
   * runs use only that account, and when it's exhausted they fall to
   * `fallbackModel` instead of the shared pool — that makes the account's
   * limits (and its usage-credits monthly cap) this automation's cost
   * ceiling. Set `accountStrict: false` to soften it: the pinned account is
   * preferred, but an exhausted pin rotates into the shared pool like a
   * session pin does. Unset = shared-pool rotation as before.
   */
  accountId?: string;
  /** false = soft pin (pool fallback); unset/true = hard pin (cost cap). */
  accountStrict?: boolean;
  /**
   * Run this automation's sessions in the credential-minimal MicroVM profile.
   * Creation requires a hard-pinned model account, an explicit MCP allowlist,
   * no cross-model fallback, and a provider-enforced egress policy.
   */
  sandbox?: boolean;
  /**
   * Allow runs to keep going on usage-credits once the account's subscription
   * limits are spent (only works on accounts with extra usage enabled at
   * claude.ai and credit headroom left). Off/unset = never intentionally
   * spend paid credits; the run rotates/falls back instead.
   */
  usageCredits?: boolean;
  lastRunAt?: string;
  lastRunSessionId?: string;
  lastRunStatus?: "running" | "ok" | "error";
  lastRunError?: string;
  lastTrigger?: "cron" | "webhook" | "manual" | "event";
  /** Run history ledger, newest first, capped at RUNS_CAP entries. */
  runs?: AutomationRun[];
}

export interface AutomationWithNext extends Automation {
  nextRunAt: string | null;
}

// ── Store ────────────────────────────────────────────────────
// The catalog client is bound on first use rather than at import: binding it
// is a live effect (a kernel RPC client), and this module sits on the import
// chain of most of src/server.

let automationDocuments: ReturnType<typeof catalogDocuments> | undefined;

function automationStore(): ReturnType<typeof catalogDocuments> {
  return (automationDocuments ??= catalogDocuments("automations"));
}

/**
 * Ids the catalog accepts as keys. Anything else was never a stored
 * automation; it used to be an `existsSync` miss and stays a plain
 * "not found" here instead of a rejected key.
 */
function isAutomationId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 256 &&
    id !== "." &&
    id !== ".." &&
    !/[\\/ -]/.test(id)
  );
}

function isAutomationRecord(value: unknown): value is Automation {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as Automation).id === "string" &&
    typeof (value as Automation).name === "string"
  );
}

function withNextRun(a: Automation): AutomationWithNext {
  return {
    ...a,
    nextRunAt: !a.enabled
      ? null
      : a.runOnceAt
        ? a.runOnceAt
        : a.schedule
          ? nextRun(a.schedule)?.toISOString() || null
          : null,
  };
}

export async function listAutomations(): Promise<AutomationWithNext[]> {
  const out: AutomationWithNext[] = [];
  for (const { value } of await automationStore().list()) {
    if (isAutomationRecord(value)) out.push(withNextRun(value));
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export async function getAutomation(id: string): Promise<Automation | null> {
  if (!isAutomationId(id)) return null;
  const value = await automationStore().get(id);
  return isAutomationRecord(value) ? value : null;
}

/** Whole-record write. Prefer {@link mutateAutomation} for anything that
 *  starts from a stored copy, so an overlapping writer is not clobbered. */
export async function saveAutomation(a: Automation): Promise<void> {
  await automationStore().set(a.id, a);
}

/**
 * CAS read-modify-write of one stored record. `mutate` sees the freshest
 * committed copy and runs again on a conflict, so overlapping writers (two
 * event runs settling the ledger, a PUT from the UI mid-run) never overwrite
 * each other from a stale read. Resolves null for a record that does not
 * exist; nothing is created here.
 */
async function mutateAutomation(
  id: string,
  mutate: (current: Automation) => Automation,
): Promise<Automation | null> {
  if (!isAutomationId(id)) return null;
  return automationStore().update<Automation>(id, (value) => {
    if (value === null) return null;
    if (!isAutomationRecord(value))
      throw new Error(`Automation ${id} record is malformed`);
    return mutate(value);
  });
}

function sanitizeMcpList(list?: unknown): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const names = list.filter(
    (s): s is string => typeof s === "string" && !!s.trim(),
  );
  // [] is meaningful: no MCP servers at all
  return names.map((s) => s.trim());
}

function sanitizeGrafanaPoll(
  cfg?: unknown,
): GrafanaPollConfig | { error: string } | undefined {
  if (cfg === undefined || cfg === null) return undefined;
  if (typeof cfg !== "object")
    return { error: "grafanaPoll must be an object" };
  const c = cfg as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const lokiQuery = str(c.lokiQuery);
  const dedupLabel = str(c.dedupLabel);
  const slackChannel = str(c.slackChannel);
  const cardTitle = str(c.cardTitle);
  if (!lokiQuery || !dedupLabel || !cardTitle) {
    return {
      error: "grafanaPoll requires lokiQuery, dedupLabel, and cardTitle",
    };
  }
  const out: GrafanaPollConfig = {
    lokiQuery,
    dedupLabel,
    slackChannel,
    cardTitle,
  };
  if (str(c.lookback)) out.lookback = str(c.lookback);
  if (typeof c.namespace === "string") out.namespace = c.namespace.trim(); // "" = no filter
  if (typeof c.pollMinutes === "number" && c.pollMinutes > 0)
    out.pollMinutes = c.pollMinutes;
  if (typeof c.dedupDays === "number" && c.dedupDays > 0)
    out.dedupDays = c.dedupDays;
  return out;
}

function sanitizeSlackWatch(
  cfg?: unknown,
): SlackWatchConfig | { error: string } | undefined {
  if (cfg === undefined || cfg === null) return undefined;
  if (typeof cfg !== "object") return { error: "slackWatch must be an object" };
  const channel =
    typeof (cfg as any).channel === "string" ? (cfg as any).channel.trim() : "";
  if (!channel) return undefined; // {channel: ""} = clear the watch
  if (!/^[CG][A-Z0-9]{6,}$/i.test(channel)) {
    return {
      error: `slackWatch.channel must be a Slack channel id (C…), got "${channel}"`,
    };
  }
  return { channel: channel.toUpperCase() };
}

/** Validate + normalize a one-off ISO8601 instant. "" / nullish → undefined
 *  (no one-off). Past times are allowed (they fire on the next tick). */
function sanitizeRunOnceAt(
  v?: unknown,
): string | { error: string } | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string")
    return { error: "runOnceAt must be an ISO8601 string" };
  const t = Date.parse(v.trim());
  if (Number.isNaN(t)) return { error: `Invalid date/time: "${v}"` };
  return new Date(t).toISOString();
}

function generateSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Validate a pinned model-account id; ""/nullish clears the pin. */
function sanitizeAccountId(
  v?: unknown,
): string | { error: string } | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string") return { error: "accountId must be a string" };
  const id = v.trim();
  if (!id) return undefined;
  if (!getAccountById(id) && !getCodexAccountById(id) && !getXaiAccountById(id))
    return { error: `Unknown model account id "${id}"` };
  return id;
}

/**
 * Fail-closed contract for a sandboxed automation (docs/security-model.md):
 * a disposable Daytona Executor, one hard-pinned model account, no fallback
 * model, an explicit MCP allowlist, and no nested CLI credentials. Checked on
 * create, update, and again at launch so a config change after save cannot
 * widen a stored job.
 */
export function validateSandboxAutomation(
  automation: Pick<
    Automation,
    | "sandbox"
    | "model"
    | "accountId"
    | "accountStrict"
    | "fallbackModel"
    | "mcpServers"
    | "claudeCliEnv"
    | "codexCliEnv"
  >,
): { error: string } | null {
  if (!automation.sandbox) return null;
  const availability = sandboxAutomationAvailability();
  if (!availability.available) {
    return {
      error: `sandbox automations are unavailable: ${availability.reason}`,
    };
  }
  if (!automation.accountId) {
    return { error: "sandbox automations require a pinned model account" };
  }
  const runModel = automationModel(automation.model) || "";
  if (/^pi\/anthropic\//.test(runModel)) {
    if (!getAccountById(automation.accountId)) {
      return {
        error:
          "the pinned account does not belong to the selected Claude model",
      };
    }
  } else if (/^pi\/openai\//.test(runModel)) {
    if (!getCodexAccountById(automation.accountId)) {
      return {
        error:
          "the pinned account does not belong to the selected OpenAI model",
      };
    }
  } else if (/^pi\/xai-oauth\//.test(runModel)) {
    if (!getXaiAccountById(automation.accountId)) {
      return {
        error: "the pinned account does not belong to the selected Grok model",
      };
    }
  } else {
    return {
      error:
        "sandbox automations require an Anthropic, OpenAI or xAI subscription model with a pinned account",
    };
  }
  if (automation.accountStrict === false) {
    return { error: "sandbox automation account pins must be strict" };
  }
  if (automation.fallbackModel && automation.fallbackModel !== "none") {
    return {
      error:
        "sandbox automations cannot widen credentials through a fallback model; set fallbackModel to none",
    };
  }
  if (!Array.isArray(automation.mcpServers)) {
    return {
      error:
        "sandbox automations require an explicit mcpServers allowlist (use [] for none)",
    };
  }
  if (automation.claudeCliEnv || automation.codexCliEnv) {
    return {
      error:
        "sandbox automations cannot provision nested Claude/Codex CLI credentials",
    };
  }
  return null;
}

function sanitizeModel(
  model?: unknown,
  allowNone = false,
): string | { error: string } | undefined {
  if (typeof model !== "string" || !model.trim()) return undefined;
  if (allowNone && model.trim().toLowerCase() === "none") return "none";
  const resolved = resolveModel(model);
  if (!resolved) return { error: `Unknown model "${model}"` };
  return resolved.id;
}

function sanitizeRepo(repo?: unknown): string | { error: string } | undefined {
  if (typeof repo !== "string" || !repo.trim()) return undefined;
  const id = repo.trim();
  if (!(id in REPOS)) {
    return {
      error: `Unknown repo "${id}" — registered: ${Object.keys(REPOS).join(", ")}`,
    };
  }
  return id;
}

/**
 * Normalize a PR reviewer spec into the comma-separated form `gh pr create
 * --reviewer` takes: individual logins and/or `org/team` slugs. Rejects
 * anything that isn't shaped like one, so a typo fails at config time rather
 * than as a silent 422 on every run.
 */
function sanitizePrReviewer(
  reviewer?: unknown,
): string | { error: string } | undefined {
  if (typeof reviewer !== "string" || !reviewer.trim()) return undefined;
  const entries: string[] = [];
  for (const raw of reviewer.split(",")) {
    const entry = raw.trim();
    if (!entry) continue;
    if (
      !/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\/[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)?$/.test(
        entry,
      )
    ) {
      return {
        error: `Invalid PR reviewer "${entry}" — use a GitHub login or an org/team slug`,
      };
    }
    if (!entries.some((e) => e.toLowerCase() === entry.toLowerCase()))
      entries.push(entry);
  }
  return entries.length ? entries.join(",") : undefined;
}

/** The accepted shapes of a `readRepos` write: a list, or one of the clear
 * representations (absent, null, or ""). Anything else is rejected rather
 * than treated as a clear. */
function readReposShape(
  value: unknown,
): unknown[] | { error: string } | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (!Array.isArray(value))
    return { error: "readRepos must be a list of owner/repo names" };
  return value;
}

/**
 * Normalize the repos an automation's runs attach (Automation.attachRepos):
 * registered repo ids, deduped, without the automation's own repo. A run
 * that can attach must check one out, so the field needs host code mode;
 * an unknown id fails at config time rather than on every run.
 */
export function sanitizeAttachRepos(
  input: unknown,
  automation: Pick<Automation, "repo" | "mode" | "sandbox">,
  registered: (id: string) => boolean = (id) => id in REPOS,
): string[] | { error: string } | undefined {
  if (input === undefined || input === null || input === "") return undefined;
  if (!Array.isArray(input) || input.some((v) => typeof v !== "string"))
    return { error: "attachRepos must be a list of registered repo ids" };
  const own = (() => {
    try {
      return getRepo(automation.repo).id;
    } catch {
      return automation.repo;
    }
  })();
  const ids: string[] = [];
  for (const raw of input as string[]) {
    const id = raw.trim();
    if (!id || id === own || ids.includes(id)) continue;
    if (!registered(id))
      return { error: `Unknown repo "${id}" in attachRepos` };
    ids.push(id);
  }
  if (!ids.length) return undefined;
  if (automation.mode !== "code" || automation.sandbox)
    return {
      error:
        "attachRepos needs a code-mode automation that runs on the host (not in a sandbox)",
    };
  return ids;
}

const GITHUB_REPO_NAME_RE =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/[A-Za-z0-9_.](?:[A-Za-z0-9._-]*)?$/;

/**
 * Normalize the sibling repositories an automation may read: `owner/name`
 * entries, deduped case-insensitively, each under the same owner as the
 * automation's own GitHub repo (`ownGhRepo`), which is dropped from the list
 * because the read token always covers it. A malformed name or a foreign
 * owner fails at config time rather than as a refused mint on every run. An
 * empty list (or `[]`) clears the field.
 */
export function sanitizeReadRepos(
  input: unknown,
  ownGhRepo: string | undefined,
): string[] | { error: string } | undefined {
  const shaped = readReposShape(input);
  if (shaped === undefined || isFieldError(shaped)) return shaped;
  const list = shaped;
  const owner = githubRepoOwner(ownGhRepo);
  const entries: string[] = [];
  for (const raw of list) {
    // A non-string member is a malformed write, not noise to skip: silently
    // dropping it would clear or narrow an existing allowlist.
    if (typeof raw !== "string")
      return { error: "readRepos must be a list of owner/repo names" };
    const entry = raw.trim();
    if (!entry) continue;
    if (!GITHUB_REPO_NAME_RE.test(entry)) {
      return {
        error: `Invalid read repo "${entry}" — use a GitHub owner/repo name`,
      };
    }
    if (!owner) {
      return {
        error:
          "readRepos needs the automation's repo to be a GitHub repository",
      };
    }
    if (githubRepoOwner(entry)!.toLowerCase() !== owner.toLowerCase()) {
      return {
        error: `Read repo "${entry}" is not under ${owner}; one installation token covers one owner`,
      };
    }
    if (entry.toLowerCase() === ownGhRepo!.toLowerCase()) continue;
    if (!entries.some((e) => e.toLowerCase() === entry.toLowerCase()))
      entries.push(entry);
  }
  return entries.length ? entries : undefined;
}

/**
 * Who owns an automation. Unset means nobody has taken it, rather than its
 * creator: `createdBy` records who typed it, which for many existing records
 * is an agent run. Treating that as ownership would assign automations to
 * people who do not exist and hide them from every real one.
 *
 * Taking ownership is therefore a deliberate act, and until someone performs
 * it the band reads exactly as it did before owners existed.
 */
export function automationOwner(a: Automation): string {
  return a.owner || "";
}

/** Normalize an owner; ""/nullish leaves the automation unowned. */
function sanitizeOwner(v?: unknown): string | { error: string } | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string") return { error: "owner must be a name" };
  const name = v.trim();
  if (!name) return undefined;
  if (name.length > 64) return { error: `Owner "${name}" is too long` };
  return name;
}

/** Validate the workspace an automation files under; ""/nullish clears it. */
async function sanitizeAutomationWorkspace(
  v?: unknown,
): Promise<string | { error: string } | undefined> {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string") return { error: "workspaceId must be a string" };
  const id = v.trim();
  if (!(await getWorkspace(id))) return { error: `Unknown workspace "${id}"` };
  return id;
}

/** A validator either returns the value to store or the reason it can't.
 *  Validators that consult another store (workspaces) are async. */
type AutomationFieldValidator = (v: unknown) => unknown | Promise<unknown>;

function isFieldError(v: unknown): v is { error: string } {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    typeof (v as { error?: unknown }).error === "string"
  );
}

/**
 * Every caller-writable automation field and the validator that owns it.
 * Create and update both apply this one table, so a field can't be sanitized
 * on one write path and stored raw on the other — the drift that let a blank
 * name or an empty prompt in through PUT /api/automations/:id and the
 * update_automation MCP tool, both of which hand over unvalidated input.
 *
 * Order matters: it's the order errors are reported in, and name/prompt come
 * first the way they always did on create.
 *
 * Fields NOT listed here are not caller-writable: id, createdAt, createdBy,
 * webhookSecret and the run ledger stay whatever the record (or the create
 * defaults) already say.
 */
const AUTOMATION_FIELDS: Record<string, AutomationFieldValidator> = {
  name: (v) => {
    const name = typeof v === "string" ? v.trim() : "";
    return name || { error: "Name is required" };
  },
  prompt: (v) => {
    const prompt = typeof v === "string" ? v.trim() : "";
    return prompt || { error: "Prompt is required" };
  },
  runOnceAt: (v) => sanitizeRunOnceAt(v),
  schedule: (v) => {
    const schedule = typeof v === "string" ? v.trim() : "";
    if (schedule && !parseCron(schedule)) {
      return { error: `Invalid cron expression: "${schedule}"` };
    }
    return schedule;
  },
  mode: (v) => automationMode(v),
  // Only an explicit false opts out; every existing caller omits this and
  // keeps the old always-enabled behaviour.
  enabled: (v) => v !== false,
  eventKey: (v) => (typeof v === "string" ? v.trim() : "") || undefined,
  mcpServers: (v) => sanitizeMcpList(v),
  repo: (v) => sanitizeRepo(v),
  prReviewer: (v) => sanitizePrReviewer(v),
  // Shape only; the owner rule needs the (possibly just-changed) repo, so
  // normalizeAutomation re-validates against the record being written. A
  // non-list is an error, not a clear: the HTTP routes pass raw JSON here,
  // and a mistyped value must not silently drop an existing allowlist.
  readRepos: (v) => readReposShape(v),
  attachRepos: (v) =>
    v === undefined || v === null || v === "" || Array.isArray(v)
      ? v || undefined
      : { error: "attachRepos must be a list of registered repo ids" },
  owner: (v) => sanitizeOwner(v),
  workspaceId: (v) => sanitizeAutomationWorkspace(v),
  selfImprove: (v) => v === true || undefined,
  readIncidentDeclarer: (v) => v === true || undefined,
  workflows: (v) => v === true || undefined,
  workflowSessions: (v) => v === true || undefined,
  workflowSessionRepos: (v) => sanitizeMcpList(v),
  workflowSessionRunners: (v) => sanitizeMcpList(v),
  claudeCliEnv: (v) => v === true || undefined,
  codexCliEnv: (v) => v === true || undefined,
  model: (v) => sanitizeModel(v),
  fallbackModel: (v) => sanitizeModel(v, true),
  accountId: (v) => sanitizeAccountId(v),
  // Only false is worth storing — unset/true both mean the hard-pin default.
  accountStrict: (v) => (v === false ? false : undefined),
  usageCredits: (v) => v === true || undefined,
  sandbox: (v) => v === true || undefined,
  grafanaPoll: (v) => sanitizeGrafanaPoll(v),
  slackWatch: (v) => sanitizeSlackWatch(v),
  inputs: (v) => sanitizeAutomationInputs(v),
  outputs: (v) => sanitizeAutomationOutputs(v),
  webhookEnabled: (v) => (v === false ? false : undefined),
  webhookMaxConcurrent: (v) => sanitizeWebhookMaxConcurrent(v),
};

/** Upper bound for {@link Automation.webhookMaxConcurrent}. */
export const WEBHOOK_MAX_CONCURRENT_LIMIT = 10;

/** 1 (the default) and unset both store as unset; anything else must be an
 *  integer in 2..{@link WEBHOOK_MAX_CONCURRENT_LIMIT}. */
export function sanitizeWebhookMaxConcurrent(
  v: unknown,
): number | undefined | { error: string } {
  if (v === undefined || v === null || v === 1) return undefined;
  if (
    typeof v !== "number" ||
    !Number.isInteger(v) ||
    v < 1 ||
    v > WEBHOOK_MAX_CONCURRENT_LIMIT
  ) {
    return {
      error: `webhookMaxConcurrent must be an integer from 1 to ${WEBHOOK_MAX_CONCURRENT_LIMIT}`,
    };
  }
  return v;
}

/** Cross-field rules, run once at the end of every write. */
function normalizeAutomation(
  next: Automation,
  touched: ReadonlySet<string>,
): Automation | { error: string } {
  if (!(next.name || "").trim()) return { error: "Name is required" };
  if (!(next.prompt || "").trim()) return { error: "Prompt is required" };
  // A one-off and a recurring cron are mutually exclusive, and the scheduler
  // takes the one-off branch: leaving both set means the cron never fires and
  // then disappears with the record the one-off deletes after it runs.
  // Whichever the caller just set wins — a fresh cron clears a stale one-off,
  // otherwise the one-off wins as it does on create.
  if (next.runOnceAt && next.schedule) {
    if (touched.has("schedule") && !touched.has("runOnceAt")) {
      next.runOnceAt = undefined;
    } else {
      next.schedule = "";
    }
  }
  if (next.readRepos !== undefined) {
    const ownGhRepo = (() => {
      try {
        return getRepo(next.repo).ghRepo;
      } catch {
        return undefined;
      }
    })();
    const readRepos = sanitizeReadRepos(next.readRepos, ownGhRepo);
    if (isFieldError(readRepos)) return readRepos;
    next.readRepos = readRepos;
  }
  if (next.attachRepos !== undefined) {
    const attachRepos = sanitizeAttachRepos(next.attachRepos, next);
    if (isFieldError(attachRepos)) return attachRepos;
    next.attachRepos = attachRepos;
  }
  const sandboxValidation = validateSandboxAutomation(next);
  if (sandboxValidation) return sandboxValidation;
  return next;
}

/**
 * Apply a `mcpRunAs` write, when the caller named the field. Kept out of
 * AUTOMATION_FIELDS on purpose: setting it needs the verified actor, which
 * no request body can supply. Runs against the record being written, so the
 * allowlist it is checked against is the final one.
 */
function applyMcpRunAsInput(
  next: Automation,
  input: Record<string, unknown>,
  actor: string | undefined,
): { error: string } | undefined {
  if (!("mcpRunAs" in input)) return undefined;
  const parsed = parseMcpRunAsInput(input.mcpRunAs);
  if (parsed === CLEAR_MCP_RUN_AS) {
    delete next.mcpRunAs;
    return undefined;
  }
  if ("error" in parsed) return parsed;
  const value = authorizeMcpRunAs(parsed, actor, next.mcpServers);
  if ("error" in value) return value;
  next.mcpRunAs = value;
  return undefined;
}

/** Who is making a create/update, for the fields that need a verified
 *  identity (`mcpRunAs`). Surfaces pass what they verified themselves. */
export interface AutomationWriteActor {
  actor?: string;
}

/** Caller input after every per-field validator has accepted it. */
type ValidatedAutomationInput = {
  fields: Record<string, unknown>;
  touched: ReadonlySet<string>;
};

/**
 * Run every per-field validator over caller input. A field is only touched
 * when the caller named it, so an update leaves everything it didn't mention
 * alone. Split from {@link applyValidatedFields} because validation awaits
 * other stores while the apply step has to run inside a synchronous CAS
 * mutate against the freshest stored record.
 */
async function validateAutomationInput(
  input: Record<string, unknown>,
): Promise<ValidatedAutomationInput | { error: string }> {
  const fields: Record<string, unknown> = {};
  const touched = new Set<string>();
  for (const [field, validate] of Object.entries(AUTOMATION_FIELDS)) {
    if (!(field in input)) continue;
    const value = await validate(input[field]);
    if (isFieldError(value)) return value;
    fields[field] = value;
    touched.add(field);
  }
  return { fields, touched };
}

/**
 * Apply validated input onto a base record: create passes a defaults record,
 * update passes the stored one (from inside the CAS mutate, so the cross-field
 * rules see the copy that is actually being replaced).
 */
function applyValidatedFields(
  base: Automation,
  validated: ValidatedAutomationInput,
): Automation | { error: string } {
  const next = { ...base, ...validated.fields } as Automation;
  return normalizeAutomation(next, validated.touched);
}

export async function createAutomation(
  input: {
    name: string;
    prompt: string;
    schedule: string;
    /** One-off ISO8601 instant; when set, `schedule` is ignored (forced to ""). */
    runOnceAt?: string;
    mode: AutomationMode;
    createdBy: string;
    /** Defaults to true. Seeded automations pass false so an operator reads the
     * prompt before it runs — see recipes/README.md. */
    enabled?: boolean;
    eventKey?: string;
    mcpServers?: string[];
    repo?: string;
    prReviewer?: string;
    readRepos?: string[];
    attachRepos?: string[];
    owner?: string;
    workspaceId?: string;
    selfImprove?: boolean;
    workflows?: boolean;
    workflowSessions?: boolean;
    workflowSessionRepos?: string[];
    workflowSessionRunners?: string[];
    claudeCliEnv?: boolean;
    codexCliEnv?: boolean;
    model?: string;
    fallbackModel?: string;
    accountId?: string;
    accountStrict?: boolean;
    usageCredits?: boolean;
    sandbox?: boolean;
    grafanaPoll?: GrafanaPollConfig;
    slackWatch?: SlackWatchConfig;
    inputs?: AutomationInput[];
    outputs?: AutomationOutput[];
    webhookEnabled?: boolean;
    /** See Automation.mcpRunAs; needs `writer.actor`. */
    mcpRunAs?: unknown;
  },
  writer: AutomationWriteActor = {},
): Promise<Automation | { error: string }> {
  const base: Automation = {
    id: `auto-${randomUUIDv7()}`,
    name: "",
    prompt: "",
    schedule: "",
    mode: "ask",
    enabled: true,
    createdBy: input.createdBy || "Anonymous",
    createdAt: new Date().toISOString(),
    webhookSecret: generateSecret(),
  };
  const validated = await validateAutomationInput(
    input as Record<string, unknown>,
  );
  if ("error" in validated) return validated;
  const a = applyValidatedFields(base, validated);
  if ("error" in a) return a;
  const runAsError = applyMcpRunAsInput(
    a,
    input as Record<string, unknown>,
    writer.actor,
  );
  if (runAsError) return runAsError;
  await saveAutomation(a);
  return a;
}

/** Create deployment-provided automations once. Source ships no company-
 * specific routines; instances opt in with `integrations.seeds.automations`. */
export async function ensureConfiguredAutomations(): Promise<void> {
  const raw = configuredIntegration("seeds").automations;
  if (!Array.isArray(raw)) return;
  for (const candidate of raw) {
    if (!candidate || typeof candidate !== "object") continue;
    const value = candidate as Record<string, unknown>;
    const name = typeof value.name === "string" ? value.name.trim() : "";
    const prompt = typeof value.prompt === "string" ? value.prompt.trim() : "";
    const eventKey =
      typeof value.eventKey === "string" ? value.eventKey.trim() : "";
    if (!name || !prompt) continue;
    if (
      (await listAutomations()).some(
        (automation) =>
          (eventKey && automation.eventKey === eventKey) ||
          (!eventKey && automation.name === name),
      )
    )
      continue;
    const result = await createAutomation({
      ...(value as any),
      name,
      prompt,
      eventKey: eventKey || undefined,
      schedule: typeof value.schedule === "string" ? value.schedule : "",
      mode: automationMode(value.mode),
      enabled: value.enabled !== false,
      createdBy:
        typeof value.createdBy === "string"
          ? value.createdBy
          : `${personaName()} (config seed)`,
    });
    if ("error" in result) {
      console.warn(
        `[automations] Config seed "${name}" skipped: ${result.error}`,
      );
    } else {
      console.log(`[automations] Seeded configured automation "${name}"`);
    }
  }
}

export async function updateAutomation(
  id: string,
  patch: Partial<
    Pick<
      Automation,
      | "name"
      | "prompt"
      | "schedule"
      | "runOnceAt"
      | "mode"
      | "enabled"
      | "eventKey"
      | "webhookMaxConcurrent"
      | "mcpServers"
      | "repo"
      | "prReviewer"
      | "readRepos"
      | "attachRepos"
      | "owner"
      | "workspaceId"
      | "selfImprove"
      | "readIncidentDeclarer"
      | "workflows"
      | "claudeCliEnv"
      | "codexCliEnv"
      | "model"
      | "fallbackModel"
      | "accountId"
      | "accountStrict"
      | "usageCredits"
      | "sandbox"
      | "grafanaPoll"
      | "slackWatch"
      | "inputs"
      | "outputs"
      | "webhookEnabled"
    >
  > & {
    /** See Automation.mcpRunAs; setting it needs `writer.actor`. */
    mcpRunAs?: unknown;
  },
  writer: AutomationWriteActor = {},
): Promise<Automation | { error: string }> {
  const validated = await validateAutomationInput(
    patch as Record<string, unknown>,
  );
  if ("error" in validated) return validated;
  // The patch lands on the freshest stored copy (a run may have settled its
  // ledger since the caller last read it). A cross-field rejection returns
  // the record unchanged rather than aborting the CAS, so the error is
  // reported without relying on a throw to unwind the mutate.
  let rejected: { error: string } | undefined;
  const next = await mutateAutomation(id, (current) => {
    rejected = undefined;
    const applied = applyValidatedFields(current, validated);
    if ("error" in applied) {
      rejected = applied;
      return current;
    }
    const runAsError = applyMcpRunAsInput(
      applied,
      patch as Record<string, unknown>,
      writer.actor,
    );
    if (runAsError) {
      rejected = runAsError;
      return current;
    }
    // Backfill secrets for automations created before webhook support
    if (!applied.webhookSecret) applied.webhookSecret = generateSecret();
    return applied;
  });
  if (rejected) return rejected;
  if (!next) return { error: "Automation not found" };
  return next;
}

/** Crash-safe backup next to the legacy export: temp file, then rename. */
async function writeAutomationBackup(
  path: string,
  value: unknown,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp.${randomUUIDv7()}`;
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

/**
 * Prompt self-update for selfImprove automations (the opensession-self MCP's
 * write path). Own record only; a timestamped backup lands next to the record
 * and an audit event records the reason, so a bad self-edit is one `cp` from
 * undone. Length floor guards against self-lobotomy (a degenerate rewrite
 * that drops the prompt's structure and guardrails).
 */
async function updateAutomationPromptSelf(
  id: string,
  newPrompt: string,
  reason: string,
): Promise<{ ok: true; backupPath: string } | { ok: false; error: string }> {
  const a = await getAutomation(id);
  if (!a) return { ok: false, error: "Automation not found." };
  const prompt = (newPrompt || "").trim();
  if (prompt.length < 500) {
    return {
      ok: false,
      error: `Refused: new prompt is ${prompt.length} chars — a full replacement this short would drop the prompt's structure/guardrails. Pass the COMPLETE prompt.`,
    };
  }
  if (!reason?.trim())
    return { ok: false, error: "A one-line reason is required (audited)." };
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-T:]/g, "");
  const backupPath = join(
    stateDir("automations"),
    `${id}.json.bak.self-${stamp}`,
  );
  await writeAutomationBackup(backupPath, a);
  const res = await updateAutomation(id, { prompt });
  if ("error" in res) return { ok: false, error: res.error };
  audit({
    msg: "automation_self_update",
    automation_id: id,
    automation_name: a.name,
    reason: reason.trim().slice(0, 500),
    prompt_bytes_before: Buffer.byteLength(a.prompt, "utf8"),
    prompt_bytes_after: Buffer.byteLength(prompt, "utf8"),
    backup: backupPath,
  });
  return { ok: true, backupPath };
}

/**
 * The two scoped in-process servers a selfImprove automation run gets (see
 * the Automation.selfImprove doc). Used by runAutomation for scheduled/manual
 * runs AND — via selfImproveMcpForSession — by the interactive-resume paths
 * (run-session.ts, interactive-mcp.ts's run-rpc fallback builder), so a Slack
 * thread reply reaches a session with the same tools the nightly run had.
 */
export function selfImproveMcpServers(
  a: Automation,
  sessionId: string,
): Record<string, unknown> {
  return {
    "opensession-sessions": createSessionsMcpServer({
      createdBy: `${a.name} (automation)`,
      isAdmin: false,
      automationSelf: true,
      currentSessionId: sessionId,
    }),
    "opensession-self": createSelfImproveMcpServer({
      automationName: a.name,
      getOwn: async () => {
        const cur = await getAutomation(a.id);
        if (!cur) return null;
        const { name, prompt, schedule, mode, repo, model, mcpServers } = cur;
        return { name, prompt, schedule, mode, repo, model, mcpServers };
      },
      updateOwnPrompt: (p, reason) =>
        updateAutomationPromptSelf(a.id, p, reason),
    }),
  };
}

/** selfImproveMcpServers for a session file (automation resolved by the name
 *  stamped on the session) — undefined unless that automation has the flag. */
export async function selfImproveMcpForSession(
  session: { automation?: string },
  sessionId: string,
): Promise<Record<string, unknown> | undefined> {
  if (!session.automation) return undefined;
  const a = (await listAutomations()).find(
    (x) => x.name === session.automation,
  );
  if (!a?.selfImprove) return undefined;
  return selfImproveMcpServers(a, sessionId);
}

/** Servers every automation run receives, including fail-closed run-rpc
 * recovery after the owning server process has unwound. Keep this list at the
 * automation-safe bar: no customer data, identity mutation, or run control. */
export function automationBaselineMcpServers(
  a: Pick<Automation, "id" | "name" | "mcpServers" | "repo"> &
    Partial<Pick<Automation, "mode">>,
  sessionId: string,
): Record<string, unknown> {
  return {
    // Code runs open PRs, and a PR waiting on someone's review needs a brief
    // they can follow: the run publishes one onto its own session and PR.
    // publish_walkthrough only, never the explicit-PR comment tool.
    ...(automationMode(a.mode) === "code"
      ? {
          "opensession-walkthrough": createWalkthroughMcpServer({
            sessionId,
            by: `${a.name} (automation)`,
            automation: true,
          }),
        }
      : {}),
    // Opt-in by naming it in the MCP allowlist. Read-only web access whose
    // address checks refuse private, loopback and metadata hosts on every
    // redirect hop (web-fetch.ts).
    ...(a.mcpServers?.includes("opensession-web")
      ? { "opensession-web": createWebMcpServer({ sessionId }) }
      : {}),
    // Opt-in by naming it in the MCP allowlist. The automation build: read
    // the roadmap and meeting notes, file ideas, link work and post
    // progress; never change a direction, an initiative or a product
    // (AUTOMATION_ROADMAP_TOOLS). Its default product is the automation's
    // repository's.
    ...(a.mcpServers?.includes("opensession-roadmap")
      ? {
          "opensession-roadmap": createRoadmapMcpServer({
            sessionId,
            automation: a.name,
            repos: () => [a.repo || defaultRepo().id],
          }),
        }
      : {}),
    "opensession-report": createReportMcpServer({
      automationId: a.id,
      automationName: a.name,
      sessionId,
    }),
    "opensession-turn": createTurnMcpServer({ turnKey: sessionId }),
    // Scoped like the report server: this automation's own databases and
    // nothing else (databases-tools.ts).
    "opensession-databases": createDatabasesMcpServer({
      sessionId,
      automation: { id: a.id, name: a.name },
    }),
    "opensession-health": createHealthMcpServer(),
    "opensession-audit": createAuditMcpServer(),
    // Subscription headroom: the accounts this automation's runs may use,
    // the shared pool and the Automations group.
    "opensession-usage": createUsageMcpServer({
      user: AUTOMATIONS_ACCOUNT_OWNER,
    }),
    // Compiles a ```vega-lite fence for a report and offloads big data into
    // this run's own assets; no reads, no paths, no URLs (charts-mcp.ts).
    "opensession-charts": createChartsMcpServer({ sessionId }),
  };
}

/** The automation-bar servers rebuilt for run-rpc's FALLBACK path. A real
 *  restart mid-run wipes the per-run registration (globalThis parking only
 *  survives hot reloads) while the reattached engine turn keeps calling its
 *  stdio proxies — so rebuild the baseline set and opensession-workflows
 *  (human-set `workflows` flag only) from the automation record. Never the
 *  admin/sessions siblings. */
export function automationWorkflowSessionPolicy(
  automation: Pick<
    Automation,
    | "id"
    | "name"
    | "workflows"
    | "workflowSessions"
    | "workflowSessionRepos"
    | "workflowSessionRunners"
  >,
): WorkflowAutomationSessionPolicy | undefined {
  if (
    !automation.workflows ||
    !automation.workflowSessions ||
    !automation.workflowSessionRepos?.length
  )
    return undefined;
  return {
    automationId: automation.id,
    automationName: automation.name,
    allowedRepos: [...new Set(automation.workflowSessionRepos)],
    allowedRunners: [...new Set(automation.workflowSessionRunners || [])],
  };
}

/**
 * Repo-mode memory for automation runs: search plus file tools that commit
 * through the memory service (an unattended run's shell may not push).
 * Dreaming automations also read past sessions through opensession-search.
 */
interface AutomationMemoryServers {
  memory: unknown;
  /** Dreaming only: past sessions to review. */
  search?: unknown;
}

async function automationMemoryMcp(
  a: Automation,
  sessionId: string,
): Promise<AutomationMemoryServers | undefined> {
  const { memoryRolloutMode } = await import("./memory-v2");
  if (memoryRolloutMode() !== "repo") return undefined;
  const { createRepoMemoryMcpServer } = await import("./memory-repo/tools");
  const { sessionLink } = await import("./run-instructions");
  let scopeKeys: string[];
  if (a.memoryDreaming) {
    const { dreamingScopeKeys } = await import("./memory-repo/dreaming");
    scopeKeys = await dreamingScopeKeys(a.memoryDreaming.repo);
  } else {
    const { sessionMemoryScopes } = await import("./session-memory");
    scopeKeys = sessionMemoryScopes({
      repos: [getRepo(a.repo).id],
      includeTeam: !a.slackWatch,
    }).map((scope) => scope.key);
    if (a.slackWatch) scopeKeys.push(`channel-${a.slackWatch.channel}`);
  }
  const memory = createRepoMemoryMcpServer({
    scopeKeys: () => scopeKeys,
    sessionId,
    sessionLink: sessionLink(sessionId),
    author: `${a.name} (automation)`,
    fileTools: () => true,
  });
  if (!a.memoryDreaming) return { memory };
  const { createSearchMcpServer } =
    await import("../agents/slack/search-tools");
  return { memory, search: createSearchMcpServer() };
}

export async function automationRunMcpForSession(
  session: {
    automation?: string;
    worktreeDir?: string | null;
    automationEvent?: string;
  },
  sessionId: string,
): Promise<Record<string, unknown> | undefined> {
  if (!session.automation) return undefined;
  const a = (await listAutomations()).find(
    (x) => x.name === session.automation,
  );
  if (!a) return undefined;
  const servers: Record<string, unknown> = {
    ...automationBaselineMcpServers(a, sessionId),
    ...incidentDeclarerMcp(a, session.automationEvent),
    ...memoryServerEntries(await automationMemoryMcp(a, sessionId)),
  };
  if (a.workflows) {
    const cwd = session.worktreeDir || getRepo(a.repo).repo;
    servers["opensession-workflows"] = createWorkflowsMcpServer({
      sessionId,
      user: `${a.name} (automation)`,
      workspace: (requestedRepo) =>
        !requestedRepo || requestedRepo === a.repo
          ? { cwd, repo: a.repo }
          : undefined,
      // A script's mcp.* surface is the automation's own least-privilege one —
      // it must never be a way around the allowlist or the denied writes.
      mcpAllowlist: a.mcpServers,
      deniedTools: AUTOMATION_DENIED_TOOLS,
      automationSessionPolicy: automationWorkflowSessionPolicy(a),
    });
  }
  return servers;
}

/**
 * The COMPLETE in-process server set an automation run carries — report (every
 * run) + papercuts (per-repo toggle) + workflows / self-improve pair (human-set
 * flags) + turn. One builder, two callers: runAutomation at dispatch, and the
 * boot-resume rebuild (automationResumeMcpForSession below). Everything here
 * is held to the automation bar: append-only, nothing sensitive readable, no
 * control surface — the admin/sessions siblings must never join this set.
 */
/** opensession-incident for an opted-in automation, scoped to the incidents
 *  its run's triggering event names; nothing otherwise. */
function incidentDeclarerMcp(
  a: Pick<Automation, "readIncidentDeclarer">,
  eventContext: string | undefined,
): Record<string, unknown> {
  if (!a.readIncidentDeclarer) return {};
  const incidents = incidentsInEvent(eventContext);
  return incidents.length
    ? { "opensession-incident": createIncidentMcpServer({ incidents }) }
    : {};
}

function automationRunInProcessMcp(
  a: Automation,
  sessionId: string,
  ctx: {
    /** Resolved repo id (getRepo(a.repo).id) — papercuts toggle + workflow scope. */
    repoId: string;
    /** Working directory for workflow fan-outs (run worktree or ask checkout). */
    cwd: string;
    /** Live view of the run's model — a mid-run fallback swaps it (papercuts defaults). */
    model: () => string | undefined;
    /** The run's triggering event payload (scopes opensession-incident). */
    eventContext?: string;
    /** Repo-mode memory servers (automationMemoryMcp), built ahead because
     *  they are async. */
    memory?: AutomationMemoryServers;
  },
): Record<string, unknown> {
  return {
    ...automationBaselineMcpServers(a, sessionId),
    ...incidentDeclarerMcp(a, ctx.eventContext),
    ...(ctx.memory
      ? {
          "opensession-memory": ctx.memory.memory,
          ...(ctx.memory.search
            ? { "opensession-search": ctx.memory.search }
            : {}),
        }
      : {}),
    ...(papercutsEnabledForRepo(ctx.repoId)
      ? {
          "opensession-papercuts": createPapercutsMcpServer({
            sessionId,
            runKind: "automation",
            by: `${a.name} (automation)`,
            defaults: () => ({ repo: ctx.repoId, model: ctx.model() }),
          }),
        }
      : {}),
    ...(a.workflows
      ? {
          "opensession-workflows": createWorkflowsMcpServer({
            sessionId,
            user: `${a.name} (automation)`,
            workspace: (requestedRepo) =>
              !requestedRepo || requestedRepo === ctx.repoId
                ? { cwd: ctx.cwd, repo: ctx.repoId }
                : undefined,
            // A script's mcp.* surface is the automation's own least-privilege
            // one — never a way around the allowlist or the denied writes.
            mcpAllowlist: a.mcpServers,
            deniedTools: AUTOMATION_DENIED_TOOLS,
            automationSessionPolicy: automationWorkflowSessionPolicy(a),
          }),
        }
      : {}),
    ...(a.selfImprove ? selfImproveMcpServers(a, sessionId) : {}),
  };
}

/**
 * automationRunInProcessMcp for a session file — the boot/resume rebuild
 * (opensession.ts's inProcessMcpFor callback). A restart wipes the per-run
 * registration, and a re-prompted run on an in-process engine (pi) has no
 * surviving stdio proxies at all — so rebuild the run's full server set from
 * the automation record; for pi the same set is harmless (its proxies
 * resolve through run-rpc's fail-closed automation fallback). Undefined when
 * the session isn't automation-owned or the automation record is gone (the
 * resumed run then proceeds without in-process tools, as before).
 */
export async function automationResumeMcpForSession(
  session: {
    automation?: string;
    worktreeDir?: string | null;
    model?: string;
    automationEvent?: string;
  },
  sessionId: string,
): Promise<Record<string, unknown> | undefined> {
  if (!session.automation) return undefined;
  const a = (await listAutomations()).find(
    (x) => x.name === session.automation,
  );
  if (!a) return undefined;
  const repo = getRepo(a.repo);
  return automationRunInProcessMcp(a, sessionId, {
    repoId: repo.id,
    cwd: session.worktreeDir || repo.repo,
    model: () => session.model,
    eventContext: session.automationEvent,
    memory: await automationMemoryMcp(a, sessionId),
  });
}

export async function deleteAutomation(id: string): Promise<boolean> {
  if (!isAutomationId(id)) return false;
  if (!(await automationStore().delete(id))) return false;
  await deleteAutomationInputState(id);
  await deleteAutomationOutputState(id);
  return true;
}

// ── Runner ───────────────────────────────────────────────────

const runningCounts = new Map<string, number>();
/** Runs still writing their durable intent, counted as running. */
const launchingCounts = new Map<string, number>();

const RUNS_CAP = 50;

/** Prepend a run-ledger entry (plus the legacy lastRun* mirror fields) on a
 *  fresh read of the automation — event/webhook runs can overlap, so never
 *  write ledger updates from a stale copy. */
async function recordRunStart(id: string, run: AutomationRun): Promise<void> {
  await mutateAutomation(id, (fresh) => ({
    ...fresh,
    lastRunAt: run.at,
    lastRunSessionId: run.sessionId,
    lastRunStatus: "running",
    lastRunError: undefined,
    lastTrigger: run.trigger,
    runs: (fresh.runs || []).some((entry) => entry.sessionId === run.sessionId)
      ? (fresh.runs || []).map((entry) =>
          entry.sessionId === run.sessionId
            ? { ...entry, status: "running" as const }
            : entry,
        )
      : [run, ...(fresh.runs || [])].slice(0, RUNS_CAP),
  }));
}

/**
 * Settle the SESSION's run state when an automation's engine stream ends.
 *
 * Automation turns execute in a detached run host (runAgentHosted, the only
 * path since every model routes to pi). The host journals `run_registered`,
 * which moves the session FSM to `running`, but its own teardown only clears
 * the journal — retiring the VISIBLE run is the consumer's job, exactly as
 * run-session.ts, session-create.ts and the GitHub agent already do. Without
 * this, a successful automation left the session `running` with no live
 * execution owner: the ownership watchdog paused it for safety while the
 * ledger below recorded `last ok`, and send/cancel were refused as
 * quarantined.
 *
 * `terminalProven` is the caller's evidence that this run is over: a terminal
 * engine event on the streaming path, or a definitively failed launch with no
 * journal record and no live engine left on the throw path. Without such
 * evidence nothing settles, so a run whose fate is unknown keeps the real
 * safety fence rather than being waved through as finished.
 *
 * Settling the FSM alone is not enough. The session APIs read `lastRunError`
 * from `runErrors` and the session file, both written by `recordRunOutcome`,
 * so a run that reaches `failed` without that projection cannot explain itself
 * to any consumer. Project through the same choke point the other callers use,
 * with the same durable identity they pass: this run's id, the generation it
 * owned, and a stable projection id. Those three route the outcome through the
 * actor's turn-outcome executor, which makes the projection idempotent and
 * fenced to this exact run rather than a best-effort direct write.
 */
type AutomationOutcomeProjector = (
  sessionId: string,
  errorMessage: string | null,
  opts?: {
    runId?: string;
    runGeneration?: number;
    projectionId?: string;
  },
) => Promise<void>;

type AutomationRunSettlementDeps = {
  emit?: Parameters<typeof decideRunStateTransition>[3];
  /** Test seam. Production always projects through recordRunOutcome. */
  project?: AutomationOutcomeProjector;
};

export async function settleAutomationRunState(
  sessionId: string,
  errorMessage: string | null,
  terminalProven: boolean,
  runKey?: string,
  deps?: AutomationRunSettlementDeps,
): Promise<void> {
  if (!terminalProven) return;
  if (!isRunStateUnsettled(getRunState(sessionId))) return;
  // Capture the generation BEFORE settling. It is the generation this run
  // owned, which is what the outcome executor fences against; reading it after
  // the transition would race a successor that claims the session in between.
  const runGeneration = runKey
    ? sessionKernel(sessionId).runStateProjection().generation
    : undefined;
  const decision = await decideRunStateTransition(
    sessionId,
    errorMessage ? "run_failed" : "turn_end",
    {
      source: "automation_terminal",
      // Fence the settlement to this automation's own physical run. The
      // hosted generator can still be draining when a Stop retires this run
      // and a new prompt claims the session; without the key the actor skips
      // its stale-run check in applyRunEvent and this late settlement would
      // retire the SUCCESSOR's turn.
      ...(runKey ? { run_key: runKey } : {}),
    },
    deps?.emit,
  );
  // A rejected decision means this run no longer owns the session. Projecting
  // anyway would stamp our outcome onto whoever does.
  if (!decision.accepted) return;
  await (deps?.project ?? recordRunOutcome)(sessionId, errorMessage, {
    ...(runKey
      ? {
          runId: runKey,
          runGeneration,
          // Stable and derived from the run id, so a retry of the same run
          // reuses the projection rather than issuing a second one.
          projectionId: `outcome:${runKey}`,
        }
      : {}),
  });
}

type AutomationLaunchFailureDeps = AutomationRunSettlementDeps & {
  hasActiveRun?: (sessionId: string, runKey: string) => boolean;
  isLiveEngineBusy?: (sessionId: string, runKey: string) => boolean;
};

/**
 * Record a failed launch only after retiring a run proven to have no journal or
 * live engine owner. The ledger callback can write the automation file and is
 * therefore deliberately last.
 */
export async function settleAutomationLaunchFailure(
  sessionId: string,
  runKey: string,
  errorMessage: string,
  settleLedger: () => void | Promise<void>,
  deps?: AutomationLaunchFailureDeps,
): Promise<void> {
  const hasJournalOwner = (deps?.hasActiveRun ?? hasActiveRunFor)(
    sessionId,
    runKey,
  );
  const isLiveOwner = deps?.isLiveEngineBusy ?? isAgentLiveEngineBusy;
  if (!hasJournalOwner && !isLiveOwner(sessionId, runKey))
    await settleAutomationRunState(sessionId, errorMessage, true, runKey, deps);
  await settleLedger();
}

/** Settle the ledger entry for `sessionId` (matched by id, not position, so
 *  overlapping runs settle independently). */
async function settleRun(
  id: string,
  sessionId: string,
  patch: Pick<AutomationRun, "status" | "error" | "durationMs">,
): Promise<void> {
  await mutateAutomation(id, (fresh) => ({
    ...fresh,
    ...(fresh.lastRunSessionId === sessionId
      ? { lastRunStatus: patch.status, lastRunError: patch.error }
      : {}),
    runs: (fresh.runs || []).map((r) =>
      r.sessionId === sessionId ? { ...r, ...patch } : r,
    ),
  }));
}

/**
 * Settle the ledger entry for a session whose run finished OUTSIDE
 * runAutomation — the boot-resume path (resumeInterruptedRuns) drives runs
 * that were live at a restart, and settleRun only fires in-process, so every
 * such run used to stay "running" in the ledger forever (97 stranded entries
 * counted 2026-08-10). Called from the resume sweep's terminal callback;
 * returns true when a running entry was settled. Old corpses from before
 * this hook stay as they are — this settles runs the sweep actually drove
 * to an end, it does not rewrite history.
 */
export async function settleResumedAutomationRun(
  sessionId: string,
  error: string | null,
): Promise<boolean> {
  for (const automation of await listAutomations()) {
    const run = (automation.runs || []).find((r) => r.sessionId === sessionId);
    if (!run || run.status !== "running") continue;
    await settleRun(automation.id, sessionId, {
      status: error ? "error" : "ok",
      error: error || undefined,
      durationMs: Math.max(0, Date.now() - new Date(run.at).getTime()),
    });
    const completedIntent = await clearAutomationIntent(sessionId);
    if (completedIntent?.deleteAutomationAfterRun)
      await deleteAutomation(automation.id);
    console.log(
      `[automations] Settled resumed run ${sessionId} for "${automation.name}" (${error ? "error" : "ok"})`,
    );
    return true;
  }
  return false;
}

/** Tool-permission denials applied to every automation run (and to interactive
 *  resumes of automation-owned sessions). Read-only toward customers/identity. */
export function automationDeniedTools(): Record<string, string> {
  return AUTOMATION_DENIED_TOOLS;
}

/** The personal MCP grant identity an automation-owned session's turn may
 *  use (Automation.mcpRunAs). Resolved by the automation's immutable id,
 *  never its display name: names are neither unique nor fixed, and a name
 *  match could hand one automation another's consent. A session without a
 *  stamped id gets none. `sender` is the turn's raw sender. */
export async function automationMcpRunAsById(
  id: string | undefined,
  sender?: string | null,
): Promise<McpRunAs | undefined> {
  const automation = id ? await getAutomation(id) : undefined;
  return automation ? mcpRunAsForAutomationTurn(automation, sender) : undefined;
}

/** MCP allowlist for an automation, resolved by its display name (as stored on
 *  a session's `automation` field). Returns undefined if not found. */
export async function automationMcpServersByName(
  name: string,
): Promise<string[] | undefined> {
  return (await listAutomations()).find((a) => a.name === name)?.mcpServers;
}

/** Default engine+model for automations. Model-less routines run on Opus 5.6
 * through Pi. */
export const DEFAULT_PI_AUTOMATION_MODEL = "pi/anthropic/claude-opus-5-6";

/** Map an automation's stored model, a router override, or a fallback onto Pi
 * while preserving the concrete provider/model tier. Legacy Pi-prefixed
 * ids migrate in place, so old records cannot silently keep the old engine. */
export function automationModel(model?: string): string | undefined {
  const requested = (model || "").trim();
  if (!requested) return DEFAULT_PI_AUTOMATION_MODEL;
  return toPiModel(requested) || requested;
}

const automationPreparations = new Set<string>();
const activeAutomationIntentSessions = new Set<string>();

export function isAutomationRunning(id: string): boolean {
  return (runningCounts.get(id) || 0) + (launchingCounts.get(id) || 0) > 0;
}

/** Would a webhook call for this automation exceed its concurrency cap? */
export function webhookAtCapacity(
  automation: Pick<Automation, "id" | "webhookMaxConcurrent">,
  running: number = (runningCounts.get(automation.id) || 0) +
    (launchingCounts.get(automation.id) || 0),
): boolean {
  return running >= (automation.webhookMaxConcurrent || 1);
}

export function activeAutomationPreparationCount(): number {
  return automationPreparations.size;
}

type PendingAutomationIntent = {
  version: 1;
  automationId: string;
  sessionId: string;
  trigger: "cron" | "webhook" | "manual" | "event";
  eventContext?: string;
  modelOverride?: string;
  acceptedAt: string;
  deleteAutomationAfterRun?: boolean;
  /** The Plain discussion this run opened, recorded as soon as Plain returns
   *  it so a replay of the intent reuses it instead of creating another. */
  plainDiscussionId?: string;
  terminalAt?: string;
  terminalError?: string;
};

const automationIntentDir = join(
  OPENSESSION_SESSIONS_DIR,
  "automation-intents",
);
const automationIntentPath = (sessionId: string) =>
  join(
    automationIntentDir,
    `${sessionId.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`,
  );

/** Persist a run's intent, or return the one already on disk when a replay
 *  presents the same identity, so progress it recorded (the discussion it
 *  opened) is reused rather than repeated. */
async function persistAutomationIntent(
  intent: PendingAutomationIntent,
): Promise<PendingAutomationIntent> {
  await mkdir(automationIntentDir, { recursive: true, mode: 0o700 });
  const path = automationIntentPath(intent.sessionId);
  const stored = await readTextIfExists(path);
  if (stored !== undefined) {
    const existing = JSON.parse(stored) as PendingAutomationIntent;
    const identity = ({
      acceptedAt: _acceptedAt,
      plainDiscussionId: _plainDiscussionId,
      terminalAt: _terminalAt,
      terminalError: _terminalError,
      ...value
    }: PendingAutomationIntent) => JSON.stringify(value);
    if (identity(existing) !== identity(intent))
      throw new Error(`Automation intent ${intent.sessionId} changed identity`);
    return existing;
  }
  await writeJsonAtomicAsync(path, intent, true, 0o600);
  return intent;
}

async function recordAutomationIntentDiscussion(
  sessionId: string,
  plainDiscussionId: string,
): Promise<void> {
  const path = automationIntentPath(sessionId);
  const intent = JSON.parse(
    await readFile(path, "utf8"),
  ) as PendingAutomationIntent;
  await writeJsonAtomicAsync(
    path,
    { ...intent, plainDiscussionId },
    true,
    0o600,
  );
}

async function recordAutomationIntentTerminal(
  sessionId: string,
  error?: string,
): Promise<void> {
  const path = automationIntentPath(sessionId);
  const intent = JSON.parse(
    await readFile(path, "utf8"),
  ) as PendingAutomationIntent;
  await writeJsonAtomicAsync(
    path,
    {
      ...intent,
      terminalAt: new Date().toISOString(),
      terminalError: error,
    },
    true,
    0o600,
  );
}

async function clearAutomationIntent(
  sessionId: string,
): Promise<PendingAutomationIntent | undefined> {
  const path = automationIntentPath(sessionId);
  try {
    const intent = JSON.parse(
      await readFile(path, "utf8"),
    ) as PendingAutomationIntent;
    await unlink(path);
    return intent;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

function hasAutomationIntent(sessionId: string): Promise<boolean> {
  return pathExists(automationIntentPath(sessionId));
}

export async function resumePendingAutomationRuns(
  onSessionCreated?: (sessionId: string) => void,
): Promise<number> {
  if (isShuttingDown()) return 0;
  let entries: string[];
  try {
    entries = await readdir(automationIntentDir);
  } catch {
    return 0;
  }
  let resumed = 0;
  for (const entry of entries) {
    if (!entry.endsWith(".json")) continue;
    try {
      const intent = JSON.parse(
        await readFile(join(automationIntentDir, entry), "utf8"),
      ) as PendingAutomationIntent;
      if (
        intent.version !== 1 ||
        !intent.automationId ||
        !intent.sessionId ||
        !["cron", "webhook", "manual", "event"].includes(intent.trigger)
      )
        throw new Error("invalid automation intent");
      const automation = await getAutomation(intent.automationId);
      if (!automation)
        throw new Error(`automation ${intent.automationId} is unavailable`);
      if (
        automationIntentAlreadySettled(intent.sessionId, automation.runs || [])
      ) {
        const completedIntent = await clearAutomationIntent(intent.sessionId);
        if (completedIntent?.deleteAutomationAfterRun)
          await deleteAutomation(automation.id);
        resumed++;
        continue;
      }
      if (intent.terminalAt) {
        await settleRun(automation.id, intent.sessionId, {
          status: intent.terminalError ? "error" : "ok",
          error: intent.terminalError,
          durationMs: Math.max(
            0,
            Date.parse(intent.terminalAt) - Date.parse(intent.acceptedAt),
          ),
        });
        const completedIntent = await clearAutomationIntent(intent.sessionId);
        if (completedIntent?.deleteAutomationAfterRun)
          await deleteAutomation(automation.id);
        resumed++;
        continue;
      }
      if (
        automationPreparations.has(intent.sessionId) ||
        activeAutomationIntentSessions.has(intent.sessionId) ||
        activeRunRecords().some(
          (run) => run.osSessionId === intent.sessionId,
        ) ||
        // Boot may find several durable cron/manual intents for the same
        // automation. The first claims its running count synchronously (before
        // runAutomation's first await) and so before this loop reaches the
        // next one. Starting that next intent would hit runAutomation's
        // overlap guard and resolve immediately; its `.finally` below would
        // then recurse into this recovery scan in the same microtask forever.
        // Leave it parked instead. Completion of the running recovered intent
        // invokes this scan again and advances the queue one entry at a time.
        ((intent.trigger === "cron" || intent.trigger === "manual") &&
          isAutomationRunning(automation.id))
      )
        continue;
      void runAutomation(automation, onSessionCreated, {
        trigger: intent.trigger,
        eventContext: intent.eventContext,
        modelOverride: intent.modelOverride,
        osSessionId: intent.sessionId,
        acceptedAt: intent.acceptedAt,
        deleteAutomationAfterRun: intent.deleteAutomationAfterRun,
      }).finally(() => {
        if (!isShuttingDown())
          void resumePendingAutomationRuns(onSessionCreated).catch((error) =>
            console.error("[automations] Intent recovery scan failed:", error),
          );
      });
      resumed++;
    } catch (error) {
      console.error(
        `[automations] Pending intent ${entry} could not resume:`,
        error,
      );
    }
  }
  return resumed;
}

class SkipLegacyMemory extends Error {}

function memoryServerEntries(
  servers: AutomationMemoryServers | undefined,
): Record<string, unknown> {
  if (!servers) return {};
  const entries: Record<string, unknown> = {
    "opensession-memory": servers.memory,
  };
  if (servers.search) entries["opensession-search"] = servers.search;
  return entries;
}

/**
 * Repo-mode memory for an automation run: the same checkouts and loop as an
 * interactive run (Cognition's model; automations write memory too). A
 * Dreaming automation sees exactly its own repository and gets the recent
 * sessions to review.
 */
async function automationRepoMemory(
  automation: Automation,
  sessionId: string,
  opts: { scopeKeys: string[]; primaryRepoKey?: string; query: string },
): Promise<string> {
  const {
    prepareSessionMemory,
    renderMemoryEntryPoints,
    renderRepoMemoryNote,
    retrieveRepoMemoryForPrompt,
  } = await import("./memory-repo/session");
  const { sessionLink } = await import("./run-instructions");
  const dreaming = automation.memoryDreaming?.repo;
  const owner = dreaming?.startsWith("user-")
    ? automation.owner || undefined
    : undefined;
  let scopeKeys = opts.scopeKeys;
  if (dreaming) {
    const { dreamingScopeKeys } = await import("./memory-repo/dreaming");
    scopeKeys = await dreamingScopeKeys(dreaming);
  } else if (automation.slackWatch) {
    scopeKeys = [...scopeKeys, `channel-${automation.slackWatch.channel}`];
  }
  const prepared = await prepareSessionMemory({
    sessionId,
    scopeKeys,
    user: owner,
    remote: !!automation.sandbox,
  });
  const parts = [
    renderRepoMemoryNote({
      root: prepared.root,
      sessionLink: sessionLink(sessionId),
      tools: true,
    }),
  ];
  const entryPoints = await renderMemoryEntryPoints({
    scopeKeys,
    root: prepared.root,
    present: prepared.present,
    user: owner,
  });
  if (dreaming) {
    const { dreamingContext } = await import("./memory-repo/dreaming");
    if (entryPoints) parts.push(entryPoints);
    parts.push(await dreamingContext(dreaming, automation, prepared));
  } else {
    const retrieved = await retrieveRepoMemoryForPrompt(
      opts.query,
      scopeKeys,
      opts.primaryRepoKey,
      entryPoints,
    );
    if (retrieved.text) parts.push(retrieved.text);
  }
  return `\n\n${parts.filter(Boolean).join("\n\n")}`;
}

export async function runAutomation(
  automation: Automation,
  onSessionCreated?: (sessionId: string) => void,
  options?: {
    trigger?: "cron" | "webhook" | "manual" | "event";
    eventContext?: string;
    /**
     * Pre-generated opensession session id. Lets a caller post UI/Slack controls
     * that reference the session (e.g. an "Open in Open Session" link and a Stop
     * button) before the run starts, instead of waiting for onSessionCreated.
     */
    osSessionId?: string;
    /** Durable acceptance time reused by pre-launch crash recovery. */
    acceptedAt?: string;
    /** Delete a consumed one-off only after intent/run settlement. */
    deleteAutomationAfterRun?: boolean;
    /**
     * Model for THIS run only, beating the automation's configured model —
     * e.g. the Plain ticket router downgrading a basic ticket to a cheaper
     * model. Callers pass an already-resolved model id.
     */
    modelOverride?: string;
  },
): Promise<void> {
  const trigger = options?.trigger || "manual";
  // Cron/manual runs don't stack; event/webhook runs are per-event, so they may overlap
  const concurrent = trigger === "event" || trigger === "webhook";
  if (!concurrent && isAutomationRunning(automation.id)) {
    console.log(`[automations] "${automation.name}" still running, skipping`);
    return;
  }
  const bksId = options?.osSessionId || newSessionId();
  const acceptedAt = options?.acceptedAt || new Date().toISOString();
  // Count the run as launching before the first await: boot recovery starts
  // several parked intents in one loop and relies on the overlap guard above
  // seeing the earlier one as running while its intent is being written.
  launchingCounts.set(
    automation.id,
    (launchingCounts.get(automation.id) || 0) + 1,
  );
  const endLaunch = () => {
    const launching = (launchingCounts.get(automation.id) || 1) - 1;
    if (launching <= 0) launchingCounts.delete(automation.id);
    else launchingCounts.set(automation.id, launching);
  };
  const durableIntent = await persistAutomationIntent({
    version: 1,
    automationId: automation.id,
    sessionId: bksId,
    trigger,
    eventContext: options?.eventContext,
    modelOverride: options?.modelOverride,
    acceptedAt,
    deleteAutomationAfterRun: options?.deleteAutomationAfterRun,
  }).catch((error) => {
    endLaunch();
    throw error;
  });
  // Same synchronous step as the running claim below, so the run is never
  // seen as neither launching nor running.
  endLaunch();
  if (isShuttingDown()) {
    console.log(
      `[automations] "${automation.name}" durably parked during shutdown`,
    );
    return;
  }
  runningCounts.set(automation.id, (runningCounts.get(automation.id) || 0) + 1);
  activeAutomationIntentSessions.add(bksId);

  const startedAt = new Date(acceptedAt);
  const stamp = startedAt.toISOString().slice(0, 16).replace("T", " ");
  automationPreparations.add(bksId);
  // The disposable Executor this run owns, destroyed once the run settles.
  let disposableSandbox:
    | { provider: ReturnType<typeof getSandboxProvider>; id: string }
    | undefined;
  // One physical run id for whichever backend runs this turn. Every backend
  // journals `run_registered` under it, so it becomes the session's
  // `currentRunId` and lets the terminal settlement be fenced to this exact
  // run rather than to whatever owns the session when it lands. Declared out
  // here so the outer catch can settle a launch that threw before dispatch.
  const automationRunKey = `rh-${randomUUIDv7()}`;
  // The Plain discussion an auto-triage run reports into, and the reply it
  // posts there when the turn is over (the whole assistant text; textTail
  // below is only a verdict window).
  let plainDiscussionId: string | undefined;
  let discussionReply = "";

  try {
    // Open one discussion per subscriber, before any fallible run setup. Never
    // accept a discussion id from eventContext (also public webhook input);
    // the only id taken from outside is the one this very intent recorded
    // before a crash, so a replay reports into that discussion again. A new
    // id is recorded the moment Plain returns it, before the discussion is
    // marked in progress, so an exit during that call cannot lose it.
    const triageThreadId = triageDiscussionThread({
      trigger,
      eventKey: automation.eventKey,
      eventContext: options?.eventContext,
    });
    if (triageThreadId)
      plainDiscussionId = await openTriageDiscussion(
        triageThreadId,
        durableIntent.plainDiscussionId,
        (id) => recordAutomationIntentDiscussion(bksId, id),
      );

    const runModel = automationModel(
      options?.modelOverride || automation.model,
    );
    const runtimeSandboxValidation = validateSandboxAutomation({
      ...automation,
      model: options?.modelOverride || automation.model,
    });
    if (runtimeSandboxValidation)
      throw new Error(runtimeSandboxValidation.error);
    // The automation's repo (instance default when omitted). Ask mode reads the repo's
    // pinned ask checkout (default branch — never the mutable main checkout);
    // code mode gets an isolated worktree — `isolated` matters for
    // shared-checkout repos (opensession), where an unattended run must never
    // work in the live checkout: it ships a PR and a human merges.
    const repo = getRepo(automation.repo);
    let cwd = "";
    let branch = "";
    let sandbox: Sandbox | undefined;
    if (automation.mode === "code") {
      branch = automationBranchName({
        automationName: automation.name,
        startedAt,
        sessionId: bksId,
      });
      if (!automation.sandbox) {
        const worktrees = await listWorktrees(repo.id);
        cwd =
          worktrees.find((w) => w.branch === branch)?.path ||
          (await createWorktree(branch, repo.id, { isolated: true }));
      }
    } else if (automation.mode === "scratch") {
      // No checkout: an empty directory of this run's own, so the full shell
      // never touches a repository.
      if (!automation.sandbox) {
        cwd = `${stateDir("scratch")}/${bksId}`;
        await mkdir(cwd, { recursive: true, mode: 0o700 });
      }
    } else {
      branch = repo.defaultBranch;
      if (!automation.sandbox) cwd = await ensureAskCheckout(repo.id);
    }
    if (automation.sandbox) {
      // A fresh disposable Executor per run (the same path isolated public
      // review uses). The automation trust profile makes the provider refuse
      // prewarm/template adoption, project only the pinned account and the
      // explicit MCP allowlist, and install the egress allowlist before the
      // run host launches. It is destroyed in the finally below.
      const automationSandbox = sandboxAutomationConfig();
      const provider = getSandboxProvider(automationSandbox.provider);
      sandbox = await provider.ensure({
        sessionId: bksId,
        repo: repo.id,
        branch,
        mode: automation.mode,
        trustProfile: "automation",
        // The agent loop, its model traffic and its MCP connections stay on
        // this server; the Sandbox only runs the workspace commands, so it
        // needs neither model nor MCP endpoints in its egress allowlist.
        egressAllowlist: [...(automationSandbox.egressAllowlist || [])],
      });
      disposableSandbox = { provider, id: sandbox.id };
      cwd = sandbox.cwd;
    }

    await recordRunStart(automation.id, {
      at: startedAt.toISOString(),
      sessionId: bksId,
      trigger,
      status: "running",
    });

    const preparedInputs = await prepareAutomationInputs({
      automationId: automation.id,
      inputs: automation.inputs,
      startedAt,
    });
    let prompt = automation.prompt;
    // Tell the run which model it's executing as, so a prompt that wants to
    // record it (e.g. Plain triage stamps the model on its note) can quote an
    // accurate name instead of guessing. This is the model the run STARTS on;
    // a mid-run usage-limit fallback can swap it (tracked in modelHistory), so
    // word it as "started on".
    {
      const runModelForPrompt = automationModel(
        options?.modelOverride || automation.model,
      );
      const displayModel = (runModelForPrompt || "").replace(
        /^(?:pi|pi)\/[^/]+\//,
        "",
      );
      if (displayModel)
        prompt += `\n\n## Model\n\nThis run started on the \`${displayModel}\` model.`;
    }
    if (preparedInputs.note) prompt += `\n\n${preparedInputs.note}`;
    const outputInstructions = automationOutputInstructions(automation.outputs);
    if (outputInstructions) prompt += `\n\n${outputInstructions}`;
    if (options?.eventContext) {
      const source =
        trigger !== "event"
          ? "a webhook"
          : automation.slackWatch
            ? `a new message in the Slack channel this automation watches (<#${automation.slackWatch.channel}>)`
            : `an internal event (${automation.eventKey})`;
      prompt += `\n\n## Triggering event\n\nThis run was triggered by ${source}. Event payload:\n\n\`\`\`\n${options.eventContext.slice(0, 10_000)}\n\`\`\``;
    }

    const memoryQuery = prompt;

    // Channel-watch runs get the channel's memory (facts taught via
    // remember/forget in interactive Slack sessions) as standing context.
    // Read-only here — automation runs don't get the memory tools.
    if (automation.slackWatch) {
      try {
        const { renderMemoryForPrompt } =
          await import("../agents/slack/memory");
        const memory = await renderMemoryForPrompt(
          {
            channel: automation.slackWatch.channel,
            userId: "",
            isDM: false,
            isPrivate: true, // per-channel scope + read-only workspace view
          },
          memoryQuery,
        );
        if (memory) prompt += `\n\n${memory}`;
      } catch {}
    }

    // Repo + team memory (taught via opensession-memory in interactive
    // sessions) as standing context. Read-only — automation runs never get
    // the memory write tools (untrusted event text must not be able to plant
    // standing context). Channel-watch runs already carry the workspace store
    // via the channel memory above, so skip the team scope for them.
    try {
      const { renderSessionMemoryNote, sessionMemoryScopes } =
        await import("./session-memory");
      const scopes = sessionMemoryScopes({
        repos: [getRepo(automation.repo).id],
        includeTeam: !automation.slackWatch,
      });
      const { memoryRolloutMode, retrieveMemoryForPrompt, v2IsRecord } =
        await import("./memory-v2");
      const mode = memoryRolloutMode();
      if (mode === "repo") {
        prompt += await automationRepoMemory(automation, bksId, {
          scopeKeys: scopes.map((scope) => scope.key),
          primaryRepoKey: scopes.find((scope) => scope.kind === "repo")?.key,
          query: memoryQuery,
        });
        throw new SkipLegacyMemory();
      }
      const note = v2IsRecord(mode)
        ? (
            await retrieveMemoryForPrompt(memoryQuery, {
              scopeKeys: scopes.map((scope) => scope.key),
              primaryRepoKey: scopes.find((scope) => scope.kind === "repo")
                ?.key,
            })
          ).text
        : await renderSessionMemoryNote(scopes);
      if (mode === "shadow") {
        void retrieveMemoryForPrompt(memoryQuery, {
          scopeKeys: scopes.map((scope) => scope.key),
          primaryRepoKey: scopes.find((scope) => scope.kind === "repo")?.key,
        }).catch(() => {});
      }
      if (note) prompt += `\n\n${note}`;
    } catch (error) {
      if (!(error instanceof SkipLegacyMemory))
        console.warn("[automations] memory note failed:", error);
    }

    // Tie the session to its Plain thread (if the event carries one) so it
    // can be archived when the ticket is done, and use the ticket's
    // title as the session title
    let plainThreadId: string | undefined;
    let eventTitle: string | undefined;
    if (options?.eventContext) {
      try {
        const parsed = JSON.parse(options.eventContext);
        if (typeof parsed.threadId === "string")
          plainThreadId = parsed.threadId;
        if (typeof parsed.title === "string" && parsed.title.trim()) {
          eventTitle = parsed.title.trim().slice(0, 100);
        }
      } catch {}
    }
    if (plainDiscussionId) {
      prompt += `\n\n## Plain discussion\n\nThis run also reports into the ticket's "Ask Sidekick" discussion (${plainDiscussionId}): every tool call shows on its timeline and your final message is posted there for the support team, who may ask follow-up questions in it later. Keep posting the diagnosis as an internal note as instructed above; make your final message a concise summary of what you found and did. Nothing in the discussion reaches the customer.`;
    }
    // File ticket-triggered sessions under the ticket's ONE workspace so they
    // show up as session tabs there (adopt-don't-duplicate; workspace-resolve.ts).
    let ticketWorkspaceId: string | undefined;
    if (plainThreadId) {
      try {
        ticketWorkspaceId = (
          await resolvePlainWorkspace({
            threadId: plainThreadId,
            title: eventTitle,
            createdBy: `${automation.name} (automation)`,
          })
        ).workspace.id;
      } catch {}
    }

    // Automations dispatch on Pi (tier-preserving mapping; see
    // automationModel). The effective model/provider can change mid-run on a
    // usage-limit fallback, so track it from runner events for persistence.
    let effectiveModel = runModel;
    let selectedModel = runModel;
    let effectiveProvider = providerFor(effectiveModel);
    const modelHistory: NonNullable<NativeSessionFile["modelHistory"]> = [];
    // Slack messages this run posts (via the slack MCP, or via bash+curl
    // announcing a SLACK_MSG_POSTED marker) — captured from the tool stream so
    // a human reply in one of those threads routes back to THIS session
    // (thread index in slack-links.ts) instead of starting a new one. The same
    // scanner runs in recordRecoveredRunEvent (run-session.ts) so posts made
    // after a restart-reattach are captured too.
    const slackThreads: Array<{ channel: string; threadTs: string }> = [];
    const slackPostScan = createSlackPostScanner();
    const recordIncidentDeclarations = createIncidentDeclarationRecorder(bksId);
    const linkSlackThread = (
      engineSessionId: string,
      channel?: string,
      threadTs?: string,
    ) => {
      if (!channel || !threadTs) return;
      if (
        slackThreads.some(
          (t) => t.channel === channel && t.threadTs === threadTs,
        )
      )
        return;
      slackThreads.push({ channel, threadTs });
      // Live-link + persist immediately so a fast reply routes even while
      // the run is still going (fire-and-forget: the per-session write chain
      // orders it against the init/final persists).
      linkThreadInIndex(bksId, channel, threadTs);
      persistSession(engineSessionId).catch((e) =>
        console.error(`[automations] session persist failed for ${bksId}:`, e),
      );
    };
    // Field-scoped write: creation fields are create-if-absent defaults (an
    // existing file — e.g. one an interactive thread-reply resume already
    // wrote to — wins); this run owns the current disposable sandbox mapping,
    // engine-id/model fields, HEAD-synced branch, and Slack threads it posted.
    // Serialized via updateSessionFile.
    const persistSession = async (engineSessionId: string) => {
      const headBranch =
        !sandbox && branch ? await worktreeHeadBranch(cwd) : null;
      return updateSessionFile(bksId, (data) => {
        // Widen to Partial: the file may not exist yet (create-if-absent).
        const existing: Partial<NativeSessionFile> = data;
        return {
          id: bksId,
          claudeSessionId: "",
          worktreeDir: cwd,
          createdBy: `${automation.name} (automation)`,
          createdAt: startedAt.toISOString(),
          title: eventTitle || `${automation.name} — ${stamp}`,
          mode: automation.mode,
          automation: automation.name,
          automationId: automation.id,
          // Keep the automation's account pin on the session so interactive
          // resumes of this session run on the same subscription.
          ...(automation.accountId ? { accountId: automation.accountId } : {}),
          // Keep the trigger payload so a thread reply of "retrigger" can replay
          // this exact run (same truncation as the prompt embed).
          ...(options?.eventContext
            ? { automationEvent: options.eventContext.slice(0, 10_000) }
            : {}),
          ...(plainThreadId ? { plainThreadId } : {}),
          ...(plainDiscussionId ? { plainDiscussionId } : {}),
          ...(ticketWorkspaceId ? { workspaceId: ticketWorkspaceId } : {}),
          ...existing,
          // Intent recovery reuses the session id but may materialize a new
          // Executor. The current successful ensure is authoritative over a
          // stale sandbox id from the pre-crash session file.
          ...(sandbox
            ? {
                sandbox: {
                  provider: sandbox.provider,
                  sandboxId: sandbox.id,
                  workspace: sandbox.workspace,
                },
              }
            : {}),
          ...(engineSessionId
            ? engineSessionPatch(effectiveProvider, engineSessionId)
            : {}),
          ...(engineSessionId ? { lastEngineProvider: effectiveProvider } : {}),
          ...(effectiveModel ? { lastEngineModel: effectiveModel } : {}),
          ...(selectedModel ? { model: selectedModel } : {}),
          ...(modelHistory.length ? { modelHistory } : {}),
          // Code-mode runs can rename their auto-generated branch before opening
          // a PR — record the worktree's actual HEAD so PR lookups and the
          // review handoff keep resolving this session.
          branch: sandbox ? branch : headBranch || branch,
          ...(slackThreads.length ? { slackThreads: [...slackThreads] } : {}),
          lastActivity: new Date().toISOString(),
        };
      });
    };

    // A host can report a terminal event before `init`. Create the native
    // session before any backend can journal or launch the run, so an immediate
    // actor-outbox projection always has a durable destination. A failed write
    // happens before `run_registered`, which avoids reopening the journal
    // cleanup window that requires terminal settlement inside the event loop.
    await persistSession("");

    // Automation.attachRepos: the same attach an interactive session makes,
    // on this run's branch, so the write token and the prompt cover them.
    let attachedGhRepos: string[] = [];
    if (automation.attachRepos?.length && cwd && !sandbox) {
      const { attachRepo, attachedGithubRepos } =
        await import("./session-repos");
      let all: AttachedRepo[] = [];
      // A repo that can't be attached leaves the run on its own repo, which
      // the missing prompt section tells it, rather than failing the run.
      for (const id of automation.attachRepos) {
        try {
          ({ all } = await attachRepo(bksId, id, branch));
        } catch (err) {
          console.warn(
            `[automations] ${bksId}: could not attach ${id}: ${String(err)}`,
          );
        }
      }
      attachedGhRepos = attachedGithubRepos({ attachedRepos: all });
      const lines = all.map(
        (r) => `- **${r.repo}**: ${r.dir} — branch \`${r.branch}\``,
      );
      if (lines.length)
        prompt += `\n\n## Repos in this run\n\nThis run works in \`${repo.id}\` at ${cwd} (branch \`${branch}\`) and also in these isolated worktrees, each on its own copy of the branch. \`cd\` into one to work there; commit, push and open its pull request there independently. Your GitHub token covers all of them.\n${lines.join("\n")}`;
    }

    console.log(
      `[automations] Running "${automation.name}" → ${bksId}${runModel ? ` (${runModel})` : ""}${options?.modelOverride ? " [routed]" : ""}`,
    );

    // In-process servers for automation runs — the full automation-bar set
    // (see automationRunInProcessMcp; the run-rpc builder in
    // interactive-mcp.ts fails closed so an automation session can never
    // resolve the admin/sessions siblings through the same socket).
    // Registered per run so the proxies execute THESE instances with
    // automation context — kept even when the primary is a pi model (direct
    // in-memory mounting, no proxies): a mid-run usage-limit fallback can
    // land the run on pi, whose stdio proxies need this registration.
    const inProcessMcp = automationRunInProcessMcp(automation, bksId, {
      repoId: repo.id,
      cwd,
      model: () => effectiveModel,
      eventContext: options?.eventContext,
      memory: await automationMemoryMcp(automation, bksId),
    });
    registerSessionMcpServers(bksId, inProcessMcp);

    let engineSessionId = "";
    let errorMsg = "";
    // Whether the engine reported a terminal outcome. Only that proves the
    // turn is over and lets settleAutomationRunState retire the session.
    let sawTerminalEvent = false;
    // Settlement happens once, inside the event loop. The flag keeps the
    // post-loop safety net from re-entering it.
    let settledRunState = false;
    // Tail of the assistant's text: an automation whose prompt declares
    // failure (`RUN STATUS: failed — …` / `SCAN STATUS: failed — …` as the
    // final line) settles the ledger as error instead of "the turn finished
    // ⇒ ok" (the deepsec scans recorded ok for days of zero-batch runs).
    // Opt-in by emission — automations that never declare are unaffected.
    let textTail = "";
    const fallbackModel = (() => {
      if (automation.fallbackModel === "none" || automation.sandbox)
        return undefined;
      const fb =
        automation.fallbackModel || automaticFallbackModel(effectiveModel);
      return fb ? automationModel(fb) : undefined;
    })();
    // This run was admitted before shutdown. Keep it visible to the bounded
    // drain until physical launch journals ownership; no later intake can join it.
    if (isShuttingDown())
      console.log(
        `[automations] "${automation.name}" completing accepted setup during shutdown`,
      );
    // "Run MCP sign-ins as" (Automation.mcpRunAs): the named teammate's
    // personal grants for the pinned, still-allowlisted servers. Grant lookup
    // only; the allowedUsers gate, provider accounts and AWS stay as is.
    const mcpRunAs = mcpRunAsForAutomationTurn(automation);
    if (mcpRunAs)
      console.log(
        `[automations] "${automation.name}" run ${bksId} uses ${mcpRunAs.user}'s MCP sign-ins for ${mcpRunAs.servers.join(", ")}`,
      );
    let events: AsyncGenerator<StreamEvent>;
    if (sandbox) {
      // The loop runs here like any automation; its tools act in the
      // disposable Sandbox (remote-workspace.ts), which receives no model
      // credential and no MCP configuration.
      primeWorkspaceSandbox(bksId, sandbox);
      events = runAgentHosted({
        osSessionId: bksId,
        prompt,
        startToken: automationRunKey,
        cwd,
        remoteWorkspace: {
          provider: sandbox.provider,
          sandboxId: sandbox.id,
          cwd: sandbox.cwd,
          scratchDir: sandboxSessionScratchDir(bksId, sandbox.provider),
          os: remoteGuestOsForProvider(sandbox.provider),
          repo: repo.id,
        },
        mode: automation.mode,
        model: runModel,
        mcpServers: automation.mcpServers || [],
        mcpRunAs,
        proxyMcpServers: Object.keys(inProcessMcp),
        deniedTools: AUTOMATION_DENIED_TOOLS,
        confirmTools: STRIPE_CONFIRM_TOOLS,
        aws: false,
        fallbackModel,
        accountId: automation.accountId,
        accountStrict: true,
        usageCredits: automation.usageCredits,
        // PRs opened from the sandboxed run carry the automation's review
        // policy, same as the host runs below.
        prReviewer: automation.prReviewer,
        readRepos: automation.readRepos,
        author: labelIdentity(automation.name),
        // Its Automations-group accounts first, the shared pool as backup.
        automationAccounts: true,
        journalKind: "automation",
        trustProfile: "automation",
      });
    } else {
      const common = {
        prompt,
        cwd,
        mode: automation.mode,
        model: runModel,
        mcpServers: (automation.mcpServers ?? "all") as "all" | string[],
        mcpRunAs,
        deniedTools: AUTOMATION_DENIED_TOOLS,
        // No onAskUser here, so confirm tools deny with "propose it for a human".
        confirmTools: STRIPE_CONFIRM_TOOLS,
        aws: true, // host automations keep short-lived instance-role read creds
        claudeCliEnv: !!automation.claudeCliEnv,
        codexCliEnv: !!automation.codexCliEnv,
        accountId: automation.accountId,
        accountStrict:
          !!automation.accountId && automation.accountStrict !== false,
        usageCredits: automation.usageCredits,
        fallbackModel,
        prReviewer: automation.prReviewer,
        // Sibling repositories the run may read through GH_READ_TOKEN
        // (pi-runner runGithubEnv); the write token covers only the run's
        // own repo and the ones it attached (Automation.attachRepos).
        readRepos: automation.readRepos,
        attachedRepos: attachedGhRepos,
        // The automation is the commit author. Nobody sent this prompt, so the
        // instance identity would otherwise collapse every routine into one.
        author: labelIdentity(automation.name),
        // Its Automations-group accounts first, the shared pool as backup.
        automationAccounts: true,
      };
      events =
        providerFor(runModel) === "pi"
          ? runAgentHosted({
              ...common,
              osSessionId: bksId,
              startToken: automationRunKey,
              proxyMcpServers: Object.keys(inProcessMcp),
              fallbackInProcessMcp: () => inProcessMcp,
              journalKind: "automation",
              trustProfile: "automation",
            })
          : runAgent({
              ...common,
              startToken: automationRunKey,
              inProcessMcp,
              journal: { osSessionId: bksId, kind: "automation" },
            });
    }
    for await (const event of events) {
      // The engine stream is now physically adopted by agent-runner accounting.
      automationPreparations.delete(bksId);
      if (event.type === "init") {
        engineSessionId = event.sessionId || "";
        if (event.provider) effectiveProvider = event.provider;
        if (event.model) effectiveModel = event.model;
        await persistSession(engineSessionId);
        onSessionCreated?.(bksId);
      }
      // Capture Slack posts (slack MCP calls + SLACK_MSG_POSTED markers from
      // bash-side posters like dispute_report_pdf.sh) — see
      // createSlackPostScanner in slack-links.ts.
      recordIncidentDeclarations(event);
      const slackPost = slackPostScan(event);
      if (slackPost) {
        linkSlackThread(engineSessionId, slackPost.channel, slackPost.threadTs);
      }
      if (event.type === "model_switch") {
        const to = event.toModel || "";
        if (to) {
          effectiveModel = to;
          effectiveProvider = providerFor(to);
          if (shouldPersistModelSwitch(event)) {
            selectedModel = to;
            modelHistory.push({
              model: to,
              at: new Date().toISOString(),
              by: `auto-switch — ${modelLabel(event.fromModel)} ${event.switchReason || "out of credits"}`,
            });
          }
        }
      }
      if (event.type === "done") {
        sawTerminalEvent = true;
        engineSessionId = event.sessionId || engineSessionId;
        if (event.provider) effectiveProvider = event.provider;
        if (event.model) effectiveModel = event.model;
        // Dying on usage limits with no account left to rotate to reports as
        // a `done` whose result is the limit notice, not an `error` — but it
        // still needs a human. An automation with `fallbackModel: "none"`
        // reaches the caller unfiltered, because runAgentInner yields
        // runOnModel directly on that path instead of routing the event into
        // its fallback walk. run-session.ts and session-create.ts both
        // convert this shape into a failure; without the same conversion the
        // ledger would record `ok`, outputs would be delivered for a turn
        // that never ran, and the session would settle `turn_end`.
        if (event.usageLimitExhausted)
          errorMsg = event.result || "Usage limit reached on every account";
      }
      if (event.type === "text_chunk" && event.text) {
        textTail = (textTail + event.text).slice(-16384);
        if (plainDiscussionId) discussionReply += event.text;
      }
      if (event.type === "tool_use")
        plainDiscussionToolUse(plainDiscussionId, event);
      if (event.type === "tool_result")
        plainDiscussionToolResult(plainDiscussionId, event);
      if (event.type === "error") {
        sawTerminalEvent = true;
        errorMsg = event.content || "Unknown error";
      }
      // Settle HERE, inside the loop, not after it. Asking the generator for
      // its next item is what resumes the journal wrapper, and every wrapper
      // (hostedEventsWithJournal and both sandbox wrappers) clears this run's
      // recovery journal in its `finally` on normal source completion. A
      // session-kernel restart in the window between that clear and a
      // post-loop settlement would leave the session `running` with no journal
      // record left to recover it — the exact stranding this change exists to
      // prevent. Settling first means the journal still names this run for as
      // long as the session is unsettled.
      //
      // The declared-failure tail is read here too: text chunks precede the
      // terminal event, so it carries the same verdict the ledger will record.
      if (sawTerminalEvent && !settledRunState) {
        settledRunState = true;
        await settleAutomationRunState(
          bksId,
          errorMsg || declaredRunFailure(textTail) || null,
          true,
          automationRunKey,
        );
      }
    }
    if (!errorMsg) errorMsg = declaredRunFailure(textTail) || "";
    // A stream that ended without any terminal event never proved the turn
    // finished. session-create.ts throws "Opening run ended without a terminal
    // event" for exactly this shape, and every journal wrapper records
    // journalRecordAbnormalCompletion instead of clearing, so boot recovery
    // reports it as a failure. runAutomation used to fall through with an
    // empty errorMsg: it delivered outputs for a turn that produced nothing
    // and recorded `ok` while the session stayed unsettled — the same
    // ledger-ok/session-running split-brain this change exists to remove.
    //
    // The run state deliberately stays fenced (settleAutomationRunState
    // refuses without a terminal event): the journal still carries this run's
    // terminalFailure, and boot recovery owns settling it. Only the LEDGER
    // verdict is corrected here, so the two sides agree.
    if (!errorMsg && !sawTerminalEvent)
      errorMsg = "Run ended without a terminal event";

    // Safety net for a stream that reported its terminal outcome in a shape
    // the loop could not settle on. Already-settled sessions return early, so
    // this is a no-op on the normal path. It stays ahead of everything that
    // can reject — session persistence, output delivery, the ledger — because
    // the outer catch settles the LEDGER but cannot settle the session: the
    // run-state locals are scoped to this try.
    if (!settledRunState)
      await settleAutomationRunState(
        bksId,
        errorMsg || null,
        sawTerminalEvent,
        automationRunKey,
      );

    await persistSession(engineSessionId);
    settlePlainDiscussionTurn(plainDiscussionId, automationRunKey, {
      assistantText: discussionReply,
      endedWithError: !!errorMsg,
      runFailure: errorMsg || null,
    });

    if (!errorMsg) {
      await deliverAutomationOutputs({
        automationId: automation.id,
        outputs: automation.outputs,
        sessionId: bksId,
        startedAt,
      });
      await preparedInputs.commit();
    }

    await recordAutomationIntentTerminal(bksId, errorMsg || undefined);
    await settleRun(automation.id, bksId, {
      status: errorMsg ? "error" : "ok",
      error: errorMsg || undefined,
      durationMs: Date.now() - startedAt.getTime(),
    });
    const completedIntent = await clearAutomationIntent(bksId);
    if (completedIntent?.deleteAutomationAfterRun)
      await deleteAutomation(automation.id);
    console.log(
      `[automations] "${automation.name}" finished ${errorMsg ? `with error: ${errorMsg}` : "ok"}`,
    );
  } catch (e: any) {
    console.error(`[automations] "${automation.name}" failed:`, e);
    const errorMessage = e.message || String(e);
    settlePlainDiscussionTurn(plainDiscussionId, automationRunKey, {
      assistantText: discussionReply,
      endedWithError: true,
      runFailure: errorMessage,
    });
    // A throw is usually ambiguous. The host may still be executing, so the
    // journal stays and boot recovery owns settling it. A definitive launch
    // failure has neither a journal record nor a live engine. Retire that
    // proven-ownerless run before settleRun can fail while saving the ledger.
    // An ambiguous launch keeps its journal and therefore stays fenced.
    await settleAutomationLaunchFailure(
      bksId,
      automationRunKey,
      errorMessage,
      () =>
        settleRun(automation.id, bksId, {
          status: "error",
          error: errorMessage,
          durationMs: Date.now() - startedAt.getTime(),
        }),
    );
    // Keep the intent; boot reconciles its active journal or terminal receipt
    // before replay.
  } finally {
    forgetPlainDiscussionRun(automationRunKey);
    automationPreparations.delete(bksId);
    activeAutomationIntentSessions.delete(bksId);
    unregisterSessionMcpServers(bksId);
    if (disposableSandbox) {
      // Retain the provider selection but not the destroyed Executor id. A
      // scoped follow-up can create another credential-minimal Executor; a
      // failed strict disposal remains visible and is never silently reused.
      try {
        await disposeAutomationSandbox({
          provider: disposableSandbox.provider,
          sandboxId: disposableSandbox.id,
          sessionId: bksId,
        });
      } catch (error) {
        console.error(
          `[automations] could not dispose Executor ${disposableSandbox.id} for "${automation.name}":`,
          error,
        );
      }
    }
    const left = (runningCounts.get(automation.id) || 1) - 1;
    if (left <= 0) runningCounts.delete(automation.id);
    else runningCounts.set(automation.id, left);
  }
}

// ── Internal event bus ───────────────────────────────────────
// Agents (Plain/Slack/Linear) publish events; automations subscribe
// via their eventKey. Each event gets its own run (may overlap).

let eventSessionCallback: ((sessionId: string) => void) | undefined;

export function setEventSessionCallback(cb: (sessionId: string) => void): void {
  eventSessionCallback = cb;
}

/**
 * Re-fire the automation behind an automation-created session, replaying the
 * original triggering event payload (stored on the session file). Used by the
 * Slack handlers: a thread reply of "retrigger" under a message the run posted
 * starts a fresh run instead of steering the old session. Fire-and-forget —
 * the new run posts its own results.
 */
export async function retriggerAutomationSession(
  sessionId: string,
): Promise<{ ok: true; name: string } | { ok: false; reason: string }> {
  let session: NativeSessionFile;
  try {
    session = JSON.parse(
      await readFile(`${SESSIONS_DIR}/${sessionId}.json`, "utf-8"),
    );
  } catch {
    return { ok: false, reason: `session ${sessionId} not found` };
  }
  // automationId is stamped since 2026-07-16; older sessions only carry the
  // automation's name — fall back to matching on that.
  const automation = session.automationId
    ? await getAutomation(session.automationId)
    : session.automation
      ? ((await listAutomations()).find((a) => a.name === session.automation) ??
        null)
      : null;
  if (!automation) {
    return {
      ok: false,
      reason: `no automation found for session ${sessionId} (${session.automation || "not an automation session"})`,
    };
  }
  if (!automation.enabled) {
    return { ok: false, reason: `automation "${automation.name}" is disabled` };
  }
  // With a stored event payload, replay it as an event run (concurrent-safe,
  // like the original). Without one (cron/manual automations) run it plainly —
  // "manual" also gives the still-running skip guard.
  void runAutomation(automation, eventSessionCallback, {
    trigger: session.automationEvent ? "event" : "manual",
    eventContext: session.automationEvent,
  });
  return { ok: true, name: automation.name };
}

/** True when at least one enabled automation watches this Slack channel —
 *  cheap pre-check so the Slack intake doesn't build payloads for nothing. */
export async function isChannelWatched(channelId: string): Promise<boolean> {
  return (await listAutomations()).some(
    (a) => a.enabled && a.slackWatch?.channel === channelId,
  );
}

/** Fire every enabled automation watching `channelId` (one run per message —
 *  these may overlap, like event runs). Returns how many fired. */
export async function fireAutomationsForSlackChannel(
  channelId: string,
  payload: string,
): Promise<number> {
  let fired = 0;
  for (const automation of await listAutomations()) {
    if (!automation.enabled || automation.slackWatch?.channel !== channelId)
      continue;
    console.log(
      `[automations] Watched channel ${channelId} → "${automation.name}"`,
    );
    void runAutomation(automation, eventSessionCallback, {
      trigger: "event",
      eventContext: payload,
    });
    fired++;
  }
  return fired;
}

export async function fireAutomationsForEvent(
  eventKey: string,
  payload: string,
  opts?: { modelOverride?: string },
): Promise<number> {
  let fired = 0;
  for (const automation of await listAutomations()) {
    if (!automation.enabled || automation.eventKey !== eventKey) continue;
    console.log(`[automations] Event ${eventKey} → "${automation.name}"`);
    void runAutomation(automation, eventSessionCallback, {
      trigger: "event",
      eventContext: payload,
      modelOverride: opts?.modelOverride,
    });
    fired++;
  }
  return fired;
}

// ── Scheduler ────────────────────────────────────────────────

let schedulerInterval: ReturnType<typeof setInterval> | null = null;
let lastFiredMinute = "";
let schedulerTickInFlight = false;

/**
 * One scheduler minute: fire every due cron and one-off automation. Reads the
 * catalog once per tick; a tick still in flight when the next interval
 * arrives is skipped (its minute key is already claimed), so two ticks never
 * fire from the same list.
 */
async function fireDueAutomations(
  now: Date,
  onSessionCreated?: (sessionId: string) => void,
): Promise<void> {
  for (const automation of await listAutomations()) {
    if (!automation.enabled) continue;

    // One-off runs (reminders / "do this again later"): fire once at/after the
    // target instant, then delete. We persist a "consumed" copy (runOnceAt
    // cleared, disabled) BEFORE firing so a long-running or crashed run can
    // never double-fire on a later tick; the record is deleted once it
    // settles. The consumption is a CAS on the stored record: whoever finds
    // runOnceAt already cleared lost the race and must not fire.
    if (automation.runOnceAt) {
      if (Date.parse(automation.runOnceAt) <= now.getTime()) {
        let alreadyConsumed = false;
        const consumed = await mutateAutomation(automation.id, (current) => {
          alreadyConsumed = !current.runOnceAt;
          return alreadyConsumed
            ? current
            : { ...current, runOnceAt: undefined, enabled: false };
        });
        if (!consumed || alreadyConsumed) continue;
        const osSessionId = newSessionId();
        void runAutomation(consumed, onSessionCreated, {
          trigger: "cron",
          osSessionId,
          deleteAutomationAfterRun: true,
        }).finally(async () => {
          // Pre-launch failure stays durable and retains its disabled config.
          try {
            if (!(await hasAutomationIntent(osSessionId)))
              await deleteAutomation(automation.id);
          } catch (error) {
            console.error(
              `[automations] Could not delete consumed one-off ${automation.id}:`,
              error,
            );
          }
        });
      }
      continue;
    }

    if (!automation.schedule) continue;
    if (cronMatches(automation.schedule, now)) {
      // Fire and forget — runner guards against overlap per automation
      void runAutomation(automation, onSessionCreated, { trigger: "cron" });
    }
  }
}

export function startScheduler(
  onSessionCreated?: (sessionId: string) => void,
): void {
  if (schedulerInterval) return;

  schedulerInterval = setInterval(() => {
    if (isShuttingDown()) return;
    if (schedulerTickInFlight) return;
    const now = new Date();
    const minuteKey = now.toISOString().slice(0, 16);
    if (minuteKey === lastFiredMinute) return;
    lastFiredMinute = minuteKey;
    schedulerTickInFlight = true;
    void fireDueAutomations(now, onSessionCreated)
      .catch((error) =>
        console.error("[automations] Scheduler tick failed:", error),
      )
      .finally(() => {
        schedulerTickInFlight = false;
      });
  }, 20_000);

  console.log("[automations] Scheduler started (20s tick, UTC cron)");
}

// ── Webhook trigger ──────────────────────────────────────────
// POST /automations/<id>/<secret> on the fail-closed public ingress gateway.
// The secret in the path is the only auth, so it's
// long-random and rotatable by editing the automation file.

export function getWebhookRoutes(
  onSessionCreated?: (sessionId: string) => void,
): Map<string, (req: Request, url: URL) => Promise<Response>> {
  const routes = new Map<
    string,
    (req: Request, url: URL) => Promise<Response>
  >();

  routes.set("POST /automations/*", async (req, url) => {
    if (isShuttingDown())
      return Response.json({ error: "Server restarting" }, { status: 503 });
    const m = url.pathname.match(/^\/automations\/([^/]+)\/([^/]+)$/);
    if (!m) return Response.json({ error: "Bad path" }, { status: 400 });

    const automation = await getAutomation(m[1]);
    // Same response for unknown id and bad secret — don't leak which ids exist
    if (
      !automation ||
      automation.webhookEnabled === false ||
      !automation.webhookSecret ||
      automation.webhookSecret !== m[2]
    ) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    if (!automation.enabled) {
      return Response.json({ ok: false, skipped: "disabled" });
    }
    if (webhookAtCapacity(automation)) {
      return Response.json({ ok: false, skipped: "already running" });
    }

    let payload = "";
    try {
      payload = await readRequestTextWithinLimit(req, 10_000);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError)
        return webhookBodyTooLargeResponse(10_000);
      throw error;
    }

    if (isShuttingDown())
      return Response.json({ error: "Server restarting" }, { status: 503 });
    console.log(`[automations] Webhook trigger: "${automation.name}"`);
    void runAutomation(automation, onSessionCreated, {
      trigger: "webhook",
      eventContext: payload || "(empty body)",
    });

    return Response.json({ ok: true });
  });

  return routes;
}
