import * as stylex from "@stylexjs/stylex";
import { repoLabel } from "../lib/repo-label";
import { cn } from "../ui/cn";
import { FALLBACK_REPO, sessionRepoOr } from "../lib/session-repo";
import { sessionSourceLabel } from "../lib/brand";
import { SOURCE_CHIP, sourceChipTone } from "../lib/source-chip-classes";
import {
  archiveScale,
  archivedItemMarker,
  repoTileScale,
  searchField,
} from "../lib/sidebar.stylex";
import { focusStyles } from "../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import type { UnifiedSession } from "../lib/types";
import { relativeTime, archiveSessionApi } from "../lib/api";
import { useCurrentUser } from "./UserPicker";
import { usePeople } from "../lib/people";
import {
  canonicalNames,
  sessionHasOwner,
  sessionOwners,
} from "../lib/session-owner";
import { docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ContextMenu, Menu, MENU_ICON } from "../ui/menu";
import { EmptyState, ListSkeleton } from "../ui/state";
import { Tooltip } from "../ui/tooltip";
import {
  IconArchive,
  IconFilter,
  IconPeople,
  IconRepo,
  IconUnarchive,
} from "./icons";
import { RepoTile } from "./RepoTile";
import { UserAvatar } from "./UserAvatar";
import { ListRow } from "../ui/list-row";

interface Props {
  sessions: UnifiedSession[];
  /**
   * Whether the archived index has landed. Archived sessions are no longer in
   * the polled list — they're fetched separately, after first paint — so an
   * empty `sessions` here means "not yet" as often as it means "none", and
   * this page is the one place that difference is the whole screen.
   */
  loaded: boolean;
  onSelect: (session: UnifiedSession) => void;
  onChanged: () => void;
  /** The desktop pane's top bar, where this page's controls go. */
  topbarActionsEl?: HTMLElement | null;
}

// Same key the sidebar persists its group/repo/sort choices under, so the
// archived page opens with the repo filter the sidebar is already showing.
const SIDEBAR_FILTER_KEY = "opensession-sidebar-filter";
const sidebarFilterSchema = z.object({ repo: z.string().optional() });

/** How many rows the list draws before asking for a narrower search. */
const PAGE_SIZE = 200;

const RESTORE_SWIPE_PX = 82;
const RESTORE_SWIPE_THRESHOLD = 36;
const RESTORE_SWIPE_AXIS_LOCK = 8;

type RestoreSwipe = { id: string; offset: number };
type RestoreSwipeOrigin = {
  id: string;
  x: number;
  y: number;
  allowRight: boolean;
};

interface RestoreActionStyle extends React.CSSProperties {
  "--swipe-action-w": string;
}

interface RestoreRowStyle extends React.CSSProperties {
  "--swipe-x": string;
}

/** `body.kb-open`: a phone's soft keyboard is up (base-platform.css). */
const KEYBOARD_OPEN = ":is(body.kb-open *)";

const styles = stylex.create({
  // The page column. The archive top bar uses the same width so its search,
  // count, and filter align with the list below, the way Pull requests does.
  scroller: { minHeight: 0, width: "100%", flex: "1 1 0%", overflowY: "auto" },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageDefault,
    paddingLeft: { default: space.s24, [media.phone]: space.s14 },
    paddingRight: { default: space.s24, [media.phone]: space.s14 },
    paddingTop: {
      default: space.s32,
      [media.phone]: {
        default: space.s8,
        [KEYBOARD_OPEN]: archiveScale.keyboardTop,
      },
    },
    paddingBottom: {
      default: space.s48,
      [media.phone]: {
        default: archiveScale.phoneBottom,
        [KEYBOARD_OPEN]: archiveScale.keyboardBottom,
      },
    },
  },
  actions: {
    marginBottom: space.s12,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  filters: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  phoneFilters: {
    marginBottom: space.s12,
    display: { default: "none", [media.phone]: "flex" },
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    overflowX: "auto",
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  // Phone Search lives at the thumb edge instead of spending permanent room
  // under the navigation bar. The fade keeps rows legible as they pass behind
  // the floating field without drawing a hard toolbar divider.
  dock: {
    pointerEvents: "none",
    position: "fixed",
    insetInline: space.s0,
    bottom: space.s0,
    zIndex: layer.shellOverlay,
    display: { default: "none", [media.phone]: "block" },
    paddingInline: space.s14,
    paddingTop: space.s24,
    paddingBottom: {
      default: archiveScale.dockBottom,
      [media.phone]: {
        default: archiveScale.dockBottom,
        [KEYBOARD_OPEN]: space.s12,
      },
    },
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      inset: space.s0,
      zIndex: -1,
      backgroundImage: archiveScale.dockFade,
    },
  },
  // The search field's box: the field fills it. On the dock it takes the
  // pointer back from the dock around it.
  search: {
    pointerEvents: "auto",
    width: { default: searchField.rest, [media.phone]: "100%" },
    minWidth: searchField.min,
    flexShrink: 100,
  },
  // Longhands, so they outrank the field's own padding.
  searchField: {
    paddingLeft: { default: null, [media.phone]: space.s14 },
    paddingRight: { default: null, [media.phone]: space.s14 },
  },
  shrink0: { flexShrink: 0 },
  pickerLabel: {
    maxWidth: archiveScale.pickerLabel,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemLabel: { minWidth: 0, flex: "1 1 0%" },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemGlyph: { flexShrink: 0, color: color.dim },
  tileSlot: {
    width: repoTileScale.size,
    height: repoTileScale.size,
    flexShrink: 0,
  },
  // A plain list rather than a bordered card. At 200 rows an outer border is
  // a box around the page itself; inset row separators carry the structure.
  // The list extends 12px past the content edge so the hover wash has room.
  list: { marginInline: `calc(-1 * ${space.s12})` },
  skeletonRow: { paddingLeft: space.s12, paddingRight: space.s12 },
  section: { marginTop: space.s24 },
  sectionLabel: {
    margin: space.s0,
    paddingInline: space.s12,
    paddingBottom: space.s6,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.faint,
  },
  sectionRows: { margin: space.s0, listStyle: "none", padding: space.s0 },
  note: {
    margin: space.s0,
    paddingInline: space.s12,
    paddingTop: space.s16,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  noteRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  // Mobile swipe frame. The Restore action sits behind the opaque row.
  swipeRow: {
    position: "relative",
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    "--swipe-action-w": space.s0,
  },
  swipeAction: {
    position: "absolute",
    insetBlock: space.s0,
    right: space.s0,
    display: { default: "none", [media.phone]: "flex" },
    width: archiveScale.swipeActionWidth,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    alignItems: "center",
    justifyContent: "center",
    gap: space.s6,
    borderStyle: "none",
    backgroundColor: color.accent,
    paddingInline: space.s12,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.onAccent,
    opacity: { default: 0, ":is([data-open])": 1 },
    touchAction: { default: null, [media.phone]: "manipulation" },
  },
  swipeGlyph: { flexShrink: 0 },
  // A row. `relative` positions three things: the separator below it, the
  // open-button's full-bleed overlay and the action that sits above it.
  //
  // `:focus-within` matters as much as the hover: with the whole row
  // clickable through an overlay, keyboard focus lands on a button whose
  // visible text is only the title, and lighting the row is what says how
  // far the target reaches.
  //
  // The separator is the row's own `::after`, inset past the repo tile (the
  // row's inset, the 18px tile and the gap: 40px, 48px on a phone) and gone
  // on the last row. It also clears out around the highlight: the hovered
  // row hides its own, and the one above a hovered row hides its too, so a
  // lit row is a clean slab rather than a strip with a line cutting its
  // corner.
  row: {
    position: "relative",
    zIndex: { default: null, [media.phone]: 1 },
    display: "flex",
    alignItems: "flex-start",
    gap: space.s10,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: { default: space.s12, [media.phone]: space.s20 },
    paddingBlock: { default: space.s10, [media.phone]: space.s16 },
    touchAction: { default: null, [media.phone]: "pan-y" },
    backgroundColor: {
      default: null,
      [media.phone]: color.page,
      ":hover": { default: null, [media.hover]: color.hover },
      ":focus-within": color.hover,
    },
    transform: { default: null, [media.phone]: archiveScale.swipeX },
    transitionProperty: "color, background-color, transform",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::after": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      right: space.s12,
      bottom: space.s0,
      left: { default: space.s40, [media.phone]: space.s48 },
      height: stroke.hairline,
      backgroundColor: color.line,
      opacity: {
        default: null,
        ":hover": { default: null, [media.hover]: 0 },
        ":focus-within": 0,
        [stylex.when.ancestor(":last-child", archivedItemMarker)]: 0,
        [stylex.when.ancestor(":has(+ li:hover)", archivedItemMarker)]: 0,
        [stylex.when.ancestor(":has(+ li:focus-within)", archivedItemMarker)]:
          0,
      },
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
  rowDragging: {
    transitionProperty: {
      default: "color, background-color, transform",
      [media.phone]: "none",
    },
    willChange: { default: null, [media.phone]: "transform" },
  },
  rowSwiped: { willChange: { default: null, [media.phone]: "transform" } },
  // The open action, stretched over the whole row by its own `::after` so a
  // click anywhere opens the session, including on the repo tile and the
  // timestamp. The ring stays on the title (the thing a reader is aiming at);
  // the row's `:focus-within` wash carries the rest.
  open: {
    minWidth: 0,
    flex: "1 1 0%",
    cursor: "pointer",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: color.transparent,
    padding: space.s0,
    textAlign: "left",
    "::after": { content: "''", position: "absolute", inset: space.s0 },
  },
  // The title line: the name, then the origin chip trailing it. The chip
  // sits here rather than on the meta line so a row with nothing else to
  // say stays one line tall.
  titleRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  title: {
    display: "block",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: { default: text.label, [media.phone]: text.body },
    color: color.fg,
  },
  // The line under the title, and only when it has something to say: a
  // field the current filter already fixes is the same word on every row.
  meta: {
    marginTop: space.s4,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s10,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  metaTime: {
    display: { default: "none", [media.phone]: "inline" },
    flexShrink: 0,
  },
  phoneTime: {
    marginTop: space.s4,
    display: { default: "none", [media.phone]: "block" },
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  // The timestamp and Restore, always shown on desktop. Phones restore with
  // the labelled swipe action (or the long-press menu) instead, so every row
  // stays visually quiet there.
  trail: {
    display: { default: "flex", [media.phone]: "none" },
    minHeight: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    color: color.faint,
  },
  time: {
    width: archiveScale.timeWidth,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.none,
    fontVariantNumeric: "tabular-nums",
  },
  // Above the row's open overlay; the negative margin keeps the row one
  // text line tall.
  restore: { position: "relative", zIndex: 1, display: "inline-flex" },
  restoreButton: { marginBlock: `calc(-1 * ${space.s4})` },
});

/** Follow the finger 1:1, then add light resistance past the revealed action. */
function restoreSwipeOffset(dx: number): number {
  if (dx >= 0) return 0;
  if (dx >= -RESTORE_SWIPE_PX) return dx;
  return Math.max(-104, -RESTORE_SWIPE_PX + (dx + RESTORE_SWIPE_PX) * 0.18);
}

/**
 * `"mine"`, `"everyone"`, or one teammate's lowercased `startedBy` name — the
 * archive is shared, so "whose is this" is a person, not a boolean.
 */
type OwnerFilter = "mine" | "everyone" | (string & {});
type PopupAlign = "start" | "end";
type ReasonFilter = "all" | "manual" | "auto";

const ARCHIVE_SECTION_ORDER = ["today", "yesterday", "week", "older"] as const;
type ArchiveSectionKey = (typeof ARCHIVE_SECTION_ORDER)[number];

const ARCHIVE_SECTION_LABELS: Record<ArchiveSectionKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Past 7 days",
  older: "Older",
};

function archiveSectionKey(dateString: string, today: Date): ArchiveSectionKey {
  const date = new Date(dateString);
  if (!Number.isFinite(date.getTime())) return "older";
  // Compare local calendar days through UTC ordinals. A raw millisecond
  // difference misclassifies rows across daylight-saving boundaries.
  const todayOrdinal = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const dateOrdinal = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );
  const daysAgo = Math.max(
    0,
    Math.round((todayOrdinal - dateOrdinal) / 86_400_000),
  );
  if (daysAgo === 0) return "today";
  if (daysAgo === 1) return "yesterday";
  if (daysAgo < 7) return "week";
  return "older";
}

function archiveSections(sessions: UnifiedSession[]) {
  const groups = new Map<ArchiveSectionKey, UnifiedSession[]>();
  const today = new Date();
  for (const session of sessions) {
    const key = archiveSectionKey(session.lastActivity, today);
    const group = groups.get(key);
    if (group) group.push(session);
    else groups.set(key, [session]);
  }
  return ARCHIVE_SECTION_ORDER.flatMap((key) => {
    const items = groups.get(key);
    return items ? [{ key, label: ARCHIVE_SECTION_LABELS[key], items }] : [];
  });
}

// Manual archiving is the only reason an old registry/file entry can be
// missing `archivedReason` (it predates the field) — treat unset as manual.
function isAutoReason(s: UnifiedSession): boolean {
  return !!s.archivedReason && s.archivedReason !== "manual";
}

// Repo-less sessions group under the literal FALLBACK_REPO bucket, not the
// sidebar's default-repo lane (see lib/session-repo for the fork rationale).
function sessionRepo(s: UnifiedSession): string {
  return sessionRepoOr(s, FALLBACK_REPO);
}

/** Lowercased, with branch-style separators read as spaces, so "t4 gpus"
 * finds the branch `how-many-t4-gpus`. */
function searchText(text: string): string {
  return text.toLowerCase().replace(/[-_/\s]+/g, " ");
}

/** Whether an archived row matches the search box: every word must appear
 * somewhere in its workspace name, title, repo, branch, owner, automation or id (so a
 * pasted session id finds its row). Exported for tests. */
export function archivedMatchesSearch(s: UnifiedSession, query: string) {
  const terms = searchText(query).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const hay = searchText(
    [
      s.workspaceName,
      s.title,
      sessionRepo(s),
      s.branch,
      s.startedBy,
      s.automation,
      s.id,
    ]
      .filter(Boolean)
      .join(" "),
  );
  return terms.every((term) => hay.includes(term));
}

// The repo the sidebar is currently filtered to ("all" when unset), read fresh
// so we inherit it as the archived page's starting repo.
function sidebarRepo(): string {
  try {
    const parsed = sidebarFilterSchema.safeParse(
      JSON.parse(localStorage.getItem(SIDEBAR_FILTER_KEY) || "{}"),
    );
    return parsed.success ? (parsed.data.repo ?? "all") : "all";
  } catch {
    return "all";
  }
}

/**
 * The chip naming where a session came from — rendered only when it says
 * something. An automation's name is worth a chip; so is a session that
 * arrived from Slack or Linear, or one that ran read-only. A code session
 * started here is the default and gets none: `os¹` on all six hundred rows is
 * a column of noise dressed as data.
 */
function originChip(s: UnifiedSession): { label: string; tone: string } | null {
  if (s.automation) return { label: s.automation, tone: "" };
  if (s.mode === "ask") return { label: "ask", tone: sourceChipTone("ask") };
  if (s.source && s.source !== "opensession") {
    return {
      label: sessionSourceLabel(s.source),
      tone: sourceChipTone(s.source),
    };
  }
  return null;
}

export function Archived({
  sessions,
  loaded,
  onSelect,
  onChanged,
  topbarActionsEl,
}: Props) {
  const currentUser = useCurrentUser();
  const isPhone = useIsPhone();
  const roster = usePeople();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Scope: default to *my* archived sessions, and inherit the sidebar's
  // repo filter — both still adjustable here.
  const [owner, setOwner] = useState<OwnerFilter>("mine");
  const [repo, setRepo] = useState<string>(sidebarRepo);
  const [reason, setReason] = useState<ReasonFilter>("all");
  const [restoreSwipe, setRestoreSwipe] = useState<RestoreSwipe | null>(null);
  const [draggingRestoreId, setDraggingRestoreId] = useState<string | null>(
    null,
  );
  const restoreSwipeOrigin = useRef<RestoreSwipeOrigin | null>(null);
  const restoreSwiping = useRef(false);
  const restoreSwipeOffsetRef = useRef(0);

  useEffect(() => {
    if (isPhone) return;
    setRestoreSwipe(null);
    restoreSwipeOffsetRef.current = 0;
  }, [isPhone]);

  useEffect(() => {
    document.title = docTitle("Archived");
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, []);

  const allArchived = sessions.filter((s) => s.archived);
  const hasAutoArchived = allArchived.some(isAutoReason);

  // Teammates who archived something, most-archived first — the Owner options
  // beyond you. Built from the whole archived set, not the filtered one, so
  // choosing a person doesn't empty the list you chose them from.
  const meKey = currentUser.toLowerCase();
  const canonical = canonicalNames(roster);
  const people = sessionOwners(allArchived, canonical, meKey);

  // Repos present in the archived set, most-used first — the repo dropdown options.
  const repos = (() => {
    const counts = new Map<string, number>();
    for (const s of allArchived) {
      const p = sessionRepo(s);
      counts.set(p, (counts.get(p) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  })();

  // If the inherited repo isn't among the archived sessions, fall back to "all"
  // so the list isn't mysteriously empty on open.
  useEffect(() => {
    if (repo !== "all" && !repos.includes(repo)) setRepo("all");
  }, [repo, repos]);

  // Same for a teammate who no longer has anything archived — but only once
  // people have been seen at all, so a reload doesn't drop the choice mid-flight.
  useEffect(() => {
    if (
      owner !== "mine" &&
      owner !== "everyone" &&
      people.length > 0 &&
      !people.some((p) => p.key === owner)
    )
      setOwner("everyone");
  }, [owner, people]);

  const archived = (() => {
    let list = allArchived;
    if (owner !== "everyone") {
      const user = owner === "mine" ? meKey : owner;
      list = list.filter((s) => sessionHasOwner(s, user, canonical));
    }
    if (repo !== "all") list = list.filter((s) => sessionRepo(s) === repo);
    if (reason !== "all")
      list = list.filter((s) =>
        reason === "auto" ? isAutoReason(s) : !isAutoReason(s),
      );
    if (search.trim())
      list = list.filter((s) => archivedMatchesSearch(s, search));
    return list;
  })();
  // The page opens scoped to your sessions and the sidebar's repo, so a
  // search can come back empty while the match sits one filter away. Count
  // those so the list can say so instead of reading as "not archived".
  const filtered = owner !== "everyone" || repo !== "all" || reason !== "all";
  const hiddenMatches =
    search.trim() && filtered
      ? allArchived.filter((s) => archivedMatchesSearch(s, search)).length -
        archived.length
      : 0;
  const clearFilters = () => {
    setOwner("everyone");
    setRepo("all");
    setReason("all");
  };
  const hiddenMatchesNote =
    hiddenMatches > 0 ? (
      <p {...stylex.props(styles.note, styles.noteRow)}>
        {hiddenMatches === 1
          ? "1 more match outside these filters."
          : `${hiddenMatches} more matches outside these filters.`}
        <Button size="sm" variant="soft" onClick={clearFilters}>
          Show all
        </Button>
      </p>
    ) : null;
  const visibleArchived = archived.slice(0, PAGE_SIZE);
  const sections = archiveSections(visibleArchived);

  async function handleUnarchive(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    setBusy(id);
    await (async () => {
      await archiveSessionApi(id, false);
      onChanged();
    })().finally(async () => {
      setBusy(null);
    });
  }

  function closeRestoreSwipe() {
    setRestoreSwipe(null);
    restoreSwipeOffsetRef.current = 0;
  }

  function restoreTouchStart(id: string, e: React.TouchEvent<HTMLElement>) {
    if (!isPhone || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const existingOffset = restoreSwipe?.id === id ? restoreSwipe.offset : 0;
    if (restoreSwipe?.id && restoreSwipe.id !== id) closeRestoreSwipe();
    restoreSwiping.current = false;
    restoreSwipeOffsetRef.current = existingOffset;
    restoreSwipeOrigin.current = {
      id,
      x: touch.clientX - existingOffset,
      y: touch.clientY,
      allowRight: existingOffset < 0,
    };
  }

  function restoreTouchMove(id: string, e: React.TouchEvent<HTMLElement>) {
    if (!isPhone || e.touches.length !== 1) return;
    const origin = restoreSwipeOrigin.current;
    if (!origin || origin.id !== id) return;
    const touch = e.touches[0];
    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (!restoreSwiping.current) {
      const horizontal =
        Math.abs(dx) > RESTORE_SWIPE_AXIS_LOCK && Math.abs(dx) > Math.abs(dy);
      if (!horizontal || (dx > 0 && !origin.allowRight)) return;
      restoreSwiping.current = true;
      setDraggingRestoreId(id);
    }
    e.preventDefault();
    const offset = restoreSwipeOffset(dx);
    restoreSwipeOffsetRef.current = offset;
    const row = e.currentTarget;
    row.style.setProperty("--swipe-x", `${offset}px`);
    row.parentElement?.style.setProperty(
      "--swipe-action-w",
      `${Math.max(RESTORE_SWIPE_PX, Math.abs(offset))}px`,
    );
  }

  function restoreTouchEnd(id: string, e: React.TouchEvent<HTMLElement>) {
    const wasSwiping = restoreSwiping.current;
    restoreSwipeOrigin.current = null;
    restoreSwiping.current = false;
    setDraggingRestoreId(null);
    const row = e.currentTarget;
    row.style.removeProperty("--swipe-x");
    row.parentElement?.style.removeProperty("--swipe-action-w");
    if (wasSwiping) {
      e.preventDefault();
      const snapped =
        restoreSwipeOffsetRef.current < -RESTORE_SWIPE_THRESHOLD
          ? -RESTORE_SWIPE_PX
          : 0;
      restoreSwipeOffsetRef.current = snapped;
      setRestoreSwipe(snapped ? { id, offset: snapped } : null);
      return;
    }
    if (restoreSwipe?.id === id) {
      e.preventDefault();
      closeRestoreSwipe();
    }
  }

  function restoreTouchCancel(e: React.TouchEvent<HTMLElement>) {
    restoreSwipeOrigin.current = null;
    restoreSwiping.current = false;
    setDraggingRestoreId(null);
    const row = e.currentTarget;
    row.style.removeProperty("--swipe-x");
    row.parentElement?.style.removeProperty("--swipe-action-w");
    closeRestoreSwipe();
  }

  // Match Pull requests on desktop. On a phone the pickers sit in a row above
  // the list, as on Feed, while Search floats at the thumb edge below it.
  const searchAction = (
    <div {...stylex.props(styles.search)}>
      <Input
        className={stylex.props(styles.searchField).className}
        type="search"
        aria-label="Search archived sessions"
        placeholder="Search archived…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        spellCheck={false}
      />
    </div>
  );
  // Owner and repository are pickers side by side, each wearing its value, so
  // the scope reads without opening anything. Reason stays behind an icon: it
  // only exists once something was auto-archived, and rarely changes.
  const ownerLabel =
    owner === "mine"
      ? "My archived"
      : owner === "everyone"
        ? "Everyone"
        : (people.find((p) => p.key === owner)?.label ?? owner);
  const renderOwnerPicker = (align: PopupAlign) => (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            icon={
              owner === "everyone" ? (
                <IconPeople size={20} />
              ) : (
                <UserAvatar
                  name={owner === "mine" ? currentUser : ownerLabel}
                  size={18}
                />
              )
            }
            caret
            aria-label={`Owner, ${ownerLabel}`}
            xstyle={styles.shrink0}
          >
            <span {...stylex.props(styles.pickerLabel)}>{ownerLabel}</span>
          </Button>
        }
      />
      <Menu.Popup align={align}>
        <Menu.RadioGroup
          value={owner}
          onValueChange={(value) => setOwner(String(value))}
        >
          <Menu.RadioItem value="mine" closeOnClick>
            <UserAvatar name={currentUser} size={18} />
            <span {...stylex.props(styles.itemLabel)}>My archived</span>
            <Menu.Check on={owner === "mine"} />
          </Menu.RadioItem>
          {people.map(({ key, label }) => (
            <Menu.RadioItem key={key} value={key} closeOnClick>
              <UserAvatar name={label} size={18} />
              <span {...stylex.props(styles.itemLabel, styles.truncate)}>
                {label}
              </span>
              <Menu.Check on={owner === key} />
            </Menu.RadioItem>
          ))}
          <Menu.RadioItem value="everyone" closeOnClick>
            <IconPeople size={20} {...stylex.props(styles.itemGlyph)} />
            <span {...stylex.props(styles.itemLabel)}>Everyone</span>
            <Menu.Check on={owner === "everyone"} />
          </Menu.RadioItem>
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
  const renderRepoPicker = (align: PopupAlign) =>
    repos.length > 1 && (
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              icon={
                repo === "all" ? (
                  <IconRepo size={20} />
                ) : (
                  <RepoTile name={repo} size={18} />
                )
              }
              caret
              aria-label={`Repository, ${repo === "all" ? "All repos" : repoLabel(repo)}`}
              xstyle={styles.shrink0}
            >
              <span {...stylex.props(styles.pickerLabel)}>
                {repo === "all" ? "All repos" : repoLabel(repo)}
              </span>
            </Button>
          }
        />
        <Menu.Popup align={align}>
          <Menu.RadioGroup
            value={repo}
            onValueChange={(value) => setRepo(String(value))}
          >
            <Menu.RadioItem value="all" closeOnClick>
              {/* Sized to the tiles below so every label shares one edge. */}
              <span {...stylex.props(styles.tileSlot)} />
              <span {...stylex.props(styles.itemLabel)}>All repos</span>
              <Menu.Check on={repo === "all"} />
            </Menu.RadioItem>
            {repos.map((name) => (
              <Menu.RadioItem key={name} value={name} closeOnClick>
                <RepoTile name={name} size={18} />
                <span {...stylex.props(styles.itemLabel, styles.truncate)}>
                  {repoLabel(name)}
                </span>
                <Menu.Check on={repo === name} />
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Popup>
      </Menu.Root>
    );
  const REASON_LABEL: Record<ReasonFilter, string> = {
    all: "All",
    auto: "Auto-archived",
    manual: "Manual",
  };
  const renderReasonPicker = (align: PopupAlign) =>
    hasAutoArchived && (
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              icon={<IconFilter size={20} />}
              aria-label={`Reason, ${REASON_LABEL[reason]}`}
              xstyle={styles.shrink0}
              data-on={reason !== "all" || undefined}
            />
          }
        />
        <Menu.Popup align={align}>
          <Menu.RadioGroup
            value={reason}
            onValueChange={(value) => {
              if (value === "all" || value === "auto" || value === "manual") {
                setReason(value);
              }
            }}
          >
            {(["all", "auto", "manual"] as const).map((value) => (
              <Menu.RadioItem key={value} value={value} closeOnClick>
                <span {...stylex.props(styles.itemLabel)}>
                  {REASON_LABEL[value]}
                </span>
                <Menu.Check on={reason === value} />
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Popup>
      </Menu.Root>
    );
  const renderFilters = (align: PopupAlign) => (
    <>
      {renderOwnerPicker(align)}
      {renderRepoPicker(align)}
      {renderReasonPicker(align)}
    </>
  );
  // No match count: the list itself shows what matched, and the pickers
  // already say why.
  const actions = (
    <>
      {searchAction}
      <div {...stylex.props(styles.filters)}>{renderFilters("end")}</div>
    </>
  );

  const desktopPortaled = !!topbarActionsEl && !isPhone;

  return (
    <div data-page-scroll {...stylex.props(styles.scroller)}>
      {desktopPortaled ? createPortal(actions, topbarActionsEl) : null}
      <div {...stylex.props(styles.column)}>
        {!isPhone && !desktopPortaled ? (
          <div {...stylex.props(styles.actions)}>{actions}</div>
        ) : null}
        <div {...stylex.props(styles.phoneFilters)}>
          {renderFilters("start")}
        </div>
        {archived.length === 0 && !loaded ? (
          // Not "nothing archived" — nothing YET. Claiming the list is empty
          // while it is still in flight is what makes a slow load read as data
          // loss. Match the borderless list geometry so the rows land where
          // these sat instead of changing surface when loading completes.
          <ListSkeleton
            variant="rows"
            rows={8}
            label="Loading archived sessions"
            className={stylex.props(styles.list).className}
            rowClassName={stylex.props(styles.skeletonRow).className}
          />
        ) : archived.length === 0 ? (
          <>
            {/* A search or a repo that empties the list is an answer, not an
                empty page, so it keeps the small state. */}
            {search || repo !== "all" ? (
              <EmptyState
                icon={<IconArchive size={22} />}
                title="Nothing archived matches"
              >
                Try another search or filter.
              </EmptyState>
            ) : (
              <EmptyState
                placement="page"
                icon={<IconArchive size={22} />}
                title="Nothing archived yet"
              >
                Sessions you archive are kept here.
              </EmptyState>
            )}
            {hiddenMatchesNote}
          </>
        ) : (
          <div {...stylex.props(styles.list)}>
            {sections.map((section, sectionIndex) => (
              <section
                key={section.key}
                {...stylex.props(sectionIndex > 0 && styles.section)}
              >
                <h2 {...stylex.props(styles.sectionLabel)}>{section.label}</h2>
                <ul {...stylex.props(styles.sectionRows)}>
                  {section.items.map((s) => {
                    const chip = originChip(s);
                    // A field the current filter already fixes is the same word on
                    // every row, so each one only appears when it varies: who,
                    // while looking at everyone's; why, while not filtered by
                    // reason. The repo is the tile, which carries it in a glance.
                    const meta = [
                      // The name the sidebar showed for this work, when the
                      // tab's own title differs from it.
                      s.workspaceName && s.workspaceName !== s.title && (
                        <span key="ws" {...stylex.props(styles.truncate)}>
                          {s.workspaceName}
                        </span>
                      ),
                      owner === "everyone" && s.startedBy && (
                        <span key="by" {...stylex.props(styles.truncate)}>
                          {s.startedBy}
                        </span>
                      ),
                      reason === "all" && isAutoReason(s) && (
                        <span
                          key="auto"
                          className={cn(SOURCE_CHIP, sourceChipTone("cli"))}
                          title={`Auto-archived (${s.archivedReason})`}
                        >
                          auto
                        </span>
                      ),
                    ].filter(Boolean);
                    const swipeOffset =
                      restoreSwipe?.id === s.id ? restoreSwipe.offset : 0;
                    const dragging = draggingRestoreId === s.id;
                    const actionStyle: RestoreActionStyle | undefined =
                      swipeOffset
                        ? {
                            "--swipe-action-w": `${Math.max(
                              RESTORE_SWIPE_PX,
                              Math.abs(swipeOffset),
                            )}px`,
                          }
                        : undefined;
                    const rowStyle: RestoreRowStyle | undefined = swipeOffset
                      ? { "--swipe-x": `${swipeOffset}px` }
                      : undefined;
                    // The row, which is its right-click menu's target too.
                    const row = (
                      <div
                        {...stylex.props(
                          styles.row,
                          dragging && styles.rowDragging,
                          !!swipeOffset && styles.rowSwiped,
                        )}
                        style={rowStyle}
                        onTouchStart={(e) => restoreTouchStart(s.id, e)}
                        onTouchMove={(e) => restoreTouchMove(s.id, e)}
                        onTouchEnd={(e) => restoreTouchEnd(s.id, e)}
                        onTouchCancel={restoreTouchCancel}
                      />
                    );
                    return (
                      <li
                        key={s.id}
                        {...stylex.props(styles.swipeRow, archivedItemMarker)}
                        data-swipe-row=""
                        style={actionStyle}
                      >
                        <ListRow
                          variant="bare"
                          type="button"
                          className={stylex.props(styles.swipeAction).className}
                          data-open={dragging || swipeOffset ? "" : undefined}
                          disabled={busy === s.id}
                          onClick={(e) => {
                            closeRestoreSwipe();
                            void handleUnarchive(e, s.id);
                          }}
                        >
                          <IconUnarchive
                            size={20}
                            {...stylex.props(styles.swipeGlyph)}
                          />
                          <span>Restore</span>
                        </ListRow>
                        <ContextMenu.Root>
                          <ContextMenu.Trigger render={row}>
                            <RepoTile name={sessionRepo(s)} />
                            <ListRow
                              variant="bare"
                              type="button"
                              className={
                                stylex.props(styles.open, focusStyles.ring)
                                  .className
                              }
                              onClick={() => {
                                if (restoreSwipe?.id === s.id) {
                                  closeRestoreSwipe();
                                  return;
                                }
                                onSelect(s);
                              }}
                            >
                              <span {...stylex.props(styles.titleRow)}>
                                <span {...stylex.props(styles.title)}>
                                  {s.title}
                                </span>
                                {chip && (
                                  <span className={cn(SOURCE_CHIP, chip.tone)}>
                                    {chip.label}
                                  </span>
                                )}
                              </span>
                              {meta.length > 0 ? (
                                <span {...stylex.props(styles.meta)}>
                                  {meta}
                                  <span {...stylex.props(styles.metaTime)}>
                                    {relativeTime(s.lastActivity)}
                                  </span>
                                </span>
                              ) : (
                                <span {...stylex.props(styles.phoneTime)}>
                                  {relativeTime(s.lastActivity)}
                                </span>
                              )}
                            </ListRow>
                            <span {...stylex.props(styles.trail)}>
                              <span {...stylex.props(styles.time)}>
                                {relativeTime(s.lastActivity)}
                              </span>
                              <span {...stylex.props(styles.restore)}>
                                <Tooltip label="Restore">
                                  <Button
                                    size="sm"
                                    variant="quiet"
                                    xstyle={styles.restoreButton}
                                    icon={<IconUnarchive size={20} />}
                                    aria-label="Restore session"
                                    disabled={busy === s.id}
                                    onClick={(e) =>
                                      void handleUnarchive(e, s.id)
                                    }
                                  />
                                </Tooltip>
                              </span>
                            </span>
                          </ContextMenu.Trigger>
                          <ContextMenu.Popup>
                            <ContextMenu.Item
                              disabled={busy === s.id}
                              onClick={(e) => void handleUnarchive(e, s.id)}
                            >
                              <IconUnarchive size={20} className={MENU_ICON} />
                              <span>Restore</span>
                            </ContextMenu.Item>
                          </ContextMenu.Popup>
                        </ContextMenu.Root>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {archived.length > PAGE_SIZE && (
              <p {...stylex.props(styles.note)}>
                Showing the first {PAGE_SIZE} of {archived.length}. Search to
                reach the older ones.
              </p>
            )}
            {hiddenMatchesNote}
          </div>
        )}
      </div>
      {isPhone ? (
        <div {...stylex.props(styles.dock)}>{searchAction}</div>
      ) : null}
    </div>
  );
}
