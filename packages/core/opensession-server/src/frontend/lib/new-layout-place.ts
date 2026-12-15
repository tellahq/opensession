// The new layout's places (components/shell/Minibar.tsx) and which one a
// route belongs to.
//
// Most routes name their place. A session does not, because the same session
// can be reached from your own list or from Team, and Team has to keep its
// list beside the session you opened from it or you could not read through a
// teammate's work without the list changing under you. So a session keeps
// Team when that is where you were, and otherwise belongs to Sessions.
//
// Notifications, Tasks and Catch up have no place of their own: the bell in
// the window row opens notifications, and Tasks and Catch up can be pinned to
// the minibar. Their pages show beside your sessions.
//
// The route controller (hooks/useAppRoute.ts) owns the current place: it
// applies this rule on every route it commits, and keeps the answer on the
// history entry so Back and a reload restore it.

import { isLibraryPageRoute, type Route } from "./app-route";

export type Place = "sessions" | "channels" | "team" | "support" | "library";

/** Only crossing the Sessions boundary is a push or pop. */
export function sidebarDepthChange(from: Place | null, to: Place | null) {
  if (!from || !to || from === to) return 0;
  if (from === "sessions") return 1;
  return to === "sessions" ? -1 : 0;
}

const PLACE_OF_VIEW: Partial<Record<Route["view"], Place>> = {
  archived: "sessions",
  channels: "channels",
  new: "sessions",
  feed: "team",
  inbox: "sessions",
  tasks: "sessions",
  catchup: "sessions",
  plain: "support",
  support: "support",
  supporttinder: "support",
  prs: "library",
  issues: "library",
  reports: "library",
  databases: "library",
  docs: "library",
  analytics: "library",
  chartmogul: "library",
  mcpanalytics: "library",
  meetings: "library",
  roadmap: "library",
  library: "library",
  automations: "library",
  goals: "library",
  security: "library",
};

/** The place a route names: its view's, or Library for a Settings section
 *  Library lists (Repositories, Skills, Memory), which desktop shows there
 *  as a page. */
function namedPlace(route: Route): Place | undefined {
  return isLibraryPageRoute(route) ? "library" : PLACE_OF_VIEW[route.view];
}

/**
 * A place the route alone does not give, which its history entry therefore
 * has to record: a conversation opened from Team, or a page you
 * chose to see your own list beside (the Sessions button, with no
 * conversation to return to).
 */
export type PlaceOverride = "team" | "sessions";

/** A place override read back from a history entry, or undefined for one
 *  this build does not know (an entry written before Activity was removed). */
export function knownPlaceOverride(
  value: string | undefined,
): PlaceOverride | undefined {
  return value === "team" || value === "sessions" ? value : undefined;
}

/** The places a conversation opened from them stays in. */
function keepsConversations(place: Place): place is "team" {
  return place === "team";
}

/** The place `route` shows in when nothing says otherwise. */
export function defaultPlaceOf(route: Route): Place {
  return namedPlace(route) ?? "sessions";
}

/** What an entry showing `route` in `place` has to record, if anything. */
export function placeOverride(
  route: Route,
  place: Place,
): PlaceOverride | undefined {
  if (place === defaultPlaceOf(route)) return undefined;
  return keepsConversations(place) || place === "sessions" ? place : undefined;
}

/** The place `route` shows in, given the place you were in before it. */
export function placeOfRoute(route: Route, last: Place): Place {
  return namedPlace(route) ?? (keepsConversations(last) ? last : "sessions");
}

/** A conversation: the kind of route the Sessions place returns to. */
export function isConversationRoute(route: Route): boolean {
  return route.view === "session" || route.view === "workspace";
}

type SessionState = { id: string; archived?: boolean };

type ListedSession = SessionState & {
  lastActivity: string;
  parentSessionId?: string;
};

/**
 * The session the Sessions button opens when it has no conversation of its
 * own to return to (a tab that has not opened one yet, or one since gone):
 * the most recent of `recents` (ids you opened, newest first) still live in
 * the list, else the list's most recently active top-level session. Null on
 * an empty list.
 */
export function sessionToOpen(
  sessions: readonly ListedSession[],
  recents: readonly string[],
): Route | null {
  const live = sessions.filter((session) => !session.archived);
  const byId = new Map(live.map((session) => [session.id, session]));
  const recent = recents.find((id) => byId.has(id));
  if (recent) return { view: "session", id: recent };
  let latest: ListedSession | undefined;
  for (const session of live) {
    if (session.parentSessionId) continue;
    if (!latest || session.lastActivity > latest.lastActivity) latest = session;
  }
  return latest ? { view: "session", id: latest.id } : null;
}

type WorkspaceState = {
  exists: boolean;
  liveSessions: number;
  archivedSessions: number;
};

/** Asks the server about a conversation. */
export type ConversationLookUp = {
  /** The session, or null for an unknown id. */
  session: (id: string) => Promise<Omit<SessionState, "id"> | null>;
  /** The workspace's record and member sessions. */
  workspace: (id: string) => Promise<WorkspaceState>;
};

/**
 * Whether a workspace is still somewhere to go back to. A deleted one is
 * not, and neither is an archived one: archiving archives every session and
 * keeps the record, so it shows as sessions that are all archived. One with
 * no sessions at all is only empty (a ticket nobody has started on) and
 * reopens.
 *
 * Nothing else counts. A draft parked on an archived workspace keeps its row
 * in the list, but the workspace was still archived, and not going back to it
 * costs one click on that row where going back would undo the archive on
 * screen.
 */
export function workspaceReopens(state: WorkspaceState): boolean {
  if (!state.exists) return false;
  return state.liveSessions > 0 || state.archivedSessions === 0;
}

/**
 * Whether a remembered conversation can still be opened: its session is not
 * archived, or its workspace still exists. The Sessions button asks before it
 * returns to one, so a conversation deleted or archived since (here, in
 * another tab, or by a teammate) is not reopened.
 *
 * A session missing from the loaded list is not taken as gone: the list is
 * scoped by the sidebar's lens and by recent activity, so it can leave out a
 * live one. A workspace is always asked about, listed or not: the list drops
 * a quiet one that still opens, and keeps one that another tab archived.
 * `lookUp` asks the server, and a failed request rejects: unknown is not gone.
 */
export function conversationExists(
  route: Route,
  sessions: readonly SessionState[],
  workspaces: readonly { id: string }[],
  lookUp?: ConversationLookUp,
): boolean | Promise<boolean> {
  if (route.view === "session") {
    const listed = sessions.find((session) => session.id === route.id);
    if (listed) return !listed.archived;
    if (!lookUp) return false;
    return lookUp
      .session(route.id)
      .then((session) => !!session && !session.archived);
  }
  if (route.view === "workspace") {
    if (lookUp) return lookUp.workspace(route.id).then(workspaceReopens);
    return workspaces.some((workspace) => workspace.id === route.id);
  }
  return false;
}
