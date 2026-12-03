import { repoLabel } from "../lib/repo-label";
import { FALLBACK_REPO, sessionRepoOr } from "../lib/session-repo";
import React, { useDeferredValue, useEffect, useRef, useState } from "react";
import type { UnifiedSession } from "../lib/types";
import {
  fetchOpenPrs,
  relativeTime,
  searchTranscripts,
  type OpenPr,
} from "../lib/api";
import {
  IconPeople,
  IconPullRequest,
  IconRepo,
  IconSearch,
  IconStatusRing,
} from "./icons";
import { Modal, useEnterOnMount } from "../ui/modal";
import { Button } from "../ui/button";
import { Menu } from "../ui/menu";
import { RepoTile } from "./RepoTile";
import { UserAvatar } from "./UserAvatar";
import {
  collapsePrLinkSessions,
  prLinksMatch,
  sessionUsesPrLink,
} from "../lib/session-prs";
import { usePeople } from "../lib/people";
import {
  fuzzyMatchPrepared,
  fuzzyScorePrepared,
  prepareFuzzyQuery,
  prepareFuzzyText,
  type FuzzyQuery,
  type FuzzyText,
} from "../../shared/fuzzy-match";
import {
  canonicalNames,
  sessionHasOwner,
  sessionOwners,
} from "../lib/session-owner";
import { ListRow } from "../ui/list-row";
import { Dot, type DotTone } from "../ui/status";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { useScrollEdge } from "../hooks/useScrollEdge";
import * as stylex from "@stylexjs/stylex";
import {
  search as searchGeometry,
  searchRowMarker,
} from "../lib/composer.stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  material,
  media,
  motion,
  radius,
  space,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";

export interface CommandPaletteAction {
  id: string;
  label: string;
  description?: string;
  category: "Actions" | "Navigate" | "Tools";
  keywords?: string[];
  shortcut?: string[];
  icon?: React.ReactNode;
  run: () => void;
}

/** Whether the archived index the palette searches has arrived yet. */
export type ArchivedStatus = "loading" | "ready" | "failed";

interface Props {
  sessions: UnifiedSession[];
  actions: CommandPaletteAction[];
  /** Defaults to ready, for callers that pass archived rows in directly. */
  archivedStatus?: ArchivedStatus;
  /** Open a session or PR (also closes the palette). */
  onSelectSession: (id: string) => void;
  onSelectPr: (pr: OpenPr) => void;
  onClose: () => void;
}

// Repo-less sessions group under the literal FALLBACK_REPO bucket, not the
// sidebar's default-repo lane (see lib/session-repo for the fork rationale).
function sessionRepo(s: UnifiedSession): string {
  return sessionRepoOr(s, FALLBACK_REPO);
}

// The status buckets a session can fall into, mirroring the sidebar's triage
// order: a blocked question first, then live activity, then PR lifecycle.
type Status =
  | "paused"
  | "needsinput"
  | "failed"
  | "running"
  | "review"
  | "merged"
  | "pending";

const styles = stylex.create({
  /** Keycap hints. Desktop-only: on phone there's no physical keyboard, so
   *  keyboard hints are noise. Filled with the translucent `--hover` ink
   *  rather than the `--bg-raised` surface: the palette shell is glass, and
   *  an absolute surface reads as an opaque chip cut out of it (and in dark
   *  it sat *below* the popup fill, so a "keycap" rendered sunken). */
  kbd: {
    marginInline: geometry.hairline,
    display: { default: "inline-flex", [media.phone]: "none" },
    minWidth: space.s16,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    paddingInline: space.s6,
    paddingBlock: geometry.hairline,
    fontFamily: searchGeometry.fontSans,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  /** A result row. The lit row rides on `aria-selected`, which the button
   *  already carries for the listbox, and its glyph plate reads it through
   *  `searchRowMarker`. Lit in the theme's own colour, a soft accent wash
   *  rather than a grey one: the palette is glass, and a translucent tint
   *  takes the hue under it where an absolute surface would land on it as an
   *  opaque patch. */
  item: {
    display: "flex",
    width: "100%",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: {
      default: color.transparent,
      ':is([aria-selected="true"])': color.accentSoft,
    },
    paddingInline: space.s10,
    paddingBlock: space.s8,
    minHeight: controlHeight.touch,
    textAlign: "left",
    color: color.fg,
  },
  /** The leading slot: one width for every row, so titles line up whether
   *  the row leads with a glyph plate, a repo tile or a status dot. */
  glyph: {
    display: "inline-flex",
    width: controlHeight.md,
    height: controlHeight.md,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  /** A glyph on a plate: a soft tone of the glass at rest, and the theme's
   *  glossy accent bubble (the send disc's gloss, rim and glow) while its
   *  row is lit. */
  glyphPlate: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.hover,
      [stylex.when.ancestor(':is([aria-selected="true"])', searchRowMarker)]:
        color.accent,
    },
    backgroundImage: {
      default: null,
      [stylex.when.ancestor(':is([aria-selected="true"])', searchRowMarker)]:
        material.plateGloss,
    },
    boxShadow: {
      default: null,
      [stylex.when.ancestor(':is([aria-selected="true"])', searchRowMarker)]:
        `${material.plateRim}, ${material.accentGlow}`,
    },
    color: {
      default: color.dim,
      [stylex.when.ancestor(':is([aria-selected="true"])', searchRowMarker)]:
        color.onAccent,
    },
    transitionProperty: "background-color, color, box-shadow",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  lines: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s2,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    lineHeight: leading.snug,
  },
  detail: {
    maxWidth: "100%",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  meta: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    overflow: "hidden",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  dim: { color: color.dim },
  /** Room for a branch or a workspace beside the repo, not the whole row. */
  capped: { maxWidth: searchGeometry.metaMax },
  wideOnly: { display: { default: null, [media.narrow]: "none" } },
  end: { marginInlineStart: "auto", flexShrink: 0 },
  side: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    display: { default: null, [media.narrow]: "none" },
  },
  keys: {
    display: { default: "inline-flex", [media.narrow]: "none" },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
  },
  automation: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.yellow16,
    paddingInline: space.s6,
    paddingBlock: geometry.hairline,
    fontSize: text.meta,
    color: color.yellow,
  },
  group: {
    paddingInline: space.s12,
    paddingBottom: space.s4,
    paddingTop: space.s12,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  note: {
    paddingInline: space.s12,
    paddingBottom: space.s6,
    paddingTop: space.s10,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  empty: {
    paddingInline: space.s16,
    paddingBlock: space.s32,
    textAlign: "center",
    fontSize: text.label,
    color: color.faint,
  },
  /** The new-session palette's rounder corner: both are summoned by a
   *  keystroke and typed into. */
  shell: {
    borderRadius: radius.sheet,
    height: {
      default: searchGeometry.height,
      [media.narrow]: searchGeometry.heightNarrow,
    },
  },
  /** The field and its filters: one block on the glass with no seam of its
   *  own, until results travel under it (`data-scrolled`, useScrollEdge). */
  top: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: geometry.hairline,
    borderBottomColor: {
      default: color.transparent,
      ":is([data-scrolled])": color.divider,
    },
    paddingInline: space.s20,
    paddingTop: space.s16,
    paddingBottom: space.s12,
    transitionProperty: "border-color",
    transitionDuration: motion.micro,
  },
  head: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s4,
    minHeight: controlHeight.md,
  },
  searchGlyph: { flexShrink: 0, color: color.faint },
  /** 16px at every width on purpose: anything smaller makes iOS zoom the
   *  page when the palette's field takes focus. */
  field: {
    flex: "1 1 0%",
    fontSize: text.inputPhone,
    lineHeight: leading.snug,
  },
  spinner: { color: color.accentInk },
  /** One row of pills. A phone's 44px pills would wrap to a second row, so
   *  there the row scrolls sideways instead. */
  filters: {
    display: "flex",
    flexWrap: { default: "wrap", [media.phone]: "nowrap" },
    alignItems: "center",
    gap: space.s6,
    overflowX: { default: null, [media.phone]: "auto" },
    scrollbarWidth: "none",
    // Runs out to the sheet's edges, so a pill scrolls off the glass rather
    // than being cut at the padding.
    marginInline: { default: null, [media.phone]: `calc(${space.s20} * -1)` },
    paddingInline: { default: null, [media.phone]: space.s20 },
  },
  filterPill: { flexShrink: 0 },
  clear: { marginInlineStart: "auto" },
  results: {
    minHeight: 0,
    flex: "1 1 0%",
    overflowY: "auto",
    overscrollBehavior: "contain",
    paddingInline: space.s10,
    paddingBottom: space.s8,
  },
  /** Hints, not chrome: no rule above them, the glass runs through. */
  foot: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s16,
    paddingInline: space.s20,
    paddingTop: space.s8,
    paddingBottom: space.s14,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  desktopOnly: { display: { default: null, [media.phone]: "none" } },
  push: { marginInlineStart: "auto" },
  filterPopup: { maxWidth: searchGeometry.filterMax },
  between: { justifyContent: "space-between" },
  filterLead: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    alignItems: "center",
    gap: space.s10,
    marginInlineEnd: space.s4,
  },
  filterGlyph: {
    display: "flex",
    width: searchGeometry.filterGlyph,
    height: searchGeometry.filterGlyph,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.dim,
  },
  label: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

/** One StyleX class string, for a primitive that takes `className`. */
const cx = (...s: stylex.StyleXStyles[]) => stylex.props(...s).className;

const STATUS_META: Record<Status, { label: string; tone: DotTone }> = {
  paused: { label: "Paused for safety", tone: "yellow" },
  needsinput: { label: "Needs input", tone: "accent" },
  failed: { label: "Run failed", tone: "red" },
  running: { label: "Running", tone: "yellow" },
  review: { label: "In review", tone: "yellow" },
  merged: { label: "Merged", tone: "purple" },
  pending: { label: "Pending", tone: "faint" },
};

const ARCHIVED_META = {
  label: "Archived",
  tone: "faint",
} satisfies { label: string; tone: DotTone };

const STATUS_ORDER: Status[] = [
  "paused",
  "needsinput",
  "failed",
  "running",
  "review",
  "merged",
  "pending",
];

function sessionStatus(s: UnifiedSession): Status {
  if (s.safety) return "paused";
  if (s.waitingForInput) return "needsinput";
  if (s.lastRunError && !s.isRunning) return "failed";
  if (s.isRunning) return "running";
  if (s.prState === "OPEN") return "review";
  if (s.prState === "MERGED") return "merged";
  // Idle-but-unfinished — not "Done"; finishing is explicit (Archive).
  return "pending";
}

// The searchable haystack for a session — title plus every field a person might
// recall it by (workspace, branch, owner, automation, repo, Linear id).
function haystack(s: UnifiedSession): string {
  return [
    s.title,
    s.workspaceName,
    s.branch,
    s.startedBy,
    s.automation,
    sessionRepo(s),
    s.linearIssue?.identifier,
    s.linearIssue?.title,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** A session's searchable fields, normalized for the fuzzy matcher. */
interface PreparedSession {
  title: FuzzyText;
  hay: FuzzyText;
  workspace: FuzzyText | null;
}

/** The per-session values the result list reads, derived once per pool. */
export interface SessionSearchIndex {
  hay: Map<UnifiedSession, string>;
  activityAt: Map<UnifiedSession, number>;
  prepared: Map<UnifiedSession, PreparedSession>;
}

function prepareSession(
  s: UnifiedSession,
  hay: string = haystack(s),
): PreparedSession {
  return {
    title: prepareFuzzyText(s.title || ""),
    hay: prepareFuzzyText(hay),
    workspace: s.workspaceName ? prepareFuzzyText(s.workspaceName) : null,
  };
}

function preparedOf(
  s: UnifiedSession,
  index?: SessionSearchIndex,
): PreparedSession {
  return index?.prepared.get(s) ?? prepareSession(s);
}

/**
 * Both of these used to be derived inside the results memo, so every keystroke
 * walked the whole live pool re-joining and re-lowercasing each session's
 * metadata (twice, since the snippet check called haystack again), and the
 * sort allocated two Date objects per comparison on top.
 *
 * The fuzzy matcher's normalized text and word lists live here too. With the
 * archive in the pool that is tens of thousands of sessions, and each entry is
 * cached on its session object: the React Compiler can't memoize the index
 * (the pool flows into calls it must assume mutate it), so the palette calls
 * this on every render, and re-deriving every entry per keystroke is what
 * made typing stall. The sessions poll replaces objects rather than mutating
 * them, so a cached entry never goes stale.
 */
export function sessionSearchIndex(pool: UnifiedSession[]): SessionSearchIndex {
  const hay = new Map<UnifiedSession, string>();
  const activityAt = new Map<UnifiedSession, number>();
  const prepared = new Map<UnifiedSession, PreparedSession>();
  for (const session of pool) {
    let entry = indexEntries.get(session);
    if (!entry) {
      const text = haystack(session);
      entry = {
        hay: text,
        activityAt: new Date(session.lastActivity).getTime(),
        prepared: prepareSession(session, text),
      };
      indexEntries.set(session, entry);
    }
    hay.set(session, entry.hay);
    activityAt.set(session, entry.activityAt);
    prepared.set(session, entry.prepared);
  }
  return { hay, activityAt, prepared };
}

const indexEntries = new WeakMap<
  UnifiedSession,
  { hay: string; activityAt: number; prepared: PreparedSession }
>();

/**
 * Most-recently-active first: the same order the sidebar defaults to.
 *
 * Reads the precomputed key instead of allocating two Dates per comparison.
 * The numbers are identical, so the order is too, ties included: sort is
 * stable, so equal timestamps keep pool order. A session the index has never
 * seen falls back to deriving its key, which keeps this correct for any input
 * rather than ordering it as if it were epoch.
 */
export function sortByRecentActivity(
  rows: UnifiedSession[],
  index: SessionSearchIndex,
): UnifiedSession[] {
  const at = (s: UnifiedSession) =>
    index.activityAt.get(s) ?? new Date(s.lastActivity).getTime();
  return rows.sort((a, b) => at(b) - at(a));
}

/** Weight of a match that only lands in secondary metadata (branch, repo,
 *  owner, keywords) against one on the name a person reads in the row. */
const SECONDARY_WEIGHT = 0.75;

/**
 * How well `query` matches an item: its best score on a primary field (a
 * session title, an action label, a PR title), or a discounted score on all
 * its fields joined, which is what lets a query spanning fields ("composer
 * michiel") still land. 0 means no match. `joined` must contain every
 * primary field.
 */
export function matchScore(
  query: string,
  primary: ReadonlyArray<string | null | undefined>,
  joined: string,
): number {
  return matchScorePrepared(
    prepareFuzzyQuery(query),
    primary.filter((value): value is string => !!value).map(prepareFuzzyText),
    prepareFuzzyText(joined),
  );
}

/** `matchScore` for text prepared ahead of time. */
function matchScorePrepared(
  query: FuzzyQuery,
  primary: ReadonlyArray<FuzzyText>,
  joined: FuzzyText,
): number {
  // The joined text holds every primary field, so a miss there is a miss on
  // all of them. Most of a long list misses; this halves the work for it.
  const secondary = fuzzyScorePrepared(query, joined);
  if (secondary === 0) return 0;
  return Math.max(
    fuzzyMatchPrepared(query, primary),
    Math.round(secondary * SECONDARY_WEIGHT),
  );
}

/** Whether `title` matches at all. */
function titleMatches(
  query: FuzzyQuery,
  s: UnifiedSession,
  index?: SessionSearchIndex,
): boolean {
  return fuzzyScorePrepared(query, preparedOf(s, index).title) > 0;
}

/** One workspace in the palette: its name and its live sessions. */
export interface WorkspaceHit {
  id: string;
  name: string;
  /** Most recently active first; the row opens the first. */
  sessions: UnifiedSession[];
  score: number;
}

/**
 * Workspaces whose name matches `query`, best match first and most recent
 * activity breaking ties. One row per workspace, however many sessions it
 * holds, so a workspace name finds the workspace rather than a run of its
 * sessions. `pool` must already be in most-recent-first order.
 */
export function matchWorkspaces(
  query: string,
  pool: UnifiedSession[],
  index?: SessionSearchIndex,
): WorkspaceHit[] {
  if (!query.trim()) return [];
  const q = prepareFuzzyQuery(query);
  const byId = new Map<string, WorkspaceHit | null>();
  for (const s of pool) {
    if (!s.workspaceId || !s.workspaceName) continue;
    const seen = byId.get(s.workspaceId);
    if (seen !== undefined) {
      seen?.sessions.push(s);
      continue;
    }
    const name =
      preparedOf(s, index).workspace ?? prepareFuzzyText(s.workspaceName);
    const score = fuzzyScorePrepared(q, name);
    byId.set(
      s.workspaceId,
      score > 0
        ? { id: s.workspaceId, name: s.workspaceName, sessions: [s], score }
        : null,
    );
  }
  // Stable: equal scores keep the pool's recency order.
  return Array.from(byId.values())
    .filter((hit): hit is WorkspaceHit => hit !== null)
    .sort((a, b) => b.score - a.score);
}

/**
 * Orders scored sessions best match first, most recent activity breaking
 * ties. Sorts in place and returns the same array.
 */
export function sortByMatch(
  rows: UnifiedSession[],
  scores: Map<UnifiedSession, number>,
  index: SessionSearchIndex,
): UnifiedSession[] {
  const at = (s: UnifiedSession) =>
    index.activityAt.get(s) ?? new Date(s.lastActivity).getTime();
  return rows.sort(
    (a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || at(b) - at(a),
  );
}

/** How many archived matches the palette lists under its own heading. */
const ARCHIVED_LIMIT = 20;

/**
 * Archived sessions whose metadata matches `query`, best match first and most
 * recent activity breaking ties. Conversation-only hits are listed by
 * `conversationResults` instead.
 */
export function searchArchived(
  query: string,
  pool: UnifiedSession[],
  index: SessionSearchIndex = sessionSearchIndex(pool),
): Array<{ session: UnifiedSession; metaMatch: boolean }> {
  const terms = query.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const q = prepareFuzzyQuery(query);
  const scores = new Map<UnifiedSession, number>();
  const hits = pool.filter((s) => {
    const prepared = preparedOf(s, index);
    const score = sessionUsesPrLink(s, query)
      ? 100
      : matchScorePrepared(q, [prepared.title], prepared.hay);
    scores.set(s, score);
    return score > 0;
  });
  return sortByMatch(hits, scores, index)
    .slice(0, ARCHIVED_LIMIT)
    .map((session) => ({
      session,
      metaMatch:
        terms.every((t) =>
          (index.hay.get(session) ?? haystack(session)).includes(t),
        ) || sessionUsesPrLink(session, query),
    }));
}

/**
 * The palette's Archived group: archived workspaces whose name matches, then
 * archived sessions a workspace row doesn't already cover. A workspace that
 * still has live sessions belongs to the live Workspaces group instead.
 * Exported for tests.
 */
export function archivedResults(
  query: string,
  pool: UnifiedSession[],
  liveWorkspaceIds: ReadonlySet<string | null | undefined>,
  snippets: ReadonlyMap<string, string>,
  index: SessionSearchIndex = sessionSearchIndex(pool),
): PaletteResult[] {
  const recent = sortByRecentActivity(pool.slice(), index);
  const q = prepareFuzzyQuery(query);
  const workspaces = matchWorkspaces(query, recent, index)
    .filter((hit) => !liveWorkspaceIds.has(hit.id))
    .slice(0, 8);
  const shown = new Map(workspaces.map((hit) => [hit.id, hit.name]));
  const sessions = searchArchived(
    query,
    recent.filter((s) => {
      const shownAs = s.workspaceId ? shown.get(s.workspaceId) : undefined;
      return (
        shownAs === undefined ||
        (shownAs !== s.title && titleMatches(q, s, index))
      );
    }),
    index,
  );
  return [
    ...workspaces.map((workspace): PaletteResult => ({
      type: "workspace",
      category: "Archived",
      workspace,
    })),
    ...sessions.map(({ session, metaMatch }): PaletteResult => ({
      type: "session",
      category: "Archived",
      session,
      snippet: metaMatch ? undefined : snippets.get(session.id),
    })),
  ];
}

/** How many conversation-only hits the palette lists. */
const CONVERSATION_LIMIT = 20;

/**
 * Sessions found only inside their conversation, live and archived together,
 * in the server's relevance order (the order `snippets` was filled in). They
 * used to join the live and archived groups at one flat score, sorted by
 * recency, so the best conversation match in the archive sat below every
 * passing mention in a live session. Skips sessions `listed` already shows.
 * Exported for tests.
 */
export function conversationResults(
  snippets: ReadonlyMap<string, string>,
  candidates: UnifiedSession[],
  listed: ReadonlySet<string>,
): PaletteResult[] {
  const byId = new Map(candidates.map((s) => [s.id, s]));
  const rows: PaletteResult[] = [];
  for (const [id, snippet] of snippets) {
    if (rows.length >= CONVERSATION_LIMIT) break;
    const session = byId.get(id);
    if (!session || listed.has(`session:${id}`)) continue;
    rows.push({
      type: "session",
      category: "In conversations",
      session,
      snippet,
    });
  }
  return rows;
}

/**
 * Stacks result groups by their best match, so a query naming a session puts
 * it above a list of loosely matching commands. Groups that tie keep their
 * given order.
 */
/**
 * Gather rows that share a category, in the order each category first
 * appears, keeping their order inside it. The actions arrive ranked (or in
 * their declared order at rest) with Actions and Navigate interleaved, and
 * the list draws a heading wherever the category changes, so without this
 * one category's heading showed up twice.
 */
export function groupByCategory<T extends { category: string }>(
  rows: ReadonlyArray<T>,
): T[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.category);
    if (group) group.push(row);
    else groups.set(row.category, [row]);
  }
  return [...groups.values()].flat();
}

export function orderGroupsByScore<T>(
  groups: ReadonlyArray<ReadonlyArray<{ row: T; score: number }>>,
): T[] {
  return groups
    .map((rows, order) => ({
      rows,
      order,
      best: rows.reduce((max, r) => Math.max(max, r.score), 0),
    }))
    .sort((a, b) => b.best - a.best || a.order - b.order)
    .flatMap((group) => group.rows.map((r) => r.row));
}

function prStatus(pr: OpenPr): string {
  if (pr.isDraft) return "Draft";
  if (pr.checks.failed > 0)
    return `${pr.checks.failed} failing check${pr.checks.failed === 1 ? "" : "s"}`;
  if (pr.checks.pending > 0)
    return `${pr.checks.pending} check${pr.checks.pending === 1 ? "" : "s"} running`;
  if (pr.reviewDecision === "APPROVED") return "Approved";
  if (pr.reviewDecision === "CHANGES_REQUESTED") return "Changes requested";
  if (pr.reviewRequested?.length) return "Review requested";
  return "Open";
}

type PaletteResult =
  | { type: "action"; category: string; action: CommandPaletteAction }
  | { type: "workspace"; category: string; workspace: WorkspaceHit }
  | { type: "pr"; category: string; pr: OpenPr }
  | {
      type: "session";
      category: string;
      session: UnifiedSession;
      snippet?: string;
    };

function resultKey(result: PaletteResult): string {
  if (result.type === "action") return `action:${result.action.id}`;
  if (result.type === "pr") return `pr:${result.pr.url}`;
  if (result.type === "workspace") return `workspace:${result.workspace.id}`;
  return `session:${result.session.id}`;
}

interface FilterOption<Value extends string> {
  value: Value;
  label: string;
  icon?: React.ReactNode;
}

function FilterMenu<Value extends string>({
  label,
  value,
  options,
  onChange,
  icon,
}: {
  label: string;
  value: Value;
  options: ReadonlyArray<FilterOption<Value>>;
  onChange: (value: Value) => void;
  icon: React.ReactNode;
}) {
  const current = options.find((option) => option.value === value);
  const hasIcons = options.some((option) => option.icon != null);
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            type="button"
            variant="soft"
            icon={icon}
            caret
            xstyle={styles.filterPill}
            data-session-filter
            aria-label={`${label}: ${current?.label ?? value}`}
          >
            {current?.label ?? value}
          </Button>
        }
      />
      <Menu.Popup align="start" sideOffset={6} xstyle={[styles.filterPopup]}>
        <Menu.RadioGroup
          value={value}
          onValueChange={(next) => {
            const selected = options.find(
              (option) => option.value === String(next),
            );
            if (selected) onChange(selected.value);
          }}
        >
          {options.map((option) => (
            <Menu.RadioItem
              key={option.value}
              value={option.value}
              closeOnClick
              xstyle={[styles.between]}
            >
              <span {...stylex.props(styles.filterLead)}>
                {hasIcons && (
                  <span {...stylex.props(styles.filterGlyph)}>
                    {option.icon}
                  </span>
                )}
                <span {...stylex.props(styles.label)}>{option.label}</span>
              </span>
              <Menu.Check on={option.value === value} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
}

export function SessionSearch({
  sessions,
  actions,
  archivedStatus = "ready",
  onSelectSession,
  onSelectPr,
  onClose,
}: Props) {
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState("all");
  const [repo, setRepo] = useState("all");
  const [status, setStatus] = useState<Status | "all">("all");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  // The field and filters grow a hairline only once results scroll under.
  const [top, setTop] = useState<HTMLDivElement | null>(null);
  useScrollEdge(top, "#command-palette-results");
  const [openPrs, setOpenPrs] = useState<OpenPr[]>([]);
  const [loadingPrs, setLoadingPrs] = useState(true);
  // Content matches from the backend transcript search, keyed by session id →
  // snippet. Populated (debounced) as the query changes; empty when the query
  // is too short or nothing matched inside any conversation.
  const [snippets, setSnippets] = useState<Map<string, string>>(new Map());
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // One frame closed so the palette animates in; App mounts us already-open.
  const open = useEnterOnMount();

  useEffect(() => {
    let alive = true;
    fetchOpenPrs()
      .then((prs) => {
        if (alive) setOpenPrs(prs);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoadingPrs(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Search inside conversations too — the metadata filter is instant/local, but
  // transcript text lives on disk, so we debounce a backend call and fold its
  // hits into the result set. A stale/aborted request never clobbers newer
  // state (AbortController + the trailing-edge guard).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSnippets(new Map());
      setSearching(false);
      return;
    }
    setSearching(true);
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      await (async () => {
        const matches = await searchTranscripts(q, ctrl.signal);
        setSnippets(new Map(matches.map((m) => [m.id, m.snippet])));
      })()
        .catch(async (e) => {
          if (!ctrl.signal.aborted) setSnippets(new Map());
        })
        .finally(async () => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  // Live sessions make up the list and its filter options. Archived ones are
  // searched only once there is a query, in their own group below.
  const pool = sessions.filter((s) => !s.archived);
  const archivedPool = sessions.filter((s) => s.archived);

  const searchIndex = sessionSearchIndex(pool);
  const archivedIndex = sessionSearchIndex(archivedPool);
  // The field echoes every keystroke at once; the result list follows at a
  // lower priority, so a slow pass over a large archive can be interrupted by
  // the next key instead of blocking it.
  const deferredQuery = useDeferredValue(query);

  // Workspace members only. `startedBy` is a free-text name that also carries
  // workers, goals, integration senders and unmapped Slack ids, so the team
  // directory decides who is a person here, and merges the spellings one
  // person has: "Michiel Westerbeek", "Michiel" and "Kent (loop)" are not
  // three more teammates (lib/session-owner).
  const roster = usePeople();
  const canonical = canonicalNames(roster);
  const personOptions = [
    { value: "all", label: "Anyone", icon: <IconPeople size={20} /> },
    ...sessionOwners(pool, canonical).map(({ key, label }) => ({
      value: key,
      label,
      icon: <UserAvatar name={label} size={18} edge={false} />,
    })),
  ];

  const repoOptions = (() => {
    const counts = new Map<string, number>();
    for (const session of pool) {
      const project = sessionRepo(session);
      counts.set(project, (counts.get(project) || 0) + 1);
    }
    return [
      { value: "all", label: "Any repo", icon: <IconRepo size={20} /> },
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([value]) => ({
          value,
          label: repoLabel(value),
          icon: <RepoTile name={value} size={18} />,
        })),
    ];
  })();

  const statusOptions = [
    { value: "all", label: "Any status", icon: <IconStatusRing size={20} /> },
    ...STATUS_ORDER.map((value) => ({
      value,
      label: STATUS_META[value].label,
      icon: <Dot tone={STATUS_META[value].tone} />,
    })),
  ] satisfies ReadonlyArray<FilterOption<Status | "all">>;
  const hasSessionFilter =
    person !== "all" || repo !== "all" || status !== "all";

  // Commands, PRs, and sessions share one flat result list so arrow-key navigation
  // crosses group boundaries the way a command menu should.
  const results = (() => {
    const q = deferredQuery.trim().toLowerCase();
    const fq = prepareFuzzyQuery(q);
    const terms = q.split(/\s+/).filter(Boolean);
    const hasQuery = terms.length > 0;
    // The command menu is a search surface, not a second full list page. Keep
    // its resting suggestions and each searched category bounded so opening or
    // typing never mounts hundreds of rows before the person can read them.
    const prLimit = hasQuery ? 20 : 8;
    const sessionLimit = hasQuery || hasSessionFilter ? 40 : 12;
    // Typo-tolerant: every term must land in the joined text, exactly or
    // within a small edit distance, so "relase" still finds "Release". The
    // name a row shows outranks everything else it can be found by.
    type Scored = { row: PaletteResult; score: number };
    const rankedActions = (hasSessionFilter ? [] : actions)
      .map((action) => ({
        action,
        score: hasQuery
          ? matchScore(
              q,
              [action.label],
              [
                action.label,
                action.description,
                ...(action.keywords || []),
                ...(action.shortcut || []),
              ]
                .filter(Boolean)
                .join(" "),
            )
          : 1,
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, hasQuery ? 12 : 16)
      .map(({ action, score }) => ({
        category: action.category,
        row: { type: "action", category: action.category, action } as const,
        score,
      }));
    const actionResults: Scored[] = groupByCategory(rankedActions);
    const prResults: Scored[] = (hasSessionFilter ? [] : openPrs)
      .map((pr) => ({
        pr,
        score: !hasQuery
          ? 1
          : prLinksMatch(q, pr.url)
            ? 100
            : matchScore(
                q,
                [pr.title, `#${pr.number}`],
                [
                  pr.title,
                  pr.repo,
                  pr.branch,
                  pr.author,
                  `#${pr.number}`,
                  prStatus(pr),
                  pr.url,
                ].join(" "),
              ),
      }))
      .filter((r) => r.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score || b.pr.updatedAt.localeCompare(a.pr.updatedAt),
      )
      .slice(0, prLimit)
      .map(({ pr, score }) => ({
        row: { type: "pr", category: "Pull requests", pr },
        score,
      }));
    // Falls back to deriving the text for a session the index hasn't seen, so
    // a pool and an index that are momentarily out of step still search.
    const hayOf = (s: UnifiedSession) => searchIndex.hay.get(s) ?? haystack(s);
    const preparedHit = (s: UnifiedSession) => preparedOf(s, searchIndex);
    const passesFilters = (s: UnifiedSession) => {
      if (person !== "all" && !sessionHasOwner(s, person, canonical))
        return false;
      if (repo !== "all" && sessionRepo(s) !== repo) return false;
      if (status !== "all" && sessionStatus(s) !== status) return false;
      return true;
    };
    const filtered = sortByRecentActivity(
      pool.filter(passesFilters),
      searchIndex,
    );
    // Workspaces lead on a tie: a workspace is what the sidebar names, so its
    // name is the first thing a person types. They still compete on score,
    // so "analytics" opens Analytics rather than burying it under every
    // workspace that mentions the word.
    const workspaceHits = matchWorkspaces(q, filtered, searchIndex).slice(0, 8);
    const workspaceRows: Scored[] = workspaceHits.map((workspace) => ({
      row: { type: "workspace", category: "Workspaces", workspace },
      score: workspace.score,
    }));
    // A session in a workspace row above is already one Enter away; list it
    // again only when its own title matches too, and not when that title
    // just repeats the workspace name.
    const shownWorkspaces = new Map(
      workspaceHits.map((hit) => [hit.id, hit.name]),
    );
    const scores = new Map<UnifiedSession, number>();
    let sessionResults = filtered.filter((s) => {
      if (terms.length === 0) return true;
      const shownAs = s.workspaceId
        ? shownWorkspaces.get(s.workspaceId)
        : undefined;
      if (
        shownAs !== undefined &&
        (shownAs === s.title || !titleMatches(fq, s, searchIndex))
      )
        return false;
      // A session shows here if its metadata matches or the pasted PR link
      // belongs to it. Conversation-only hits get their own group below.
      const prepared = preparedHit(s);
      const score = sessionUsesPrLink(s, q)
        ? 100
        : matchScorePrepared(fq, [prepared.title], prepared.hay);
      scores.set(s, score);
      return score > 0;
    });
    if (hasQuery) sortByMatch(sessionResults, scores, searchIndex);
    if (sessionResults.some((session) => sessionUsesPrLink(session, q))) {
      sessionResults = collapsePrLinkSessions(sessionResults);
    }
    const sessionRows: Scored[] = sessionResults
      .slice(0, sessionLimit)
      .map((s) => {
        // Show the snippet only when the title/metadata didn't already match —
        // otherwise the row explains itself.
        const metaMatch =
          terms.length > 0 &&
          (terms.every((t) => hayOf(s).includes(t)) || sessionUsesPrLink(s, q));
        return {
          row: {
            type: "session",
            category: "Sessions",
            session: s,
            snippet: metaMatch ? undefined : snippets.get(s.id),
          },
          score: scores.get(s) ?? 1,
        };
      });
    // Archived title matches come last whatever they score: live work is
    // what the palette is for, and the archive is where a person looks when
    // it isn't.
    const archivedCandidates = hasQuery
      ? archivedPool.filter(passesFilters)
      : [];
    const archivedRows: PaletteResult[] = hasQuery
      ? archivedResults(
          q,
          archivedCandidates,
          new Set(pool.map((s) => s.workspaceId).filter(Boolean)),
          snippets,
          archivedIndex,
        )
      : [];
    const listed = orderGroupsByScore([
      workspaceRows,
      actionResults,
      prResults,
      sessionRows,
    ]);
    const conversationRows = hasQuery
      ? conversationResults(
          snippets,
          [
            ...filtered.filter(
              (s) => !s.workspaceId || !shownWorkspaces.has(s.workspaceId),
            ),
            ...archivedCandidates,
          ],
          new Set([...listed, ...archivedRows].map(resultKey)),
        )
      : [];
    return [...listed, ...conversationRows, ...archivedRows];
  })();
  const keyedActive = results.findIndex(
    (result) => resultKey(result) === activeKey,
  );
  const active = keyedActive >= 0 ? keyedActive : 0;

  // Keep the highlighted row scrolled into view during keyboard nav.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${active}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [active, activeKey, results.length]);

  // Result navigation only. Tab cycling, Escape and backdrop dismissal are the
  // dialog's job now (Modal → Base UI), so this handler no longer duplicates
  // them. Filter and clear buttons keep their own arrow/Enter behavior.
  function onKeyDown(e: React.KeyboardEvent) {
    if (
      e.target instanceof HTMLElement &&
      e.target.closest("[data-session-filter], [data-session-filter-clear]")
    )
      return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(active + 1, results.length - 1);
      if (results[next]) setActiveKey(resultKey(results[next]));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(active - 1, 0);
      if (results[next]) setActiveKey(resultKey(results[next]));
    } else if (e.key === "Enter") {
      e.preventDefault();
      selectResult(results[active]);
    }
  }

  function selectResult(result?: PaletteResult) {
    if (!result) return;
    onClose();
    if (result.type === "action") result.action.run();
    else if (result.type === "pr") onSelectPr(result.pr);
    else if (result.type === "workspace")
      onSelectSession(result.workspace.sessions[0].id);
    else onSelectSession(result.session.id);
  }

  return (
    <Modal.Root
      open={open}
      // Escape and outside presses both land here; App unmounts us in turn.
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      // Focus is trapped, but the page isn't inerted or scroll-locked — the
      // palette has never done either, and inerting would break popups that
      // portal outside it.
      modal="trap-focus"
    >
      <Modal.Content
        variant="palette"
        width="3xl"
        xstyle={styles.shell}
        aria-label="Command menu"
        initialFocus={inputRef}
        onKeyDown={onKeyDown}
      >
        <div ref={setTop} {...stylex.props(styles.top)}>
          <div {...stylex.props(styles.head)}>
            <IconSearch className={cx(styles.searchGlyph)} size={22} />
            <Input
              appearance="bare"
              ref={inputRef}
              xstyle={styles.field}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveKey(null);
              }}
              placeholder="Search sessions and actions"
              spellCheck={false}
              role="combobox"
              aria-label="Search commands and conversations"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls="command-palette-results"
              aria-activedescendant={
                results[active] ? `command-result-${active}` : undefined
              }
            />
            {(searching ||
              loadingPrs ||
              (archivedStatus === "loading" && query.trim() !== "")) && (
              // Keeps turning under reduced motion (Spinner's data-progress): it
              // is the only "still searching" signal.
              <Spinner
                xstyle={styles.spinner}
                size="md"
                aria-hidden={false}
                role="status"
                aria-label="Searching"
              />
            )}
            <kbd {...stylex.props(styles.kbd)}>esc</kbd>
          </div>

          <div {...stylex.props(styles.filters)} aria-label="Session filters">
            <FilterMenu
              label="Person"
              value={person}
              options={personOptions}
              onChange={setPerson}
              icon={<IconPeople size={20} />}
            />
            <FilterMenu
              label="Repo"
              value={repo}
              options={repoOptions}
              onChange={setRepo}
              icon={<IconRepo size={20} />}
            />
            <FilterMenu
              label="Status"
              value={status}
              options={statusOptions}
              onChange={setStatus}
              icon={<IconStatusRing size={20} />}
            />
            {hasSessionFilter && (
              <Button
                type="button"
                variant="quiet"
                xstyle={styles.clear}
                data-session-filter-clear
                onClick={() => {
                  setPerson("all");
                  setRepo("all");
                  setStatus("all");
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        <div
          id="command-palette-results"
          {...stylex.props(styles.results)}
          ref={listRef}
          role="listbox"
        >
          {results.length === 0 && (
            <div {...stylex.props(styles.empty)}>
              {searching ? "Searching conversations…" : "Nothing found"}
            </div>
          )}
          {results.map((result, i) => {
            const startsGroup =
              i === 0 || results[i - 1]?.category !== result.category;
            if (result.type === "action") {
              return (
                <React.Fragment key={`action:${result.action.id}`}>
                  {startsGroup && (
                    <div {...stylex.props(styles.group)}>{result.category}</div>
                  )}
                  <ListRow
                    variant="bare"
                    id={`command-result-${i}`}
                    data-idx={i}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    tabIndex={-1}
                    xstyle={[styles.item, searchRowMarker]}
                    onMouseMove={() => setActiveKey(resultKey(result))}
                    onClick={() => selectResult(result)}
                  >
                    {result.action.icon && (
                      <span {...stylex.props(styles.glyph, styles.glyphPlate)}>
                        {result.action.icon}
                      </span>
                    )}
                    <span {...stylex.props(styles.lines)}>
                      <span {...stylex.props(styles.truncate, styles.title)}>
                        {result.action.label}
                      </span>
                      {result.action.description && (
                        <span {...stylex.props(styles.truncate, styles.detail)}>
                          {result.action.description}
                        </span>
                      )}
                    </span>
                    {result.action.shortcut && (
                      <span {...stylex.props(styles.keys)}>
                        {result.action.shortcut.map((key) => (
                          <kbd key={key} {...stylex.props(styles.kbd)}>
                            {key}
                          </kbd>
                        ))}
                      </span>
                    )}
                  </ListRow>
                </React.Fragment>
              );
            }
            if (result.type === "workspace") {
              const ws = result.workspace;
              const latest = ws.sessions[0];
              const count = ws.sessions.length;
              return (
                <React.Fragment key={`workspace:${ws.id}`}>
                  {startsGroup && (
                    <div {...stylex.props(styles.group)}>{result.category}</div>
                  )}
                  <ListRow
                    variant="bare"
                    id={`command-result-${i}`}
                    data-idx={i}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    tabIndex={-1}
                    xstyle={[styles.item, searchRowMarker]}
                    onMouseMove={() => setActiveKey(resultKey(result))}
                    onClick={() => selectResult(result)}
                  >
                    <span {...stylex.props(styles.glyph)}>
                      <RepoTile name={sessionRepo(latest)} size={24} />
                    </span>
                    <span {...stylex.props(styles.lines)}>
                      <span {...stylex.props(styles.truncate, styles.title)}>
                        {ws.name}
                      </span>
                      <span {...stylex.props(styles.meta)}>
                        <span {...stylex.props(styles.dim)}>
                          {repoLabel(sessionRepo(latest))}
                        </span>
                        <span>
                          {count} session{count === 1 ? "" : "s"}
                        </span>
                        <span {...stylex.props(styles.end)}>
                          {relativeTime(latest.lastActivity)}
                        </span>
                      </span>
                    </span>
                    <span {...stylex.props(styles.side)}>
                      {latest.archived
                        ? ARCHIVED_META.label
                        : STATUS_META[sessionStatus(latest)].label}
                    </span>
                  </ListRow>
                </React.Fragment>
              );
            }
            if (result.type === "pr") {
              const pr = result.pr;
              return (
                <React.Fragment key={`pr:${pr.url}`}>
                  {startsGroup && (
                    <div {...stylex.props(styles.group)}>{result.category}</div>
                  )}
                  <ListRow
                    variant="bare"
                    id={`command-result-${i}`}
                    data-idx={i}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    tabIndex={-1}
                    xstyle={[styles.item, searchRowMarker]}
                    onMouseMove={() => setActiveKey(resultKey(result))}
                    onClick={() => selectResult(result)}
                  >
                    <span {...stylex.props(styles.glyph, styles.glyphPlate)}>
                      <IconPullRequest size={20} />
                    </span>
                    <span {...stylex.props(styles.lines)}>
                      <span {...stylex.props(styles.truncate, styles.title)}>
                        {pr.title}
                      </span>
                      <span {...stylex.props(styles.meta)}>
                        <span {...stylex.props(styles.dim)}>
                          {repoLabel(pr.repo)} #{pr.number}
                        </span>
                        <span
                          {...stylex.props(
                            styles.capped,
                            styles.truncate,
                            styles.wideOnly,
                          )}
                        >
                          {pr.branch}
                        </span>
                        <span>{pr.author}</span>
                      </span>
                    </span>
                    <span {...stylex.props(styles.side)}>{prStatus(pr)}</span>
                  </ListRow>
                </React.Fragment>
              );
            }
            const s = result.session;
            const st = sessionStatus(s);
            // An archived row's run status is stale; say where it lives.
            const meta = s.archived ? ARCHIVED_META : STATUS_META[st];
            return (
              <React.Fragment key={`session:${s.id}`}>
                {startsGroup && (
                  <div {...stylex.props(styles.group)}>{result.category}</div>
                )}
                <ListRow
                  variant="bare"
                  id={`command-result-${i}`}
                  data-idx={i}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  xstyle={[styles.item, searchRowMarker]}
                  onMouseMove={() => setActiveKey(resultKey(result))}
                  onClick={() => selectResult(result)}
                >
                  <span {...stylex.props(styles.glyph)}>
                    <Dot tone={meta.tone} />
                  </span>
                  <span {...stylex.props(styles.lines)}>
                    <span {...stylex.props(styles.truncate, styles.title)}>
                      {s.title}
                    </span>
                    {result.snippet && (
                      <span {...stylex.props(styles.truncate, styles.detail)}>
                        {result.snippet}
                      </span>
                    )}
                    <span {...stylex.props(styles.meta)}>
                      {s.automation ? (
                        <span {...stylex.props(styles.automation)}>
                          {s.automation}
                        </span>
                      ) : (
                        s.startedBy && <span>{s.startedBy}</span>
                      )}
                      {s.workspaceName && s.workspaceName !== s.title && (
                        <span
                          {...stylex.props(
                            styles.capped,
                            styles.truncate,
                            styles.dim,
                          )}
                        >
                          {s.workspaceName}
                        </span>
                      )}
                      <span {...stylex.props(styles.dim)}>
                        {sessionRepo(s)}
                      </span>
                      {s.branch && (
                        <span
                          {...stylex.props(
                            styles.capped,
                            styles.truncate,
                            styles.wideOnly,
                          )}
                        >
                          {s.branch}
                        </span>
                      )}
                      <span {...stylex.props(styles.end)}>
                        {relativeTime(s.lastActivity)}
                      </span>
                    </span>
                  </span>
                  <span {...stylex.props(styles.side)}>{meta.label}</span>
                </ListRow>
              </React.Fragment>
            );
          })}
          {query.trim() !== "" && archivedStatus !== "ready" && (
            <div {...stylex.props(styles.note)}>
              {archivedStatus === "loading"
                ? "Loading archived sessions…"
                : "Couldn't load archived sessions"}
            </div>
          )}
        </div>

        <div {...stylex.props(styles.foot)}>
          <span {...stylex.props(styles.desktopOnly)}>
            <kbd {...stylex.props(styles.kbd)}>↑</kbd>
            <kbd {...stylex.props(styles.kbd)}>↓</kbd> navigate
          </span>
          <span {...stylex.props(styles.desktopOnly)}>
            <kbd {...stylex.props(styles.kbd)}>↵</kbd> open
          </span>
          <span {...stylex.props(styles.push)}>
            {results.length} result{results.length === 1 ? "" : "s"}
          </span>
        </div>
      </Modal.Content>
    </Modal.Root>
  );
}
