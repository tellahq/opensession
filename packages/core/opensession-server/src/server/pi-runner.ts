/**
 * Pi coding-agent runner. Every production model id routes here.
 *
 * Security invariants:
 *  - run kinds are denied by default and unattended tools are stripped before registration;
 *  - built-in local tools are replaced with cwd-contained, minimal-environment overrides;
 *  - Anthropic and ChatGPT traffic use the server-managed account pools;
 *  - third-party providers receive only their configured API key;
 *  - sessions, transcript writes, steering, cancellation, retries and audit events all use
 *    Open Session's owned stores and detached run-host protocol.
 */

import { registerMemoryProbe } from "./memory-probes";
import { constants as fsConstants } from "fs";
import {
  access as fsAccess,
  mkdir as fsMkdir,
  open as fsOpen,
  readFile as fsReadFile,
  readdir as fsReaddir,
  realpath as fsRealpath,
  stat as fsStat,
  unlink as fsUnlink,
  writeFile as fsWriteFile,
} from "fs/promises";
import { createHash } from "node:crypto";
import { basename, dirname, join, resolve, sep } from "path";
import type {
  AgentSession,
  AgentSessionEvent,
  ExtensionFactory,
  ModelRuntime,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";

/** The extension-registration config shape ModelRuntime.registerProvider
 *  accepts (ProviderConfigInput — not re-exported by the package index). */
type PiProviderConfigInput = Parameters<ModelRuntime["registerProvider"]>[1];
import { stateDir } from "./paths";
import { cachedWhich } from "./run-fs";
import { audit, summarizeText } from "./audit";
import { recordModelUsage, shortModel } from "./model-usage";
import {
  journalSet,
  buildRunJournalRecord,
  journalClear,
  registerActiveRunProbe,
} from "./run-journal";
import {
  askBashDenyReason,
  isClaudeSubscriptionError,
  isClaudeUsageLimitError,
  isCodexUsageLimitError,
} from "./runner-shared";
import { ensureAnthropicBridge } from "./anthropic-bridge";
import { CLAUDE_SDK_SESSION_FILE } from "./claude-sdk-session-file";
import {
  FALLBACK_CONTEXT_WINDOW,
  FALLBACK_MAX_TOKENS,
  configuredProviderCatalog,
  modelProviders,
  piProviderCatalog,
  readModelProviderConfig,
  type ModelProviderConfig,
  type PiProviderCatalog,
} from "./model-providers";
import { VERTEX_PROVIDER_ID, vertexFallbackModel } from "./vertex-provider";
import { markCodexExhausted, type CodexAccount } from "./codex-accounts";
import {
  pickAccount as pickClaudeAccount,
  runBillingLogin,
} from "./claude-accounts";
import {
  bindXaiAccount,
  markXaiExhausted,
  maskXaiAccount,
  pickXaiAccount,
  xaiSubscriptionModelEfforts,
  type XaiAccount,
} from "./xai-accounts";
import { XAI_OAUTH_PROVIDER } from "./xai-provider-id";
import { xaiOutdatedClientHint } from "./xai-oauth";
import { enableXaiProxyPayload } from "./xai-payload";
import {
  enableOpenaiFastMode,
  pickOpenaiAccount,
  buildSeededOpenaiAuth,
  maskOpenaiAccount,
} from "./openai-auth";
import { sessionSpeed } from "@tellahq/opensession-protocol/session";
import {
  openaiServiceTier,
  supportsOpenaiUltrafast,
  ULTRAFAST_CHATGPT_PLAN,
} from "./openai-service-tier";
import {
  INTERACTIVE_KINDS,
  isUnattendedKind,
  baseJournalKind,
  runToolPolicy,
  readLocalInstructions,
} from "./run-policy";
import {
  assembleRunSystemPrompt,
  buildRunInstructions,
  buildSessionContext,
  sessionLink,
} from "./run-instructions";
import { stampIncidentDeclaration } from "./incident-declarations";
import {
  createPiGuidanceDiscovery,
  piGuidanceDiscoveryTools,
} from "./pi-guidance";
import {
  PiResourceLockManager,
  piResourceLockTools,
} from "./pi-resource-locks";
import {
  makePiApplyPatchTool,
  modelPromptAdaptation,
  usesApplyPatchTool,
} from "./pi-apply-patch";
import { piExecutorHealthTools } from "./pi-executor-health";
import { piSecretRedactionTools } from "./pi-secret-redaction";
import { piSkillUnlockTools } from "./pi-skill-tools";
import {
  guardStripeApprovalCall,
  recordStripeDraftInvoice,
  stripeApprovalsEnforced,
  stripeApprovalsNote,
} from "./stripe-approvals";
import {
  logInjectedContext,
  logStandingContext,
  logStandingJson,
  sessionStartContext,
} from "./context-log";
import { wrapContext } from "./prompt-context";
import {
  PI_TURN_CHECKPOINT_FILE,
  createPiTurnCheckpointWriter,
  interruptedReplyNote,
  repairInterruptedPiTurn,
  takePiTurnCheckpoint,
  type PiTurnCheckpointWriter,
  type PiTurnRepair,
} from "./pi-turn-checkpoint";
import { stagePromptImages, withImagesNote } from "./prompt-attachments";
import {
  EMPTY_REPLY_RETRY_PROMPT,
  githubCredentialUser,
} from "./auto-continue";
import {
  bashAskPolicyReply,
  mergeGuardDenyReason,
  privateTermsDenyReason,
  publicationPolicyDenyReason,
  type MergeGuard,
  type PrivateTermsGuard,
  type PublicationPolicy,
} from "./command-policy";
import { privateTerms } from "./config";
import { treatRepoAsPublic } from "./repo-visibility";
import {
  appendTranscriptEntries,
  recordEngineSessionOwner,
  transcriptLineForEntry,
  transcriptLineRunnerNotice,
  transcriptLineCompactionSummary,
  transcriptLineUser,
  storeAppendUserLineEarly,
} from "./transcript-persistence";
import { transcript } from "./actor-transcript";
import { transcriptForwarder } from "./transcript-forward";
import {
  gitIdentityEnv,
  timezoneForUser,
  type GitIdentity,
} from "./shared/user-mappings";
import {
  humanPrompter,
  interactivePrompter,
  providerAccountUser,
} from "./session-actors";
import {
  GITHUB_RUN_AUTH_FILE_ENV,
  githubRunOwnerLogin,
  githubUserAuthActive,
  githubUserLoginForRun,
  githubUserRunEnv,
  projectedGithubRunEnv,
} from "./github-auth";
import { ensureAgentAwsCredsFile } from "./aws-creds";
import { buildEngineSwitchHandoffNote } from "./fork-handoff";
import {
  piAnthropicTransport,
  piEngineEnabled,
  piConfigPath,
} from "./pi-config";
import { assistantProseFields } from "./transcript-media";
import { buildPiAnthropicProvider } from "./pi-anthropic-provider";
import {
  createPiRuntimeBinding,
  prewarmPiSdk as prewarmPiSdkBinding,
  type PiSdk,
} from "./pi-runtime-binding";
import { createPiMcpBridge, type PiMcpBridge } from "./pi-mcp-bridge";
import { controlPlaneWorkloadCommand, stopUserScope } from "./systemd-scopes";
import {
  contextBreakdown,
  estimateFixedContext,
  piCompactionReserveTokens,
} from "./pi-context";
import {
  BACKGROUND_START_WAIT_S,
  BACKGROUND_STATUS_MAX_WAIT_S,
  BACKGROUND_STATUS_WAIT_S,
  createLocalBackgroundShells,
  createRemoteBackgroundShells,
  shellReportText,
  type BackgroundShells,
  type LocalShellProcess,
  type ShellReport,
} from "./pi-background-shell";
import {
  createMcpRuntime,
  splitMcpMigrationBoundary,
  type McpRuntime,
} from "./mcp-runtime";
import { toPiModel } from "./models";
import {
  expandSkillCommand,
  gatePstackSkills,
  SHIPPED_SKILLS_DIR,
  skillSearchPaths,
} from "./skill-paths";
import {
  makeRemoteGrepExecute,
  makeRemoteToolOps,
  remoteAttachmentWriter,
  mirrorRemoteContext,
  remoteCommandEnv,
  remoteWorkspaceForRun,
  runRemoteCommand,
  type RemoteWorkspace,
} from "./remote-workspace";
import { isBrokeredGithubVariable } from "./sandbox/github-credential-broker";
import type { TranscriptEntry } from "./types";
import type { RunAgentOpts } from "./agent-runner";
import {
  ensureContainerShimDir,
  sessionContainerEnv,
} from "./session-containers";
import type {
  StreamEvent,
  ImageInput,
  RunActivity,
  TurnUsage,
} from "./run-events";

const g = globalThis as any;

const PROVIDER = "pi" as const;
/** How often a Sandbox run re-resolves its GitHub credentials. Installation
 *  tokens are re-minted once under five minutes remain, so this keeps the
 *  token the server hands out at least a minute from expiry. */
const SANDBOX_GITHUB_REFRESH_MS = 4 * 60_000;
export const PI_MODEL_PREFIX = "pi/";

/** Fresh authority for an unattended GitHub code run. Host recovery resolves
 * the selected service credential from the registered cwd; remote runners can
 * consume only the private run-scoped file projected by their launcher. */
export async function githubCodeRunEnv(
  cwd: string,
  attachedRepos?: readonly string[],
): Promise<Record<string, string>> {
  if (process.env[GITHUB_RUN_AUTH_FILE_ENV]) return projectedGithubRunEnv();
  const { repoForPathOrNull } = await import("./worktree");
  const repo = await repoForPathOrNull(cwd);
  if (!repo || repo.host === "codestorage" || !repo.ghRepo) return {};
  const { githubServiceCredentialEnv } = await import("./github-app");
  return githubServiceCredentialEnv(repo.ghRepo, attachedRepos);
}

/** Read-only authority for an unattended GitHub ask run (the review
 * workflows): they read PR threads, checks, and Actions logs through `gh`
 * while processing untrusted repository content, so their token is the
 * repository-scoped read set — visibility with no write capability. Same
 * fail-closed resolution as githubCodeRunEnv. */
export async function githubReadRunEnv(
  cwd: string,
  attachedRepos?: readonly string[],
): Promise<Record<string, string>> {
  if (process.env[GITHUB_RUN_AUTH_FILE_ENV]) return projectedGithubRunEnv();
  const { repoForPathOrNull } = await import("./worktree");
  const repo = await repoForPathOrNull(cwd);
  if (!repo || repo.host === "codestorage" || !repo.ghRepo) return {};
  const { githubServiceReadOnlyEnv } = await import("./github-app");
  return githubServiceReadOnlyEnv(repo.ghRepo, attachedRepos);
}

/** The read-only sibling-repository token an automation run holds beside
 * its primary credential (Automation.readRepos): `GH_READ_TOKEN`, minted for
 * the run's own repository plus the listed ones with the read set. Empty when
 * nothing is listed, when the mint is refused (the App is not installed on
 * one of them; github-app.ts warns), or on a remote host, whose launcher
 * already projected it into the run-scoped auth file. */
export async function githubReadReposRunEnv(
  cwd: string,
  readRepos: string[] | undefined,
): Promise<Record<string, string>> {
  if (!readRepos?.length) return {};
  if (process.env[GITHUB_RUN_AUTH_FILE_ENV]) return {};
  const { repoForPathOrNull } = await import("./worktree");
  const repo = await repoForPathOrNull(cwd);
  if (!repo || repo.host === "codestorage" || !repo.ghRepo) return {};
  const { githubServiceReadReposEnv } = await import("./github-app");
  return githubServiceReadReposEnv(repo.ghRepo, readRepos);
}

/** Whose GitHub credential a turn may hold, decided once so the shell token
 * (runGithubEnv), the merge guard and the session context's identity lines
 * all read the same answer. */
export interface RunGithubActor {
  /** The identity runGithubEnv and githubRunOwnerLogin resolve. */
  user: string | undefined;
  /** The turn may hold `user`'s own token; runGithubEnv still falls back to
   *  the App token when they turn out not to be connected. */
  ownerTurn: boolean;
  /** The person who sent this turn, when one did and their own GitHub
   *  access is what they would expect; the session context names them when
   *  the turn ends up without it. Null for machine and unattended turns. */
  person: string | null;
  /** Why `person` cannot hold their own token this turn, known up front.
   *  Null when nothing rules it out. */
  blocked: string | null;
}

/**
 * The person a turn acts as on GitHub (docs/setup/github.md, "Who holds which
 * credential").
 *
 * - A person who steers an automation-owned session (`steeredBy`, set only
 *   for a sender who pressed send themselves) acts as themselves: their own
 *   connected account, resolved by exact identity mapping, never the
 *   simple-mode sole account and never the automation owner's. A Sandbox
 *   automation run never holds a person's token. The automation's own ticks,
 *   wakes and scheduled prompts carry no `steeredBy` and stay unattended.
 * - Otherwise the sender (or the session owner behind an auto-continue)
 *   of an attended interactive-kind turn. Every machine sender into a
 *   person's session (a worker report, another agent's message, a review
 *   handoff, a CI notice, a check-back a machine turn scheduled) acts for
 *   the session owner the same way, so agents working in that session keep
 *   the owner's publication workflow and may merge PRs.
 */
export function resolveRunGithubActor(input: {
  /** The run's user; automation-owned sessions pass none. */
  user?: string | null;
  /** The commit author's name: the owner behind an auto-continue. */
  authorName?: string | null;
  steeredBy?: string | null;
  unattended: boolean;
  journalKind?: string;
  remote: boolean;
}): RunGithubActor {
  const interactiveKind = INTERACTIVE_KINDS.has(
    baseJournalKind(input.journalKind),
  );
  // Sandbox launchers normalize steered automation turns to "automation".
  // Keep their sender for the denial note; remote turns remain ineligible.
  const steerer =
    interactiveKind || input.remote
      ? interactivePrompter(input.steeredBy)
      : null;
  if (steerer) {
    const blocked = input.remote
      ? "a Sandbox automation run never holds a person's token"
      : githubUserLoginForRun(steerer)
        ? null
        : unconnectedReason(steerer);
    return { user: steerer, ownerTurn: !blocked, person: steerer, blocked };
  }
  const sender = githubCredentialUser(input.user, input.authorName);
  const user = humanPrompter(sender) ? sender : input.authorName || undefined;
  const ownerTurn =
    !input.unattended && interactiveKind && humanPrompter(user) !== null;
  return {
    user,
    ownerTurn,
    person: ownerTurn ? humanPrompter(user) : null,
    blocked: null,
  };
}

function unconnectedReason(person: string): string {
  return githubUserAuthActive()
    ? `${person} has no connected GitHub account on this instance`
    : "per-user GitHub sign-in is off on this instance";
}

/** The session-context line for a person whose own GitHub access this turn
 * could not get, or null when it holds their token, nobody is behind it, or
 * gh uses the host's own login. Outside operator mode an interactive turn's
 * App token is the norm and goes unremarked; a steered automation turn always
 * says it. */
export function runGithubAccessNote(input: {
  actor: RunGithubActor;
  steered: boolean;
  isCode: boolean;
  ownerLogin: string | null;
  hostLogin: boolean;
}): string | null {
  const { actor } = input;
  if (!input.isCode || input.hostLogin || input.ownerLogin || !actor.person)
    return null;
  // Outside operator mode, or on a host whose launcher already chose the
  // credential, an interactive turn's App token is expected.
  if (
    !input.steered &&
    (!githubUserAuthActive() || process.env[GITHUB_RUN_AUTH_FILE_ENV])
  )
    return null;
  const reason = actor.blocked ?? unconnectedReason(actor.person);
  return (
    `gh and git use the GitHub App's token, not ${actor.person}'s own ` +
    `GitHub account (${reason}). Do not claim to act as ${actor.person} on ` +
    "GitHub: repositories outside that token's reach stay unreachable this turn."
  );
}

/** The GitHub credential one run's shell holds (docs/setup/github.md, "Who
 * holds which credential").
 *
 * - A code turn a connected person started or steered (`ownerTurn`, see
 *   resolveRunGithubActor) acts as them: their token for gh and HTTPS git,
 *   so the push and the PR carry their identity.
 * - Every other code run, including an owner turn whose person is not
 *   connected, an automation, and a review handoff or worker report (a
 *   machine sender is nobody), holds the repository-scoped App code set. A
 *   launcher may hand a `github-*` code run its own token.
 * - Every ask run holds the App read set: the review workflows chew on
 *   untrusted PR content and can print their environment, so ask mode never
 *   sees a person's token and ignores any launcher-supplied one.
 *
 * A remote host never consults the person store: its launcher already
 * projected the run's credential (githubUserRunEnv is empty there).
 *
 * An App token covers the session's attached repositories (`attachedRepos`)
 * beside the checkout's own, with the same permission set: a machine-started
 * turn can work in every repository the session spans, exactly as an owner
 * turn can with the person's token.
 *
 * An automation that lists sibling repositories to read (`readRepos`) also
 * gets `GH_READ_TOKEN` (githubReadReposRunEnv) beside whichever primary
 * credential the rules above selected; the primary is never widened. */
export async function runGithubEnv(input: {
  isCode: boolean;
  ownerTurn: boolean;
  /** The person the turn acts for (githubCredentialUser). */
  user?: string | null;
  githubKindRun: boolean;
  launcherEnv?: Record<string, string>;
  cwd: string;
  /** Automation.readRepos; only automation runs carry it. */
  readRepos?: string[];
  /** `owner/name` of the session's attached repositories: the App token
   *  reaches them too (githubAppRepositoryToken). */
  attachedRepos?: string[];
  /** No GitHub App is configured and the run shares the host's HOME (see
   *  usesHostGithubLogin): inject no credential so gh and git use the
   *  host's own login. */
  hostLogin?: boolean;
}): Promise<Record<string, string>> {
  const primary = await runPrimaryGithubEnv(input);
  if (!input.readRepos?.length) return primary;
  const { readOnlyRepos, withReadRepoCredentials } =
    await import("./github-git-credential");
  const readRepos = readOnlyRepos(input.readRepos, input.attachedRepos);
  if (!readRepos.length) return primary;
  return withReadRepoCredentials(
    {
      ...primary,
      ...(await githubReadReposRunEnv(input.cwd, readRepos)),
    },
    readRepos,
  );
}

async function runPrimaryGithubEnv(input: {
  isCode: boolean;
  ownerTurn: boolean;
  user?: string | null;
  githubKindRun: boolean;
  launcherEnv?: Record<string, string>;
  cwd: string;
  attachedRepos?: string[];
  hostLogin?: boolean;
}): Promise<Record<string, string>> {
  const env = await runPrimaryAppGithubEnv(input);
  return withAdditionalAppsRunEnv(env, input);
}

/** Repositories under an account served by an additional per-account GitHub
 * App get that App's credential beside the primary one
 * (withAdditionalAppRunCredentials). No-op without additional Apps, on a
 * remote host (its launcher projected the credential), and for host-login
 * runs. */
async function withAdditionalAppsRunEnv(
  env: Record<string, string>,
  input: {
    isCode: boolean;
    ownerTurn: boolean;
    user?: string | null;
    cwd: string;
    attachedRepos?: string[];
    hostLogin?: boolean;
  },
): Promise<Record<string, string>> {
  if (input.hostLogin || process.env[GITHUB_RUN_AUTH_FILE_ENV]) return env;
  const { additionalGithubApps } = await import("./github-app-registry");
  if (!additionalGithubApps().length) return env;
  const { repoForPathOrNull } = await import("./worktree");
  const repo = await repoForPathOrNull(input.cwd).catch(() => null);
  const ghRepo =
    repo && repo.host !== "codestorage" ? repo.ghRepo || null : null;
  const { withAdditionalAppRunCredentials } = await import("./github-app");
  return withAdditionalAppRunCredentials(env, {
    ghRepo,
    attachedRepos: input.attachedRepos,
    user: input.user,
    // Only a turn that already acts as its person (runPrimaryAppGithubEnv
    // picked githubUserRunEnv) may use that person's other sign-ins.
    personal:
      input.isCode &&
      input.ownerTurn &&
      !!githubUserRunEnv(input.user).GH_TOKEN,
    readOnly: !input.isCode,
  });
}

async function runPrimaryAppGithubEnv(input: {
  isCode: boolean;
  ownerTurn: boolean;
  user?: string | null;
  githubKindRun: boolean;
  launcherEnv?: Record<string, string>;
  cwd: string;
  attachedRepos?: string[];
  hostLogin?: boolean;
}): Promise<Record<string, string>> {
  if (!input.isCode)
    return input.hostLogin
      ? {}
      : githubReadRunEnv(input.cwd, input.attachedRepos);
  const person = input.ownerTurn ? githubUserRunEnv(input.user) : {};
  if (person.GH_TOKEN) return person;
  if (input.githubKindRun && input.launcherEnv?.GH_TOKEN)
    return input.launcherEnv;
  if (input.hostLogin) return {};
  return githubCodeRunEnv(input.cwd, input.attachedRepos);
}

/** Whether a run's `gh` and git use the host's own GitHub login instead of
 * an injected credential. Only when no GitHub App is configured: without one
 * there is no App token to inject, so the run-scoped empty credential would
 * leave gh "not logged in" even for the operator's own sessions. Remote,
 * unattended, and automation runs never qualify; they stay fail-closed. */
export async function usesHostGithubLogin(input: {
  remote: boolean;
  unattended: boolean;
  isolatedHome: boolean;
}): Promise<boolean> {
  if (input.remote || input.unattended || input.isolatedHome) return false;
  if (process.env[GITHUB_RUN_AUTH_FILE_ENV]) return false;
  const { githubAppConfigured } = await import("./github-app");
  return !githubAppConfigured();
}

/** Person-started code turns follow the repository's publication workflow:
 * they may push the base branch and merge PRs in either checkout mode, and
 * GitHub rulesets bound what lands. Without personal GitHub authority they
 * still cannot approve PRs. Ask, unattended, and machine-authored runs retain
 * the full guard. */
export function runGithubMergeGuard(input: {
  isCode: boolean;
  ownerTurn: boolean;
  ownerLogin: string | null;
  baseBranch: string;
}): MergeGuard | undefined {
  if (input.isCode && input.ownerTurn)
    return input.ownerLogin ? undefined : { allowMerge: true };
  return { baseBranch: input.baseBranch };
}

/** Child-env name carrying the `Co-authored-by` trailer an agent run must put
 * on every commit. The value is `Name <email>`, the person behind the run. */
export const GIT_COAUTHOR_ENV = "OPENSESSION_GIT_COAUTHOR";

/** Git identity for an agent run: the App's bot user as author and
 * committer, with the person behind the run as `Co-authored-by`. No run
 * carries a person's git identity, so nothing an agent commits can be taken
 * for something the person typed (docs/github-authority.md, "Attribution").
 * Without a configured App, git's own config decides the author. */
export async function agentGitIdentityEnv(
  author?: GitIdentity | null,
): Promise<Record<string, string>> {
  const bot = await import("./github-app")
    .then((m) => m.githubBotGitIdentity())
    .catch(() => null);
  const coauthor =
    author?.name && author.email ? `${author.name} <${author.email}>` : "";
  return {
    ...(bot ? gitIdentityEnv(bot) : {}),
    ...(coauthor ? { [GIT_COAUTHOR_ENV]: coauthor } : {}),
  };
}

/** State root: server-owned agentDir, per-unified-session pi session dirs,
 *  and the smoke-turn scratch cwd. Never ~/.pi. */
export const PI_STATE_DIR = stateDir("pi");

/** How many content blocks of an assistant message a reader could actually
 *  see: non-empty text or thinking blocks and tool calls. Truly empty content
 *  counts zero — that is the empty-completion shape the pump loop retries. */
export function assistantRenderableBlockCount(content: unknown): number {
  if (!Array.isArray(content)) return 0;
  let n = 0;
  for (const b of content) {
    if (!b || typeof b !== "object") continue;
    const block = b as {
      type?: string;
      text?: unknown;
      thinking?: unknown;
      id?: unknown;
    };
    if (
      block.type === "text" &&
      typeof block.text === "string" &&
      block.text.trim()
    )
      n++;
    else if (
      block.type === "thinking" &&
      typeof block.thinking === "string" &&
      block.thinking.trim()
    )
      n++;
    else if (block.type === "toolCall" && block.id) n++;
  }
  return n;
}

/** Preserve every model-authored prose block in provider order. Pi exposes
 * reasoning as `thinking` blocks and ordinary output as `text`; both become
 * visible assistant transcript entries, while tool calls keep their own rows. */
export function piAssistantTranscriptEntries(
  content: unknown,
  timestamp: string,
  model: string,
  messageId: string = crypto.randomUUID(),
): TranscriptEntry[] {
  if (!Array.isArray(content)) return [];
  const entries: TranscriptEntry[] = [];
  let proseIndex = 0;
  for (const raw of content) {
    if (!raw || typeof raw !== "object") continue;
    const block = raw as {
      type?: string;
      text?: unknown;
      thinking?: unknown;
      id?: unknown;
      name?: unknown;
      arguments?: unknown;
    };
    const reasoning =
      block.type === "thinking" && typeof block.thinking === "string"
        ? block.thinking
        : "";
    const isReasoning = reasoning.length > 0;
    const prose =
      block.type === "text" && typeof block.text === "string"
        ? block.text
        : reasoning;
    if (prose.trim()) {
      entries.push({
        id: proseIndex === 0 ? messageId : `${messageId}-b${proseIndex}`,
        type: "assistant",
        timestamp,
        model,
        ...(isReasoning ? { isReasoning: true } : {}),
        ...assistantProseFields(prose),
      });
      proseIndex++;
    } else if (block.type === "toolCall" && block.id) {
      entries.push({
        id: String(block.id),
        type: "tool_use",
        content: "",
        timestamp,
        toolName: String(block.name || "tool"),
        toolInput: block.arguments ?? {},
        toolUseId: String(block.id),
      });
    }
  }
  return entries;
}

/** Split `pi/<provider>/<model>` (model may itself contain slashes). */
export function parsePiModel(
  model: string,
): { providerID: string; modelID: string } | null {
  if (!model.startsWith(PI_MODEL_PREFIX)) return null;
  const rest = model.slice(PI_MODEL_PREFIX.length);
  const sep = rest.indexOf("/");
  if (sep <= 0 || sep === rest.length - 1) return null;
  return { providerID: rest.slice(0, sep), modelID: rest.slice(sep + 1) };
}

/** Resolve a Pi model id (or a legacy id) to the provider/model pair that
 * executes the turn. */
export function resolvePiRoutedModel(model: string): PiResolvedModel | null {
  const concrete = toPiModel(model);
  return concrete ? parsePiModel(concrete) : null;
}

/** Explain why a model id could not be resolved to a Pi model. */
export function piModelResolutionError(model: string): string {
  return `Not a pi model id: "${model}" (expected pi/<provider>/<model>)`;
}

export interface PiResolvedModel {
  providerID: string;
  modelID: string;
}

/**
 * Registration plan for a third-party (non-anthropic/openai) provider — the
 * pure half of the runner's provider branch, exported for tests.
 *
 * Model metadata comes from Pi's built-in provider catalog when Pi knows the
 * provider (Cerebras, Moonshot, xAI, and others). piProviderCatalog supplies a
 * provider Pi does not know (Wafer) and models newer than its bundled snapshot
 * (GLM-5.3 on OpenRouter). The operator's config adds a third layer: a
 * declared `api` makes a slug unknown to both catalogs runnable as a plain
 * OpenAI-compatible provider at its `baseURL`, and its catalog rows (inline,
 * file, or discovered) override the other layers per model id. A provider in
 * no catalog fails clearly rather than guessing a protocol. A model id in none
 * of them gets a conservative fallback entry: zero cost because unknown
 * pricing must under-report, plus safe window and output floors. It inherits
 * the provider's API and base URL, so catalog lag never blocks a run.
 */
export function buildPiThirdPartyProviderPlan(input: {
  providerID: string;
  modelID: string;
  apiKey: string;
  baseURL?: string;
  /** The provider's stored config beyond the key and base URL. */
  configured?: ModelProviderConfig;
  /** Model ids pi's built-in catalog holds for this provider (may be empty). */
  builtinModelIds: readonly string[];
}): { config: PiProviderConfigInput } | { error: string } {
  const ours = piProviderCatalog(input.providerID);
  const custom = configuredProviderCatalog(input.providerID, input.configured);
  const builtin = new Set(input.builtinModelIds);
  const declared = !!input.configured?.api;
  if (!ours && !builtin.size && !declared) {
    return {
      error:
        `Provider "${input.providerID}" is in neither Pi's built-in catalog nor ours, ` +
        "so the Pi engine cannot guess its protocol. Set its api to openai-completions " +
        "with a base URL, or configure a supported provider for this model.",
    };
  }
  if (declared && !input.baseURL) {
    return {
      error: `Provider "${input.providerID}" declares an api but no base URL. Set its base URL first.`,
    };
  }
  const configuredRow = custom?.models.find((m) => m.id === input.modelID);
  const builtinKnown = builtin.has(input.modelID) && !configuredRow;
  const catalogKnown =
    !!configuredRow || !!ours?.models.some((m) => m.id === input.modelID);
  // Registering `models` REPLACES the provider's model list in Pi's extension
  // layer. Preserve Pi's full built-in list when it already knows the selected
  // model and the operator pinned nothing for it. Otherwise the table carries
  // our rows, the configured rows on top (same id wins), and a conservative
  // fallback row when the selected model is in none of them.
  const table = new Map<string, PiProviderCatalog["models"][number]>();
  for (const m of ours?.models ?? []) table.set(m.id, m);
  for (const m of custom?.models ?? []) table.set(m.id, m);
  const models = builtinKnown
    ? []
    : [
        ...table.values(),
        ...(catalogKnown
          ? []
          : [
              input.providerID === VERTEX_PROVIDER_ID
                ? vertexFallbackModel(input.modelID, input.configured?.location)
                : {
                    id: input.modelID,
                    name: input.modelID,
                    reasoning: true,
                    input: ["text"] as Array<"text" | "image">,
                    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
                    contextWindow: FALLBACK_CONTEXT_WINDOW,
                    maxTokens: FALLBACK_MAX_TOKENS,
                  },
            ]),
      ];
  const api = custom?.api ?? ours?.api;
  const name = input.configured?.name || ours?.name;
  return {
    config: {
      apiKey: input.apiKey,
      ...(api && (declared || ours) ? { api } : {}),
      ...(name && (declared || ours) ? { name } : {}),
      ...(input.baseURL
        ? { baseUrl: input.baseURL }
        : ours
          ? { baseUrl: ours.baseUrl }
          : {}),
      ...(models.length ? { models } : {}),
    },
  };
}

// ── SDK loading ──────────────────────────────────────────────────────────────

/**
 * Idempotent Pi SDK warm-up for the eventual boot call site. Boot wiring is
 * intentionally deferred until this extraction is reviewed; turns still load
 * the SDK on demand through createPiRuntimeBinding.
 */
export function prewarmPiSdk() {
  return prewarmPiSdkBinding();
}

// ── Live-run registry ────────────────────────────────────────────────────────

interface PiRunHandle {
  abort: AbortController;
  /** Distinct-run identity: every alias key maps to the same handle object. */

  steer?: (text: string, images?: ImageInput[], steerId?: string) => void;
  retractSteer?: (steerId: string) => boolean;
  acceptedSteerIds?: Set<string>;
}

// Alias keys (runKey, unified session id, pi session id) → shared handle,
// parked on globalThis so hot reloads keep cancel/steer/isBusy working for
// in-flight turns — same pattern as the previous runner runner's activeRuns.
const activeRuns: Map<string, PiRunHandle> = (g.__piActiveRuns ??= new Map());
registerMemoryProbe("pi-runner.activeRuns", () => ({
  keys: activeRuns.size,
  runs: new Set(activeRuns.values()).size,
}));

registerActiveRunProbe((runKey) => activeRuns.has(runKey));

export function isPiSessionBusy(id: string): boolean {
  return activeRuns.has(id);
}

export function activePiRunCount(): number {
  return new Set(activeRuns.values()).size;
}

/** Activate exactly the tools backed by custom definitions. Pi falls back to
 * its unrestricted built-ins for enabled names without a custom override, so
 * the enabled-name list must never be maintained separately. */
export function piToolNames(
  customTools: readonly Pick<ToolDefinition<any, any, any>, "name">[],
): string[] {
  return customTools.map((tool) => tool.name);
}

export const PI_STEER_TOOL_SKIP =
  "Skipped because new steering instructions arrived. Read them before choosing the next tool.";

/**
 * Pi polls its steer queue after an assistant message's whole tool batch. That
 * is too late for Open Session's step-boundary contract: a model can emit a
 * long batch, leaving a steer parked behind several not-yet-started tools.
 *
 * Force each batch to execute sequentially and turn every not-yet-started call
 * into a cheap result once a steer is waiting. Pi can then satisfy the model
 * protocol's one-result-per-call requirement and inject the steer without
 * starting stale work.
 */
export function piSteeringBoundaryTools(
  tools: readonly ToolDefinition<any, any, any>[],
  steeringPending: () => boolean,
): ToolDefinition<any, any, any>[] {
  return tools.map((tool) => ({
    ...tool,
    executionMode: "sequential",
    async execute(toolCallId, params, signal, onUpdate, ctx) {
      if (steeringPending()) {
        // A codemode script's call (pi ids those `<parent>/<n>`) rejects
        // instead, so the script stops rather than reading the notice as data.
        if (isPiNestedToolCall(toolCallId)) throw new Error(PI_STEER_TOOL_SKIP);
        return {
          content: [{ type: "text", text: PI_STEER_TOOL_SKIP }],
          details: {},
        };
      }
      return tool.execute(toolCallId, params, signal, onUpdate, ctx);
    },
  }));
}

/** The part of pi's Agent a steer interrupt reads and drives. */
export type PiSteerInterruptTarget = {
  readonly state: {
    readonly streamingMessage?: { role: string; content?: unknown };
    readonly pendingToolCalls: ReadonlySet<string>;
  };
  hasQueuedMessages(): boolean;
  abort(): void;
};

/** Whether an assistant message has started anything a person would lose:
 *  reply text or a tool call. Thinking alone does not count. */
export function piResponseHasOutput(content: unknown): boolean {
  if (!Array.isArray(content)) return false;
  return content.some((raw) => {
    const block = raw as { type?: string; text?: unknown } | null;
    if (!block || typeof block !== "object") return false;
    if (block.type === "toolCall") return true;
    return (
      block.type === "text" &&
      typeof block.text === "string" &&
      block.text.trim().length > 0
    );
  });
}

/**
 * Pi polls its steer queue only between model responses, so a steer sent
 * while the model is still thinking waits for that whole response. With high
 * effort that is often most of a minute, and the person's message sits
 * unread.
 *
 * While the response is still only thinking, cut it short: abort just the
 * agent's current model request, never the session. AgentSession's post-run
 * loop sees the queued steer and continues at once, so the model starts over
 * with the steer in view. Once the response has written reply text or a tool
 * call, it is left to finish, and the steer lands at the next step as before.
 * Running tools are never touched. Returns whether it aborted.
 */
export function interruptPiThinkingForSteer(
  agent: PiSteerInterruptTarget,
): boolean {
  const streaming = agent.state.streamingMessage;
  if (streaming?.role !== "assistant") return false;
  if (piResponseHasOutput(streaming.content)) return false;
  if (agent.state.pendingToolCalls.size > 0) return false;
  if (!agent.hasQueuedMessages()) return false;
  agent.abort();
  return true;
}

/** Pi assigns `<parent id>/<n>` to calls a tool makes through
 *  `ctx.executeTool()`, which is how codemode scripts call tools. */
export function isPiNestedToolCall(toolCallId: string): boolean {
  return toolCallId.includes("/");
}

export const PI_CODEMODE_TOOL = "codemode";

/**
 * Pi's codemode tool: the model writes one JavaScript script that calls the
 * run's other tools, in parallel if it likes, and only the script's output
 * reaches the context. Scripts run in a QuickJS sandbox with no file system
 * or network, and can call only the run's active tools, so every call still
 * goes through our guarded definitions and their audit. Pi registers it
 * through an extension; intercept that registration to give it the same
 * steering boundary as every other tool. `models: false` keeps pi's model
 * catalog and classifier calls out of scripts.
 */
export function piCodemodeExtension(
  sdk: Pick<PiSdk, "createCodemodeExtension">,
  steeringPending: () => boolean,
): ExtensionFactory {
  const register = sdk.createCodemodeExtension({ mode: "on", models: false });
  return (pi) =>
    register(
      new Proxy(pi, {
        get(target, key) {
          if (key === "registerTool") {
            return (tool: ToolDefinition<any, any, any>) =>
              target.registerTool(
                piSteeringBoundaryTools(
                  piSecretRedactionTools([tool]),
                  steeringPending,
                )[0]!,
              );
          }
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }),
    );
}

export function cancelPiRun(id: string): boolean {
  const handle = activeRuns.get(id);
  if (!handle) return false;
  handle.abort.abort();
  return true;
}

/** Native mid-turn steer: session.steer() queues the text for delivery at the
 *  next completed tool or assistant-message boundary, before the next LLM
 *  call. True = a live run accepted it; false = nothing steerable (caller
 *  queues for the next turn instead). */
export function acceptSteerOnce(
  accepted: Set<string>,
  steerId: string,
  accept: () => void,
): boolean {
  if (accepted.has(steerId)) return true;
  accept();
  accepted.add(steerId);
  return true;
}

export function steerPiRun(
  id: string,
  text: string,
  images?: ImageInput[],
  steerId?: string,
): boolean {
  const handle = activeRuns.get(id);
  if (!handle?.steer) return false;
  if (!steerId) {
    handle.steer(text, images);
    return true;
  }
  return acceptSteerOnce((handle.acceptedSteerIds ??= new Set()), steerId, () =>
    handle.steer!(text, images, steerId),
  );
}

export function retractPiSteer(id: string, steerId: string): boolean {
  const handle = activeRuns.get(id);
  const retracted = handle?.retractSteer?.(steerId) === true;
  if (retracted) handle?.acceptedSteerIds?.delete(steerId);
  return retracted;
}

/** Remove one exact pending steer, then let the caller rebuild the engine queue.
 * The synchronous mutation is the race boundary: delivery either removed the
 * item first, or retraction does, never both. */
export function retractPendingSteer<T extends { steerId?: string }>(
  pending: T[],
  steerId: string,
  replay: (remaining: readonly T[]) => void,
): boolean {
  const index = pending.findIndex((item) => item.steerId === steerId);
  if (index < 0) return false;
  const remaining = pending.filter((_, candidate) => candidate !== index);
  pending.splice(0, pending.length, ...remaining);
  replay(remaining);

  return true;
}

// ── Gate ─────────────────────────────────────────────────────────────────────

// Armed only inside runPiSmokeTurn (a counter, so overlapping smoke calls
// can't disarm each other). The "pi-smoke" kind passes the gate only while
// armed — request/automation data can name the kind but never arm the bypass.
let smokeGateBypass = 0;

/** Non-null = the reason this run may not use the pi engine. Same deny-by-
 *  default semantics as previous runnerGateReason: interactive + unattended journal
 *  kinds only, kind-less runs refused. */
export function piGateReason(opts: {
  journal?: { kind?: string };
}): string | null {
  const base = baseJournalKind(opts.journal?.kind);
  if (base === "pi-smoke" && smokeGateBypass > 0) return null;
  if (INTERACTIVE_KINDS.has(base) || isUnattendedKind(base)) return null;
  return base
    ? `The Pi engine is not available to "${base}" runs. Interactive sessions and automations only.`
    : "The Pi engine requires an explicit run kind (journal.kind). Deny by " +
        "default; interactive sessions and automations only.";
}

// ── Small helpers ────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function sanitizeId(id: string): string {
  return id.replace(/[^A-Za-z0-9._-]/g, "_");
}

/** Pi ImageContent from our wire shape. */
function piImages(
  images?: ImageInput[],
): Array<{ type: "image"; data: string; mimeType: string }> | undefined {
  if (!images?.length) return undefined;
  return images.map((im) => ({
    type: "image" as const,
    data: im.data,
    mimeType: im.mediaType,
  }));
}

/** Flatten pi tool-result content to text + renderable image srcs. */
function contentToTextAndImages(content: unknown): {
  text: string;
  images: string[];
} {
  const texts: string[] = [];
  const images: string[] = [];
  if (Array.isArray(content)) {
    for (const b of content as Array<Record<string, unknown>>) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "text" && typeof b.text === "string") texts.push(b.text);
      else if (b.type === "image" && typeof b.data === "string") {
        images.push(
          `data:${String(b.mimeType || "image/png")};base64,${b.data}`,
        );
      }
    }
  } else if (typeof content === "string") {
    texts.push(content);
  }
  return { text: texts.join("\n"), images };
}

/** Raw codex error codes that can surface in a pi/openai error before pi's
 *  friendly "You have hit your ChatGPT usage limit…" message is built — cheap
 *  insurance on top of isCodexUsageLimitError's message matching. Quota
 *  shapes are provider-spelled (insufficient_quota / "exceeded your current
 *  quota"), never a bare `quota` alternation: this classifier also sees
 *  non-provider throws in the catch, and infrastructure errors like
 *  "EDQUOT: disk quota exceeded" must not read as account exhaustion. The
 *  placeholder-refresh failure ("OAuth refresh failed for openai-codex")
 *  is included: pi refreshes only inside the final 5 minutes of the access
 *  token, so that failure means "this account can't serve until the codex
 *  CLI refreshes it" — dry-pool semantics. */
const CODEX_USAGE_LIMIT_CODE_SHAPES =
  /usage_limit_reached|usage_not_included|rate_limit_exceeded|insufficient_quota|usage_quota|exceeded your current quota|GoUsageLimitError|FreeUsageLimitError|OAuth refresh failed for openai-codex/i;

/** SuperGrok shapes: the cli-chat-proxy's quota and rate-limit answers, plus
 *  a rejected or unrefreshable token ("this account can't serve until someone
 *  signs in again" is dry-pool semantics for the walk). Never a bare `quota`:
 *  infrastructure errors like EDQUOT must not read as exhaustion. */
const XAI_USAGE_LIMIT_SHAPES =
  /\b429\b|too many requests|rate[ _-]?limit|usage[ _-]?limit|insufficient_quota|exceeded your (?:current )?quota|credits? (?:exhausted|depleted|limit)|out of credits|\b401\b|authentication rejected|invalid_grant|token refresh failed|no usable SuperGrok|no SuperGrok accounts|not currently usable/i;

/** One pool account as the runner's walk sees it, whichever pool it came from. */
interface PoolAccountRef {
  id: string;
  name: string;
  masked: string;
  pool: "openai" | typeof XAI_OAUTH_PROVIDER;
  /** How the pool reads in logs: "codex" or "SuperGrok". */
  label: string;
}

function codexPoolRef(account: CodexAccount): PoolAccountRef {
  return {
    id: account.id,
    name: account.name,
    masked: maskOpenaiAccount(account),
    pool: "openai",
    label: "codex",
  };
}

function xaiPoolRef(account: XaiAccount): PoolAccountRef {
  return {
    id: account.id,
    name: account.name,
    masked: maskXaiAccount(account),
    pool: XAI_OAUTH_PROVIDER,
    label: "SuperGrok",
  };
}

/** Provider-aware usage-limit classification for terminal errors — "this
 *  model's pool can't serve right now", which is exactly what
 *  usageLimitExhausted tells agent-runner's fallback walk. Anthropic runs see
 *  the loopback bridge's shapes: 429 (per-account hourly cap) and 529 (no
 *  usable designated account) plus the standard Claude limit messages. OpenAI
 *  runs match the codex classifier shared with the previous runner engine
 *  (isCodexUsageLimitError) plus the raw code shapes above — never the
 *  bridge-only shapes (529/overload is transient there, not exhaustion).
 *  Exported for the classifier tests. */
export function isPiUsageLimitShape(
  message: string,
  providerID: string,
): boolean {
  if (providerID === "openai") {
    return (
      isCodexUsageLimitError(message) ||
      CODEX_USAGE_LIMIT_CODE_SHAPES.test(message)
    );
  }
  if (providerID === XAI_OAUTH_PROVIDER) {
    return XAI_USAGE_LIMIT_SHAPES.test(message);
  }
  if (
    isClaudeUsageLimitError(message, true) ||
    isClaudeSubscriptionError(message)
  )
    return true;
  const s = message.toLowerCase();
  return (
    s.includes("overloaded_error") ||
    /\b529\b/.test(s) ||
    /\b429\b/.test(s) ||
    s.includes("no designated bridge account") ||
    // Pool-mode pickBridgeAccount: exhausted pool (not the empty-pool config
    // error, which deliberately says "no Claude accounts configured").
    s.includes("no usable claude account")
  );
}

/** Terminal error text for a pi run, with an actionable hint appended when
 *  the SuperGrok proxy rejected our pinned Grok client version. Exported for
 *  tests. */
export function piErrorContent(message: string, providerID: string): string {
  const hint =
    providerID === XAI_OAUTH_PROVIDER ? xaiOutdatedClientHint(message) : null;
  return hint ? `pi: ${message}\n\n${hint}` : `pi: ${message}`;
}

/** First jsonl line of a pi session file (the v3 header), bounded read. */
async function readSessionHeader(
  path: string,
): Promise<{ type?: string; id?: string } | null> {
  const buf = await readFilePrefix(path, 4096);
  if (!buf) return null;
  try {
    const firstLine = buf.toString("utf-8").split("\n")[0];
    if (!firstLine) return null;
    return JSON.parse(firstLine);
  } catch {
    return null;
  }
}

/** Up to `bytes` from the start of a file, or null when it cannot be read. */
async function readFilePrefix(
  path: string,
  bytes: number,
): Promise<Buffer | null> {
  let handle: Awaited<ReturnType<typeof fsOpen>> | undefined;
  try {
    handle = await fsOpen(path, "r");
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => {});
  }
}

/** Find the session jsonl whose header id matches — resume-by-piSessionId. */
async function findPiSessionFile(
  sessionDir: string,
  piSessionId: string,
): Promise<string | null> {
  try {
    const names = (await fsReaddir(sessionDir))
      .filter((n) => n.endsWith(".jsonl"))
      .sort()
      .reverse();
    for (const name of names) {
      const path = join(sessionDir, name);
      const header = await readSessionHeader(path);
      if (header?.type === "session" && header.id === piSessionId) return path;
    }
  } catch {}
  return null;
}

// ── Transcript integration (the claude-direct recipe) ────────────────────────

/** One transcript append, routed. In the server process this writes the
 *  store directly (appendTranscriptEntries). Inside a run host a forwarder
 *  is registered (transcript-forward.ts): the batch is relayed to the server
 *  over the run-host protocol instead, keeping transcripts.db single-writer
 *  and giving sandboxed/detached pi runs host-side persistence. */
function piAppend(
  engineSessionId: string,
  lines: Record<string, unknown>[],
): void {
  const forward = transcriptForwarder();
  if (forward) {
    forward(engineSessionId, lines);
    return;
  }
  void appendTranscriptEntries(engineSessionId, lines).catch((error) => {
    console.error(
      `[pi] Transcript append failed for ${engineSessionId}:`,
      error,
    );
  });
}

/** Store one batch of normalized entries under the pi session id. Requires
 *  recordEngineSessionOwner to have mapped pi→unified first (see runPi); system
 *  entries ride runner-notice lines. Best-effort — a transcript write must
 *  never take the run down. */
function persistEntries(
  engineSessionId: string | undefined,
  entries: TranscriptEntry[],
): void {
  if (!entries.length || !engineSessionId) return;
  try {
    const lines = entries
      .map((e) =>
        e.type === "system"
          ? transcriptLineRunnerNotice(e.content, {
              tone: e.noticeTone,
              id: e.id,
              timestamp: e.timestamp,
            })
          : transcriptLineForEntry(e),
      )
      .filter((l): l is Record<string, unknown> => !!l);
    piAppend(engineSessionId, lines);
  } catch (e) {
    console.warn("[pi-runner] transcript persist failed:", e);
  }
}

// ── Guarded local tools (the containment invariant) ──────────────────────────
//
// Pi's built-in fs tools run in-process with no path containment and their
// rg/fd children inherit process.env (the server env). We never activate the
// built-ins; the model gets same-name customTools overrides instead: pi's own
// tool factories (createReadToolDefinition & co) wrapped with the guarded
// operations below — identical schema/description/truncation behavior, ours
// only where the filesystem or a subprocess is touched.

/** Directory roots no tool may touch even when a symlink or bind mount would
 *  bring them under the workspace realpath check. /proc/self/environ is the
 *  server-env exfiltration vector that motivated the guard. */
const BLOCKED_PATH_ROOTS = ["/proc", "/sys", "/dev"];

/**
 * Realpath-based workspace containment: resolve `rawPath`, symlink-resolve it
 * through its nearest EXISTING ancestor (so not-yet-created write targets are
 * checked too — a symlinked parent can't smuggle them out), and require the
 * result to sit under `realRoot` or one of `extraRealRoots` (the session's
 * own scratch dir, its TMPDIR). Throws with a model-facing message on
 * escape. Returns the fully-resolved path it validated.
 */
export async function assertContainedPiPath(
  rawPath: string,
  realRoot: string,
  extraRealRoots: readonly string[] = [],
): Promise<string> {
  const resolved = resolve(rawPath);
  let probe = resolved;
  const pendingSuffix: string[] = [];
  let real: string;
  for (;;) {
    try {
      real = await fsRealpath(probe);
      break;
    } catch {
      const parent = dirname(probe);
      if (parent === probe) {
        real = probe;
        break;
      }
      pendingSuffix.unshift(basename(probe));
      probe = parent;
    }
  }
  const full = pendingSuffix.length ? join(real, ...pendingSuffix) : real;
  for (const blocked of BLOCKED_PATH_ROOTS) {
    if (full === blocked || full.startsWith(blocked + sep)) {
      throw new Error(`Path is not accessible to this session: ${rawPath}`);
    }
  }
  const under = (root: string) => full === root || full.startsWith(root + sep);
  if (!under(realRoot) && !extraRealRoots.some(under)) {
    throw new Error(
      `Path is outside the session workspace (${rawPath}). ` +
        "Local file tools are contained to the session's working directory" +
        (extraRealRoots.length
          ? ` and its temp dir ($TMPDIR, ${extraRealRoots[0]}). ` +
            "Put temporary files there instead of /tmp."
          : "."),
    );
  }
  return full;
}

/** Magic-byte image sniff for the guarded read tool (pi's default detector is
 *  not importable standalone; same formats: png/jpeg/gif/webp/bmp). */
async function sniffImageMime(path: string): Promise<string | undefined> {
  const buf = await readFilePrefix(path, 16);
  if (!buf) return undefined;
  const n = buf.length;
  if (n < 4) return undefined;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
    return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return "image/jpeg";
  if (buf.toString("ascii", 0, 4) === "GIF8") return "image/gif";
  if (
    n >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  if (buf[0] === 0x42 && buf[1] === 0x4d) return "image/bmp";
  return undefined;
}

/**
 * The guarded operations pi's read/ls/find/edit/write factories accept —
 * every path realpath-contained to `cwd` before any fs call. `find.glob`
 * replaces the factory's default fd SUBPROCESS entirely (pi only uses fd when
 * no custom glob is provided), walking with Bun.Glob in-process instead:
 * no child, no env, `followSymlinks: false` so a symlinked dir can't be
 * traversed out of. Exported for the containment unit tests.
 */
export function makeGuardedToolOps(cwd: string, scratchDir?: string) {
  const realOrResolved = (p: string) => fsRealpath(p).catch(() => resolve(p));
  // The session's own scratch dir is its TMPDIR (bashEnv), and attachments
  // are staged there, so the file tools must reach it too. Never a shared
  // root: /tmp itself stays out, it holds every other session's files.
  // Resolved once, on first use.
  let roots: Promise<{ realRoot: string; extraRoots: string[] }> | undefined;
  const guard = async (p: string) => {
    roots ??= (async () => ({
      realRoot: await realOrResolved(cwd),
      extraRoots: scratchDir ? [await realOrResolved(scratchDir)] : [],
    }))();
    const { realRoot, extraRoots } = await roots;
    return assertContainedPiPath(p, realRoot, extraRoots);
  };
  const exists = async (p: string) => {
    await guard(p);
    try {
      await fsAccess(p, fsConstants.F_OK);
      return true;
    } catch {
      return false;
    }
  };
  return {
    guard,
    read: {
      readFile: async (p: string) => {
        await guard(p);
        return fsReadFile(p);
      },
      access: async (p: string) => {
        await guard(p);
        await fsAccess(p, fsConstants.R_OK);
      },
      detectImageMimeType: async (p: string) => {
        await guard(p);
        return sniffImageMime(p);
      },
    },
    ls: {
      exists,
      stat: async (p: string) => {
        await guard(p);
        return fsStat(p);
      },
      readdir: async (p: string) => {
        await guard(p);
        return fsReaddir(p);
      },
    },
    find: {
      exists,
      glob: async (
        pattern: string,
        searchPath: string,
        options: { ignore: string[]; limit: number },
      ): Promise<string[]> => {
        await guard(searchPath);
        // fd (pi's default) matches bare patterns against basenames while
        // globbing relative paths — mirror that with a `**/` prefix.
        const effective = pattern.includes("/") ? pattern : `**/${pattern}`;
        const limit = Math.max(1, options.limit || 1000);
        const ignore = (options.ignore || []).map((ig) => new Bun.Glob(ig));
        const out: string[] = [];
        const scanner = new Bun.Glob(effective);
        for await (const rel of scanner.scan({
          cwd: searchPath,
          dot: true,
          onlyFiles: false,
          followSymlinks: false,
        })) {
          if (ignore.some((ig) => ig.match(rel))) continue;
          out.push(join(searchPath, rel));
          if (out.length >= limit) break;
        }
        return out.sort();
      },
    },
    edit: {
      readFile: async (p: string) => {
        await guard(p);
        return fsReadFile(p);
      },
      writeFile: async (p: string, content: string) => {
        await guard(p);
        await fsWriteFile(p, content, "utf-8");
      },
      access: async (p: string) => {
        await guard(p);
        await fsAccess(p, fsConstants.R_OK | fsConstants.W_OK);
      },
    },
    write: {
      writeFile: async (p: string, content: string) => {
        await guard(p);
        await fsWriteFile(p, content, "utf-8");
      },
      mkdir: async (dir: string) => {
        await guard(dir);
        await fsMkdir(dir, { recursive: true });
      },
    },
    deleteFile: async (p: string) => {
      await guard(p);
      await fsUnlink(p);
    },
  };
}

/** The skills this server ships, which a Sandbox run may read from here
 *  (they exist nowhere else; remote-workspace.ts). */
async function shippedSkillRoots(): Promise<string[]> {
  const roots = [resolve(SHIPPED_SKILLS_DIR)];
  try {
    roots.push(await fsRealpath(SHIPPED_SKILLS_DIR));
  } catch {}
  return [...new Set(roots)];
}

const GREP_DEFAULT_LIMIT = 100;
const GREP_OUTPUT_CAP = 50 * 1024;

/**
 * Guarded grep execute: pi's grep factory hard-codes an rg spawn that
 * inherits process.env and takes an uncontained search path, so unlike the
 * other fs tools its execute is replaced wholesale (the tool keeps pi's
 * name/schema/description via the factory's definition). rg runs with the
 * run's minimal env, cwd-contained, match-capped, byte-capped. Exported for
 * the containment unit tests.
 */
export function makeGuardedGrepExecute(
  cwd: string,
  env: Record<string, string>,
  guard: (p: string) => string | Promise<string>,
) {
  return async function execute(
    _toolCallId: string,
    params: {
      pattern?: unknown;
      path?: unknown;
      glob?: unknown;
      ignoreCase?: unknown;
      literal?: unknown;
      context?: unknown;
      limit?: unknown;
    },
    signal?: AbortSignal,
  ): Promise<{
    content: Array<{ type: "text"; text: string }>;
    details: undefined;
  }> {
    const pattern = String(params?.pattern ?? "");
    if (!pattern) throw new Error("grep: pattern is required");
    if (signal?.aborted) throw new Error("Operation aborted");
    const rawPath =
      typeof params?.path === "string" && params.path ? params.path : ".";
    const searchPath = resolve(cwd, rawPath);
    await guard(searchPath);
    const rgPath = await cachedWhich("rg");
    if (!rgPath) throw new Error("ripgrep (rg) is not available on this host");
    const st = await fsStat(searchPath).catch(() => null);
    if (!st) throw new Error(`Path not found: ${searchPath}`);
    const isDir = st.isDirectory();

    const args = [
      "--line-number",
      "--color=never",
      "--hidden",
      "--with-filename",
    ];
    if (params?.ignoreCase) args.push("--ignore-case");
    if (params?.literal) args.push("--fixed-strings");
    if (typeof params?.glob === "string" && params.glob)
      args.push("--glob", params.glob);
    const ctxN = Number(params?.context);
    if (Number.isFinite(ctxN) && ctxN > 0)
      args.push("--context", String(Math.floor(ctxN)));
    const limit = Math.max(1, Number(params?.limit) || GREP_DEFAULT_LIMIT);
    // Directory searches run from the search root with "." so rg prints
    // workspace-relative paths (pi's output shape); file targets run from the
    // file's dir with its basename for the same reason.
    args.push("--", pattern, isDir ? "." : basename(searchPath));

    const proc = Bun.spawn([rgPath, ...args], {
      cwd: isDir ? searchPath : dirname(searchPath),
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const onAbort = () => {
      try {
        proc.kill();
      } catch {}
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    let out = "";
    let stderr = "";
    let matches = 0;
    let matchLimitReached = false;
    try {
      const dec = new TextDecoder();
      // stderr drains concurrently: a stderr flood (permission errors on a
      // big tree) must not fill its pipe and block rg while stdout is open.
      const errDrain = (async () => {
        const errReader = proc.stderr.getReader();
        try {
          while (true) {
            const { done, value } = await errReader.read();
            if (done) break;
            if (value && stderr.length < 8_192) {
              stderr += dec.decode(value, { stream: true });
            }
          }
        } finally {
          errReader.releaseLock();
        }
      })();
      const reader = proc.stdout.getReader();
      try {
        let buffered = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffered += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffered.indexOf("\n")) !== -1) {
            const line = buffered.slice(0, nl);
            buffered = buffered.slice(nl + 1);
            if (/^(.+?):(\d+):/.test(line)) {
              if (matches >= limit) continue;
              matches++;
              if (matches >= limit) matchLimitReached = true;
            } else if (matches >= limit) {
              continue;
            }
            out += `${line}\n`;
            if (matchLimitReached || out.length > GREP_OUTPUT_CAP * 2) {
              try {
                proc.kill();
              } catch {}
            }
          }
        }
        if (buffered && matches < limit) out += buffered;
      } finally {
        reader.releaseLock();
      }
      await errDrain;
      const code = await proc.exited;
      if (signal?.aborted) throw new Error("Operation aborted");
      if (code !== 0 && code !== 1 && !matchLimitReached && !matches) {
        throw new Error(stderr.trim() || `ripgrep exited with code ${code}`);
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }

    let text = out.trimEnd();
    if (!text)
      return {
        content: [{ type: "text", text: "No matches found" }],
        details: undefined,
      };
    if (text.length > GREP_OUTPUT_CAP) {
      text = `${text.slice(0, GREP_OUTPUT_CAP)}\n\n[Truncated: 50KB limit reached]`;
    }
    if (matchLimitReached) {
      text += `\n\n[${limit} matches limit reached. Use limit=${limit * 2} for more, or refine pattern]`;
    }
    return { content: [{ type: "text", text }], details: undefined };
  };
}

// ── Custom bash tool (the env-hygiene invariant) ─────────────────────────────

const BASH_OUTPUT_CAP = 40_000;
const BASH_DEFAULT_TIMEOUT_S = 120;
const BASH_MAX_TIMEOUT_S = 600;

/** A non-sensitive command shape for audit events. Command text never belongs
 * in the audit log: it commonly contains bearer tokens, customer data, and
 * shell-expanded credentials. The hash still joins a start to its finish and
 * lets an authorized investigator correlate a command with its source. */
export interface PiBashAuditEvent {
  phase: "start" | "finish";
  command_sha256: string;
  command_bytes: number;
  command_kind: string;
  sleep_calls?: number;
  sleep_seconds?: number;
  /** The sleep sits in a while/until loop: a capped poll, not a fixed wait.
   *  Separates the pattern the Waiting prompt asks for from the one it bans. */
  sleep_in_loop?: boolean;
  timeout_s: number;
  /** Started with `background: true`: its finish is the command's own exit,
   *  which can come long after the tool call that started it returned. */
  background?: boolean;
  duration_ms?: number;
  exit_code?: number | null;
  timed_out?: boolean;
  cancelled?: boolean;
  outcome?: "ok" | "failed" | "timed_out" | "cancelled";
}

const AUDITED_COMMAND_KINDS = new Set([
  "bun",
  "cat",
  "cd",
  "curl",
  "echo",
  "find",
  "git",
  "gh",
  "ls",
  "printf",
  "rg",
  "sed",
  "sleep",
]);

const SLEEP_IN_LOOP = /\b(?:while|until)\b[\s\S]*?\bdo\b[\s\S]*?\bsleep\s/;

/** Keep command observability useful without recording arguments or text. */
function summarizeBashAuditCommand(
  command: string,
): Omit<
  PiBashAuditEvent,
  | "phase"
  | "timeout_s"
  | "background"
  | "duration_ms"
  | "exit_code"
  | "timed_out"
  | "cancelled"
  | "outcome"
> {
  const firstWord = command
    .trim()
    .match(/^(?:[A-Za-z_]\w*=[^\s]+\s+)*([A-Za-z][\w.-]*)/)?.[1];
  const commandKind =
    firstWord && AUDITED_COMMAND_KINDS.has(firstWord) ? firstWord : "shell";
  let sleepCalls = 0;
  let sleepSeconds = 0;
  for (const match of command.matchAll(
    /(?:^|[;&|(]\s*|\n\s*|\b(?:do|then|else)\s+)sleep\s+(\d+(?:\.\d+)?)([smhd]?)(?=\s|[;&|)]|$)/g,
  )) {
    sleepCalls++;
    const factor = { s: 1, m: 60, h: 3_600, d: 86_400 }[match[2] || "s"] ?? 1;
    sleepSeconds += Number(match[1]) * factor;
  }
  return {
    command_sha256: createHash("sha256").update(command).digest("hex"),
    command_bytes: new TextEncoder().encode(command).byteLength,
    command_kind: commandKind,
    ...(sleepCalls > 0
      ? {
          sleep_calls: sleepCalls,
          sleep_seconds: sleepSeconds,
          sleep_in_loop: SLEEP_IN_LOOP.test(command),
        }
      : {}),
  };
}

export function piBashHomeEnv(input: {
  runKey: string;
  scratchDir?: string;
  isolated: boolean;
  hostHome?: string;
  /** usesHostGithubLogin: keep the host's gh config, and with it its login. */
  hostGithubLogin?: boolean;
}): Record<string, string> {
  const key = input.runKey.replace(/[^A-Za-z0-9_-]/g, "_");
  if (!input.isolated && input.hostGithubLogin)
    return input.hostHome ? { HOME: input.hostHome } : {};
  if (!input.isolated)
    return {
      ...(input.hostHome ? { HOME: input.hostHome } : {}),
      // Without GH_TOKEN in its env, gh resolves whatever identity the host's
      // ~/.config/gh/hosts.yml holds. A run must never inherit that ambient
      // login: a run-scoped config dir makes a credential-free run fail with
      // a clear "not logged in" instead of silently acting as the host
      // operator — the same fail-closed posture server-owned gh calls have.
      GH_CONFIG_DIR: `${input.scratchDir || "/tmp"}/gh-config-${key}`,
    };
  const home = `${input.scratchDir || "/tmp"}/automation-home-${key}`;
  return {
    HOME: home,
    XDG_CONFIG_HOME: `${home}/.config`,
    AWS_CONFIG_FILE: `${home}/.aws/config`,
    AWS_SHARED_CREDENTIALS_FILE: `${home}/.aws/credentials`,
    GH_CONFIG_DIR: `${home}/.config/gh`,
  };
}

const ownGroups = new Set<number>();
let endsGroups = false;

/** Without setsid there is no systemd either to end what a server leaves
 *  behind, so its shell commands end with it. */
function endWithServer(pid: number, exited: Promise<unknown>): void {
  if (!endsGroups) {
    endsGroups = true;
    process.once("exit", () => {
      for (const group of ownGroups)
        try {
          process.kill(-group, "SIGTERM");
        } catch {}
    });
  }
  ownGroups.add(pid);
  void exited.finally(() => ownGroups.delete(pid));
}

/**
 * Start `bash -c <command>` the way every agent shell command starts: with
 * the given env only, in its own process group, and off the control plane.
 * setsid makes bash a process-group leader, so killTree's kill(-pid) reaches
 * the grandchildren a plain proc.kill() misses (bash may already be gone when
 * a timeout fires). Absent setsid (macOS), the spawn itself starts the group.
 */
async function spawnPiBash(
  command: string,
  input: { cwd: string; env: Record<string, string> },
): Promise<LocalShellProcess & { pid: number }> {
  const setsidPath = await cachedWhich("setsid");
  const directCommand = setsidPath
    ? [setsidPath, "/bin/bash", "-c", command]
    : ["/bin/bash", "-c", command];
  const scoped = await controlPlaneWorkloadCommand(
    directCommand,
    `opensession-agent-cmd-${crypto.randomUUID().slice(0, 13)}`,
    { env: input.env },
  );
  const proc = Bun.spawn(scoped.command, {
    cwd: input.cwd,
    env: scoped.env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    detached: !scoped.unit && !setsidPath,
  });
  if (!scoped.unit && !setsidPath) endWithServer(proc.pid, proc.exited);
  const killTree = () => {
    if (scoped.unit) stopUserScope(scoped.unit);
    const killGroup = (sig: "SIGTERM" | "SIGKILL") => {
      try {
        if (!scoped.unit) process.kill(-proc.pid, sig);
        else proc.kill(sig);
      } catch {}
    };
    killGroup("SIGTERM");
    // Escalate for SIGTERM-ignorers; unref'd so a dead group never holds
    // the process (or a tool's return) open.
    const escalate = setTimeout(() => killGroup("SIGKILL"), 1_500);
    (escalate as unknown as { unref?: () => void }).unref?.();
  };
  return {
    pid: proc.pid,
    stdout: proc.stdout,
    stderr: proc.stderr,
    exited: proc.exited,
    killTree,
  };
}

/** The run's background commands: here, or in its Sandbox workspace. */
export function makePiBackgroundShells(input: {
  cwd: string;
  env: Record<string, string>;
  remote?: RemoteWorkspace;
  onAudit?: (event: PiBashAuditEvent) => void;
}): BackgroundShells {
  const onExit = (exit: {
    command: string;
    exitCode: number | null;
    durationMs: number;
    killed: boolean;
  }) =>
    input.onAudit?.({
      phase: "finish",
      ...summarizeBashAuditCommand(exit.command),
      timeout_s: 0,
      background: true,
      duration_ms: exit.durationMs,
      exit_code: exit.exitCode,
      timed_out: false,
      cancelled: exit.killed,
      outcome: exit.killed
        ? "cancelled"
        : exit.exitCode === 0
          ? "ok"
          : "failed",
    });
  return input.remote
    ? createRemoteBackgroundShells({
        workspace: input.remote,
        env: input.env,
        outputCap: BASH_OUTPUT_CAP,
        onExit,
      })
    : createLocalBackgroundShells({
        spawn: (command) => spawnPiBash(command, input),
        outputCap: BASH_OUTPUT_CAP,
        onExit,
      });
}

/** What the model reads for one look at a background command. A command that
 *  exited non-zero is an error, as it is in the foreground. */
function shellReportResult(report: ShellReport) {
  const text = shellReportText(report);
  if (!report.running && report.exitCode !== null && report.exitCode !== 0)
    throw new Error(text);
  return {
    content: [{ type: "text" as const, text }],
    details: {
      id: report.id,
      running: report.running,
      exitCode: report.exitCode,
      truncatedChars: report.droppedChars || undefined,
    },
  };
}

/**
 * `bash_status` and `bash_kill`: the two ways back to a command `bash`
 * started with `background: true`. Neither takes a command, so neither needs
 * the policy screens `bash` applies before it starts one.
 */
export function makePiBackgroundShellTools(input: {
  shells: BackgroundShells;
  runSignal?: AbortSignal;
}): ToolDefinition<any, any, any>[] {
  const id = (params: unknown) => {
    const value = String((params as { id?: unknown })?.id ?? "").trim();
    if (!value) throw new Error("Missing id");
    return value;
  };
  return [
    {
      name: "bash_status",
      label: "bash_status",
      description:
        "Wait for a background command (started by bash with background: true) and return what it " +
        "printed since the last call, with whether it is still running and how long it has been " +
        "silent. Returns as soon as the command exits. Still running after the wait is normal for " +
        "a slow command, not an error: do other work or call this again. Never rerun the command " +
        "to see more output.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "Id returned by bash" },
          wait: {
            type: "number",
            description: `Seconds to wait for the command to exit (default ${BACKGROUND_STATUS_WAIT_S}, max ${BACKGROUND_STATUS_MAX_WAIT_S}, 0 to only read)`,
          },
        },
        required: ["id"],
      } as any,
      async execute(_toolCallId, params, signal) {
        const raw = Number((params as { wait?: unknown })?.wait);
        const waitS = Number.isFinite(raw)
          ? Math.min(Math.max(raw, 0), BACKGROUND_STATUS_MAX_WAIT_S)
          : BACKGROUND_STATUS_WAIT_S;
        const signals = [signal, input.runSignal].filter(
          (candidate): candidate is AbortSignal => !!candidate,
        );
        const report = await input.shells.status(
          id(params),
          waitS,
          signals.length ? AbortSignal.any(signals) : undefined,
        );
        if (signals.some((candidate) => candidate.aborted))
          throw new Error("Command aborted");
        return shellReportResult(report);
      },
    },
    {
      name: "bash_kill",
      label: "bash_kill",
      description:
        "Stop a background command and everything it started, and return its remaining output. " +
        "Use it for a command that is no longer needed or looks hung (no new output across " +
        "repeated bash_status calls and not expected to be slow). Not a routine step after a " +
        "wait that ended while the command was still running.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "Id returned by bash" },
        },
        required: ["id"],
      } as any,
      async execute(_toolCallId, params) {
        return shellReportResult(await input.shells.kill(id(params)));
      },
    },
  ];
}

/** The custom `bash` tool: same name/schema surface as pi's built-in (so the
 *  model needs no new habits) but execution is ours — Bun.spawn with the
 *  MINIMAL env only, never the server process env. `gated` additionally
 *  screens every command through the org command policy (unattended code
 *  mode), throwing the policy message on a block. Completion is EXIT-gated,
 *  not drain-gated: a backgrounded grandchild inheriting the stdout pipe
 *  (`bun run dev &`) must never hold the tool — and with it the whole agent
 *  loop, prompt(), and cancel — open forever, so after exit the drains get a
 *  short grace and are then cancelled. The command runs in its own process
 *  group (setsid) so timeout/abort can kill the whole tree, not just bash.
 *  Exported for the wedge-regression tests. */
export function makePiBashTool(input: {
  cwd: string;
  env: Record<string, string>;
  /** Run commands in this Sandbox workspace instead of on this machine. */
  remote?: RemoteWorkspace;
  gated: boolean;
  /** Ask mode: every command must pass the read-only allowlist
   *  (askBashDenyReason over ASK_BASH_PERMISSIONS, runner-shared.ts). */
  askReadOnly?: boolean;
  unattended: boolean;
  sessionId?: string;
  runKind?: string;
  publicationPolicy?: PublicationPolicy;
  /** Runs without a connected person's code authority cannot merge or approve. */
  mergeGuard?: MergeGuard;
  /** Public primary repo: publishing commands may not carry configured
   *  private organization terms (privateTermsDenyReason). */
  privateTermsGuard?: PrivateTermsGuard;
  /** Immutable Open Session run cancellation. Kept separate from Pi's tool
   * signal because AgentSession.abort() can leave an active tool signal live. */
  runSignal?: AbortSignal;
  onAudit?: (event: PiBashAuditEvent) => void;
  /** Offer `background: true`. The caller registers bash_status and bash_kill
   *  (makePiBackgroundShellTools) over the same shells. */
  background?: BackgroundShells;
}): ToolDefinition<any, any, any> {
  return {
    name: "bash",
    label: "bash",
    description:
      "Execute a bash command in the session workspace. Output is merged stdout+stderr, " +
      `tail-truncated at ${BASH_OUTPUT_CAP} characters.` +
      (input.background
        ? " Set background: true for a command that may outlast the timeout or that you do not " +
          "need to wait on (a build, a long test run, a dev server): the call returns within " +
          `${BACKGROUND_START_WAIT_S} seconds with an id while the command keeps running, ` +
          "bash_status waits for it and returns its new output, and bash_kill stops it. A " +
          "background command is stopped when your turn ends."
        : ""),
    parameters: {
      type: "object",
      properties: {
        command: { type: "string", description: "Bash command to execute" },
        timeout: {
          type: "number",
          description: `Timeout in seconds (default ${BASH_DEFAULT_TIMEOUT_S}, max ${BASH_MAX_TIMEOUT_S})`,
        },
        ...(input.background
          ? {
              background: {
                type: "boolean",
                description:
                  "Keep the command running after this call returns. The timeout does not apply.",
              },
            }
          : {}),
      },
      required: ["command"],
    } as any,
    async execute(_toolCallId, params, signal, onUpdate) {
      const command = String((params as { command?: unknown })?.command ?? "");
      if (!command.trim()) throw new Error("Empty command");
      if (input.askReadOnly) {
        const reason = askBashDenyReason(command);
        if (reason) throw new Error(reason);
      }
      const mergeDenial = input.mergeGuard
        ? mergeGuardDenyReason(command, input.mergeGuard)
        : undefined;
      if (mergeDenial) throw new Error(mergeDenial);
      const publicationDenial = input.publicationPolicy
        ? publicationPolicyDenyReason(command, input.publicationPolicy)
        : undefined;
      if (publicationDenial) throw new Error(publicationDenial);
      const privateTermsDenial = input.privateTermsGuard
        ? privateTermsDenyReason(command, input.privateTermsGuard)
        : undefined;
      if (privateTermsDenial) throw new Error(privateTermsDenial);
      if (input.gated) {
        const reply = bashAskPolicyReply(
          { permission: "bash", metadata: { command } },
          {
            unattended: input.unattended,
            gated: true,
            sessionId: input.sessionId,
            runKind: input.runKind,
          },
        );
        if (reply !== "once") {
          throw new Error(
            "This command was blocked by the org command policy for unattended runs. " +
              "Propose the exact command in your note or summary and let a human run it.",
          );
        }
      }
      const rawTimeout = Number((params as { timeout?: unknown })?.timeout);
      const timeoutS =
        Number.isFinite(rawTimeout) && rawTimeout > 0
          ? Math.min(rawTimeout, BASH_MAX_TIMEOUT_S)
          : BASH_DEFAULT_TIMEOUT_S;

      const aborted = () =>
        Boolean(signal?.aborted || input.runSignal?.aborted);
      if (aborted()) throw new Error("Command aborted");
      const commandAudit = summarizeBashAuditCommand(command);
      const commandStartedAt = Date.now();
      if (
        input.background &&
        (params as { background?: unknown })?.background === true
      ) {
        // Past every screen above, like any other command. Its finish is
        // audited when the command itself exits (makePiBackgroundShells).
        input.onAudit?.({
          phase: "start",
          ...commandAudit,
          timeout_s: 0,
          background: true,
        });
        const signals = [signal, input.runSignal].filter(
          (candidate): candidate is AbortSignal => !!candidate,
        );
        const report = await input.background.start(
          command,
          signals.length ? AbortSignal.any(signals) : undefined,
        );
        if (aborted()) throw new Error("Command aborted");
        return shellReportResult(report);
      }
      input.onAudit?.({ phase: "start", ...commandAudit, timeout_s: timeoutS });
      if (input.remote) {
        let exitCode: number | null = null;
        let timedOut = false;
        try {
          const result = await runRemoteCommand(input.remote, {
            command,
            timeoutS,
            outputCap: BASH_OUTPUT_CAP,
            env: input.env,
            signals: [signal, input.runSignal].filter(
              (candidate): candidate is AbortSignal => !!candidate,
            ),
          });
          exitCode = result.exitCode;
          timedOut = result.timedOut;
          const text =
            (result.droppedChars > 0
              ? `[output truncated: first ${result.droppedChars} characters dropped]\n`
              : "") + result.output;
          if (aborted() || result.cancelled) throw new Error("Command aborted");
          if (timedOut)
            throw new Error(
              `${text}\nCommand timed out after ${timeoutS}s`.trim(),
            );
          if (exitCode !== 0)
            throw new Error(
              `${text}\nCommand exited with code ${exitCode}`.trim(),
            );
          return {
            content: [{ type: "text", text: text || "(no output)" }],
            details: {
              exitCode,
              truncatedChars: result.droppedChars || undefined,
            },
          };
        } finally {
          const cancelled = aborted();
          input.onAudit?.({
            phase: "finish",
            ...commandAudit,
            timeout_s: timeoutS,
            duration_ms: Date.now() - commandStartedAt,
            exit_code: exitCode,
            timed_out: timedOut,
            cancelled,
            outcome: cancelled
              ? "cancelled"
              : timedOut
                ? "timed_out"
                : exitCode === 0
                  ? "ok"
                  : "failed",
          });
        }
      }
      let timedOut = false;
      let exitCode: number | null = null;
      try {
        const proc = await spawnPiBash(command, input);
        const { killTree } = proc;

        let out = "";
        let droppedChars = 0;
        let lastUpdate = 0;
        const emitPartial = () => {
          const now = Date.now();
          if (now - lastUpdate < 250) return;
          lastUpdate = now;
          onUpdate?.({ content: [{ type: "text", text: out }], details: {} });
        };
        const append = (chunk: string) => {
          out += chunk;
          if (out.length > BASH_OUTPUT_CAP) {
            droppedChars += out.length - BASH_OUTPUT_CAP;
            out = out.slice(out.length - BASH_OUTPUT_CAP);
          }
          emitPartial();
        };
        const readers: ReadableStreamDefaultReader<Uint8Array>[] = [];
        const drain = async (stream: ReadableStream<Uint8Array> | null) => {
          if (!stream) return;
          const dec = new TextDecoder();
          const reader = stream.getReader();
          readers.push(reader);
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) append(dec.decode(value, { stream: true }));
            }
          } catch {
            // reader.cancel() below lands here — captured output stands.
          } finally {
            try {
              reader.releaseLock();
            } catch {}
          }
        };

        const timer = setTimeout(() => {
          timedOut = true;
          killTree();
        }, timeoutS * 1000);
        const onAbort = () => killTree();
        const abortSignals = [
          ...new Set(
            [signal, input.runSignal].filter(
              (candidate): candidate is AbortSignal => !!candidate,
            ),
          ),
        ];
        for (const abortSignal of abortSignals)
          abortSignal.addEventListener("abort", onAbort, { once: true });
        // addEventListener does not replay an abort that raced spawn/listener
        // installation, so close that window before awaiting process exit.
        if (aborted()) killTree();
        try {
          // Exit-gated completion: the drains alone can outlive bash forever
          // when a backgrounded child inherited the pipes, so wait for exit
          // first, then give the drains a short grace to flush and cut them.
          const drains = Promise.all([drain(proc.stdout), drain(proc.stderr)]);
          exitCode = await proc.exited;
          await Promise.race([drains, Bun.sleep(250)]);
        } finally {
          clearTimeout(timer);
          for (const abortSignal of abortSignals)
            abortSignal.removeEventListener("abort", onAbort);
          for (const reader of readers) {
            // cancel() rejects (async) when the drain already released the
            // reader — swallow both the sync throw and the rejection.
            try {
              reader.cancel().catch(() => {});
            } catch {}
          }
        }

        const text =
          (droppedChars > 0
            ? `[output truncated: first ${droppedChars} characters dropped]\n`
            : "") + out;
        if (aborted()) throw new Error("Command aborted");
        if (timedOut)
          throw new Error(
            `${text}\nCommand timed out after ${timeoutS}s`.trim(),
          );
        if (exitCode !== 0)
          throw new Error(
            `${text}\nCommand exited with code ${exitCode}`.trim(),
          );
        return {
          content: [{ type: "text", text: text || "(no output)" }],
          details: { exitCode, truncatedChars: droppedChars || undefined },
        };
      } finally {
        const cancelled = Boolean(signal?.aborted || input.runSignal?.aborted);
        input.onAudit?.({
          phase: "finish",
          ...commandAudit,
          timeout_s: timeoutS,
          duration_ms: Date.now() - commandStartedAt,
          exit_code: exitCode,
          timed_out: timedOut,
          cancelled,
          outcome: cancelled
            ? "cancelled"
            : timedOut
              ? "timed_out"
              : exitCode === 0
                ? "ok"
                : "failed",
        });
      }
    },
  };
}

// ── The turn ─────────────────────────────────────────────────────────────────

const THINKING_LEVELS = new Set(["low", "medium", "high", "xhigh", "max"]);

/** State carried ACROSS the attempts of one logical pi turn. */
interface PiAccountWalk {
  /** Provider account ids this turn has already burned, fed into the picker
   *  so a replay lands somewhere new. The sideline alone cannot drive this:
   *  it is shared cross-engine with previous runner, and some refusals deliberately
   *  do not set it (local admission control that frees within the hour). */
  excluded: Set<string>;
  /** Set by an attempt that wants to be replayed on another account. */
  rotate: boolean;
  /** The first attempt's user-line uuid, reused by every replay so the
   *  transcript row upserts instead of duplicating the person's message. */
  promptEntryId?: string;
  /** Resume completed messages and tool results instead of replaying the prompt. */
  continuation?: AgentSession["sessionManager"];
  cancelled?: boolean;
}

/** Bookkeeping can repeat, but output or tool activity requires continuing the
 * native conversation rather than replaying the original prompt. */
export function piStreamEventRequiresAccountContinuation(
  event: Pick<StreamEvent, "type">,
): boolean {
  return (
    event.type !== "init" &&
    event.type !== "usage_snapshot" &&
    event.type !== "activity"
  );
}

/**
 * One logical pi turn, across however many provider accounts it takes.
 *
 * This is previous runner-runner's account-rotation discipline, which pi lacked: a
 * usage limit ended the whole run while the rest of the pool sat idle, and
 * the sideline it recorded only helped the NEXT prompt. agent-runner cannot
 * rescue that either, because an explicit engine choice pins the model
 * fallback to "none" rather than silently crossing into an previous runner fallback,
 * so one capped account was simply the end of the turn.
 *
 * The anthropic side runs the same walk one level down, inside
 * pi-anthropic-provider's stream, because it picks its account per REQUEST.
 * pi/openai picks once at bind time (the seeded credential is built before
 * the SDK is even imported), so there is no per-request catch to rotate from
 * and the loop belongs here. Both sides share one contract: an exclusion set
 * threaded into the picker and a strict pin that refuses rather than moving
 * onto an account the person did not choose. Once output has streamed, retain
 * the native session and ask it to continue instead of replaying the prompt.
 */
export async function* runPi(
  opts: RunAgentOpts,
  model: string,
): AsyncGenerator<StreamEvent> {
  const walk: PiAccountWalk = { excluded: new Set(), rotate: false };
  let priorUsage: TurnUsage | undefined;
  for (;;) {
    walk.rotate = false;
    let latestUsage = priorUsage;
    for await (const event of runPiAttempt(opts, model, walk)) {
      if (event.usage) {
        const usage = event.usage;
        latestUsage = {
          ...usage,
          inputTokens: (priorUsage?.inputTokens || 0) + usage.inputTokens,
          outputTokens: (priorUsage?.outputTokens || 0) + usage.outputTokens,
          cacheReadTokens:
            (priorUsage?.cacheReadTokens || 0) + usage.cacheReadTokens,
          cacheCreationTokens:
            (priorUsage?.cacheCreationTokens || 0) + usage.cacheCreationTokens,
          costUsd: (priorUsage?.costUsd || 0) + (usage.costUsd || 0),
        };
        yield { ...event, usage: latestUsage };
      } else if (
        priorUsage &&
        (event.type === "error" || event.type === "done")
      ) {
        yield { ...event, usage: priorUsage };
      } else {
        yield event;
      }
    }
    if (!walk.rotate || walk.cancelled) return;
    priorUsage = latestUsage;
  }
}

async function* runPiAttempt(
  opts: RunAgentOpts,
  model: string,
  walk: PiAccountWalk,
): AsyncGenerator<StreamEvent> {
  // Config gate first: the clearest refusal when the engine is off entirely.
  if (!piEngineEnabled()) {
    yield {
      type: "error",
      content: `The Pi engine is not enabled (${piConfigPath()}). Set {"enabled": true} there to turn it on.`,
      provider: PROVIDER,
      model,
    };
    return;
  }
  const gateReason = piGateReason(opts);
  if (gateReason) {
    audit({
      msg: "pi_gate_denied",
      run_kind: opts.journal?.kind,
      session_id: opts.journal?.osSessionId,
      reason: gateReason,
    });
    yield { type: "error", content: gateReason, provider: PROVIDER, model };
    return;
  }
  const parsed = resolvePiRoutedModel(model);
  if (!parsed) {
    yield {
      type: "error",
      content: piModelResolutionError(model),
      provider: PROVIDER,
      model,
    };
    return;
  }
  const configuredProvider = modelProviders()[parsed.providerID];
  if (
    parsed.providerID !== "anthropic" &&
    parsed.providerID !== "openai" &&
    parsed.providerID !== XAI_OAUTH_PROVIDER &&
    !configuredProvider?.apiKey
  ) {
    yield {
      type: "error",
      content:
        `The Pi engine has no credentials for provider "${parsed.providerID}" ` +
        `(got "${model}"). Configure that model provider first.`,
      provider: PROVIDER,
      model,
    };
    return;
  }

  const { prompt, cwd, mode, mcpServers, confirmTools, journal, user, author } =
    opts;
  // `user` remains the exact prompt sender for MCP/GitHub policy and audit.
  // Provider accounts are different: synthetic continuation senders inherit
  // the interactive session owner's personal subscription, and a person who
  // prompts an automation-owned session (which passes no `user`) still
  // spends their own subscription through `accountUser`. An automation's
  // own turn asks as the Automations account group.
  const accountUser = providerAccountUser(
    opts.accountUser ?? user,
    opts.mcpGrantUser,
    opts.automationAccounts,
  );
  const isAsk = mode === "ask";
  const isScratch = mode === "scratch";
  // A Sandbox session: this loop runs here, its tools act in the Sandbox
  // (remote-workspace.ts). Resolved before anything touches a workspace, and
  // it throws without the run's token rather than fall back to this machine.
  const remote = opts.remoteWorkspace
    ? remoteWorkspaceForRun(opts.remoteWorkspace)
    : undefined;

  // The start token is the immutable physical dispatch identity. Engine and
  // Open Session ids are reusable aliases, so they must never fence a delayed
  // cancel against a successor turn.
  const runKey =
    opts.startToken ||
    opts.sessionId ||
    journal?.osSessionId ||
    crypto.randomUUID();
  const registeredKeys = new Set<string>([runKey]);
  if (opts.sessionId) registeredKeys.add(opts.sessionId);
  if (journal?.osSessionId) registeredKeys.add(journal.osSessionId);
  if (opts.transcriptSessionId) registeredKeys.add(opts.transcriptSessionId);
  if ([...registeredKeys].some((key) => activeRuns.has(key))) {
    yield { type: "error", content: "Session is busy" };
    return;
  }
  const abort = new AbortController();
  const handle: PiRunHandle = { abort };
  for (const key of registeredKeys) activeRuns.set(key, handle);

  // The unified session id every transcript row keys on; kind-only loop runs
  // may pass transcriptSessionId instead (map-only, never journaled).
  const unifiedSessionId = journal?.osSessionId || opts.transcriptSessionId;

  const requestId = crypto.randomUUID();
  const started = Date.now();
  const auditBase = {
    msg: "pi_turn",
    request_id: requestId,
    run_key: runKey,
    session: journal?.osSessionId,
    run_kind: journal?.kind,
    resume: opts.sessionId,
    model,
    mode: mode || "code",
  };
  // First-call-wins run closer + finally backstop (the bridgeRunEnd pattern).
  let turnEnded = false;
  const endTurn = (fields: Record<string, unknown>) => {
    if (turnEnded) return;
    turnEnded = true;
    audit({
      ...auditBase,
      direction: "out",
      duration_ms: Date.now() - started,
      ...fields,
    });
  };

  let piSessionId: string | undefined;
  // Cumulative usage across every assistant request in this attempt. Keep it
  // outside the run body so failures and cancellations retain the work they
  // completed before their terminal path.
  const usageTotal: TurnUsage = {
    costUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    contextTokens: 0,
  };
  let usageRequests = 0;
  let sawUsage = false;
  // Each finished request is counted once, by the session that owns it
  // (model-usage.ts). requestId names this attempt; usageRequests orders it.
  const recordRequestUsage = (
    usage: {
      input?: number;
      output?: number;
      cacheRead?: number;
      cacheWrite?: number;
      cost?: { total?: number };
    },
    requestModel: unknown,
    timestamp: unknown,
  ) =>
    recordModelUsage(unifiedSessionId, {
      attemptId: requestId,
      seq: usageRequests,
      at: Math.round(
        typeof timestamp === "number" && Number.isFinite(timestamp)
          ? timestamp < 10_000_000_000
            ? timestamp * 1000
            : timestamp
          : Date.now(),
      ),
      model: shortModel(requestModel || model),
      input: Math.max(0, usage.input || 0),
      output: Math.max(0, usage.output || 0),
      cacheRead: Math.max(0, usage.cacheRead || 0),
      cacheWrite: Math.max(0, usage.cacheWrite || 0),
      costUsd: Math.max(0, usage.cost?.total || 0),
    });
  const usageAuditFields = () =>
    sawUsage
      ? {
          input_tokens: usageTotal.inputTokens,
          output_tokens: usageTotal.outputTokens,
          cache_read_input_tokens: usageTotal.cacheReadTokens,
          cache_creation_input_tokens: usageTotal.cacheCreationTokens,
          total_cost_usd: usageTotal.costUsd,
          steps: usageRequests,
        }
      : {};
  // Utility callers such as oneShot deliberately have no unified session.
  // They still use Pi's native JSONL while alive, but must not emit degraded
  // transcript writes or create a ghost Open Session transcript.
  const persistRunEntries = (entries: TranscriptEntry[]) => {
    if (unifiedSessionId) persistEntries(piSessionId, entries);
  };
  const appendRunLines = (lines: Record<string, unknown>[]) => {
    if (unifiedSessionId && piSessionId) piAppend(piSessionId, lines);
  };
  let reachedTerminal = false;
  let session: AgentSession | undefined;
  let backgroundShells: BackgroundShells | undefined;
  let githubRefreshTimer: ReturnType<typeof setInterval> | undefined;
  let mcpRuntime: McpRuntime | undefined;
  let mcpBridge: PiMcpBridge | undefined;
  let checkpointWriter: PiTurnCheckpointWriter | undefined;
  let sawSettled = false;
  // Pool-backed providers only (pi/openai: Codex pool, pi/xai-oauth: SuperGrok
  // pool): the picked account — visible to the catch/terminal paths so the
  // account walk can rotate off it. Set as soon as the pick succeeds, BEFORE
  // the seed and refresh-window checks, because those two failures are exactly
  // the ones worth trying another account for.
  let pickedAccount: PoolAccountRef | undefined;
  // The same account, but only once it is genuinely serving this turn. The
  // SIDELINE keys on this rather than on the pick: markCodexExhausted benches
  // an account for hours, cross-engine, shared with previous runner, and a local
  // auth.json we could not read (or a token inside pi's refresh window) is a
  // fault of this box, not a verdict on the account's usage. Rotating off it
  // is right; benching it globally is not.
  let sidelineableAccount: PoolAccountRef | undefined;
  const sidelineAccount = (account: PoolAccountRef) => {
    if (account.pool === "openai")
      markCodexExhausted(account.id, parsed.modelID);
    else markXaiExhausted(account.id, parsed.modelID);
  };
  // Has the reader seen replay-unsafe output yet? After text or tool activity
  // escapes, rotation must continue the native session, not replay this prompt.
  // `usage_snapshot` does NOT close the walk: Pi emits a zero-token snapshot
  // with an in-band usage-limit terminal, and treating that bookkeeping event
  // as model output strands the rest of the account pool. (The Anthropic side's
  // equivalent gate is `partial.content.length === 0`.)
  let sawStreamedOutput = false;

  /** Another account in the same pool that could serve this turn, or
   *  undefined when the pool is dry. Both ChatGPT OAuth and standard OpenAI
   *  API-key accounts are executable. A STRICT pin never rotates: excluding
   *  the pinned id would make the picker skip its pin branch and widen into
   *  the pool, which is the one thing a hard pin exists to prevent. */
  // Runs journaled before `speed` existed carry only fastMode.
  const speed = sessionSpeed(opts);
  const nextPoolAccount = (): PoolAccountRef | undefined => {
    if (!pickedAccount) return undefined;
    if (opts.accountStrict && opts.accountId) return undefined;
    const excluded = new Set([...walk.excluded, pickedAccount.id]);
    const affinity = opts.accountAffinityKey || journal?.osSessionId || cwd;
    if (pickedAccount.pool === "openai") {
      const next = pickOpenaiAccount(
        parsed.modelID,
        readModelProviderConfig()?.openaiAccounts,
        affinity,
        undefined,
        accountUser,
        opts.accountId,
        opts.accountStrict,
        excluded,
        speed === "ultrafast" && supportsOpenaiUltrafast(parsed.modelID)
          ? ULTRAFAST_CHATGPT_PLAN
          : undefined,
      );
      return "error" in next ? undefined : codexPoolRef(next);
    }
    const next = pickXaiAccount({
      model: parsed.modelID,
      sessionKey: affinity,
      user: accountUser,
      pinnedId: opts.accountId,
      strict: opts.accountStrict,
      restrictIds: readModelProviderConfig()?.xaiAccounts,
      exclude: excluded,
    });
    return "error" in next ? undefined : xaiPoolRef(next);
  };

  /** Take the rotation, or return false and let the caller surface the
   *  failure. Records the burn, audits the switch and closes this attempt's
   *  audit; runPi resumes or replays the attempt on the next account. */
  const takeAccountRotation = (errorText: string): boolean => {
    if (!pickedAccount || (sawStreamedOutput && !session?.sessionManager))
      return false;
    const next = nextPoolAccount();
    if (!next) return false;
    console.warn(
      `[pi-runner] usage limit on ${pickedAccount.label} account "${pickedAccount.name}" ` +
        `(${parsed.modelID}): retrying this turn on "${next.name}"`,
    );
    audit({
      ...auditBase,
      direction: "out",
      kind: "account_switch",
      account: pickedAccount.masked,
      account_switch_to: next.masked,
    });
    if (sawStreamedOutput && session)
      walk.continuation = session.sessionManager;
    walk.excluded.add(pickedAccount.id);
    walk.rotate = true;
    reachedTerminal = true;
    endTurn({
      ok: false,
      pi_session_id: piSessionId,
      ...usageAuditFields(),
      error: errorText,
    });
    return true;
  };

  // Everything from here on runs inside the try: a throw anywhere after the
  // registry writes above must still deregister in the finally, or the
  // session would report busy until the next restart.
  try {
    // Durability before the engine exists (the previous runner two-stage): journal
    // the run with its original prompt — no engine id and NO serverKey, so a
    // death here re-runs from scratch and a restart mid-turn takes the
    // continuation re-prompt path (nothing in-process survives to reattach) —
    // and persist the user line under the unified id with a stable uuid.
    // A replay must reuse the FIRST attempt's uuid: the store upserts by id,
    // so a freshly minted one would show the person's message twice.
    const userLine = transcriptLineUser(
      prompt,
      opts.promptEntryId || walk.promptEntryId,
      undefined,
      opts.images,
    );
    walk.promptEntryId ??= String(userLine.uuid);
    if (journal?.osSessionId) {
      await journalSet(
        buildRunJournalRecord(opts, {
          runKey,
          osSessionId: journal.osSessionId,
          claudeSessionId: opts.sessionId || undefined,
          prompt,
          promptEntryId: String(userLine.uuid),
          cwd,
          mode,
          mcpServers,
          user,
          confirmTools,
          model,
          effort: opts.effort,
          fastMode: opts.fastMode,
          speed: opts.speed,
          pstackMode: opts.pstackMode,
          compaction: opts.compaction,
          accountId: opts.accountId,
          accountStrict: opts.accountStrict,
          usageCredits: opts.usageCredits,
          kind: journal.kind,
        }),
      );
      await storeAppendUserLineEarly(journal.osSessionId, userLine, {
        required: true,
      });
    }

    // Stripe two-party approvals hold refunds and cancellations, so every
    // run keeps those tools; guardStripeApprovalCall narrows the raw writer.
    const stripeApprovals =
      stripeApprovalsEnforced() &&
      (!Array.isArray(mcpServers) || mcpServers.includes("stripe"));
    const policy = runToolPolicy({
      deniedTools: opts.deniedTools,
      confirmTools,
      journalKind: journal?.kind,
      stripeApprovals,
    });
    // Command-policy gate: kind-based like previous runner (NOT policy.unattended) —
    // the trusted-human loops carry deniedTools but shouldn't trip the gate.
    const bashGated =
      isUnattendedKind(baseJournalKind(journal?.kind)) && !isAsk;
    // The repo owning this run's cwd, or undefined for a repo-less one (a
    // scratch dir, a repo-less ask session). Dynamic import to avoid a static
    // module-init cycle through "./worktree".
    const cwdRepo = await (async () => {
      try {
        const { getRepo, repoForPathOrNull } = await import("./worktree");
        // A Sandbox checkout's path means nothing on this machine: the
        // launcher names its repository instead.
        if (remote)
          return opts.remoteWorkspace?.repo
            ? getRepo(opts.remoteWorkspace.repo)
            : undefined;
        return await repoForPathOrNull(cwd);
      } catch {
        return undefined;
      }
    })();
    // A run that can publish must know when the whole internet reads what it
    // publishes. Fails closed: unconfirmed visibility counts as public.
    const publicRepo =
      !isAsk && !isScratch && (await treatRepoAsPublic(cwdRepo));
    const configuredPrivateTerms = privateTerms();
    const privateTermsGuard: PrivateTermsGuard | undefined =
      publicRepo && configuredPrivateTerms.length > 0
        ? { terms: configuredPrivateTerms }
        : undefined;
    // The person this turn acts for, if any: the person steering an
    // automation-owned session, else the sender, unless it is the synthetic
    // auto-continue driver, in which case the author fallback names the
    // session owner (#322). A machine sender (a review handoff, a worker
    // report, an automation) is nobody. In code mode an owner turn puts
    // their connected token in the shell (runGithubEnv) and describes PR
    // authorship as theirs; every other run holds an App token.
    const githubActor = resolveRunGithubActor({
      user,
      authorName: author?.name,
      steeredBy: opts.steeredBy,
      unattended: Boolean(policy.unattended),
      journalKind: journal?.kind,
      remote: Boolean(remote),
    });
    const githubUser = githubActor.user;
    const ownerTurn = githubActor.ownerTurn;
    // On a remote host this reads the launcher's projected marker, not the
    // person store, so a sandboxed owner turn drops the guard exactly when
    // a host run would.
    const githubUserLogin = ownerTurn ? githubRunOwnerLogin(githubUser) : null;
    // GitHub permissions and repository rulesets bound the chosen credential.
    // Ask, unattended, and publication-policy command gates still apply.
    const githubKindRun = baseJournalKind(journal?.kind).startsWith("github-");
    const hostGithubLogin = await usesHostGithubLogin({
      remote: Boolean(remote),
      unattended: Boolean(policy.unattended),
      isolatedHome: Boolean(opts.publicationPolicy),
    });
    const githubEnvInput = {
      isCode: mode === "code",
      ownerTurn,
      user: githubUser,
      githubKindRun,
      launcherEnv: opts.githubEnv,
      // Credentials are looked up by checkout; a Sandbox run's repository is
      // found through its registered checkout on this machine.
      cwd: remote ? cwdRepo?.repo || "" : cwd,
      readRepos: opts.readRepos,
      attachedRepos: opts.attachedRepos,
      hostLogin: hostGithubLogin,
    };
    const githubEnv = await runGithubEnv(githubEnvInput);
    const agentGitEnv = await agentGitIdentityEnv(author);
    const mergeGuard = runGithubMergeGuard({
      isCode: mode === "code",
      ownerTurn,
      ownerLogin: githubUserLogin,
      baseBranch: cwdRepo?.defaultBranch || "main",
    });
    const binding = await createPiRuntimeBinding({
      providerID: parsed.providerID,
      modelID: parsed.modelID,
      configuredProvider,
      affinityKey: opts.accountAffinityKey || journal?.osSessionId || cwd,
      unifiedSessionId: unifiedSessionId || runKey,
      accountUser,
      // The creator's verified login, stored on the session: the only
      // identity a personal Claude API account bills, since `accountUser`
      // is a name resolved against the roster as it is now. Only while
      // GitHub sign-in is on (runBillingLogin).
      billingLogin: runBillingLogin(opts.mcpGrantUser, githubUserAuthActive()),
      accountId: opts.accountId,
      accountStrict: opts.accountStrict,
      usageCredits: opts.usageCredits,
      ephemeral: opts.ephemeral,
      // Beside pi's own session file, so the next turn's process finds it.
      claudeSdkSessionFile: unifiedSessionId
        ? join(
            PI_STATE_DIR,
            "sessions",
            sanitizeId(unifiedSessionId),
            CLAUDE_SDK_SESSION_FILE,
          )
        : undefined,
      speed,
      excludedOpenaiAccountIds: walk.excluded,
      onAccountEvidence: (evidence) => {
        pickedAccount = evidence.pickedOpenai
          ? codexPoolRef(evidence.pickedOpenai)
          : evidence.pickedXai
            ? xaiPoolRef(evidence.pickedXai)
            : undefined;
        sidelineableAccount = evidence.sidelineableOpenai
          ? codexPoolRef(evidence.sidelineableOpenai)
          : evidence.sidelineableXai
            ? xaiPoolRef(evidence.sidelineableXai)
            : undefined;
      },
      beforeRuntimeLoad: (evidence) => {
        const picked = evidence.pickedOpenai
          ? codexPoolRef(evidence.pickedOpenai)
          : evidence.pickedXai
            ? xaiPoolRef(evidence.pickedXai)
            : undefined;
        audit({
          ...auditBase,
          direction: "in",
          ...(picked
            ? {
                account: picked.masked,
                account_id: picked.id.slice(0, 8),
                pick_reason:
                  evidence.openaiPickReason ?? evidence.xaiPickReason,
              }
            : {}),
          ...(policy.unattended
            ? { denied_tools: policy.noteGroups.flatMap((grp) => grp.tools) }
            : {}),
          ...summarizeText(prompt),
        });
      },
      dependencies: {
        readOpenaiAccounts: () => readModelProviderConfig()?.openaiAccounts,
        readXaiAccounts: () => readModelProviderConfig()?.xaiAccounts,
        pickOpenaiAccount,
        buildSeededOpenaiAuth,
        anthropicTransport: piAnthropicTransport,
        buildAnthropicProvider: buildPiAnthropicProvider,
        ensureAnthropicBridge,
        buildThirdPartyProviderPlan: buildPiThirdPartyProviderPlan,
        bindXaiAccount,
      },
    });
    const { sdk, runtime, model: piModel } = binding;

    // Optional pool credentials for tools the run itself spawns (currently
    // deepsec's Claude Agent SDK and Codex CLI workers). These are explicit
    // additions to the minimal environment, never inherited server secrets.
    const cliEnv: Record<string, string> = {};
    // Pool credentials never go into a Sandbox command.
    if (opts.claudeCliEnv && !remote) {
      const cliAccount = pickClaudeAccount(
        undefined,
        accountUser,
        undefined,
        opts.usageCredits,
      );
      if (cliAccount) {
        const cliCfgDir = `${PI_STATE_DIR}/cli/claude/${cliAccount.id}`;
        await fsMkdir(cliCfgDir, { recursive: true, mode: 0o700 });
        cliEnv.CLAUDE_CODE_OAUTH_TOKEN = cliAccount.token;
        cliEnv.CLAUDE_CONFIG_DIR = cliCfgDir;
        audit({
          msg: "claude_cli_env_account",
          run_kind: journal?.kind,
          session_id: journal?.osSessionId,
          account: cliAccount.name,
          account_id: cliAccount.id.slice(0, 8),
          engine: "pi",
        });
      } else {
        console.warn(
          "[pi-runner] claudeCliEnv requested but no usable Claude account in the pool; run proceeds without it",
        );
      }
    }
    if (opts.codexCliEnv && !remote) {
      const cfg = readModelProviderConfig();
      const picked = pickOpenaiAccount(
        "",
        cfg?.openaiAccounts,
        journal?.osSessionId || runKey,
        undefined,
        accountUser,
      );
      if ("error" in picked) {
        console.warn(
          `[pi-runner] codexCliEnv requested but no usable Codex account (${picked.error}); run proceeds without it`,
        );
      } else {
        Object.assign(
          cliEnv,
          picked.kind === "home"
            ? { CODEX_HOME: picked.value }
            : { OPENAI_API_KEY: picked.value },
        );
        audit({
          msg: "codex_cli_env_account",
          run_kind: journal?.kind,
          session_id: journal?.osSessionId,
          account: picked.name,
          account_id: picked.id.slice(0, 8),
          engine: "pi",
        });
      }
    }

    // Minimal bash env, the security invariant this engine hangs on. The
    // server env is NEVER inherited; every entry is explicit.
    // The AWS session file lives on this machine; a Sandbox never gets one.
    const awsEnv = opts.aws && !remote ? await ensureAgentAwsCredsFile() : {};
    const homeEnv = piBashHomeEnv({
      runKey,
      scratchDir: opts.scratchDir,
      isolated: Boolean(opts.publicationPolicy),
      hostHome: process.env.HOME,
      hostGithubLogin,
    });
    if (!remote && opts.publicationPolicy && homeEnv.HOME)
      await fsMkdir(homeEnv.HOME, { recursive: true, mode: 0o700 });
    if (!remote && homeEnv.GH_CONFIG_DIR)
      await fsMkdir(homeEnv.GH_CONFIG_DIR, { recursive: true, mode: 0o700 });
    const bashEnv: Record<string, string> = {
      ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
      ...homeEnv,
      ...(process.env.LANG ? { LANG: process.env.LANG } : {}),
      // Session-scoped scratch (session-scratch.ts): temp files follow the
      // session's lifecycle instead of accumulating in shared /tmp.
      ...(opts.scratchDir
        ? { TMPDIR: opts.scratchDir, OPENSESSION_SCRATCH: opts.scratchDir }
        : {}),
      ...agentGitEnv,
      ...githubEnv,
      ...awsEnv,
      ...cliEnv,
    };
    // The owning session, for anything the agent starts. On this machine,
    // podman/docker wrappers also label containers with it, so archive and
    // delete can stop them (session-containers.ts).
    if (journal?.osSessionId) {
      if (remote) bashEnv.OPENSESSION_SESSION_ID = journal.osSessionId;
      else
        Object.assign(
          bashEnv,
          sessionContainerEnv(
            journal.osSessionId,
            bashEnv.PATH ?? "",
            await ensureContainerShimDir(),
          ),
        );
    }

    // One engine-neutral MCP runtime owns all connections for this logical
    // turn. Pi only adapts its exact catalog into mcp_search/mcp_call. The
    // detached runner-host proxy shape remains solely at this named migration
    // boundary until Agent operation routing replaces it.
    const mcpMounts = splitMcpMigrationBoundary(opts.inProcessMcp);
    const stripeDrafts = new Set<string>();
    mcpRuntime = await createMcpRuntime({
      mcpServers,
      user,
      mcpGrantUser: opts.mcpGrantUser,
      mcpRunAs: opts.mcpRunAs,
      sessionUrl: journal?.osSessionId
        ? sessionLink(journal.osSessionId)
        : undefined,
      deniedToolIds: new Set(Object.keys(policy.disables)),
      inProcessMcp: mcpMounts.sdk,
      legacyProxyMcp: mcpMounts.legacyProxy,
      // An incident this run declares names the session it came from, so the
      // responder and the people in the channel can find the evidence.
      rewriteArgs: (tool, args) => {
        const link = journal?.osSessionId
          ? sessionLink(journal.osSessionId)
          : undefined;
        const stamped = stampIncidentDeclaration(tool.name, args, link);
        return stripeApprovals
          ? guardStripeApprovalCall(tool, stamped, link, stripeDrafts)
          : stamped;
      },
      observeResult: stripeApprovals
        ? (tool, args, content) =>
            recordStripeDraftInvoice(tool, args, content, stripeDrafts)
        : undefined,
      onAudit: (e) =>
        audit({
          msg: "pi_mcp_call",
          request_id: requestId,
          session: journal?.osSessionId,
          server: e.server,
          tool: e.tool,
          ok: e.ok,
          ms: e.ms,
          // Whose personal OAuth grant authorized this server, when it was
          // not the workspace grant (an automation's mcpRunAs shows here).
          ...(e.grantUser ? { grant_user: e.grantUser } : {}),
        }),
    });
    mcpBridge = await createPiMcpBridge(mcpRuntime);
    // Tool policy: ask mode is read-only — no edit/write, and bash screened
    // through ASK_BASH_PERMISSIONS (askBashDenyReason), the same allowlist
    // previous runner's ask agent enforces engine-side. Shipping ask without bash at
    // all was tried first and it blinded every automation that assumed a
    // shell for jq/git/gh reads (the health-monitor incident, 2026-08-19).
    // Code/scratch get the read set + edit/write + the ungated custom bash.
    // disableLocalWorkspaceTools (engine-outside-sandbox) strips all local
    // tools — pi has no sandbox mode, but fail closed if a caller passes it.
    const patchNative = usesApplyPatchTool(parsed.providerID, parsed.modelID);
    const localTools = opts.disableLocalWorkspaceTools
      ? []
      : isAsk
        ? ["read", "grep", "find", "ls", "bash"]
        : patchNative
          ? ["read", "grep", "find", "ls", "apply_patch", "bash"]
          : ["read", "grep", "find", "ls", "edit", "write", "bash"];
    // Every enabled name is derived from a custom definition below. Pi falls
    // back to its in-process built-ins for a name without an override, so a
    // separately maintained enabled-name list would be a containment escape.
    const guardedOps = remote
      ? makeRemoteToolOps(remote, await shippedSkillRoots())
      : makeGuardedToolOps(cwd, opts.scratchDir);
    const commandEnv = remote
      ? remoteCommandEnv(
          bashEnv,
          remote,
          runKey,
          Boolean(opts.publicationPolicy),
        )
      : bashEnv;
    // A Sandbox command's GitHub tokens are handed to git and gh per call
    // by the server (sandbox/github-credential-broker.ts), from what the
    // latest command carried. Re-resolve them while the turn runs, so a turn
    // longer than an installation token's hour keeps a live one.
    if (remote) {
      githubRefreshTimer = setInterval(() => {
        void runGithubEnv(githubEnvInput)
          .then((fresh) => {
            for (const [key, value] of Object.entries(fresh))
              if (value && key in commandEnv && isBrokeredGithubVariable(key))
                commandEnv[key] = value;
          })
          .catch((error) =>
            console.warn(
              "[pi-runner] could not refresh the Sandbox run's GitHub credentials:",
              error instanceof Error ? error.message : String(error),
            ),
          );
      }, SANDBOX_GITHUB_REFRESH_MS);
      githubRefreshTimer.unref?.();
    }
    let steeringBoundaryPending = false;
    const baseCustomTools: ToolDefinition<any, any, any>[] = [
      ...mcpBridge.discoveryTools,
      ...mcpBridge.directTools,
    ];
    const bashAudit = (event: PiBashAuditEvent) =>
      audit({
        msg: `pi_command_${event.phase}`,
        request_id: requestId,
        run_key: runKey,
        session_id: journal?.osSessionId,
        run_kind: journal?.kind,
        model,
        ...event,
      });
    for (const name of localTools) {
      switch (name) {
        case "read":
          baseCustomTools.push(
            sdk.createReadToolDefinition(cwd, {
              operations: guardedOps.read,
            }) as ToolDefinition<any, any, any>,
          );
          break;
        case "grep": {
          const base = sdk.createGrepToolDefinition(cwd);
          baseCustomTools.push({
            ...base,
            execute: remote
              ? makeRemoteGrepExecute(remote)
              : makeGuardedGrepExecute(cwd, bashEnv, guardedOps.guard),
          } as ToolDefinition<any, any, any>);
          break;
        }
        case "find":
          baseCustomTools.push(
            sdk.createFindToolDefinition(cwd, {
              operations: guardedOps.find,
            }) as ToolDefinition<any, any, any>,
          );
          break;
        case "ls":
          baseCustomTools.push(
            sdk.createLsToolDefinition(cwd, {
              operations: guardedOps.ls,
            }) as ToolDefinition<any, any, any>,
          );
          break;
        case "edit":
          baseCustomTools.push(
            sdk.createEditToolDefinition(cwd, {
              operations: guardedOps.edit,
            }) as ToolDefinition<any, any, any>,
          );
          break;
        case "write":
          baseCustomTools.push(
            sdk.createWriteToolDefinition(cwd, {
              operations: guardedOps.write,
            }) as ToolDefinition<any, any, any>,
          );
          break;
        case "apply_patch":
          baseCustomTools.push(
            makePiApplyPatchTool({
              cwd,
              operations: {
                readFile: guardedOps.edit.readFile,
                writeFile: guardedOps.write.writeFile,
                mkdir: guardedOps.write.mkdir,
                deleteFile: guardedOps.deleteFile,
              },
            }),
          );
          break;
        case "bash":
          baseCustomTools.push(
            makePiBashTool({
              cwd,
              env: commandEnv,
              remote,
              gated: bashGated,
              askReadOnly: isAsk,
              unattended: policy.unattended,
              sessionId: journal?.osSessionId,
              runKind: journal?.kind,
              publicationPolicy: opts.publicationPolicy,
              mergeGuard,
              privateTermsGuard,
              runSignal: abort.signal,
              onAudit: bashAudit,
              background: (backgroundShells = makePiBackgroundShells({
                cwd,
                env: commandEnv,
                remote,
                onAudit: bashAudit,
              })),
            }),
            ...makePiBackgroundShellTools({
              shells: backgroundShells,
              runSignal: abort.signal,
            }),
          );
          break;
      }
    }
    const guidanceDiscovery = createPiGuidanceDiscovery({
      workspaceRoot: cwd,
      readText: async (absPath) => {
        try {
          const buf = await guardedOps.read.readFile(absPath);
          return buf.toString("utf-8");
        } catch {
          return null;
        }
      },
      listGlob: async (pattern, baseDir) =>
        guardedOps.find.glob(pattern, baseDir, { ignore: [], limit: 64 }),
    });
    const resourceLocks = new PiResourceLockManager();
    const customTools = piSteeringBoundaryTools(
      piSecretRedactionTools(
        piExecutorHealthTools(
          piSkillUnlockTools(
            piGuidanceDiscoveryTools(
              piResourceLockTools(baseCustomTools, resourceLocks, cwd),
              guidanceDiscovery,
            ),
            mcpBridge,
          ),
          {
            onWarning: (warning) => {
              try {
                appendRunLines([
                  transcriptLineRunnerNotice(warning.summary, { tone: "warn" }),
                ]);
              } catch {}
            },
          },
        ),
      ),
      () => steeringBoundaryPending,
    );
    // Codemode only orchestrates the tools above, so a run without any has
    // nothing for a script to call.
    const codemode = customTools.length > 0;

    // What the loop reads from the checkout itself (AGENTS.md, local
    // instructions, the checkout's skills). A Sandbox checkout is mirrored
    // here first, and every path the model sees maps back to the Sandbox.
    const context = remote
      ? await mirrorRemoteContext(
          remote,
          `${PI_STATE_DIR}/remote-context/${sanitizeId(unifiedSessionId || runKey)}`,
        )
      : { dir: cwd, toRemote: (path: string) => path };
    const instructions = buildRunInstructions({
      isAsk,
      isScratch,
      isRepoLess: !cwdRepo,
      reposNote: opts.reposNote,
      prReviewer: opts.prReviewer,
      // Only tell the run about a read token it actually holds; a refused
      // mint already warned in the server log.
      readRepos: githubEnv.GH_READ_TOKEN ? opts.readRepos : undefined,
      // Same host-awareness as the previous runner runner: code.storage repos get
      // push-the-branch instructions instead of `gh pr create`.
      repoHost: isScratch ? undefined : cwdRepo?.host,
      publicRepo,
      localInstructions: await readLocalInstructions(context.dir),
      modelAdaptation: isAsk
        ? undefined
        : modelPromptAdaptation(parsed.providerID, parsed.modelID),
      stripeApprovalsNote: stripeApprovals
        ? stripeApprovalsNote(policy.unattended)
        : undefined,
      inProcessMcp: opts.inProcessMcp,
      sandboxed: !!remote || process.env.OPENSESSION_SANDBOX === "1",
      hasSession: !!journal?.osSessionId,
    });

    // The resolution of the `tools` scope runOnModel already logged: what
    // this engine actually put in front of the model. Pi assembles its tool
    // list in-process rather than declaring it in an engine config, so this
    // record is the only account of it (previous runner's equivalent can be read
    // back from its config file). Recorded once per session, then again only
    // when the content hash moves.
    await logStandingJson({
      sessionId: unifiedSessionId,
      turnId: opts.promptEntryId || opts.startToken,
      source: "mcp-servers",
      value: {
        engine: "pi",
        // Same contract as the choke point's: a non-array scope reads as
        // "all" and must never be spread.
        mcpScope: Array.isArray(mcpServers)
          ? [...mcpServers].sort()
          : (mcpServers ?? "all"),
        inProcess: Object.keys(opts.inProcessMcp || {}).sort(),
        // Post-policy catalog: denied ids are dropped before a definition is
        // ever built (pi-mcp-bridge), so these are the MCP tools the model
        // can actually reach through the two discovery tools.
        mcpTools: mcpBridge.tools.map((t) => t.name).sort(),
        discovery: mcpBridge.discoveryTools.map((t) => t.name).sort(),
        direct: mcpBridge.directTools.map((t) => t.name).sort(),
        // Pi's local tools are enabled by name and every name is backed by a
        // guarded custom definition (see the enabled-name list above).
        local: [...localTools].sort(),
        strip: Object.keys(policy.disables).sort(),
      },
    });
    await logStandingContext({
      sessionId: unifiedSessionId,
      turnId: opts.promptEntryId || opts.startToken,
      source: "instructions",
      content: instructions,
    });

    const agentDir = `${PI_STATE_DIR}/agent`;
    const sessionDir = `${PI_STATE_DIR}/sessions/${sanitizeId(unifiedSessionId || runKey)}`;
    await fsMkdir(agentDir, { recursive: true });
    await fsMkdir(sessionDir, { recursive: true });

    // Pi's `auto` transport tries the experimental ChatGPT WebSocket first.
    // A mid-response 1006 cannot safely fall back in-place after output has
    // streamed, so Pi has to replay the whole LLM step through its visible
    // auto-retry path. Start subscription-backed Codex turns on SSE instead:
    // it keeps the same session prompt-cache key without the fragile persistent
    // socket. Raw OpenAI API keys use Pi's ordinary provider and retain its
    // default transport selection.
    //
    // Pi's prompt-cache warming (on by default since 0.86) replays the last
    // request with a one-token cap during long tool runs. Keep it off: the
    // in-process Anthropic provider would run each replay as a full Claude
    // Agent SDK turn, and subscription accounts would spend quota on it.
    //
    // A large context window is compacted at a fixed size instead of at pi's
    // default, which lets it fill to within 16K of the ceiling (pi-context.ts).
    // Scoped to this run's model so a mid-session model change keeps its own.
    // A session that asks to stay small (the Desk) compacts much earlier and
    // keeps less of its recent history verbatim.
    const compactionReserve = piCompactionReserveTokens(
      piModel.contextWindow,
      opts.compaction?.atTokens,
    );
    const keepRecentTokens = opts.compaction?.keepRecentTokens;
    const settingsManager = sdk.SettingsManager.inMemory({
      cacheWarming: "off",
      ...(binding.usesOpenaiOAuth ? { transport: "sse" as const } : {}),
      ...(compactionReserve || keepRecentTokens
        ? {
            compaction: {
              modelOverrides: {
                [`${piModel.provider}/${piModel.id}`]: {
                  ...(compactionReserve
                    ? { reserveTokens: compactionReserve }
                    : {}),
                  ...(keepRecentTokens ? { keepRecentTokens } : {}),
                },
              },
            },
          }
        : {}),
    });
    const workspaceRoot = resolve(context.dir);
    const loader = new sdk.DefaultResourceLoader({
      cwd: context.dir,
      agentDir,
      settingsManager,
      // No discovered or built-in extensions. The one inline factory is pi's
      // codemode tool (piCodemodeExtension).
      noExtensions: true,
      extensionFactories: codemode
        ? [piCodemodeExtension(sdk, () => steeringBoundaryPending)]
        : [],
      // Pi's own skill resolution stays off, like extensions and themes. A
      // turn loads the allowlist in skill-paths.ts: what this server ships,
      // plus the session checkout's own skills, never whatever the host
      // account has enabled. The paths are what make it non-empty. noSkills
      // with no additionalSkillPaths loaded nothing at all, which left every
      // shipped skill dead in the product.
      noSkills: true,
      additionalSkillPaths: await skillSearchPaths(context.dir),
      // The pstack family stays loaded but invisible to the model until the
      // session turns pstack mode on (composer toggle or /pstack). A mirrored
      // Sandbox skill is presented at its Sandbox path; its local copy only
      // serves a "/name" expansion (mirrorPath).
      skillsOverride: (base) => ({
        ...base,
        skills: gatePstackSkills(
          remote
            ? base.skills.map((skill) => {
                const filePath = context.toRemote(skill.filePath);
                return filePath === skill.filePath
                  ? skill
                  : {
                      ...skill,
                      filePath,
                      baseDir: context.toRemote(skill.baseDir),
                      mirrorPath: skill.filePath,
                    };
              })
            : base.skills,
          opts.pstackMode,
        ),
      }),
      noPromptTemplates: true,
      noThemes: true,
      // Pi's context-file discovery walks every ancestor of cwd up to /
      // (plus the agentDir global) — an AGENTS.md dropped in /home/ubuntu
      // would silently join every pi system prompt on the box. Bound it to
      // the workspace: keep only cwd-level files (previous runner parity).
      agentsFilesOverride: ({ agentsFiles }) => ({
        agentsFiles: agentsFiles
          .filter((f) => {
            const p = resolve(f.path);
            return p === workspaceRoot || p.startsWith(workspaceRoot + sep);
          })
          .map((f) => ({ ...f, path: context.toRemote(f.path) })),
      }),
      systemPromptOverride: (base) =>
        assembleRunSystemPrompt({ base, cwd, instructions }),
    });
    // What the system prompt leaves out so it stays byte-identical across
    // sessions (prompt-cache sharing): session link, requester, checkout path.
    const sessionContext = buildSessionContext({
      osSessionId: journal?.osSessionId,
      cwd,
      isAsk,
      isScratch,
      repoHost: isScratch ? undefined : cwdRepo?.host,
      user,
      author,
      githubUserLogin,
      githubAccessNote: runGithubAccessNote({
        actor: githubActor,
        steered: !!opts.steeredBy,
        isCode: mode === "code",
        ownerLogin: githubUserLogin,
        hostLogin: hostGithubLogin,
      }),
      coAuthor: agentGitEnv[GIT_COAUTHOR_ENV],
      timezone: opts.inProcessMcp?.["opensession-schedule"]
        ? timezoneForUser(user)
        : undefined,
    });
    await loader.reload();

    // Resume: the journaled engine id is pi's session-header uuid — find its
    // jsonl in this unified session's dir. Not found (rotated dir, pruned
    // file) → fresh session; the store already holds the unified history and
    // Cross-engine handoff notes ride the prompt. A detached host also gets a
    // server-read seed snapshot for the resume-miss case because it must never
    // open transcripts.db itself.
    const resumePath =
      !walk.continuation && opts.sessionId
        ? await findPiSessionFile(sessionDir, opts.sessionId)
        : null;
    // Resume-miss bridge: pi's SessionManager buffers a session's jsonl until
    // its first ASSISTANT message, so a turn that died before any assistant
    // output (bridge 429 pre-token, instant cancel) journaled a piSessionId
    // that has NO file. Same engine ⇒ run-session builds no handoff note, and
    // a silently-fresh session would drop the model's context while the store
    // still shows the turns. Bridge it from the store ourselves.
    let resumeMissNote: string | null = null;
    if (
      !walk.continuation &&
      opts.sessionId &&
      !resumePath &&
      unifiedSessionId
    ) {
      try {
        const tail = (
          transcriptForwarder()
            ? opts.seedTranscriptEntries || []
            : (await transcript.readTail(unifiedSessionId, 200)).entries
        )
          // This turn's own prompt was already early-persisted — the model
          // gets it as the actual prompt, not as history.
          .filter((e) => e.id !== String(userLine.uuid));
        if (tail.length) {
          resumeMissNote = buildEngineSwitchHandoffNote({
            fromModel: model,
            fromProvider: PROVIDER,
            toProvider: PROVIDER,
            sameEngineRestart: true,
            entries: tail,
            maxEntries: 200,
            maxChars: 60_000,
          });
        }
      } catch (e) {
        console.warn("[pi-runner] resume-miss handoff build failed:", e);
      }
    }
    const sessionManager =
      walk.continuation ??
      (resumePath
        ? sdk.SessionManager.open(resumePath, sessionDir)
        : sdk.SessionManager.create(cwd, sessionDir));
    // A previous turn on this Pi session that died with its process left
    // tool calls without results and lost the reply it was streaming
    // (pi-turn-checkpoint.ts). Close those calls before the model sees the
    // session, and keep the reply for the prompt below.
    const checkpointPath = join(sessionDir, PI_TURN_CHECKPOINT_FILE);
    let turnRepair: PiTurnRepair | null = null;
    if (!walk.continuation && opts.sessionId && unifiedSessionId) {
      try {
        turnRepair = repairInterruptedPiTurn(
          resumePath ? sessionManager : null,
          await takePiTurnCheckpoint(checkpointPath, opts.sessionId),
        );
      } catch (e) {
        console.warn("[pi-runner] interrupted-turn repair failed:", e);
      }
    }

    const selectedEffort = opts.effort;
    // "none" means no reasoning at all. Left unset, Pi falls back to its
    // default thinking level, which costs a small one-shot tens of seconds.
    const thinkingLevel =
      selectedEffort === "none"
        ? ("off" as const)
        : selectedEffort && THINKING_LEVELS.has(selectedEffort)
          ? (selectedEffort as "low" | "medium" | "high" | "xhigh" | "max")
          : undefined;

    const created = await sdk.createAgentSession({
      cwd,
      agentDir,
      modelRuntime: runtime,
      model: piModel,
      ...(thinkingLevel ? { thinkingLevel } : {}),
      tools: [
        ...piToolNames(customTools),
        ...(codemode ? [PI_CODEMODE_TOOL] : []),
      ],
      customTools,
      resourceLoader: loader,
      sessionManager,
      settingsManager,
    });
    session = created.session;
    // Pi's provider supports `service_tier`, but its simple-stream adapter
    // drops that option before building the Codex request. Patch the final
    // payload instead. Restrict this to seeded ChatGPT OAuth credentials: API
    // key accounts use ordinary OpenAI billing and are not the subscription
    // fast mode exposed by the clients.
    // Ultrafast additionally needs an Ultrafast model and a Pro $500 login; any
    // other account the picker had to fall back to still runs at Fast.
    const serviceTier = binding.usesOpenaiOAuth
      ? openaiServiceTier({
          speed,
          model: parsed.modelID,
          plan: binding.openaiPlan,
        })
      : undefined;
    if (serviceTier) {
      enableOpenaiFastMode(session.agent, serviceTier);
      if (speed === "ultrafast") {
        audit({
          msg: "openai_service_tier",
          run_kind: journal?.kind,
          session_id: journal?.osSessionId,
          model: parsed.modelID,
          service_tier: serviceTier,
          plan: binding.openaiPlan,
          engine: "pi",
        });
      }
    }
    // SuperGrok turns ride the cli-chat-proxy, which rejects several stock
    // Responses fields (xai-payload.ts). Same hook, no host extension.
    if (binding.usesXaiProxy) {
      enableXaiProxyPayload(session.agent, {
        modelId: parsed.modelID,
        sessionId: unifiedSessionId || runKey,
        reasoning: piModel.reasoning,
        effortCapable: xaiSubscriptionModelEfforts(parsed.modelID).length > 0,
      });
    }
    // The first complete provider input only exists after Pi has combined its
    // base prompt with Open Session instructions, AGENTS.md, skills and active
    // tool guidance. Record it once for the collapsed transcript-start audit
    // row. Later turns can change ambient memory, but this row deliberately
    // answers what preceded the session's initial message.
    // The agent's tools are the declarations as sent, after codemode adds
    // itself and appends each tool's script signature to its description.
    if (!opts.sessionId && !walk.continuation) {
      await logStandingContext({
        sessionId: unifiedSessionId,
        turnId: opts.promptEntryId || opts.startToken,
        source: "session-start",
        content: sessionStartContext(
          session.systemPrompt,
          session.state.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          })),
        ),
      });
    }
    // previous runner appends every pending noReply steer before its next LLM step.
    // Match that behavior instead of Pi's one-message-per-step default.
    session.setSteeringMode("all");
    piSessionId = session.sessionId;
    if (unifiedSessionId) {
      checkpointWriter = createPiTurnCheckpointWriter(
        checkpointPath,
        piSessionId,
      );
    }

    // Map pi→unified BEFORE any engine-keyed append (the W1 import-first gate
    // resolves through this map; unmapped appends are dropped + degraded).
    if (unifiedSessionId)
      recordEngineSessionOwner(piSessionId, unifiedSessionId);

    // Journal upgrade: the record now carries the engine id (still no
    // serverKey — boot must take the continuation re-prompt path).
    if (journal?.osSessionId) {
      await journalSet(
        buildRunJournalRecord(opts, {
          runKey,
          osSessionId: journal.osSessionId,
          claudeSessionId: piSessionId,
          prompt,
          promptEntryId: String(userLine.uuid),
          cwd,
          mode,
          mcpServers,
          user,
          confirmTools,
          model,
          effort: opts.effort,
          fastMode: opts.fastMode,
          speed: opts.speed,
          pstackMode: opts.pstackMode,
          compaction: opts.compaction,
          accountId: opts.accountId,
          accountStrict: opts.accountStrict,
          usageCredits: opts.usageCredits,
          kind: journal.kind,
        }),
      );
    }

    // Register the engine-id alias + the steer surface on the shared handle.
    if (!registeredKeys.has(piSessionId)) {
      registeredKeys.add(piSessionId);
      activeRuns.set(piSessionId, handle);
    }
    const liveSession = session;
    // Steer contract: accept = enqueue + receipt. The transcript user line is
    // written only when the queued message is actually DELIVERED (its user
    // message_end below) — session.steer() resolves at enqueue time, so a
    // .then() would confirm nothing, and an optimistically-persisted line
    // marks an undelivered steer as said (queue-state reconciles receipts
    // against transcript user texts, so it would never be requeued). An
    // undelivered steer keeps its run-session receipt as the recovery
    // affordance — previous runner's failed-POST semantics.
    const pendingSteers: Array<{
      text: string;
      images?: ImageInput[];
      steerId?: string;
    }> = [];
    // Every touch of pi's queue goes through this chain, in call order. The
    // bookkeeping above it (pending entry, boundary flag, the caller's
    // receipt) stays synchronous; only the engine enqueue waits, because
    // staging an attachment is async and an in-process run shares the
    // gateway's event loop. Ordering the retraction rebuild on the same
    // chain means a steer still being staged is never enqueued twice, and a
    // steer retracted mid-staging is never enqueued at all.
    let engineQueue: Promise<void> = Promise.resolve();
    // Steps still to run or running. The pump below reads it before trusting
    // pi's pendingMessageCount: a steer accepted just before the prompt
    // settled may not have reached pi's queue yet.
    let engineQueueDepth = 0;
    const onEngineQueue = (step: () => Promise<void>, what: string) => {
      engineQueueDepth++;
      engineQueue = engineQueue
        .then(step)
        .catch((e) => {
          console.warn(`[pi-runner] ${what} failed:`, e);
        })
        .finally(() => {
          engineQueueDepth--;
        });
    };
    // Set when a steer cut the current response short while it was only
    // thinking. Its message_end then persists nothing: the thinking was
    // superseded, and the next response starts from the steer.
    let steerCutResponse = false;
    const interruptForSteer = () => {
      if (abort.signal.aborted) return;
      if (!interruptPiThinkingForSteer(liveSession.agent)) return;
      steerCutResponse = true;
      audit({
        ...auditBase,
        direction: "in",
        kind: "steer_interrupted_response",
      });
    };
    handle.steer = (text, images, steerId) => {
      // Same skill expansion as the prompt path. The queued step below
      // expands the text before pi sees it, so the delivery match stays
      // exact; the audit line below still records what the person typed.
      const entry = { text, images, steerId };
      const skills = loader.getSkills().skills;
      steeringBoundaryPending = true;
      pendingSteers.push(entry);
      onEngineQueue(async () => {
        // Attached images are staged into this run's scratch dir, in this
        // process, so the note names paths the engine's tools can read (see
        // prompt-attachments.ts). The pending entry holds the noted text
        // before pi ever sees it: delivery matches pi's echo against it, and
        // a retraction replays it verbatim.
        entry.text = withImagesNote(
          await expandSkillCommand(entry.text, skills),
          await stagePromptImages(
            opts.scratchDir,
            images,
            remote ? remoteAttachmentWriter(remote) : undefined,
          ),
        );
        if (!pendingSteers.includes(entry)) return; // retracted meanwhile
        await liveSession.steer(entry.text, piImages(images));
        interruptForSteer();
      }, "steer");
      audit({
        ...auditBase,
        direction: "in",
        kind: "steer_queued",
        ...summarizeText(text),
      });
    };
    handle.retractSteer = (steerId) =>
      retractPendingSteer(pendingSteers, steerId, (remaining) => {
        // Pi exposes exact delivery identity only in our wrapper. Rebuild its
        // whole queue from our richer copy so duplicate text and images keep
        // their original order while the selected id disappears. The entries
        // are read when the step runs, so one still being staged replays with
        // its final (noted) text.
        steeringBoundaryPending = remaining.length > 0;
        onEngineQueue(async () => {
          liveSession.clearQueue();
          for (const steer of remaining) {
            if (!pendingSteers.includes(steer)) continue; // delivered or retracted since
            await liveSession.steer(steer.text, piImages(steer.images));
          }
        }, "steer replay");
        audit({
          ...auditBase,
          direction: "in",
          kind: "steer_retracted",
          steer_id: steerId,
        });
      });

    // Cancellation: our registry AbortController drives session.abort().
    const onAbort = () => {
      void liveSession.abort().catch(() => {});
      // A stop reaches the commands the run left in the background too,
      // without waiting for the turn to finish unwinding.
      void backgroundShells?.dispose().catch(() => {});
    };
    if (abort.signal.aborted) onAbort();
    else abort.signal.addEventListener("abort", onAbort, { once: true });

    // ── Event pump: callback subscription → this generator's queue ──────────
    const queue: StreamEvent[] = [];
    let wake: (() => void) | null = null;
    const push = (ev: StreamEvent) => {
      if (piStreamEventRequiresAccountContinuation(ev))
        sawStreamedOutput = true;
      queue.push(ev);
      const w = wake;
      wake = null;
      w?.();
    };

    push({ type: "init", sessionId: piSessionId, provider: PROVIDER, model });

    // The phase a viewer cannot read off the transcript: a request that has
    // produced nothing yet, a tool call still being written, a compaction, a
    // retry wait. Repeats are dropped so a burst of tool events is one frame.
    let lastActivityKey = "null";
    const setActivity = (activity: RunActivity | null) => {
      const key = JSON.stringify(activity);
      if (key === lastActivityKey) return;
      lastActivityKey = key;
      push({ type: "activity", activity });
    };
    const runningTools = new Map<string, string>();
    const toolActivity = (): RunActivity | null => {
      const names = [...runningTools.values()];
      return names.length
        ? {
            kind: "tool",
            toolName: names[names.length - 1],
            count: names.length,
          }
        : null;
    };

    // What every request of this run sends before its first message, sized
    // once. The conversation's share is whatever the provider's prompt size
    // leaves over, so only the summary has to be tracked as the run goes.
    const mcpToolNames = new Set(
      [...mcpBridge.discoveryTools, ...mcpBridge.directTools].map(
        (tool) => tool.name,
      ),
    );
    let fixedContext: ReturnType<typeof estimateFixedContext> | undefined;
    let compactions = 0;
    let summaryChars = 0;
    try {
      fixedContext = estimateFixedContext({
        systemPrompt: liveSession.systemPrompt,
        instructionFiles: loader
          .getAgentsFiles()
          .agentsFiles.map((file) => file.content),
        skills: loader.getSkills().skills,
        tools: liveSession.state.tools,
        isMcpTool: (name) => mcpToolNames.has(name),
      });
      for (const entry of liveSession.sessionManager.getBranch()) {
        if (entry.type !== "compaction") continue;
        compactions++;
        summaryChars = entry.summary.length;
      }
    } catch (err) {
      console.warn("[pi-runner] context estimate failed:", err);
    }
    const describeContext = () => {
      usageTotal.context = fixedContext
        ? contextBreakdown({
            fixed: fixedContext,
            contextTokens: usageTotal.contextTokens,
            summaryChars,
            compactions,
            contextWindow: piModel.contextWindow,
            compactAt: opts.compaction?.atTokens,
          })
        : undefined;
    };
    // Engine-keyed write of the turn's user line — same uuid as the early
    // store write, so the row upserts instead of duplicating the bubble.
    appendRunLines([userLine]);

    if (turnRepair && (turnRepair.reply || turnRepair.toolResults.length)) {
      const recovered: TranscriptEntry[] = [];
      if (turnRepair.reply) {
        recovered.push(
          ...piAssistantTranscriptEntries(
            [{ type: "text", text: turnRepair.reply.text }],
            turnRepair.reply.startedAt,
            parsed.modelID,
            turnRepair.reply.id,
          ),
        );
      }
      for (const result of turnRepair.toolResults) {
        recovered.push({
          id: `${result.toolCallId}-result`,
          type: "tool_result",
          content: result.text,
          timestamp: nowIso(),
          toolUseId: result.toolCallId,
          isError: true,
        });
      }
      const calls = turnRepair.toolResults.length;
      const notice = "Previous turn interrupted";
      recovered.push({
        id: crypto.randomUUID(),
        type: "system",
        content: notice,
        noticeTone: "warn",
        timestamp: nowIso(),
      });
      persistRunEntries(recovered);
      push({ type: "runner_notice", text: notice });
      audit({
        ...auditBase,
        direction: "in",
        kind: "interrupted_turn_repaired",
        reply_chars: turnRepair.reply?.text.length ?? 0,
        tool_calls: calls,
      });
    }
    if (resumeMissNote) {
      const notice = "Couldn't resume · continuing in a fresh session";
      push({ type: "runner_notice", text: notice });
      persistRunEntries([
        {
          id: crypto.randomUUID(),
          type: "system",
          content: notice,
          noticeTone: "warn",
          timestamp: nowIso(),
        },
      ]);
    }
    // What the ENGINE receives; journal/store keep the raw prompt. Fenced the
    // way every other injection is (prompt-context.ts): the fence is what
    // makes the payload readable to the context log, and it keeps the note
    // from reading as something the human typed.
    // "/bro" (or "/skill:bro") becomes the skill's body before the engine sees
    // it. Expanded here rather than by pi for two reasons: a bare "/name"
    // works, which is what the composer's "/" menu inserts, and this text
    // stays identical to the user message pi echoes back, which the
    // steer-delivery check below compares against.
    const promptWithSkill = await expandSkillCommand(
      prompt,
      loader.getSkills().skills,
    );
    const promptForEngine = [
      wrapContext(sessionContext, "session"),
      ...(resumeMissNote ? [wrapContext(resumeMissNote, "handoff")] : []),
      ...(turnRepair?.reply
        ? [
            wrapContext(
              interruptedReplyNote(turnRepair.reply.text),
              "restart-recovery",
            ),
          ]
        : []),
      walk.continuation
        ? wrapContext(
            "The previous account reached its usage limit. Continue the unfinished task from the existing conversation and completed tool results. Do not restart the task or repeat completed actions. Finish with a reply to the user.",
            "auto-continue",
          )
        : promptWithSkill,
    ].join("\n\n");
    // Injected BELOW runOnModel's choke point, so that call never saw this
    // payload — log it here, exactly as the previous runner runner does for its own
    // same-engine-restart handoff. Re-logging is free: entry ids are
    // content-derived, so an overlap upserts one row instead of duplicating.
    if (promptForEngine !== prompt) {
      logInjectedContext({
        sessionId: unifiedSessionId,
        turnId: opts.promptEntryId || opts.startToken,
        prompt: promptForEngine,
        model,
      });
    }

    // Final assistant outcome (stopReason error/aborted → terminal error).
    let lastStopReason: string | undefined;
    let lastErrorMessage: string | undefined;
    // Renderable content blocks (real text or tool calls) of the LATEST
    // assistant message; -1 = none seen yet. Providers occasionally return a
    // well-formed completion with ZERO content blocks and stopReason "stop"
    // (2026-08-21 os-01a02486: GLM-5.3's pre-release OpenRouter route ended a
    // 10-minute turn on content:[] with all-zero usage). pi settles that as a
    // clean turn, so the session goes idle with no summary and the user has
    // to ask "done?". The pump loop retries such finishes once.
    let lastAssistantRenderableBlocks = -1;

    // Content persistence rides message_end/compaction_end. entry_appended is
    // deliberately unhandled: it fires ONLY for extension custom entries
    // (dist agent-session.js emits it solely from the extension runtime's
    // appendEntry helper), never for messages or compactions. The one
    // extension here is codemode, whose `codemode-store` entries are script
    // state for pi's own session file, not transcript content.
    const unsubscribe = session.subscribe((ev: AgentSessionEvent) => {
      try {
        checkpointWriter?.observe(ev);
        switch (ev.type) {
          case "message_start":
            // A steer queued while the request was in flight, before its
            // first token, cuts the response as soon as it starts.
            if ((ev as any).message?.role === "assistant") interruptForSteer();
            break;
          case "turn_start":
            setActivity({ kind: "waiting" });
            break;
          case "message_update": {
            const ame = (ev as any).assistantMessageEvent;
            if (ame?.type === "toolcall_start") {
              const block = ame.partial?.content?.[ame.contentIndex];
              setActivity({
                kind: "preparing",
                ...(typeof block?.name === "string" && block.name
                  ? { toolName: block.name }
                  : {}),
              });
            } else if (ame?.type === "thinking_start") {
              setActivity({ kind: "thinking" });
            } else if (ame?.type === "text_start") {
              setActivity({ kind: "writing" });
            }
            if (
              (ame?.type === "text_delta" || ame?.type === "thinking_delta") &&
              typeof ame.delta === "string"
            ) {
              // The live transcript has one prose stream. Thinking and ordinary
              // model output both ride it rather than leaving reasoning blank
              // until message_end persists the provider's separate blocks.
              push({ type: "text_chunk", text: ame.delta });
            }
            break;
          }
          case "tool_execution_start": {
            const t = ev as any;
            // A codemode script's own calls never reach pi's transcript, so
            // a live card for one would vanish on reload. The codemode
            // call's card stands for them.
            if (t.parentToolCallId) break;
            runningTools.set(
              String(t.toolCallId),
              String(t.toolName || "tool"),
            );
            setActivity(toolActivity());
            push({
              type: "tool_use",
              toolName: String(t.toolName || "tool"),
              toolInput: t.args ?? {},
              toolUseId: String(t.toolCallId),
            });
            break;
          }
          case "tool_execution_end": {
            const t = ev as any;
            if (t.parentToolCallId) break;
            runningTools.delete(String(t.toolCallId));
            // The last tool returning hands the turn back to the model.
            setActivity(toolActivity() ?? { kind: "waiting" });
            const { text, images } = contentToTextAndImages(t.result?.content);
            // `content`, not `result`: stream consumers read event.content
            // (run-session's stream_tool_result). 500-char preview like
            // previous runner — the full text reaches the store via the toolResult
            // message_end below and upserts over the streamed copy.
            push({
              type: "tool_result",
              toolUseId: String(t.toolCallId),
              content: text.length > 500 ? `${text.slice(0, 500)}...` : text,
              ...(images.length ? { images } : {}),
            });
            break;
          }
          case "message_end": {
            const msg = (ev as any).message;
            if (!msg) break;
            const ts = new Date(
              typeof msg.timestamp === "number" ? msg.timestamp : Date.now(),
            ).toISOString();
            if (msg.role === "assistant") {
              lastStopReason = msg.stopReason;
              lastErrorMessage = msg.errorMessage;
              lastAssistantRenderableBlocks = assistantRenderableBlockCount(
                msg.content,
              );
              const u = msg.usage;
              if (u && typeof u.input === "number") {
                sawUsage = true;
                usageRequests++;
                usageTotal.inputTokens += u.input || 0;
                usageTotal.outputTokens += u.output || 0;
                usageTotal.cacheReadTokens += u.cacheRead || 0;
                usageTotal.cacheCreationTokens += u.cacheWrite || 0;
                usageTotal.costUsd =
                  (usageTotal.costUsd || 0) + (u.cost?.total || 0);
                usageTotal.contextTokens =
                  (u.input || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0);
                describeContext();
                recordRequestUsage(u, msg.model, msg.timestamp);
                push({ type: "usage_snapshot", usage: { ...usageTotal } });
              }
              // Persist thinking, text, and tool calls now (messages have no
              // SDK id, while block ids are the model's and stay stable).
              // Error-stopped attempts are skipped: auto-retry replays them
              // and the terminal error carries the failure text — persisting
              // each attempt would stack duplicate partial bubbles. Aborted
              // partials DO persist (parity with pi's own jsonl).
              const cutBySteer = steerCutResponse;
              steerCutResponse = false;
              if (
                cutBySteer &&
                msg.stopReason === "aborted" &&
                !piResponseHasOutput(msg.content)
              ) {
                // Superseded thinking: keep it out of the transcript.
              } else if (msg.stopReason !== "error") {
                persistRunEntries(
                  piAssistantTranscriptEntries(msg.content, ts, parsed.modelID),
                );
              }
            } else if (msg.role === "toolResult" && msg.toolCallId) {
              const { text, images } = contentToTextAndImages(msg.content);
              persistRunEntries([
                {
                  id: `${msg.toolCallId}-result`,
                  type: "tool_result",
                  content: text,
                  timestamp: ts,
                  toolUseId: String(msg.toolCallId),
                  ...(msg.isError ? { isError: true } : {}),
                  ...(images.length ? { images } : {}),
                },
              ]);
            } else if (msg.role === "user") {
              // A user message_end is the DELIVERY signal for a steer (the
              // agent loop emits message_start/end when it injects a queued
              // steering message; the turn's own prompt also lands here and
              // is skipped — it was persisted with its stable uuid up front).
              const { text, images } = contentToTextAndImages(msg.content);
              if (text && text !== promptForEngine && text !== prompt) {
                let idx = pendingSteers.findIndex((s) => s.text === text);
                // Skill/template expansion can rewrite a queued steer's text;
                // any user message that isn't the prompt is a delivery, so
                // fall back to the oldest pending steer but persist what was
                // actually delivered.
                if (idx === -1 && pendingSteers.length > 0) idx = 0;
                if (idx !== -1) {
                  const steer = pendingSteers.splice(idx, 1)[0];
                  steeringBoundaryPending = pendingSteers.length > 0;
                  // Transcript parsing deliberately strips fenced system
                  // context. A background-wait steer can therefore be fully
                  // delivered yet leave no visible user entry for receipt
                  // reconciliation. Acknowledge the exact queue id at the
                  // engine boundary instead of making UI state infer delivery
                  // from display-sanitized transcript text.
                  if (steer.steerId) {
                    push({ type: "steer_delivered", steerId: steer.steerId });
                  }
                  audit({
                    ...auditBase,
                    direction: "in",
                    kind: "steer_injected",
                    ...summarizeText(text),
                  });
                  const srcs = images.length
                    ? images
                    : (steer.images || []).map(
                        (im) => `data:${im.mediaType};base64,${im.data}`,
                      );
                  persistRunEntries([
                    {
                      // Steering admission already wrote the visible user row.
                      // Reuse its id so engine delivery upserts that bubble
                      // instead of appending a duplicate.
                      id: steer.steerId || crypto.randomUUID(),
                      type: "user",
                      content: text,
                      timestamp: ts,
                      ...(srcs.length ? { images: srcs } : {}),
                    },
                  ]);
                }
              }
            }
            break;
          }
          case "compaction_start":
            setActivity({ kind: "compacting" });
            break;
          case "compaction_end": {
            const ce = ev as any;
            setActivity(null);
            if (!ce.aborted && ce.result?.summary) {
              compactions++;
              summaryChars = String(ce.result.summary).length;
              try {
                appendRunLines([
                  transcriptLineCompactionSummary(
                    String(ce.result.summary),
                    crypto.randomUUID(),
                    nowIso(),
                  ),
                ]);
              } catch {}
              // The summarization LLM call is billed like any other — fold it
              // so usage_snapshot/done don't under-report on exactly the most
              // expensive turns. contextTokens is left alone: it tracks live
              // conversation context and the next assistant message_end
              // re-derives it post-compaction.
              const cu = ce.result.usage;
              if (cu && typeof cu.input === "number") {
                sawUsage = true;
                usageRequests++;
                usageTotal.inputTokens += cu.input || 0;
                usageTotal.outputTokens += cu.output || 0;
                usageTotal.cacheReadTokens += cu.cacheRead || 0;
                usageTotal.cacheCreationTokens += cu.cacheWrite || 0;
                usageTotal.costUsd =
                  (usageTotal.costUsd || 0) + (cu.cost?.total || 0);
                recordRequestUsage(cu, undefined, undefined);
                push({ type: "usage_snapshot", usage: { ...usageTotal } });
              }
            }
            break;
          }
          case "auto_retry_start": {
            const r = ev as any;
            const errText = String(r.errorMessage || "");
            if (isPiUsageLimitShape(errText, parsed.providerID)) {
              // Usage-limit shapes mean the pool can't serve right now —
              // retrying only delays the fallback walk. abortRetry() cancels
              // the backoff sleep; the microtask matters: the SDK arms the
              // retry AbortController right AFTER emitting this event, so a
              // synchronous call would find nothing to abort.
              queueMicrotask(() => {
                try {
                  liveSession.abortRetry();
                } catch {}
              });
            } else {
              // Make the silent wait visible — pi retries transient provider
              // errors (3x, exponential from 2s) with no output in between.
              setActivity({
                kind: "retrying",
                attempt: Number(r.attempt) || 1,
                maxAttempts: Number(r.maxAttempts) || 1,
                retryAt: Date.now() + (Number(r.delayMs) || 0),
              });
              // The provider's own words go to the log, not the transcript:
              // the live status already counts the attempts down, so one
              // short line per streak is all a reader needs to explain it.
              console.warn(
                `[pi-runner] retry ${r.attempt}/${r.maxAttempts} in ${Math.round(
                  (r.delayMs || 0) / 1000,
                )}s: ${errText.slice(0, 300)}`,
              );
              if ((Number(r.attempt) || 1) === 1) {
                const notice = "Model error · retrying";
                push({ type: "runner_notice", text: notice });
                persistRunEntries([
                  {
                    id: crypto.randomUUID(),
                    type: "system",
                    content: notice,
                    noticeTone: "info",
                    timestamp: nowIso(),
                  },
                ]);
              }
            }
            break;
          }
          case "auto_retry_end":
            setActivity(null);
            break;
          case "agent_settled":
            sawSettled = true;
            setActivity(null);
            break;
        }
      } catch (err) {
        console.warn("[pi-runner] event mapping failed:", err);
      }
    });

    // prompt() resolves after the full accepted run (steers + retries
    // included) — the authoritative end; pre-flight failures reject. A cancel
    // that landed before this point must not start the run at all —
    // session.abort() only stops a run already in flight.
    let promptOutcome: { ok: boolean; error?: unknown } | null = null;
    const settlePrompt = (outcome: { ok: boolean; error?: unknown }) => {
      promptOutcome = outcome;
      // Same tick as the outcome, BEFORE the pump wakes: steers accepted from
      // here on could only queue into a settling/soon-disposed session, so
      // steerPiRun must return false and let run-session queue them for the
      // next turn instead.
      handle.steer = undefined;
      const w = wake;
      wake = null;
      w?.();
    };
    if (abort.signal.aborted) {
      promptOutcome = { ok: true };
      handle.steer = undefined;
    } else {
      void session
        .prompt(promptForEngine, {
          images: walk.continuation ? undefined : piImages(opts.images),
          expandPromptTemplates: false,
        })
        .then(
          () => settlePrompt({ ok: true }),
          (e: unknown) => settlePrompt({ ok: false, error: e }),
        );
    }

    // Tail-race drain budget: a steer accepted between the agent loop's final
    // steering poll and settlePrompt sits in the in-memory queue that
    // dispose() would discard — while steerPiRun already returned true and
    // run-session dropped the message from its own queue. Drive it through a
    // real continuation run (the same agent.continue() the SDK uses for
    // agent_end-queued messages; the constructor-lifetime event subscription
    // keeps streaming/persisting) instead of losing it.
    let steerDrains = 0;
    // One bounded continuation for an empty final completion (see
    // lastAssistantRenderableBlocks). The nudge is fenced like every other
    // injection, so the transcript never shows it as a user bubble.
    let emptyFinishRetries = 0;
    while (true) {
      while (queue.length) yield queue.shift()!;
      if (promptOutcome) {
        if (engineQueueDepth > 0) {
          // An accepted steer is still being staged, so pi's queue count is
          // not final yet. steerPiRun already told the caller "accepted";
          // finishing now would drop it silently. Wait for the chain, then
          // re-read everything (more steers may have joined meanwhile).
          await engineQueue;
          continue;
        }
        if (
          promptOutcome.ok &&
          !abort.signal.aborted &&
          liveSession.pendingMessageCount > 0 &&
          steerDrains < 2
        ) {
          steerDrains++;
          promptOutcome = null;
          void Promise.resolve()
            .then(() => liveSession.agent.continue())
            .then(
              () => settlePrompt({ ok: true }),
              (e: unknown) => settlePrompt({ ok: false, error: e }),
            );
          continue;
        }
        if (
          promptOutcome.ok &&
          !abort.signal.aborted &&
          emptyFinishRetries < 1 &&
          lastStopReason === "stop" &&
          lastAssistantRenderableBlocks === 0
        ) {
          emptyFinishRetries++;
          const notice = "Empty reply · asking again";
          push({ type: "runner_notice", text: notice });
          promptOutcome = null;
          void session
            .prompt(wrapContext(EMPTY_REPLY_RETRY_PROMPT, "auto-continue"), {
              expandPromptTemplates: false,
            })
            .then(
              () => settlePrompt({ ok: true }),
              (e: unknown) => settlePrompt({ ok: false, error: e }),
            );
          continue;
        }
        break;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
    while (queue.length) yield queue.shift()!;
    unsubscribe();
    if (pendingSteers.length > 0) {
      // Accepted but never delivered (drain budget exhausted or the run
      // failed): no transcript line was written, so on the failure paths the
      // receipt survives as the recovery affordance; on a done terminal the
      // loss is at least audited instead of silent.
      audit({
        ...auditBase,
        direction: "out",
        kind: "steer_undelivered",
        count: pendingSteers.length,
      });
    }

    // ── Terminal (at most one; user cancels end with none) ──────────────────
    const failed: { ok: boolean; error?: unknown } = promptOutcome!;
    if (
      failed.ok &&
      lastStopReason === "stop" &&
      lastAssistantRenderableBlocks === 0
    ) {
      // The retry (if it ran) also came back empty — never end silently on a
      // provider glitch; leave a visible chip explaining the missing reply.
      persistRunEntries([
        {
          id: crypto.randomUUID(),
          type: "system",
          content: "Empty reply · send a message to continue",
          noticeTone: "warn",
          timestamp: nowIso(),
        },
      ]);
    }
    if (abort.signal.aborted) {
      // User cancel ends QUIETLY — no terminal event, the generator just
      // returns (previous runner-runner's MessageAbortedError exemption). A terminal
      // error here would take run-session's full failure path: a persisted
      // "Run failed" chip, lastRunError/Needs-input state, and a parent
      // notified its worker FAILED because a human pressed Stop. The finally
      // records the cancelled audit closer and clears the journal; the
      // already-fired session.abort() stopped the engine.
      reachedTerminal = true;
      return;
    }
    // Usage-limit terminal on a pi/openai run: sideline the picked codex
    // account BEFORE yielding, so the fallback walk's next hop (and every
    // other engine's pick) skips it — shared sideline state with previous runner,
    // same per-(account, model) key.
    const sidelineOnUsageLimit = (usageLimit: boolean) => {
      if (usageLimit && sidelineableAccount) {
        sidelineAccount(sidelineableAccount);
      }
    };
    let terminal: StreamEvent;
    let terminalUsageLimit = false;
    if (!failed.ok) {
      const message = String((failed.error as Error)?.message || failed.error);
      const usageLimit = isPiUsageLimitShape(message, parsed.providerID);
      terminalUsageLimit = usageLimit;
      sidelineOnUsageLimit(usageLimit);
      terminal = {
        type: "error",
        content: piErrorContent(message, parsed.providerID),
        provider: PROVIDER,
        model,
        ...(sawUsage ? { usage: { ...usageTotal } } : {}),
        ...(usageLimit ? { usageLimitExhausted: true } : {}),
      };
    } else if (lastStopReason === "error" || lastStopReason === "aborted") {
      const message =
        lastErrorMessage || `run ended with stopReason ${lastStopReason}`;
      const usageLimit = isPiUsageLimitShape(message, parsed.providerID);
      terminalUsageLimit = usageLimit;
      sidelineOnUsageLimit(usageLimit);
      terminal = {
        type: "error",
        content: piErrorContent(message, parsed.providerID),
        provider: PROVIDER,
        model,
        ...(sawUsage ? { usage: { ...usageTotal } } : {}),
        ...(usageLimit ? { usageLimitExhausted: true } : {}),
      };
    } else {
      terminal = {
        type: "done",
        sessionId: piSessionId,
        result: session.getLastAssistantText() || undefined,
        provider: PROVIDER,
        model,
        ...(sawUsage ? { usage: { ...usageTotal } } : {}),
      };
    }
    // Rotate rather than end the turn. This is the COMMON half of the walk:
    // a provider usage limit normally arrives as an in-band terminal (pi's
    // own error result), not as a throw, so without this the openai walk
    // would only ever engage on pre-init failures. A mid-turn limit retains
    // the native session so the next account continues completed work.
    if (terminalUsageLimit && takeAccountRotation(String(terminal.content))) {
      return;
    }
    reachedTerminal = true;
    endTurn({
      ok: terminal.type === "done",
      pi_session_id: piSessionId,
      saw_settled: sawSettled,
      ...usageAuditFields(),
      ...(terminal.type === "done" ? {} : { error: terminal.content }),
    });
    yield terminal;
  } catch (e: any) {
    if (abort.signal.aborted) {
      // A cancel that surfaced as a throw (abort mid-setup) is still a user
      // cancel — same quiet end as the terminal branch above.
      reachedTerminal = true;
      return;
    }
    const message: string = e?.message || String(e);
    // Honor the flag on pre-init throws (dry pool, expired seed): their
    // distinctive text never matches the classifier — previous runner-runner's
    // catch parity.
    const usageLimit =
      e?.usageLimitExhausted === true ||
      isPiUsageLimitShape(message, parsed.providerID);
    // Sideline ONLY on provider-attributed exhaustion (the explicit flag).
    // A classifier match alone is not enough here: this catch also sees
    // non-provider throws from the run body (fs, journal, SDK init), and a
    // stray shape in one of those must not sideline a healthy account for
    // 60 min across both engines. The in-band terminal branches (provider
    // messages only) keep classifier-driven sidelines.
    if (e?.usageLimitExhausted === true && sidelineableAccount) {
      sidelineAccount(sidelineableAccount);
    }
    // Rotate rather than end the turn. Gated on the explicit flag for the
    // same reason the sideline above is: this catch also sees non-provider
    // throws from the run body (fs, journal, SDK init), and a stray
    // usage-limit shape in one of those must not burn a healthy account.
    if (e?.usageLimitExhausted === true && takeAccountRotation(message)) return;
    reachedTerminal = true;
    endTurn({
      ok: false,
      pi_session_id: piSessionId,
      ...usageAuditFields(),
      error: message,
    });
    yield {
      type: "error",
      content: piErrorContent(message, parsed.providerID),
      provider: PROVIDER,
      model,
      ...(sawUsage ? { usage: { ...usageTotal } } : {}),
      ...(usageLimit ? { usageLimitExhausted: true } : {}),
    };
  } finally {
    endTurn({
      ok: false,
      pi_session_id: piSessionId,
      ...usageAuditFields(),
      status: abort.signal.aborted ? "cancelled" : "abandoned",
    });
    // Consumer teardown without a terminal (hot-reload chaos, shutdown):
    // nothing survives a restart, so stop the orphaned in-process turn
    // instead of letting it burn tokens with no consumer.
    if (!reachedTerminal && session) {
      try {
        void session.abort();
      } catch {}
    }
    // Mirrors the run journal below: only a turn torn down mid-run (or a
    // process that never reaches here) leaves a checkpoint to recover from.
    if (checkpointWriter) {
      await (reachedTerminal || abort.signal.aborted
        ? checkpointWriter.discard()
        : checkpointWriter.flush());
    }
    if (githubRefreshTimer) clearInterval(githubRefreshTimer);
    // Background commands belong to this run: stop what it left running.
    if (backgroundShells) {
      try {
        await backgroundShells.dispose();
      } catch {}
    }
    if (mcpRuntime) {
      try {
        await mcpRuntime.close();
      } catch {}
    }
    if (session) {
      try {
        session.dispose();
      } catch {}
    }
    walk.cancelled ||= abort.signal.aborted;
    for (const key of registeredKeys) {
      if (activeRuns.get(key) === handle) activeRuns.delete(key);
    }
    // Journal survives ONLY a mid-turn teardown (boot's continuation
    // re-prompt); a reached terminal or a user cancel clears it.
    if (journal?.osSessionId && (reachedTerminal || abort.signal.aborted)) {
      journalClear(runKey);
    }
  }
}

// ── Scripted smoke harness ───────────────────────────────────────────────────

/** Cheap + widest designated-account coverage on the bridge. */
const SMOKE_MODEL = "pi/anthropic/claude-sonnet-5-5";

export interface PiSmokeResult {
  /** True only for a real turn that reached `done` in time — or an explicit
   *  dryRun probe with the engine enabled. */
  ok: boolean;
  reason?: string;
  /** Throwaway unified session id (`os-test-pi-*`): never gets a session
   *  file, so it can't appear in the UI session list. */
  sessionId: string;
  text: string;
  usage?: TurnUsage;
  durationMs: number;
  enabled: boolean;
  dryRun: boolean;
  engineSessionId?: string;
  model: string;
  eventTypes: string[];
  error?: string;
  timedOut: boolean;
  /** transcript_events rows for the throwaway session after the turn — proves
   *  the store-write path end to end; 0 on dry runs. */
  storeRows: number;
}

/**
 * One tiny scripted turn against a throwaway `os-test-pi-*` session id
 * (mirrors runClaudeDirectSmokeTurn). Config-gated on piEngineEnabled() — with
 * the engine disabled this is a pure dry run: runPi yields its config-gate
 * error before touching the bridge or the SDK. The "pi-smoke" journal kind
 * passes the run gate only while the module-scoped bypass is armed here.
 * Never throws; real turns are wall-capped via cancelPiRun.
 */
export async function runPiSmokeTurn(
  opts: {
    dryRun?: boolean;
    timeoutMs?: number;
    prompt?: string;
    model?: string;
  } = {},
): Promise<PiSmokeResult> {
  const prompt = opts.prompt || "Reply with exactly the single word: ok";
  const timeoutMs = Math.max(
    5_000,
    Math.min(opts.timeoutMs ?? 120_000, 600_000),
  );
  // Optional model override so the smoke can exercise either provider path
  // (pi/anthropic via the bridge, pi/openai via the codex pool). A provided
  // id that doesn't parse is an explicit error, never a silent fallback —
  // an operator probing pi/openai must not read a default-model turn as
  // proof the openai path works.
  if (opts.model && !parsePiModel(opts.model)) {
    return {
      ok: false,
      enabled: piEngineEnabled(),
      dryRun: !!opts.dryRun,
      reason: `not a pi/<provider>/<model> id: ${opts.model}`,
      sessionId: "",
      model: opts.model,
      eventTypes: [],
      text: "",
      timedOut: false,
      durationMs: 0,
      storeRows: 0,
    };
  }
  const smokeModel = opts.model || SMOKE_MODEL;
  const enabled = piEngineEnabled();
  const sessionId = `os-test-pi-${Date.now().toString(36)}`;
  const started = Date.now();
  const storeRowsFor = async (id: string): Promise<number> => {
    try {
      return await transcript.getLastSeq(id);
    } catch {
      return 0;
    }
  };

  if (enabled && opts.dryRun) {
    return {
      ok: true,
      enabled,
      dryRun: true,
      reason:
        "dry run requested — engine is enabled but no turn was executed (no bridge, no SDK)",
      sessionId,
      model: smokeModel,
      eventTypes: [],
      text: "",
      timedOut: false,
      durationMs: Date.now() - started,
      storeRows: 0,
    };
  }

  const cwd = `${PI_STATE_DIR}/smoke`;
  if (enabled) {
    await fsMkdir(cwd, { recursive: true }).catch(() => {});
  }
  const eventTypes: string[] = [];
  let text = "";
  let error: string | undefined;
  let usage: TurnUsage | undefined;
  let engineSessionId: string | undefined;
  let done = false;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    cancelPiRun(sessionId);
  }, timeoutMs);
  smokeGateBypass++;
  try {
    for await (const ev of runPi(
      {
        prompt,
        cwd,
        mode: "ask",
        mcpServers: [],
        journal: { osSessionId: sessionId, kind: "pi-smoke" },
      },
      smokeModel,
    )) {
      eventTypes.push(ev.type);
      if (ev.type === "init") engineSessionId = ev.sessionId;
      if (ev.type === "text_chunk") text += ev.text || "";
      if (ev.type === "error") error = ev.content;
      if (ev.type === "done") {
        usage = ev.usage;
        done = true;
      }
    }
  } catch (e) {
    // runPi yields errors rather than throwing; belt-and-braces so the admin
    // route can never blow up off this path.
    error = String((e as Error)?.message || e);
  } finally {
    smokeGateBypass--;
    clearTimeout(timer);
  }
  return {
    ok: done && !timedOut && !error,
    enabled,
    dryRun: !enabled,
    reason: !enabled
      ? `The Pi engine is disabled (${piConfigPath()} missing or enabled:false). The gate error below is the expected dry-run result; no bridge or SDK use happened`
      : timedOut
        ? `smoke turn exceeded the ${timeoutMs}ms wall cap and was cancelled`
        : undefined,
    sessionId,
    engineSessionId,
    model: smokeModel,
    eventTypes,
    text,
    error,
    usage,
    timedOut,
    durationMs: Date.now() - started,
    // Store rows prove the write path for REAL turns only; the disabled dry
    // path must not open the transcript store at all (a test/scratch process
    // would otherwise cold-open the live DB just to read a zero).
    storeRows: enabled ? await storeRowsFor(sessionId) : 0,
  };
}
