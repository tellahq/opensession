import { repoLabel } from "../lib/repo-label";
import { cleanSessionTitle } from "../lib/session-title";
import { AGENT_NAME } from "../lib/brand";
import React, { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import type {
  UnifiedSession,
  WSClientMessage,
  WSServerMessage,
} from "../lib/types";
import { relativeTime } from "../lib/api";
import { PrPanel } from "./PrPanel";
import { providerFromUrl, avatarUrl } from "../lib/provider";
import { EmptyState } from "../ui/state";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { Dot, WorkingPill, type DotTone } from "../ui/status";
import { UnderlineTabs } from "../ui/tabs";
import { ExpandingSearch } from "./ExpandingSearch";
import { IconBranches, IconChevronLeft, IconPullRequest } from "./icons";
import { PrStateIcon } from "./pr/PrStateIcon";
import { cn } from "../ui/cn";
import { focusStyles } from "../ui/focus-styles";
import { reviewRow } from "../lib/review-row";
import { reviewTable } from "../lib/review.stylex";
import {
  color,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";

interface Props {
  sessions: UnifiedSession[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenSession: (id: string) => void;
  /** Open another PR in the review panel (stack map layer links). */
  onOpenPr?: (repo: string, branch: string) => void;
  onAddToInput: (id: string, text: string) => void;
  send?: (msg: WSClientMessage) => void;
  addHandler?: (handler: (msg: WSServerMessage) => void) => () => void;
}

type FilterKey = "review" | "open" | "merged" | "closed" | "all";
type StateKind = "open" | "draft" | "merged" | "closed";

const STATE_RANK = {
  OPEN: 0,
  CLOSED: 1,
  MERGED: 2,
} satisfies Record<NonNullable<UnifiedSession["prState"]>, number>;

function stateRank(state: UnifiedSession["prState"]): number {
  return state ? STATE_RANK[state] : 1;
}

/* ── Table geometry ──────────────────────────────────────────────────────────
   The row grid and its cells are shared by the header row and every PR row.

   Two responsive steps, and both are ranges rather than a stack of max-width
   queries: below 1180px drops the Review and Author columns, and at phone
   width the grid turns into a wrapped card that shows them again. The middle
   step is nested under the desktop query, so it stays independent of how two
   max-width queries order against each other. */
const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

const table = stylex.create({
  row: {
    display: "grid",
    width: "100%",
    gridTemplateColumns: {
      default: reviewTable.columns,
      [reviewTable.narrow]: reviewTable.columnsNarrow,
    },
    alignItems: "center",
    gap: space.s14,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.line,
    paddingInline: space.s20,
    textAlign: "left",
  },
  state: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.medium,
    order: { default: null, [media.phone]: 1 },
  },
  title: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s4,
    order: { default: null, [media.phone]: 2 },
    flex: { default: null, [media.phone]: reviewTable.titlePhone },
  },
  checks: {
    order: { default: null, [media.phone]: 3 },
    display: { default: null, [media.phone]: "inline-flex" },
  },
  changes: {
    order: { default: null, [media.phone]: 4 },
    display: { default: null, [media.phone]: "inline-flex" },
    flexDirection: { default: null, [media.phone]: "row" },
    alignItems: { default: null, [media.phone]: "center" },
    gap: { default: null, [media.phone]: space.s8 },
  },
  review: {
    order: { default: null, [media.phone]: 5 },
    display: {
      default: null,
      [media.phone]: "inline-flex",
      [media.desktop]: { default: null, [reviewTable.narrow]: "none" },
    },
  },
  author: {
    display: {
      default: "flex",
      [media.phone]: "inline-flex",
      [media.desktop]: { default: "flex", [reviewTable.narrow]: "none" },
    },
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    order: { default: null, [media.phone]: 6 },
  },
  updated: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    whiteSpace: "nowrap",
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
    order: { default: null, [media.phone]: 7 },
    marginLeft: { default: null, [media.phone]: "auto" },
  },
});

/** "—" and other absent values, wherever a cell has nothing to say. */
const absent = stylex.create({
  text: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
});

/** Ink per PR state, and per CI rollup tone. */
const ink = stylex.create({
  open: { color: color.green },
  draft: { color: color.dim },
  merged: { color: color.purple },
  closed: { color: color.red },
  green: { color: color.green },
  red: { color: color.red },
  yellow: { color: color.yellow },
  faint: { color: color.faint },
});

const STATE_TONE = {
  open: ink.open,
  draft: ink.draft,
  merged: ink.merged,
  closed: ink.closed,
} satisfies Record<StateKind, typeof ink.open>;

const STATE_META = {
  open: { key: "open", label: "Open" },
  draft: { key: "draft", label: "Draft" },
  merged: { key: "merged", label: "Merged" },
  closed: { key: "closed", label: "Closed" },
} satisfies Record<StateKind, { key: StateKind; label: string }>;

type ChecksTone = "pass" | "fail" | "pending";

/** Dot tone and label ink per CI rollup tone. The pending dot keeps
 *  `rv-check-dot-pending` as a bare hook: base.css names it in the
 *  reduced-motion exceptions, so dropping it would freeze the one dot that
 *  means "still running". */
const CHECKS_TONE: Record<
  ChecksTone,
  { dot: DotTone; live?: boolean; label: typeof ink.green }
> = {
  pass: { dot: "green", label: ink.green },
  fail: { dot: "red", label: ink.red },
  pending: {
    dot: "yellow",
    live: true,
    label: ink.yellow,
  },
};

function prNum(s: UnifiedSession): string | null {
  if (s.prNumber) return `#${s.prNumber}`;
  const m = s.prUrl?.match(/\/pull\/(\d+)/);
  return m ? `#${m[1]}` : null;
}

// Sessions name themselves "Review · PR #1234 <real title>". Prefer the real PR
// title when we have it; otherwise strip that bookkeeping prefix so the row
// shows the actual change, not the automation that opened it.
function cleanTitle(s: UnifiedSession): string {
  const t = s.prTitle?.trim();
  if (t) return t;
  return cleanSessionTitle(s.title || "") || s.title;
}

function stateMeta(s: UnifiedSession) {
  const state = s.prState || "OPEN";
  if (state === "MERGED") return STATE_META.merged;
  if (state === "CLOSED") return STATE_META.closed;
  if (s.prIsDraft) return STATE_META.draft;
  return STATE_META.open;
}

function needsReview(s: UnifiedSession): boolean {
  return (
    (s.prState || "OPEN") === "OPEN" &&
    !s.prIsDraft &&
    (s.prReviewDecision || "") !== "APPROVED"
  );
}

/** Compact CI rollup: a tone dot, count, and a thin proportional bar. */
function ChecksCell({ s }: { s: UnifiedSession }) {
  const c = s.prChecks;
  if (!c || c.total === 0) return <span {...stylex.props(absent.text)}>–</span>;
  const tone: ChecksTone =
    c.failed > 0 ? "fail" : c.pending > 0 ? "pending" : "pass";
  const label =
    tone === "fail"
      ? `${c.failed} failing`
      : tone === "pending"
        ? `${c.pending} running`
        : `${c.passed} passed`;
  const pct = (n: number) => `${(n / c.total) * 100}%`;
  return (
    <span
      {...stylex.props(cells.checks)}
      title={`${c.passed} passed · ${c.failed} failed · ${c.pending} pending · ${c.total} total`}
    >
      <Dot
        tone={CHECKS_TONE[tone].dot}
        className={
          CHECKS_TONE[tone].live
            ? cn("rv-check-dot-pending", stylex.props(cells.live).className)
            : undefined
        }
      />
      <span {...stylex.props(cells.nowrap, CHECKS_TONE[tone].label)}>
        {label}
      </span>
      <span {...stylex.props(cells.bar)} aria-hidden>
        <span {...stylex.props(cells.fill(pct(c.passed)), cells.pass)} />
        <span {...stylex.props(cells.fill(pct(c.failed)), cells.fail)} />
        <span {...stylex.props(cells.fill(pct(c.pending)), cells.pending)} />
      </span>
    </span>
  );
}

function ReviewCell({ s }: { s: UnifiedSession }) {
  const d = s.prReviewDecision || "";
  const review = (tone: typeof ink.green) => stylex.props(cells.review, tone);
  if ((s.prState || "OPEN") !== "OPEN")
    return <span {...stylex.props(absent.text)}>–</span>;
  if (d === "APPROVED") return <span {...review(ink.green)}>Approved</span>;
  if (d === "CHANGES_REQUESTED")
    return <span {...review(ink.yellow)}>Changes</span>;
  if (s.prIsDraft) return <span {...review(ink.faint)}>Draft</span>;
  return <span {...review(ink.faint)}>Review required</span>;
}

function ChangesCell({ s }: { s: UnifiedSession }) {
  const add = s.prAdditions ?? 0;
  const del = s.prDeletions ?? 0;
  const files = s.prChangedFiles ?? 0;
  if (!s.prChangedFiles && !add && !del)
    return <span {...stylex.props(absent.text)}>–</span>;
  const total = add + del || 1;
  const blocks = 5;
  const greens = Math.max(add > 0 ? 1 : 0, Math.round((add / total) * blocks));
  const reds = Math.max(del > 0 ? 1 : 0, Math.round((del / total) * blocks));
  const grays = Math.max(0, blocks - greens - reds);
  return (
    <span
      {...stylex.props(cells.changes)}
      title={`${files} file${files === 1 ? "" : "s"} changed`}
    >
      <span {...stylex.props(cells.counts)}>
        <span {...stylex.props(ink.green)}>+{add}</span>
        <span {...stylex.props(ink.red)}>−{del}</span>
      </span>
      <span {...stylex.props(cells.blocks)} aria-hidden>
        {Array.from({ length: greens }).map((_, i) => (
          <span key={`g${i}`} {...stylex.props(cells.block, cells.pass)} />
        ))}
        {Array.from({ length: reds }).map((_, i) => (
          <span key={`r${i}`} {...stylex.props(cells.block, cells.fail)} />
        ))}
        {Array.from({ length: grays }).map((_, i) => (
          <span key={`n${i}`} {...stylex.props(cells.block, cells.rest)} />
        ))}
      </span>
    </span>
  );
}

export function Reviews({
  sessions,
  selectedId,
  onSelect,
  onOpenSession,
  onOpenPr,
  onAddToInput,
  send,
  addHandler,
}: Props) {
  const [filter, setFilter] = useState<FilterKey>("review");
  const [query, setQuery] = useState("");

  // One row per PR (deduped by URL across the sessions on a branch), newest
  // session wins for metadata.
  const prSessions = (() => {
    const byPr = new Map<string, UnifiedSession>();
    for (const s of sessions) {
      if (!s.prUrl || s.archived) continue;
      const existing = byPr.get(s.prUrl);
      if (
        !existing ||
        new Date(s.lastActivity) > new Date(existing.lastActivity)
      ) {
        byPr.set(s.prUrl, s);
      }
    }
    return [...byPr.values()].sort((a, b) => {
      const r = stateRank(a.prState) - stateRank(b.prState);
      if (r !== 0) return r;
      return (
        new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime()
      );
    });
  })();

  const counts = (() => {
    const c = {
      review: 0,
      open: 0,
      merged: 0,
      closed: 0,
      all: prSessions.length,
    };
    for (const s of prSessions) {
      const state = s.prState || "OPEN";
      if (state === "OPEN") c.open++;
      else if (state === "MERGED") c.merged++;
      else if (state === "CLOSED") c.closed++;
      if (needsReview(s)) c.review++;
    }
    return c;
  })();

  const filtered = (() => {
    const q = query.trim().toLowerCase();
    return prSessions.filter((s) => {
      const state = s.prState || "OPEN";
      const passesFilter =
        filter === "all"
          ? true
          : filter === "review"
            ? needsReview(s)
            : filter === "open"
              ? state === "OPEN"
              : filter === "merged"
                ? state === "MERGED"
                : state === "CLOSED";
      if (!passesFilter) return false;
      if (!q) return true;
      return (
        cleanTitle(s).toLowerCase().includes(q) ||
        (s.branch || "").toLowerCase().includes(q) ||
        (prNum(s) || "").toLowerCase().includes(q) ||
        (s.prAuthor || "").toLowerCase().includes(q)
      );
    });
  })();

  const selected =
    (selectedId && filtered.find((s) => s.id === selectedId)) ||
    (selectedId && prSessions.find((s) => s.id === selectedId)) ||
    null;

  // Escape backs out of the detail drawer (unless typing in a field).
  const hasSelection = !!selected;
  useEffect(() => {
    if (!hasSelection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable)
      )
        return;
      onSelect("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasSelection, onSelect]);

  // Only label rows with their repo when the list actually spans repos.
  const multiRepo =
    new Set(prSessions.map((s) => s.repo || "repository")).size > 1;

  const TABS: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: "review", label: "Needs review", count: counts.review },
    { key: "open", label: "Open", count: counts.open },
    { key: "merged", label: "Merged", count: counts.merged },
    { key: "closed", label: "Closed", count: counts.closed },
    { key: "all", label: "All", count: counts.all },
  ];

  // Sidebar queue rows deep-link here with a selected session. Give the review
  // the whole main canvas: the PR info rail and diff already scroll
  // independently inside PrPanel, so retaining the old table rail only made
  // the code review cramped and duplicated the queue that remains visible in
  // the app sidebar.
  if (selected) {
    return (
      <div {...stylex.props(page.detail)}>
        <div {...stylex.props(page.back)}>
          <Button
            variant="ghost"
            icon={<IconChevronLeft size={20} />}
            onClick={() => onSelect("")}
          >
            Pull requests
          </Button>
        </div>
        <div {...stylex.props(page.fill)}>
          <PrPanel
            onOpenPr={onOpenPr}
            key={selected.id}
            sessionId={selected.id}
            onOpenSession={() => onOpenSession(selected.id)}
            onAddToInput={(text) => onAddToInput(selected.id, text)}
            send={send}
            addHandler={addHandler}
            sessions={sessions}
            walkthrough={selected.walkthrough}
          />
        </div>
      </div>
    );
  }

  return (
    <div {...stylex.props(page.root)}>
      <div {...stylex.props(page.scroller)}>
        <div {...stylex.props(page.head)}>
          <div {...stylex.props(page.titleRow)}>
            <h1 {...stylex.props(page.title)}>Reviews</h1>
            <ExpandingSearch
              label="Search pull requests"
              query={query}
              onQueryChange={setQuery}
            />
          </div>
          {/* Full-bleed hairline under the tab strip; the active tab's
              underline sits on top of it. The negative margin cancels the
              header's padding. Five tabs + counts don't fit a phone, so
              below 720px the strip scrolls edge to edge instead. */}
          <div {...stylex.props(page.tabs)}>
            <UnderlineTabs.Root
              label="Filter pull requests"
              value={filter}
              onValueChange={(value) => {
                const tab = TABS.find((t) => t.key === value);
                if (tab) setFilter(tab.key);
              }}
              className={stylex.props(page.tabsRoot).className}
            >
              {TABS.map((t) => (
                <UnderlineTabs.Tab key={t.key} value={t.key} count={t.count}>
                  {t.label}
                </UnderlineTabs.Tab>
              ))}
            </UnderlineTabs.Root>
          </div>
          {/* The header row lives inside the sticky header, so it pins with it
              as one block. Negative side margins cancel the header's padding so its
              divider spans the full width. */}
          {filtered.length > 0 && (
            <div {...stylex.props(table.row, page.columns)} role="row">
              <span {...stylex.props(table.state)}>Status</span>
              <span {...stylex.props(table.title)}>Pull request</span>
              <span {...stylex.props(table.checks)}>Checks</span>
              <span {...stylex.props(table.review)}>Review</span>
              <span {...stylex.props(table.changes)}>Changes</span>
              <span {...stylex.props(table.author)}>Author</span>
              <span {...stylex.props(table.updated)}>Updated</span>
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <div {...stylex.props(page.empty)}>
            <EmptyState
              placement={prSessions.length === 0 ? "page" : "block"}
              icon={<IconPullRequest size={22} />}
              title={
                prSessions.length === 0
                  ? "No pull requests yet"
                  : "Nothing here"
              }
            >
              {prSessions.length === 0
                ? `Pull requests opened by ${AGENT_NAME} sessions show up here.`
                : filter === "review"
                  ? "All caught up. Nothing needs review."
                  : "No pull requests match this filter."}
            </EmptyState>
          </div>
        ) : (
          <div {...stylex.props(page.list)} role="table">
            {filtered.map((s) => {
              const meta = stateMeta(s);
              return (
                <ListRow
                  key={s.prUrl}
                  variant="bare"
                  {...stylex.props(
                    reviewRow.row,
                    table.row,
                    page.row,
                    focusStyles.ringInset,
                  )}
                  onClick={() => onSelect(s.id)}
                  role="row"
                >
                  <span
                    {...stylex.props(table.state, STATE_TONE[meta.key])}
                    role="cell"
                  >
                    <PrStateIcon
                      state={s.prState || "OPEN"}
                      isDraft={s.prIsDraft}
                    />
                    <span {...stylex.props(cells.nowrap)}>{meta.label}</span>
                  </span>
                  <span {...stylex.props(table.title)} role="cell">
                    <span {...stylex.props(cells.titleLine)}>
                      <span {...stylex.props(cells.truncate, cells.prTitle)}>
                        {cleanTitle(s)}
                      </span>
                      {prNum(s) && (
                        <span {...stylex.props(absent.text, cells.number)}>
                          {prNum(s)}
                        </span>
                      )}
                    </span>
                    <span {...stylex.props(absent.text, cells.facts)}>
                      {multiRepo && (
                        <Badge>
                          {s.repo ? repoLabel(s.repo) : "repository"}
                        </Badge>
                      )}
                      {s.branch && (
                        <span {...stylex.props(cells.branch)}>
                          <IconBranches
                            dense
                            size={14}
                            {...stylex.props(cells.branchGlyph)}
                          />
                          <span {...stylex.props(cells.truncate)}>
                            {s.branch}
                          </span>
                        </span>
                      )}
                      {s.linearIssue && (
                        <Badge className={stylex.props(cells.wide).className}>
                          {s.linearIssue.identifier}
                        </Badge>
                      )}
                      {s.isRunning && <WorkingPill />}
                    </span>
                  </span>
                  <span {...stylex.props(table.checks)} role="cell">
                    <ChecksCell s={s} />
                  </span>
                  <span {...stylex.props(table.review)} role="cell">
                    <ReviewCell s={s} />
                  </span>
                  <span {...stylex.props(table.changes)} role="cell">
                    <ChangesCell s={s} />
                  </span>
                  <span {...stylex.props(table.author)} role="cell">
                    {s.prAuthor ? (
                      <>
                        {(() => {
                          // Hosts without user avatars (code.storage) fall back
                          // to an initial instead of a broken <img src="">.
                          const src = avatarUrl(
                            s.prAuthor,
                            providerFromUrl(s.prUrl),
                            40,
                          );
                          return src ? (
                            <img
                              {...stylex.props(cells.avatar)}
                              src={src}
                              alt=""
                              loading="lazy"
                            />
                          ) : (
                            <span
                              {...stylex.props(cells.avatar, cells.initial)}
                              aria-hidden
                            >
                              {s.prAuthor.charAt(0).toUpperCase()}
                            </span>
                          );
                        })()}
                        <span {...stylex.props(cells.truncate, cells.who)}>
                          {s.prAuthor}
                        </span>
                      </>
                    ) : (
                      <span {...stylex.props(absent.text)}>–</span>
                    )}
                  </span>
                  <span {...stylex.props(table.updated)} role="cell">
                    {relativeTime(s.prUpdatedAt || s.lastActivity)}
                  </span>
                </ListRow>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const cells = stylex.create({
  live: {
    animationName: pulse,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  checks: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  nowrap: { whiteSpace: "nowrap" },
  bar: {
    display: { default: "inline-flex", [media.phone]: "none" },
    height: space.s4,
    width: space.s48,
    flexShrink: 0,
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: color.active,
  },
  fill: (width: string) => ({ height: "100%", width }),
  pass: { backgroundColor: color.green },
  fail: { backgroundColor: color.red },
  pending: { backgroundColor: color.yellow },
  rest: { backgroundColor: color.lineStrong },
  review: {
    fontSize: text.meta,
    fontWeight: weight.medium,
    whiteSpace: "nowrap",
  },
  changes: { display: "inline-flex", flexDirection: "column", gap: space.s4 },
  counts: {
    display: "inline-flex",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  blocks: { display: "inline-flex", gap: space.s2 },
  block: {
    width: space.s8,
    height: space.s8,
    borderRadius: radius.xs,
    ["cornerShape"]: corner.squircle,
  },
  titleLine: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  prTitle: {
    fontSize: text.itemTitle,
    lineHeight: leading.tight,
    fontWeight: weight.medium,
  },
  number: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
  facts: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
  },
  branch: {
    display: "inline-flex",
    minWidth: 0,
    maxWidth: "100%",
    alignItems: "center",
    gap: space.s4,
    overflow: "hidden",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  branchGlyph: { flexShrink: 0, opacity: 0.7 },
  wide: { letterSpacing: tracking.wide },
  avatar: {
    width: reviewTable.avatar,
    height: reviewTable.avatar,
    flexShrink: 0,
    borderRadius: reviewTable.avatarRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.active,
  },
  initial: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  who: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
});

const page = stylex.create({
  detail: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  back: {
    display: { default: "none", [media.phone]: "flex" },
    flexShrink: 0,
    alignItems: "center",
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  fill: { minHeight: 0, flex: 1 },
  root: { position: "relative", display: "flex", minHeight: 0, flex: 1 },
  scroller: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    overflowY: "auto",
    overflowX: { default: null, [media.phone]: "hidden" },
  },
  head: {
    position: "sticky",
    top: 0,
    zIndex: 3,
    backgroundColor: color.page,
    paddingInline: space.s20,
    paddingTop: space.s16,
  },
  titleRow: {
    marginBottom: space.s12,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s16,
  },
  title: {
    margin: 0,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    letterSpacing: tracking.tight,
  },
  // Full-bleed hairline under the tab strip; the active tab's underline sits
  // on top of it. Five tabs and counts don't fit a phone, so there the strip
  // scrolls edge to edge.
  tabs: {
    marginInline: `calc(-1 * ${space.s20})`,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: space.s20,
    overflowX: { default: null, [media.phone]: "auto" },
    scrollbarWidth: { default: null, [media.phone]: "none" },
    "::-webkit-scrollbar": {
      display: { default: null, [media.phone]: "none" },
    },
  },
  tabsRoot: { minHeight: space.s40 },
  // The header row pins with the sticky header; negative margins cancel the
  // header's padding so its divider spans the full width.
  columns: {
    marginInline: `calc(-1 * ${space.s20})`,
    backgroundColor: color.page,
    paddingBlock: space.s8,
    fontSize: text.meta,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.faint,
    display: { default: "grid", [media.phone]: "none" },
  },
  empty: { display: "flex", flex: 1, justifyContent: "center" },
  list: { display: "flex", flexDirection: "column" },
  row: {
    display: { default: "grid", [media.phone]: "flex" },
    flexWrap: { default: null, [media.phone]: "wrap" },
    alignItems: "center",
    columnGap: { default: space.s14, [media.phone]: space.s12 },
    rowGap: { default: space.s14, [media.phone]: space.s8 },
    borderRadius: 0,
    paddingInline: { default: space.s20, [media.phone]: space.s16 },
    paddingBlock: { default: space.s10, [media.phone]: space.s14 },
    fontSize: text.itemTitle,
    color: color.fg,
  },
});
