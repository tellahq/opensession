import { repoLabel } from "../lib/repo-label";
import { cleanSessionTitle } from "../lib/session-title";
import { AGENT_NAME } from "../lib/brand";
import React, { useEffect, useState } from "react";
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
import { IconArrowUpRight, IconBranches, IconChevronLeft } from "./icons";
import { PrStateIcon } from "./pr/PrStateIcon";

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
   The row grid and its cells are shared by the header row and every PR row, so
   they live here as finished utility strings rather than being repeated (and
   drifting) at each call site.

   Two responsive steps, and both are ranges rather than a stack of max-*
   variants: ≤1180px drops the Review and Author columns, and ≤720px turns the
   grid into a wrapped card that shows them again. Writing the middle step as
   `desktop:max-[1180px]` keeps it independent of how Tailwind happens to
   order two max-* variants against each other. */
const ROW =
  "grid w-full grid-cols-[92px_minmax(0,1fr)_156px_132px_116px_132px_78px] items-center gap-3.5 border-b border-line px-5 text-left max-[1180px]:grid-cols-[88px_minmax(0,1fr)_150px_118px_78px]";

const C_STATE = "flex items-center gap-1.5 text-meta font-medium phone:order-1";
const C_TITLE =
  "flex min-w-0 flex-col gap-1 phone:order-2 phone:flex-[1_1_calc(100%-90px)]";
const C_CHECKS = "phone:order-3 phone:inline-flex";
const C_CHANGES =
  "phone:order-4 phone:inline-flex phone:flex-row phone:items-center phone:gap-2";
const C_REVIEW = "desktop:max-[1180px]:hidden phone:order-5 phone:inline-flex";
const C_AUTHOR =
  "flex min-w-0 items-center gap-2 desktop:max-[1180px]:hidden phone:order-6 phone:inline-flex";
const C_UPDATED =
  "text-meta whitespace-nowrap text-faint tabular-nums phone:order-7 phone:ml-auto";

/** "—" and other absent values, wherever a cell has nothing to say. */
const DIM = "text-meta text-faint";

/** Ink per PR state — replaces the render-time `rv-state-${key}`. */
const STATE_TONE = {
  open: "text-green",
  draft: "text-dim",
  merged: "text-purple",
  closed: "text-red",
} satisfies Record<StateKind, string>;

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
  { dot: DotTone; pulse?: string; label: string }
> = {
  pass: { dot: "green", label: "text-green" },
  fail: { dot: "red", label: "text-red" },
  pending: {
    dot: "yellow",
    pulse: "rv-check-dot-pending animate-live",
    label: "text-yellow",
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
  if (!c || c.total === 0) return <span className={DIM}>–</span>;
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
      className="inline-flex items-center gap-1.5 text-meta"
      title={`${c.passed} passed · ${c.failed} failed · ${c.pending} pending · ${c.total} total`}
    >
      <Dot tone={CHECKS_TONE[tone].dot} className={CHECKS_TONE[tone].pulse} />
      <span className={`whitespace-nowrap ${CHECKS_TONE[tone].label}`}>
        {label}
      </span>
      <span
        className="inline-flex h-1 w-12 shrink-0 overflow-hidden rounded-full bg-active phone:hidden"
        aria-hidden
      >
        <span className="h-full bg-green" style={{ width: pct(c.passed) }} />
        <span className="h-full bg-red" style={{ width: pct(c.failed) }} />
        <span className="h-full bg-yellow" style={{ width: pct(c.pending) }} />
      </span>
    </span>
  );
}

function ReviewCell({ s }: { s: UnifiedSession }) {
  const d = s.prReviewDecision || "";
  const review = "text-meta font-medium whitespace-nowrap";
  if ((s.prState || "OPEN") !== "OPEN") return <span className={DIM}>–</span>;
  if (d === "APPROVED")
    return <span className={`${review} text-green`}>Approved</span>;
  if (d === "CHANGES_REQUESTED")
    return <span className={`${review} text-yellow`}>Changes</span>;
  if (s.prIsDraft) return <span className={`${review} text-faint`}>Draft</span>;
  return <span className={`${review} text-faint`}>Review required</span>;
}

function ChangesCell({ s }: { s: UnifiedSession }) {
  const add = s.prAdditions ?? 0;
  const del = s.prDeletions ?? 0;
  const files = s.prChangedFiles ?? 0;
  if (!s.prChangedFiles && !add && !del) return <span className={DIM}>–</span>;
  const total = add + del || 1;
  const blocks = 5;
  const greens = Math.max(add > 0 ? 1 : 0, Math.round((add / total) * blocks));
  const reds = Math.max(del > 0 ? 1 : 0, Math.round((del / total) * blocks));
  const grays = Math.max(0, blocks - greens - reds);
  return (
    <span
      className="inline-flex flex-col gap-1"
      title={`${files} file${files === 1 ? "" : "s"} changed`}
    >
      <span className="inline-flex gap-1.5 text-meta tabular-nums">
        <span className="text-green">+{add}</span>
        <span className="text-red">−{del}</span>
      </span>
      <span className="inline-flex gap-0.5" aria-hidden>
        {Array.from({ length: greens }).map((_, i) => (
          <span key={`g${i}`} className="size-2 rounded-xs bg-green" />
        ))}
        {Array.from({ length: reds }).map((_, i) => (
          <span key={`r${i}`} className="size-2 rounded-xs bg-red" />
        ))}
        {Array.from({ length: grays }).map((_, i) => (
          <span key={`n${i}`} className="size-2 rounded-xs bg-line-strong" />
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
      <div className="flex h-full min-h-0 flex-col bg-surface">
        <div className="hidden shrink-0 items-center border-b border-divider px-3 py-2 phone:flex">
          <Button
            variant="ghost"
            icon={<IconChevronLeft size={20} />}
            onClick={() => onSelect("")}
          >
            Pull requests
          </Button>
        </div>
        <div className="min-h-0 flex-1">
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
    <div className="relative flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto phone:overflow-x-hidden">
        <div className="sticky top-0 z-3 bg-surface px-5 pt-4">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h1 className="m-0 text-section-title font-title tracking-tight">
              Reviews
            </h1>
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
          <div className="-mx-5 border-b border-divider px-5 phone:overflow-x-auto phone:[scrollbar-width:none] phone:[&::-webkit-scrollbar]:hidden">
            <UnderlineTabs.Root
              label="Filter pull requests"
              value={filter}
              onValueChange={(value) => {
                const tab = TABS.find((t) => t.key === value);
                if (tab) setFilter(tab.key);
              }}
              className="min-h-10"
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
            <div
              className={`${ROW} -mx-5 bg-surface py-2 text-meta font-semibold tracking-tight text-faint phone:hidden`}
              role="row"
            >
              <span className={C_STATE}>Status</span>
              <span className={C_TITLE}>Pull request</span>
              <span className={C_CHECKS}>Checks</span>
              <span className={C_REVIEW}>Review</span>
              <span className={C_CHANGES}>Changes</span>
              <span className={C_AUTHOR}>Author</span>
              <span className={C_UPDATED}>Updated</span>
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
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
          <div className="flex flex-col" role="table">
            {filtered.map((s) => {
              const meta = stateMeta(s);
              return (
                <ListRow
                  key={s.prUrl}
                  className={`${ROW} group rounded-none py-2.5 text-item-title text-fg phone:flex phone:flex-wrap phone:items-center phone:gap-x-3 phone:gap-y-2 phone:px-4 phone:py-3.5`}
                  onClick={() => onSelect(s.id)}
                  role="row"
                >
                  <span
                    className={`${C_STATE} ${STATE_TONE[meta.key]}`}
                    role="cell"
                  >
                    <PrStateIcon
                      state={s.prState || "OPEN"}
                      isDraft={s.prIsDraft}
                    />
                    <span className="whitespace-nowrap">{meta.label}</span>
                  </span>
                  <span className={C_TITLE} role="cell">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate text-item-title leading-tight font-medium">
                        {cleanTitle(s)}
                      </span>
                      {prNum(s) && (
                        <span className="shrink-0 text-meta text-faint tabular-nums">
                          {prNum(s)}
                        </span>
                      )}
                      {s.prUrl && (
                        <span
                          className="inline-flex shrink-0 items-center self-center rounded-sm p-0.5 text-faint opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-link"
                          title={`Open on ${providerFromUrl(s.prUrl).name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open(s.prUrl, "_blank", "noopener");
                          }}
                        >
                          <IconArrowUpRight dense size={16} />
                        </span>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-3 text-meta text-faint">
                      {multiRepo && (
                        <Badge>
                          {s.repo ? repoLabel(s.repo) : "repository"}
                        </Badge>
                      )}
                      {s.branch && (
                        <span className="inline-flex min-w-0 max-w-full items-center gap-1 overflow-hidden text-meta text-dim [&>svg]:shrink-0 [&>svg]:opacity-70">
                          <IconBranches dense size={14} />
                          <span className="truncate">{s.branch}</span>
                        </span>
                      )}
                      {s.linearIssue && (
                        <Badge className="tracking-wide">
                          {s.linearIssue.identifier}
                        </Badge>
                      )}
                      {s.isRunning && <WorkingPill />}
                    </span>
                  </span>
                  <span className={C_CHECKS} role="cell">
                    <ChecksCell s={s} />
                  </span>
                  <span className={C_REVIEW} role="cell">
                    <ReviewCell s={s} />
                  </span>
                  <span className={C_CHANGES} role="cell">
                    <ChangesCell s={s} />
                  </span>
                  <span className={C_AUTHOR} role="cell">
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
                              className="size-5.5 shrink-0 rounded-avatar bg-active"
                              src={src}
                              alt=""
                              loading="lazy"
                            />
                          ) : (
                            <span
                              className="inline-flex size-5.5 shrink-0 items-center justify-center rounded-avatar bg-active text-meta font-semibold text-faint"
                              aria-hidden
                            >
                              {s.prAuthor.charAt(0).toUpperCase()}
                            </span>
                          );
                        })()}
                        <span className="truncate text-meta text-dim">
                          {s.prAuthor}
                        </span>
                      </>
                    ) : (
                      <span className={DIM}>–</span>
                    )}
                  </span>
                  <span className={C_UPDATED} role="cell">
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
