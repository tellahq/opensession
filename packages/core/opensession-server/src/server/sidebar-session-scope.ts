import {
  catalogDocuments,
  catalogNamespaceWriteCount,
} from "./catalog-documents";
import { documentField } from "./shared/catalog-user-store";
import { canonicalRepoId, defaultRepo } from "./config";
import { getHides } from "./hides";
import { getLanes } from "./lanes";
import { listMentions } from "./mentions";
import { getPins } from "./pins";
import { getSnoozes } from "./snoozes";
import { userMatchesAny } from "./shared/user-mappings";
import type { SessionPrRef, UnifiedSession } from "./types";
import type { Workspace } from "./workspaces";

export interface SidebarSessionScope {
  user: string;
  person: string;
  repo: string;
  autoCreated: "show" | "hide";
  selectedSessionId?: string;
  selectedWorkspaceId?: string;
}

interface AutomationAudience {
  owner?: string;
  repo?: string;
  workspaceRepo?: string;
}

export interface SidebarScopeSession extends UnifiedSession {
  waitingForInput?: boolean;
  queuedCount?: number;
}

type SidebarScopeWorkspace = Pick<Workspace, "createdBy" | "repo"> & {
  /** Collaborator first names; each sees the workspace as their own. */
  collaborators?: string[];
};

export interface SidebarSessionScopeContext {
  pins: Set<string>;
  lanes: Set<string>;
  snoozes: Set<string>;
  hides: Set<string>;
  mentions: Set<string>;
  workspaces: Map<string, SidebarScopeWorkspace>;
  automations: Map<string, AutomationAudience>;
  defaultRepo: string;
}

const MAX_QUERY_VALUE_LENGTH = 256;
export const TEAM_ACTIVITY_RECENT_MS = 15 * 60 * 1000;

function cleanQueryValue(value: string | null): string | undefined {
  const clean = value?.trim();
  return clean && clean.length <= MAX_QUERY_VALUE_LENGTH ? clean : undefined;
}

/** Parse the opt-in sidebar projection. The ordinary endpoint stays unchanged. */
export function parseSidebarSessionScope(
  params: URLSearchParams,
  user: string,
): SidebarSessionScope | null {
  if (params.get("view") !== "sidebar") return null;
  const cleanUser = user.trim();
  if (!cleanUser) return null;
  const autoCreated = params.get("autoCreated") === "show" ? "show" : "hide";
  return {
    user: cleanUser,
    person: cleanQueryValue(params.get("person")) || "me",
    repo: cleanQueryValue(params.get("repo")) || "all",
    autoCreated,
    ...(cleanQueryValue(params.get("session"))
      ? { selectedSessionId: cleanQueryValue(params.get("session")) }
      : {}),
    ...(cleanQueryValue(params.get("workspace"))
      ? { selectedWorkspaceId: cleanQueryValue(params.get("workspace")) }
      : {}),
  };
}

export function sidebarSessionScopeKey(scope: SidebarSessionScope): string {
  return [
    "sidebar",
    scope.user.toLowerCase(),
    scope.person.toLowerCase(),
    scope.repo,
    scope.autoCreated,
    scope.selectedSessionId || "",
    scope.selectedWorkspaceId || "",
  ].join("\u0000");
}

function stringField(value: unknown, field: string): string | undefined {
  const entry = documentField(value, field);
  return typeof entry === "string" ? entry : undefined;
}

interface AutomationAudienceRow {
  id: string;
  name?: string;
  owner?: string;
  repo?: string;
  workspaceId?: string;
}

/**
 * How long a read of every automation definition answers sidebar scoping.
 * Every live row update consults it for each viewing person, and reading and
 * parsing the whole namespace each time was the largest share of gateway
 * thread time. This process's own automation writes drop it at once; the TTL
 * only bounds how long another process's edit can go unseen.
 */
const AUTOMATION_AUDIENCE_TTL_MS = 10_000;
let automationAudience:
  | {
      rows: Promise<AutomationAudienceRow[]>;
      writes: number;
      expiresAt: number;
    }
  | undefined;

function automationAudienceRows(): Promise<AutomationAudienceRow[]> {
  const writes = catalogNamespaceWriteCount("automations");
  const now = Date.now();
  if (
    automationAudience &&
    automationAudience.writes === writes &&
    automationAudience.expiresAt > now
  )
    return automationAudience.rows;
  const rows = catalogDocuments("automations")
    .list()
    .then((definitions) =>
      definitions.map(({ key, value }) => ({
        id: stringField(value, "id") ?? key,
        name: stringField(value, "name"),
        owner: stringField(value, "owner"),
        repo: stringField(value, "repo"),
        workspaceId: stringField(value, "workspaceId"),
      })),
    );
  const entry = {
    rows,
    writes,
    expiresAt: now + AUTOMATION_AUDIENCE_TTL_MS,
  };
  automationAudience = entry;
  // A failed read must not be served for the rest of the window.
  rows.catch(() => {
    if (automationAudience === entry) automationAudience = undefined;
  });
  return rows;
}

/** Test seam: forget the cached automation audience. */
export function __resetAutomationAudienceForTest(): void {
  automationAudience = undefined;
}

/**
 * Session ids the user put in their own sidebar: a personal lane ("Add to
 * sidebar") or a pin. The live list bounds automation history to each
 * automation's newest runs, so a claimed older run has to be named to stay.
 */
export async function sidebarClaimedSessionIds(
  user: string,
): Promise<string[]> {
  const [lanes, pins] = await Promise.all([getLanes(user), getPins(user)]);
  return [...new Set([...Object.keys(lanes), ...pins])];
}

/** Read catalog-owned overlays. This path has no file or SQLite fallback. */
export async function loadSidebarSessionScopeContext(
  scope: SidebarSessionScope,
  sessions: readonly UnifiedSession[],
): Promise<SidebarSessionScopeContext> {
  const [automationRows, pins, lanes, snoozes, hides, mentions] =
    await Promise.all([
      automationAudienceRows(),
      getPins(scope.user),
      getLanes(scope.user),
      getSnoozes(scope.user),
      getHides(scope.user),
      listMentions(scope.user),
    ]);
  const workspaceIds = [
    ...new Set(
      [
        ...sessions.map((session) => session.workspaceId),
        ...automationRows.map((automation) => automation.workspaceId),
      ].filter((id): id is string => !!id),
    ),
  ];
  const workspaces = new Map<string, SidebarScopeWorkspace>();
  for (const { key, value } of await catalogDocuments("workspaces").getMany(
    workspaceIds,
  )) {
    if (
      stringField(value, "id") === undefined ||
      stringField(value, "name") === undefined
    )
      continue;
    const repo = stringField(value, "repo");
    const collaborators = documentField(value, "collaborators");
    const collaboratorNames = Array.isArray(collaborators)
      ? collaborators
          .map((entry) => stringField(entry, "name"))
          .filter((name): name is string => !!name)
      : [];
    workspaces.set(key, {
      createdBy: stringField(value, "createdBy") ?? "",
      ...(collaboratorNames.length ? { collaborators: collaboratorNames } : {}),
      repo:
        repo === "auto"
          ? defaultRepo().id
          : repo
            ? canonicalRepoId(repo)
            : undefined,
    });
  }
  const automations = new Map<string, AutomationAudience>();
  for (const automation of automationRows) {
    const audience = {
      owner: automation.owner,
      repo: automation.repo,
      workspaceRepo: automation.workspaceId
        ? workspaces.get(automation.workspaceId)?.repo
        : undefined,
    };
    automations.set(automation.id, audience);
    if (automation.name) automations.set(automation.name, audience);
  }
  return {
    pins: new Set(pins),
    lanes: new Set(Object.keys(lanes)),
    snoozes: new Set(Object.keys(snoozes)),
    hides: new Set(Object.keys(hides)),
    mentions: new Set(mentions.map((mention) => mention.sessionId)),
    workspaces,
    automations,
    defaultRepo: defaultRepo().id,
  };
}

function personMatches(
  value: string | null | undefined,
  person: string,
): boolean {
  return !!value && userMatchesAny(value, [person]);
}

/** The person created the session's workspace or collaborates on it. */
function workspaceIncludesPerson(
  session: UnifiedSession,
  person: string,
  context: SidebarSessionScopeContext,
): boolean {
  const workspace = session.workspaceId
    ? context.workspaces.get(session.workspaceId)
    : undefined;
  return (
    !!workspace &&
    (personMatches(workspace.createdBy, person) ||
      (workspace.collaborators || []).some((name) =>
        personMatches(name, person),
      ))
  );
}

function sessionGroupKey(session: UnifiedSession): string {
  if (session.workspaceId) return `workspace:${session.workspaceId}`;
  if (session.worktreeDir?.includes("/worktrees/"))
    return `wt:${session.worktreeDir}`;
  return session.id;
}

function sessionMatchesRepo(
  session: UnifiedSession,
  scope: SidebarSessionScope,
  context: SidebarSessionScopeContext,
): boolean {
  if (scope.repo === "all") return true;
  const workspaceRepo = session.workspaceId
    ? context.workspaces.get(session.workspaceId)?.repo
    : undefined;
  if (workspaceRepo === scope.repo) return true;
  if (session.repoLess) return false;
  return (session.repo || context.defaultRepo) === scope.repo;
}

function automationMatchesScope(
  session: UnifiedSession,
  scope: SidebarSessionScope,
  context: SidebarSessionScopeContext,
): boolean {
  const automation = context.automations.get(session.automation || "") || {};
  if (scope.repo !== "all") {
    const repo = automation.repo || context.defaultRepo;
    if (repo !== scope.repo && automation.workspaceRepo !== scope.repo)
      return false;
  }
  if (scope.person === "everyone") return true;
  if (scope.person === "unassigned") return false;
  const person = scope.person === "me" ? scope.user : scope.person;
  if (scope.person === "me" && person.toLowerCase() === "anonymous")
    return true;
  const owner = automation.owner?.trim();
  if (!owner) return person.toLowerCase() === "agent";
  const a = owner.toLowerCase();
  const b = person.toLowerCase();
  return a === b || a.startsWith(b) || b.startsWith(a);
}

function requestInvolvesPerson(
  session: UnifiedSession,
  person: string,
): boolean {
  const request = session.reviewRequest;
  if (
    request &&
    (personMatches(request.by, person) ||
      personMatches(request.to, person) ||
      (request.recipients || []).some((recipient) =>
        personMatches(recipient, person),
      ))
  )
    return true;
  return (session.prReviewRequested || []).some((reviewer) =>
    personMatches(reviewer, person),
  );
}

function isAutoCreatedGroup(sessions: readonly UnifiedSession[]): boolean {
  const ordinary = sessions.filter((session) => !session.automation);
  return (
    ordinary.length > 0 &&
    ordinary.every((session) =>
      [session.createdBy, session.startedBy].some(
        (person) => person?.trim().toLowerCase() === "automation",
      ),
    )
  );
}

function groupOwnsSelection(
  key: string,
  sessions: readonly UnifiedSession[],
  scope: SidebarSessionScope,
): boolean {
  if (
    scope.selectedWorkspaceId &&
    key === `workspace:${scope.selectedWorkspaceId}`
  )
    return true;
  if (!scope.selectedSessionId) return false;
  return sessions.some(
    (session) =>
      session.id === scope.selectedSessionId ||
      session.aliasIds?.includes(scope.selectedSessionId!),
  );
}

function groupHasOverlay(
  key: string,
  sessions: readonly UnifiedSession[],
  context: SidebarSessionScopeContext,
): boolean {
  if (
    context.pins.has(key) ||
    context.snoozes.has(key) ||
    sessions.some((session) =>
      [session.id, ...(session.aliasIds || [])].some(
        (id) => context.pins.has(id) || context.lanes.has(id),
      ),
    )
  )
    return true;
  return sessions.some((session) => context.mentions.has(session.id));
}

function groupNeedsAttention(
  sessions: readonly SidebarScopeSession[],
): boolean {
  return sessions.some(
    (session) =>
      !!session.waitingForInput ||
      (!!session.lastRunError && !session.isRunning),
  );
}

type PrIdentity = Pick<SessionPrRef, "repo" | "branch" | "url" | "number">;

function openPrIdentities(session: SidebarScopeSession): PrIdentity[] {
  const refs = (session.prs || []).filter(
    (pr) => (pr.state ?? "OPEN") === "OPEN",
  );
  if (
    (session.prNumber === undefined && !session.prUrl) ||
    (session.prState ?? "OPEN") !== "OPEN"
  )
    return refs;
  return [
    ...refs,
    {
      repo: session.repo || "repository",
      branch: session.branch || "",
      url: session.prUrl,
      number: session.prNumber,
    },
  ];
}

function prIdentitiesMatch(a: PrIdentity, b: PrIdentity): boolean {
  if (a.url && b.url && a.url === b.url) return true;
  if (a.repo.toLowerCase() !== b.repo.toLowerCase()) return false;
  if (a.number !== undefined && b.number !== undefined)
    return a.number === b.number;
  return !!a.branch && !!b.branch && a.branch === b.branch;
}

/** Keep an idle child only when it owns PR work absent from its ancestors. */
function sessionHasOwnOpenPr(
  session: SidebarScopeSession,
  byId: ReadonlyMap<string, SidebarScopeSession>,
): boolean {
  const childPrs = openPrIdentities(session);
  if (childPrs.length === 0) return false;

  const ancestorPrs: PrIdentity[] = [];
  const seen = new Set([session.id]);
  let parentId = session.parentSessionId;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    ancestorPrs.push(...openPrIdentities(parent));
    parentId = parent.parentSessionId;
  }
  return childPrs.some(
    (childPr) =>
      !ancestorPrs.some((ancestorPr) => prIdentitiesMatch(childPr, ancestorPr)),
  );
}

/** The global team-activity window appended to every scoped sidebar response. */
export function sessionIsRecentTeamActivity(
  session: UnifiedSession,
  nowMs: number,
): boolean {
  if (session.desk) return false;
  if (session.isRunning) return true;
  const ran = !!(
    session.claudeSessionId ||
    session.codexThreadId ||
    session.piSessionId
  );
  if (!ran) return false;
  const lastActivity = Date.parse(session.lastActivity || "");
  return (
    Number.isFinite(lastActivity) &&
    lastActivity >= nowMs - TEAM_ACTIVITY_RECENT_MS
  );
}

/**
 * Keep exactly the live inventory needed to derive the current sidebar lens.
 * Every retained workspace stays whole so its status and tab strip remain
 * correct, while unrelated teammates' work never crosses the network.
 */
export function scopeSessionsForSidebar<T extends SidebarScopeSession>(
  sessions: T[],
  scope: SidebarSessionScope,
  context: SidebarSessionScopeContext,
  nowMs = Date.now(),
): T[] {
  const selectedIds = new Set<string>();
  const selectedGroupKeys = new Set<string>();
  const byId = new Map<string, T>();
  for (const session of sessions) {
    byId.set(session.id, session);
    for (const alias of session.aliasIds || []) byId.set(alias, session);
  }
  if (scope.selectedWorkspaceId)
    selectedGroupKeys.add(`workspace:${scope.selectedWorkspaceId}`);
  if (scope.selectedSessionId) {
    let selected = byId.get(scope.selectedSessionId);
    const seen = new Set<string>();
    while (selected && !seen.has(selected.id)) {
      seen.add(selected.id);
      selectedGroupKeys.add(sessionGroupKey(selected));
      selected = selected.parentSessionId
        ? byId.get(selected.parentSessionId)
        : undefined;
    }
  }
  for (const session of sessions)
    if (selectedGroupKeys.has(sessionGroupKey(session)))
      selectedIds.add(session.id);
  // Active workers can live in temporary child workspaces. Keep their chain
  // when the selected workspace or parent session is open. A selected worker's
  // ancestor groups above stay whole too, so a person or repo lens cannot turn
  // the worker's temporary workspace into a top-level row on navigation.
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const session of sessions) {
      if (
        session.parentSessionId &&
        selectedIds.has(session.parentSessionId) &&
        (session.isRunning ||
          session.waitingForInput ||
          (session.queuedCount || 0) > 0 ||
          sessionHasOwnOpenPr(session, byId)) &&
        !selectedIds.has(session.id)
      ) {
        selectedIds.add(session.id);
        expanded = true;
      }
    }
  }

  const ordinary: T[] = [];
  const automationRuns: T[] = [];
  for (const session of sessions) {
    const selected = selectedIds.has(session.id);
    const claimed = context.lanes.has(session.id) || !!session.manualStatus;
    if (session.automation && !claimed && !selected) {
      // A run whose PR asks you for a review stays whoever owns the
      // automation: the sidebar's Needs review row opens this session.
      if (
        automationMatchesScope(session, scope, context) ||
        (scope.person === "me" && requestInvolvesPerson(session, scope.user))
      )
        automationRuns.push(session);
      continue;
    }
    if (session.desk && !selected) continue;
    if (
      session.spawnedBy &&
      !selected &&
      !claimed &&
      !groupNeedsAttention([session])
    )
      continue;
    ordinary.push(session);
  }

  const groups = new Map<string, T[]>();
  for (const session of ordinary) {
    const selected = selectedIds.has(session.id);
    if (!selected && !sessionMatchesRepo(session, scope, context)) continue;
    if (
      !selected &&
      scope.person !== "me" &&
      scope.person !== "everyone" &&
      scope.person !== "unassigned" &&
      !session.automation &&
      !personMatches(session.startedBy, scope.person) &&
      // A teammate's session still belongs to the person's own workspace.
      !workspaceIncludesPerson(session, scope.person, context)
    )
      continue;
    const key = sessionGroupKey(session);
    const rows = groups.get(key) || [];
    rows.push(session);
    groups.set(key, rows);
  }

  const keep = new Set<T>(automationRuns);
  const focus = scope.person === "me" ? scope.user : scope.person;
  for (const [key, rows] of groups) {
    const selected =
      groupOwnsSelection(key, rows, scope) ||
      rows.some((row) => selectedIds.has(row.id));
    const overlay =
      scope.person === "me" && groupHasOverlay(key, rows, context);
    const review =
      scope.person === "me" &&
      rows.some((row) => requestInvolvesPerson(row, scope.user));
    const owned =
      workspaceIncludesPerson(rows[0]!, focus, context) ||
      rows.some(
        (row) => !row.automation && personMatches(row.startedBy, focus),
      );
    const inLens =
      scope.person === "everyone" ||
      (scope.person === "unassigned"
        ? rows.every(
            (row) =>
              !row.isRunning &&
              !row.waitingForInput &&
              !row.lastRunError &&
              !context.lanes.has(row.id) &&
              !row.manualStatus,
          )
        : owned);
    const autoCreated = isAutoCreatedGroup(rows);
    const visible =
      selected ||
      overlay ||
      review ||
      (inLens && (scope.autoCreated === "show" || !autoCreated));
    if (!visible) continue;
    if (context.hides.has(key) && !selected && !groupNeedsAttention(rows))
      continue;
    for (const row of rows) keep.add(row);
  }

  // The People section is a global live-team view, even while the workspace
  // list above is narrowed to Me, one repo, or another person. Keep only the
  // active window here; the frontend applies the directory/Agent ownership
  // rules and drops each idle row at the exact fifteen-minute boundary.
  for (const session of sessions)
    if (sessionIsRecentTeamActivity(session, nowMs)) keep.add(session);

  return sessions.filter((session) => keep.has(session));
}
