import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { sheetGlyph } from "../../ui/sheet-glyph";
import { card } from "../../ui/hover-card";
import { sx } from "../../ui/sx";
import { StatusDot, type StatusDotState } from "../../ui/status";
import { loopScheduleLabel } from "../../lib/session-loop";
import { workspaceBranchList } from "../../lib/pr-workspace";
import type { WorkspaceOverview } from "../../lib/api";
import { providerFromUrl } from "../../lib/provider";
import { sessionPrMerged, sessionPrRefs } from "../../lib/session-prs";
import {
  MAX_HOVERCARD_MEDIA,
  TONE_TEXT,
  cardRunErrorDetail,
  compactNum,
  hoverState,
  prTone,
  prettyReview,
  useSessionOverview,
  useWsOverview,
  wsPrInfo,
  type WsCardRow,
} from "../../lib/sidebar-hover";
import { SIDEBAR_WS_TICKER, sidebarStyles } from "../../lib/sidebar-classes";
import {
  frontingPrSession,
  mineStatus,
  pinnedLane,
  runNeedsAttention,
  workspaceRunNeedingAttention,
} from "../../lib/sidebar-lanes";
import { type LaneChoice, type MineStatus } from "../../lib/sidebar-types";
import {
  SNOOZE_SOMEDAY,
  formatRemaining,
  snoozePresets,
} from "../../lib/snoozes";
import { elapsedSince, fullTime } from "../../lib/time";
import { ROW_COLORS } from "../../lib/row-colors";
import { repoLabel } from "../../lib/repo-label";
import { NO_REPO } from "../../lib/session-repo";
import type { UnifiedSession, Workspace } from "../../lib/types";
import { Button } from "../../ui/button";
import { popup } from "../../ui/popup-styles";
import {
  color,
  corner,
  leading,
  opacity,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import { hoverCardScale } from "../../lib/sidebar.stylex";
import { CAP_LABEL } from "../../lib/cap-label";
import {
  BottomSheet,
  SheetBody,
  SheetItem,
  SheetSeparator,
} from "../../ui/sheet";
import {
  LanePickerPage,
  LaneStatusMark,
  SheetDrillInItem,
  SheetPageHeader,
  lanePickerLabel,
  type LanePickerValue,
} from "./MobileSheetPages";
import { openLightbox } from "../../lib/media-lightbox";
import { sessionPrTone } from "../../lib/pr-refs";
import {
  CardFooter,
  CardRows,
  CardPrChip,
  checksLabel,
  osReviewLabel,
} from "../SidebarRowCards";
import {
  IconArrowUpRight,
  IconBranches,
  IconCheck,
  IconClock,
  IconGitMerge,
  IconInbox,
  IconLink,
  IconMail,
  IconMoon,
  IconPalette,
  IconPencil,
  IconPeople,
  IconPin,
  IconPullRequest,
  type IconSize,
} from "../icons";
import { useWorkspaceCollaborators } from "../WorkspaceCollaborators";
import { UserAvatar } from "../UserAvatar";
import React, { useEffect, useState } from "react";
import { InlineAlert } from "../../ui/state";
import { ListRow } from "../../ui/list-row";

import { DimCheck } from "./DimCheck";

const styles = stylex.create({
  refId: { fontSize: hoverCardScale.refText },
  headLead: {
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  headDiff: { flexShrink: 0, fontSize: text.meta, fontWeight: weight.regular },
  headVerdict: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  verdictFill: { flex: "1 1 0%" },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fill: { flex: "1 1 0%" },
  green: { color: color.green },
  red: { color: color.red },
  yellow: { color: color.yellow },
  purple: { color: color.purple },
  faint: { color: color.faint },
  dim: { color: color.dim },
  mark: { display: "flex", alignItems: "center" },
  slot: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  strip: {
    marginTop: space.s8,
    marginRight: `calc(-1 * ${space.s12})`,
    display: "flex",
    scrollSnapType: "x mandatory",
    gap: space.s6,
    overflowX: "auto",
    paddingRight: space.s12,
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  frame: {
    position: "relative",
    display: "block",
    aspectRatio: "16 / 9",
    width: hoverCardScale.thumb,
    flexShrink: 0,
    scrollSnapAlign: "start",
    overflow: "hidden",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.page,
    padding: space.s0,
  },
  frameMedia: { width: "100%", height: "100%", objectFit: "contain" },
  overlay: {
    position: "absolute",
    inset: space.s0,
    display: "grid",
    placeItems: "center",
    color: color.onScrim,
  },
  play: {
    pointerEvents: "none",
    fontSize: text.label,
    lineHeight: leading.label,
    filter: hoverCardScale.playShadow,
  },
  more: {
    backgroundColor: tint.black55,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.strong,
  },
  footerAfterList: { marginTop: space.s8 },
  arrow: { opacity: opacity.glyphOnTone },
  number: {
    marginLeft: space.s6,
    fontVariantNumeric: "tabular-nums",
    opacity: opacity.quiet,
  },
  statusBits: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  swatchSlot: {
    display: "flex",
    width: hoverCardScale.swatchSlot,
    height: hoverCardScale.swatchSlot,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: {
    width: hoverCardScale.swatch,
    height: hoverCardScale.swatch,
    borderRadius: radius.pill,
  },
  swatchNone: {
    width: hoverCardScale.swatchSlot,
    height: hoverCardScale.swatchSlot,
    flexShrink: 0,
  },
  sheetInfo: {
    paddingInline: space.s8,
    paddingBottom: space.s10,
    paddingTop: space.s4,
  },
  sheetBits: {
    marginTop: space.s8,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  sheetNumber: {
    flexShrink: 0,
    fontSize: hoverCardScale.refText,
    fontWeight: weight.strong,
  },
  empty: {
    paddingInline: space.s16,
    paddingBlock: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  alert: { paddingInline: space.s16, paddingBlock: space.s8 },
  snoozeGap: { marginLeft: space.s6 },
});

/** The phone sheet's check, in the sheet's dim ink rather than the menu's
 *  accent. */
function SheetCheck({ on }: { on: boolean }) {
  return <DimCheck on={on} size={22} />;
}

// The session card, in the shape the workspace card already proved: what the
// session is, where it stands, what it last said, and the stills it produced.
// Model, mode, branch and created date used to sit here as rows; they are what
// the session's own Info tab is for, and on a hover card they pushed the one
// thing worth reading (the latest message) off the bottom. What survives as a
// row is what changes what you do next: who is behind it, a Linear issue, an
// autonomous goal or loop, and the PR's review and checks.
export function SessionCardBody({
  session: s,
  showRepo = false,
}: {
  session: UnifiedSession;
  /** Name the repo. Off where the row already sits under its repo's band;
   *  on where nothing around the row says it (Team's one list). */
  showRepo?: boolean;
}) {
  const state = hoverState(s);
  const ov = useSessionOverview(s);
  const attentionDetail =
    s.safety?.explanation ??
    (!s.isRunning ? s.lastRunError?.message : undefined);
  const rows: Array<[string, React.ReactNode]> = [];
  const hasHead =
    (s.prAdditions != null && s.prDeletions != null) || !!s.prOsReview;

  const owner = s.automation || s.startedBy;
  if (owner) rows.push([s.automation ? "Automation" : "Started by", owner]);
  if (showRepo && s.repo && s.repo !== NO_REPO)
    rows.push(["Repo", repoLabel(s.repo)]);

  if (s.linearIssue)
    rows.push([
      "Linear",
      <span>
        <span {...stylex.props(styles.refId)}>{s.linearIssue.identifier}</span>{" "}
        {s.linearIssue.title}
      </span>,
    ]);
  if (s.goal) rows.push(["Goal", "Autonomous goal session"]);
  if (s.loop) rows.push(["Loop", loopScheduleLabel(s.loop)]);

  // The PR facts are worded exactly as the PR row's card words them. The
  // state itself is already the card's status line, so it isn't repeated.
  if (s.prReviewDecision)
    rows.push(["Review", prettyReview(s.prReviewDecision)]);
  const checks = checksLabel(s.prChecks);
  if (checks) rows.push(["Checks", checks]);

  return (
    <>
      {/* Same head as the workspace card: what changed, not which branch it
			    changed on. The repo used to stand in when there was no diff to
			    show, which spent the card's first line naming the band the row
			    was already filed under. */}
      {hasHead && (
        <div {...stylex.props(card.head)}>
          <span {...stylex.props(styles.headLead)}>
            {s.prAdditions != null && s.prDeletions != null && (
              <>
                <span {...stylex.props(styles.green)}>
                  +{compactNum(s.prAdditions)}
                </span>{" "}
                <span {...stylex.props(styles.red)}>
                  -{compactNum(s.prDeletions)}
                </span>
              </>
            )}
          </span>
          {/* What the automated review made of this session's PR, in the same
					    place the workspace card puts it. */}
          {s.prOsReview && (
            <span {...stylex.props(styles.headVerdict)}>
              <span {...stylex.props(styles.faint)}>OS review </span>
              {osReviewLabel(s.prOsReview)}
            </span>
          )}
        </div>
      )}

      <div {...stylex.props(card.title, hasHead && card.afterHead)}>
        {s.isRunning && <StatusDot state={state.dot ?? "running"} />}
        <span {...stylex.props(styles.truncate)}>{s.title}</span>
      </div>

      {!runNeedsAttention(s) && (
        <div {...stylex.props(card.status, TONE_TEXT[state.tone])}>
          {state.label}
        </div>
      )}

      {s.waitingForInput && (
        <div {...stylex.props(card.callout)}>
          Blocked on a question. Open the session to answer.
        </div>
      )}
      {!s.waitingForInput && attentionDetail && (
        <div
          {...stylex.props(card.callout, card.clamp2)}
          title={attentionDetail}
        >
          {cardRunErrorDetail(attentionDetail)}
        </div>
      )}
      {!s.waitingForInput && (s.queuedCount ?? 0) > 0 && (
        <div {...stylex.props(card.callout)}>
          {s.queuedCount} prompt{s.queuedCount === 1 ? "" : "s"} queued.
        </div>
      )}

      <CardOverview ov={ov} />

      <CardRows rows={rows} />

      <CardFooter>
        {s.prUrl && (
          <CardPrChip
            url={s.prUrl}
            number={s.prNumber}
            tone={sessionPrTone(s)}
          />
        )}
      </CardFooter>
    </>
  );
}

// Leading status mark for a workspace, Conductor-style: live states
// (blocked question, running) keep their animated form, then the PR lifecycle
// gets an icon — open PR (green, faint while still a draft) or merged
// (purple). Backlog rows get a quiet gray idle dot. Shared by
// the sidebar row and the hover card head so they always read the same.
// Live "in progress" ticker: counts up from when the run started, in the
// in-progress color (yellow). Ticks once a second, isolated to this tiny node
// so the whole sidebar doesn't re-render every second. `startMs` is the earliest
// running session's start (see runStartMs) — the workspace's been busy for that long.
export function RunTicker({ startMs }: { startMs: number }) {
  const [now, setNow] = useState(() => Date.now());
  // Seconds only show in the first minute, so that is the only minute worth
  // ticking at 1Hz — after it, the label can only change once a minute.
  const fine = now - startMs < 60_000;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), fine ? 1000 : 15_000);
    return () => clearInterval(t);
  }, [fine]);
  return (
    <span
      className={SIDEBAR_WS_TICKER}
      title="How long this run has been working"
    >
      {elapsedSince(startMs, now)}
    </span>
  );
}

// Countdown badge for a snoozed row: time until it wakes ("57m", "14h").
// Isolated 30s ticker (RunTicker-style) so the sidebar doesn't re-render
// for the countdown.
export function SnoozeBadge({
  until,
  offset,
}: {
  until: string;
  /** The badge pins itself to the right edge; `gap` sits it 6px after a
	    ticker that already did that pushing. */
  offset?: "gap";
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <span
      {...stylex.props(
        sidebarStyles.snooze,
        offset === "gap" && styles.snoozeGap,
      )}
      title={
        until === SNOOZE_SOMEDAY
          ? "Snoozed: Someday"
          : `Snoozed until ${new Date(until).toLocaleString()}`
      }
    >
      <IconMoon size={20} />
      {formatRemaining(until, now)}
    </span>
  );
}

/** The glyph a status mark draws in its `size`-wide slot. The scale's
 *  smallest icon is 20, so an 18px slot (the workspace row's) holds a glyph
 *  that overhangs it by a pixel each side, as it always has. */
function markGlyph(slot: number): IconSize {
  return slot >= 22 ? 22 : 20;
}

export function WsPrStatusMark({
  sessions,
  size,
  workspace,
  shipsDirectlyToMain = false,
}: {
  sessions: UnifiedSession[];
  size: number;
  workspace?: {
    branch?: string | null;
    prNumber?: number;
    draft?: { text: string } | null;
  } | null;
  /** This work lands on the default branch, so an absent PR is not missing work. */
  shipsDirectlyToMain?: boolean;
}) {
  const glyph = markGlyph(size);
  // Read the authoritative multi-PR projection before the legacy flat fields.
  // A Slack session can own a discovered PR through `prs[]` while `prUrl` and
  // `prState` stay empty, and that landed work still needs the merged mark.
  if (sessions.some(sessionPrMerged)) {
    return (
      <span {...stylex.props(styles.mark)} title="PR merged">
        <IconPullRequest size={glyph} {...stylex.props(styles.purple)} />
      </span>
    );
  }
  const pr = [...sessions]
    .sort((a, b) => (b.lastActivity || "").localeCompare(a.lastActivity || ""))
    .flatMap(sessionPrRefs)
    .find((candidate) => candidate.url || candidate.number !== undefined);
  if (!pr) {
    // Rows that can never have a PR — feed/scratch workspaces (repo-less
    // sessions, no workspace branch/PR) — get an empty alignment slot, not a
    // misleading git glyph. A draft workspace (no session at all yet) gets
    // the same pencil the row's own unsent-draft mark uses elsewhere.
    const canPr =
      sessions.some((c) => c.branch || c.prUrl || c.repo) ||
      !!workspace?.branch ||
      workspace?.prNumber !== undefined;
    if (!canPr) {
      if (workspace?.draft)
        return (
          <span {...stylex.props(styles.mark)} title="Draft">
            <IconPencil size={glyph} {...stylex.props(styles.faint)} />
          </span>
        );
      return (
        <span
          {...stylex.props(styles.slot)}
          style={{ width: size, height: size }}
        />
      );
    }
    // A shared checkout ships on the default branch. The grey PR glyph used to
    // imply that this row was missing a PR it should create; here no PR is the
    // intended path, so keep the lane's quiet idle dot instead.
    if (shipsDirectlyToMain)
      return (
        <span
          {...stylex.props(styles.slot)}
          style={{ width: size, height: size }}
        >
          <StatusDot state="idle" />
        </span>
      );
    // A branch with no PR yet shows a branch glyph. A grey PR glyph read as
    // a PR that exists or is missing; the PR glyph now always means a real PR.
    return (
      <span {...stylex.props(styles.mark)} title="Branch, no pull request">
        <IconBranches size={glyph} {...stylex.props(styles.faint)} />
      </span>
    );
  }
  const failed = (pr.checks?.failed || 0) > 0;
  const pending = (pr.checks?.pending || 0) > 0;
  const changesRequested = pr.reviewDecision === "CHANGES_REQUESTED";
  const tone =
    pr.state === "CLOSED" || failed || changesRequested
      ? styles.red
      : pending
        ? styles.yellow
        : pr.isDraft
          ? styles.faint
          : styles.green;
  const label =
    pr.state === "CLOSED"
      ? "PR closed"
      : changesRequested
        ? "PR changes requested"
        : failed
          ? "PR checks failing"
          : pending
            ? "PR checks running"
            : pr.isDraft
              ? "Draft PR"
              : pr.reviewDecision === "APPROVED"
                ? "PR approved"
                : "PR open";
  return (
    <span {...stylex.props(styles.mark)} title={label}>
      <IconPullRequest size={glyph} {...stylex.props(tone)} />
    </span>
  );
}

export function WsStatusMark({
  row,
  size = 20,
}: {
  row: {
    status: MineStatus;
    running: boolean;
    sessions: UnifiedSession[];
    workspace?: { draft?: { text: string } | null } | null;
  };
  size?: number;
}) {
  const glyph = markGlyph(size);
  // Every mark rides in the same `size`-wide (20px) flex slot so #number/title
  // line up at one x whichever mark the row carries. It also gives the icons a
  // real CSS box: an SVG sized only by its width/height *attributes* collapses
  // to a 0 flex-basis in iOS Safari and paints on top of the title — the slot's
  // inline-styled span dodges that (the dots were always immune for this reason).
  const slot = (child: React.ReactNode) => (
    <span {...stylex.props(styles.slot)} style={{ width: size, height: size }}>
      {child}
    </span>
  );
  const dot = (state: StatusDotState) => slot(<StatusDot state={state} />);
  if (row.sessions.some((session) => session.waitingForInput))
    return dot("waiting");
  if (workspaceRunNeedingAttention(row.sessions)) return dot("failed");
  if (row.status === "needsinput") return dot("waiting");
  if (row.running) return dot("running");
  // A draft workspace has no session and so no PR to show. The flat-repo
  // grouping's mark stands in for WsPrStatusMark's own draft branch above.
  if (row.workspace?.draft && row.sessions.length === 0)
    return (
      <span {...stylex.props(styles.mark)} title="Draft">
        <IconPencil size={glyph} {...stylex.props(styles.faint)} />
      </span>
    );
  if (row.status === "review") {
    const open = row.sessions.filter((c) => c.prState === "OPEN");
    const allDraft = open.length > 0 && open.every((c) => c.prIsDraft);
    return slot(
      <IconPullRequest
        size={glyph}
        {...stylex.props(allDraft ? styles.faint : styles.green)}
      />,
    );
  }
  if (row.status === "merged")
    return slot(<IconGitMerge size={glyph} {...stylex.props(styles.purple)} />);
  // A landed PR files its idle row under Done (prLaneForSessions), but a
  // human-pinned lane wins, so a row parked in Backlog stays there after its
  // PR merges. Its mark should carry the PR lifecycle anyway, like the
  // lane-grouped view's WsPrStatusMark does — a grey idle dot on a merged row
  // reads as "no PR".
  const prSession = frontingPrSession(row.sessions);
  if (row.status === "pending" && prSession && sessionPrMerged(prSession))
    return slot(<IconGitMerge size={glyph} {...stylex.props(styles.purple)} />);
  return dot("idle");
}

/**
 * Where the work stands, in the two things that carry it: the latest message,
 * and the stills the session produced. Shared by the workspace card and the
 * session card, because "what happened here" is the same question of both, and
 * it is the half of the card people actually read.
 */
export function CardOverview({ ov }: { ov: WorkspaceOverview | null }) {
  const desc = (ov?.lastMessage?.content || ov?.prompt?.content || "")
    .replace(/\s+/g, " ")
    .trim();
  const media = ov?.media || [];
  return (
    <>
      {desc && <div {...sx([card.line, card.clamp2], SELECTABLE)}>{desc}</div>}

      {media.length > 0 && (
        // A filmstrip, like the info panel's screenshots: a 62px square
        // crop of a 1440px screenshot is a grey band of text, not a
        // picture of anything. Whole frames, scrolled sideways, and
        // everything is reachable instead of hidden behind a "+3". Bleed
        // through the card's right inset so the carousel peek is clipped
        // at the card edge rather than stopping inside its padding.
        <div {...stylex.props(styles.strip)}>
          {media.slice(0, MAX_HOVERCARD_MEDIA).map((m, i) => (
            <ListRow
              variant="bare"
              key={`${m.sessionId}:${m.at}:${i}`}
              type="button"
              onClick={() => openLightbox(media, i)}
              className={stylex.props(styles.frame).className}
              title={[m.sessionTitle, fullTime(m.at)]
                .filter(Boolean)
                .join(" · ")}
            >
              {m.kind === "image" ? (
                <img
                  src={m.src}
                  alt=""
                  loading="lazy"
                  {...stylex.props(styles.frameMedia)}
                />
              ) : (
                <>
                  <video
                    src={m.src}
                    muted
                    playsInline
                    preload="metadata"
                    {...stylex.props(styles.frameMedia)}
                  />
                  <span {...stylex.props(styles.overlay, styles.play)}>▶</span>
                </>
              )}
              {i === MAX_HOVERCARD_MEDIA - 1 &&
                media.length > MAX_HOVERCARD_MEDIA && (
                  <span {...stylex.props(styles.overlay, styles.more)}>
                    +{media.length - MAX_HOVERCARD_MEDIA + 1}
                  </span>
                )}
            </ListRow>
          ))}
        </div>
      )}
    </>
  );
}

// The info half of the workspace card: diff + status mark, title,
// blocked-question callout, latest-message description, media thumbnails.
// Rendered inside the hover card (desktop) and the long-press sheet (mobile).
function WsOverviewInfo({
  row,
  ov,
}: {
  row: WsCardRow;
  ov: WorkspaceOverview | null;
}) {
  const { prSession } = wsPrInfo(row);
  const hasHead =
    (prSession?.prAdditions != null && prSession?.prDeletions != null) ||
    !!prSession?.prOsReview;
  const attentionSession = workspaceRunNeedingAttention(row.sessions);
  const attentionDetail =
    attentionSession?.safety?.explanation ??
    attentionSession?.lastRunError?.message ??
    "Needs attention.";
  return (
    <>
      {/* The PR facts, on one strip above the title: what changed, what the
			    automated review made of it, and where it stands. A generated branch
			    name ("auto-plain-ticket-triage-202608121249") used to hold this
			    line, truncating to answer nothing the title doesn't; so did the
			    repo, which only ever named the band the row is filed under. The
			    verdict reads better here than under the title, where it sat between
			    the name and the description and pushed them apart. */}
      {hasHead && (
        <div {...stylex.props(card.head)}>
          {/* The diff is two short numbers and never truncates; the verdict is
					    the variable-length half, so it takes the slack and gives it back. */}
          <span {...stylex.props(styles.headDiff)}>
            {prSession?.prAdditions != null &&
              prSession?.prDeletions != null && (
                <>
                  <span {...stylex.props(styles.green)}>
                    +{compactNum(prSession.prAdditions)}
                  </span>{" "}
                  <span {...stylex.props(styles.red)}>
                    -{compactNum(prSession.prDeletions)}
                  </span>
                </>
              )}
          </span>
          {/* What os-review made of this PR: the question a Ready-to-merge row
					    raises, answered without opening GitHub. */}
          {prSession?.prOsReview && (
            <span {...stylex.props(styles.headVerdict, styles.verdictFill)}>
              <span {...stylex.props(styles.faint)}>OS review </span>
              {osReviewLabel(prSession.prOsReview)}
            </span>
          )}
        </div>
      )}

      <div {...stylex.props(card.title, hasHead && card.afterHead)}>
        {row.running && <StatusDot state="running" />}
        <span {...stylex.props(styles.truncate)}>{row.name}</span>
      </div>
      <WsBranchesLine workspace={row.workspace} />

      {row.status === "needsinput" &&
        (row.sessions.some((c) => c.waitingForInput) ? (
          <div {...stylex.props(card.callout)}>
            Blocked on a question. Open to answer.
          </div>
        ) : (
          <div
            {...stylex.props(card.callout, card.clamp2)}
            title={attentionDetail}
          >
            {cardRunErrorDetail(attentionDetail)}
          </div>
        ))}

      <CardOverview ov={ov} />
    </>
  );
}

// The workspace counterpart of SessionCardBody: diff stats + status
// at a glance, the latest assistant message as a "where things stand" line,
// screenshot thumbnails from the workspace's sessions, and quick actions
// (Snooze, PR link), which is why its shell is the one the pointer can travel into.
export function WsCardBody({
  row,
  snoozed,
  onToggleSnooze,
  onOpen,
  details,
}: {
  row: WsCardRow;
  snoozed: boolean;
  onToggleSnooze: () => void;
  /** Open a session (the "Answer" action jumps to the blocked one). */
  onOpen: (session: UnifiedSession) => void;
  /** The workspace's facts under the overview (the new layout's WsDetails). */
  details?: React.ReactNode;
}) {
  const ov = useWsOverview(row);
  const { prSession, prReady, prStatusBits } = wsPrInfo(row);
  // The PR's link when the card's main action is to merge or review it.
  const prAction =
    !snoozed && row.status === "review" ? prSession?.prUrl : undefined;
  // Once merged or closed, the review and checks no longer matter: the state
  // rides inside the PR chip and the footer is that one pill.
  const settled =
    prSession?.prState === "MERGED"
      ? "merged"
      : prSession?.prState === "CLOSED"
        ? "closed"
        : undefined;
  const statusBits = prAction || !settled ? prStatusBits : [];

  return (
    <>
      <WsOverviewInfo row={row} ov={ov} />
      {details}

      {/* The details end on list rows that pad themselves. */}
      <CardFooter xstyle={details ? styles.footerAfterList : undefined}>
        {/* The single main action follows what the workspace needs next.
				    Unsnooze is always immediate; Snooze stays on the row and menu. */}
        {snoozed ? (
          <Button size="sm" variant="soft" onClick={onToggleSnooze}>
            Unsnooze
          </Button>
        ) : row.status === "needsinput" && row.sessions.length > 0 ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() =>
              onOpen(
                row.sessions.find((c) => c.waitingForInput) ||
                  workspaceRunNeedingAttention(row.sessions) ||
                  row.sessions[0],
              )
            }
          >
            {row.sessions.some((c) => c.waitingForInput) ? "Answer" : "Open"}
          </Button>
        ) : prAction ? (
          // The action and the PR it acts on are one link: both open the
          // same page, so the number rides inside the pill as its object.
          <Button
            size="sm"
            variant={prReady ? "success-strong" : "soft"}
            trailing={
              <IconArrowUpRight size={20} {...stylex.props(styles.arrow)} />
            }
            title={`Open on ${providerFromUrl(prAction).name}`}
            render={
              <a href={prAction} target="_blank" rel="noopener noreferrer" />
            }
          >
            <span className={CAP_LABEL}>
              {prReady ? "Merge" : "Review"}
              {prSession?.prNumber != null && (
                <span {...stylex.props(styles.number)}>
                  #{prSession.prNumber}
                </span>
              )}
            </span>
          </Button>
        ) : null}
        {prSession?.prUrl && !prAction && (
          <CardPrChip
            url={prSession.prUrl}
            number={prSession.prNumber}
            tone={sessionPrTone(prSession)}
            state={settled}
          />
        )}
        {statusBits.length > 0 && (
          <span {...stylex.props(styles.statusBits)}>
            {statusBits.join(" · ")}
          </span>
        )}
      </CardFooter>
    </>
  );
}

// The touch counterpart of the workspace card: long-pressing a row raises
// a bottom sheet with the same overview block (diff + status, title,
// latest message, thumbnails) followed by thumb-sized action rows — the
// status-colored main action first (answer / merge / review / archive), then
// the workspace chores that live behind right-click on desktop (pin, rename,
// color, archive, delete). Replaces the old long-press → context-menu path.
export function WsMobileSheet({
  row,
  pinned,
  onTogglePin,
  onClose,
  onArchive,
  onSetStatus,
  snoozeUntil,
  onSnooze,
  onOpen,
  onRename,
  unread,
  claimed,
  onToggleRead,
  onCopyLink,
  onDelete,
  color,
  onSetColor,
}: {
  row: WsCardRow;
  pinned: boolean;
  /** The row's color swatch key, or null for none. */
  color: string | null;
  /** Set the row's color, or clear it with `null`. */
  onSetColor: (color: string | null) => void;
  onTogglePin: () => void;
  onClose: () => void;
  onArchive: () => void;
  /** Pin the workspace into a lane, or clear back to derived with `null`. */
  onSetStatus: (status: LaneChoice | null) => void;
  /** Active snooze expiry (ISO), or null when not snoozed. */
  snoozeUntil: string | null;
  /** Snooze until the given ISO time, or unsnooze with `null`. */
  onSnooze: (until: string | null) => void;
  onOpen: (session: UnifiedSession) => void;
  onRename: () => void;
  /** Whether the row has unread activity — picks the read/unread direction. */
  unread: boolean;
  /** In your lanes already (true), claimable (false), or your own row with
	    nothing to claim (null — the action is hidden). */
  claimed: boolean | null;
  /** Flip every session in the row read or unread; null for sessionless rows. */
  onToggleRead: (() => void) | null;
  /** Copy a link to the row's first session; null for sessionless rows. */
  onCopyLink: (() => void) | null;
  onDelete: (() => void) | null;
}) {
  const ov = useWsOverview(row);
  const { prSession, prReady, prStatusBits } = wsPrInfo(row);
  const [page, setPage] = useState<
    "actions" | "status" | "snooze" | "collaborators" | "color"
  >("actions");
  const anyManual = row.sessions.some((session) => pinnedLane(session));
  const firstLane = pinnedLane(row.sessions[0]) ?? null;
  const currentLane: LanePickerValue = !anyManual
    ? null
    : row.sessions.every((session) => pinnedLane(session) === firstLane)
      ? firstLane
      : "mixed";
  const displayedLane = currentLane ?? row.status;
  // Lock the page behind the sheet so a scroll drags the list, not the page.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const archiveGlyph = (
    <svg
      // A sheet row's glyph (ui/sheet-glyph).
      {...stylex.props(sheetGlyph.danger)}
      width="20"
      height="20"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      <rect x="2.25" y="2.75" width="11.5" height="3" rx="0.6" />
      <path d="M3.25 5.75v6.5a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1v-6.5" />
      <path d="M6.5 8.5h3" strokeLinecap="round" />
    </svg>
  );
  return (
    <BottomSheet label={`Actions for ${row.name}`} onClose={onClose}>
      {(dismiss) => {
        const closing = (fn: () => void) => () => {
          fn();
          dismiss();
        };
        if (page === "status") {
          return (
            <LanePickerPage
              current={currentLane}
              onBack={() => setPage("actions")}
              onSelect={(status) => {
                onSetStatus(status);
                dismiss();
              }}
            />
          );
        }
        if (page === "collaborators" && row.workspace) {
          return (
            <CollaboratorsSheetPage
              workspaceId={row.workspace.id}
              sessionId={row.sessions[0]?.id}
              onBack={() => setPage("actions")}
            />
          );
        }
        if (page === "color") {
          return (
            <>
              <SheetPageHeader
                title="Color"
                onBack={() => setPage("actions")}
              />
              <SheetBody>
                {ROW_COLORS.map((swatch) => (
                  <SheetItem
                    key={swatch.key}
                    onClick={closing(() => onSetColor(swatch.key))}
                  >
                    <span {...stylex.props(styles.swatchSlot)}>
                      <span
                        {...stylex.props(styles.swatch)}
                        style={{ background: swatch.hex }}
                      />
                    </span>
                    <span {...stylex.props(styles.truncate, styles.fill)}>
                      {swatch.label}
                    </span>
                    <SheetCheck on={color === swatch.key} />
                  </SheetItem>
                ))}
                <SheetItem onClick={closing(() => onSetColor(null))}>
                  <span {...stylex.props(styles.swatchNone)} />
                  <span {...stylex.props(styles.truncate, styles.fill)}>
                    None
                  </span>
                  <SheetCheck on={color === null} />
                </SheetItem>
              </SheetBody>
            </>
          );
        }
        if (page === "snooze") {
          return (
            <>
              <SheetPageHeader
                title="Snooze"
                onBack={() => setPage("actions")}
              />
              <SheetBody>
                {snoozePresets().map((preset) => (
                  <SheetItem
                    key={preset.label}
                    onClick={closing(() => onSnooze(preset.until))}
                  >
                    <IconClock size={22} />
                    {preset.label}
                  </SheetItem>
                ))}
                {snoozeUntil && (
                  <SheetItem onClick={closing(() => onSnooze(null))}>
                    <IconMoon size={22} />
                    Unsnooze
                  </SheetItem>
                )}
              </SheetBody>
            </>
          );
        }
        return (
          <SheetBody>
            <div {...stylex.props(styles.sheetInfo)}>
              <WsOverviewInfo row={row} ov={ov} />
              {prStatusBits.length > 0 && (
                <div {...stylex.props(styles.sheetBits)}>
                  {prSession?.prNumber != null && (
                    <span
                      {...stylex.props(styles.sheetNumber, prTone(prSession))}
                    >
                      #{prSession.prNumber}
                    </span>
                  )}
                  <span {...stylex.props(styles.truncate)}>
                    {prStatusBits.join(" · ")}
                  </span>
                </div>
              )}
            </div>
            <SheetSeparator />
            {/* The most urgent contextual action stays first. A parked row's
                is waking it: nothing else in the list moves it back. */}
            {snoozeUntil && (
              <SheetItem tone="accent" onClick={closing(() => onSnooze(null))}>
                <IconMoon size={22} />
                Unsnooze
              </SheetItem>
            )}
            {row.status === "needsinput" && row.sessions.length > 0 && (
              <SheetItem
                tone="accent"
                onClick={closing(() =>
                  onOpen(
                    row.sessions.find((c) => c.waitingForInput) ||
                      workspaceRunNeedingAttention(row.sessions) ||
                      row.sessions[0],
                  ),
                )}
              >
                <WsStatusMark row={row} size={22} />
                {row.sessions.some((c) => c.waitingForInput)
                  ? "Answer question"
                  : "Check failed run"}
              </SheetItem>
            )}
            {row.status === "review" && prSession?.prUrl && (
              <SheetItem
                tone={prReady ? "green" : "default"}
                onClick={closing(() =>
                  window.open(prSession.prUrl, "_blank", "noopener"),
                )}
              >
                <IconPullRequest size={22} />
                {prReady
                  ? `Merge on ${providerFromUrl(prSession.prUrl).name}`
                  : "Review PR"}
                {prSession.prNumber != null && ` #${prSession.prNumber}`}
              </SheetItem>
            )}
            {prSession?.prUrl && row.status !== "review" && (
              <SheetItem
                onClick={closing(() =>
                  window.open(prSession.prUrl, "_blank", "noopener"),
                )}
              >
                <IconPullRequest size={22} />
                Open PR
                {prSession.prNumber != null ? ` #${prSession.prNumber}` : ""}
              </SheetItem>
            )}
            {claimed !== null && (
              <SheetItem
                onClick={closing(() => onSetStatus(claimed ? null : "mine"))}
              >
                <IconInbox size={22} />
                {claimed ? "Stop keeping in sidebar" : "Keep in sidebar"}
              </SheetItem>
            )}
            {onToggleRead && (
              <SheetItem onClick={closing(onToggleRead)}>
                <IconMail size={22} />
                {unread ? "Mark as read" : "Mark as unread"}
              </SheetItem>
            )}
            <SheetItem onClick={closing(onTogglePin)}>
              <IconPin size={22} fill={pinned ? "currentColor" : "none"} />
              {pinned ? "Unpin" : "Pin"}
            </SheetItem>
            <SheetItem onClick={closing(onRename)}>
              <svg
                // A sheet row's glyph (ui/sheet-glyph).
                {...stylex.props(sheetGlyph.default)}
                width="20"
                height="20"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              >
                <path d="M10.5 2.5l3 3L6 13l-3.5.5L3 10z" />
              </svg>
              Rename
            </SheetItem>
            {onCopyLink && (
              <SheetItem onClick={closing(onCopyLink)}>
                <IconLink size={22} />
                Copy link
              </SheetItem>
            )}
            {row.sessions.length > 0 && (
              <>
                <SheetDrillInItem
                  icon={<LaneStatusMark value={displayedLane} />}
                  label="Status"
                  value={lanePickerLabel(displayedLane)}
                  onClick={() => setPage("status")}
                />
                {!snoozeUntil && (
                  <SheetDrillInItem
                    icon={<IconMoon size={22} />}
                    label="Snooze"
                    onClick={() => setPage("snooze")}
                  />
                )}
              </>
            )}
            <SheetDrillInItem
              icon={<IconPalette size={22} />}
              label="Color"
              value={ROW_COLORS.find((swatch) => swatch.key === color)?.label}
              onClick={() => setPage("color")}
            />
            {row.workspace && (
              <SheetDrillInItem
                icon={<IconPeople size={22} />}
                label="Collaborators"
                value={
                  row.workspace.collaborators?.length
                    ? String(row.workspace.collaborators.length)
                    : undefined
                }
                onClick={() => setPage("collaborators")}
              />
            )}
            {(row.sessions.length > 0 || onDelete) && <SheetSeparator />}
            {/* Archive stays explicit and destructive after Pin and Snooze. */}
            {row.sessions.length > 0 && (
              <SheetItem tone="danger" onClick={closing(onArchive)}>
                {archiveGlyph}
                Archive
              </SheetItem>
            )}
            {onDelete && (
              <SheetItem tone="danger" onClick={closing(onDelete)}>
                <svg
                  // A sheet row's glyph (ui/sheet-glyph).
                  {...stylex.props(sheetGlyph.danger)}
                  width="20"
                  height="20"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                >
                  <path d="M3 4.5h10M6.5 4.5V3.25a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1V4.5M4.25 4.5l.6 8.25a1 1 0 0 0 1 .93h4.3a1 1 0 0 0 1-.93l.6-8.25" />
                </svg>
                {row.workspace?.draft && row.sessions.length === 0
                  ? "Delete draft"
                  : "Delete workspace"}
              </SheetItem>
            )}
          </SheetBody>
        );
      }}
    </BottomSheet>
  );
}

/** The phone sheet's Collaborators page: toggle teammates in place. */
function CollaboratorsSheetPage({
  workspaceId,
  sessionId,
  onBack,
}: {
  workspaceId: string;
  sessionId?: string;
  onBack: () => void;
}) {
  const state = useWorkspaceCollaborators(workspaceId, sessionId);
  return (
    <>
      <SheetPageHeader title="Collaborators" onBack={onBack} />
      <SheetBody>
        {state?.candidates.length ? (
          state.candidates.map((name) => (
            <SheetItem key={name} onClick={() => state.toggle(name)}>
              <UserAvatar name={name} size={22} edge={false} />
              <span {...stylex.props(styles.truncate, styles.fill)}>
                {name}
              </span>
              <SheetCheck on={state.isOn(name)} />
            </SheetItem>
          ))
        ) : (
          <div {...stylex.props(styles.empty)}>No teammates</div>
        )}
        {state?.error && (
          <InlineAlert appearance="plain" xstyle={styles.alert}>
            {state.error}
          </InlineAlert>
        )}
      </SheetBody>
    </>
  );
}

/** A workspace whose sessions work on several branches (a coordinator's
 *  threads, stacked tabs) says how many, and which. One branch is the
 *  normal case and says nothing. */
function WsBranchesLine({ workspace }: { workspace: Workspace | null }) {
  const branches = workspace ? workspaceBranchList(workspace) : [];
  if (branches.length < 2) return null;
  const names = branches.map((b) => b.branch).join(", ");
  return (
    <div {...stylex.props(card.line, card.faint, card.truncate)} title={names}>
      {branches.length} branches: {names}
    </div>
  );
}
