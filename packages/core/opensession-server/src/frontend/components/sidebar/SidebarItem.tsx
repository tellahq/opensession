import { useCalmLayout } from "../../lib/calm-layout";
import { CalmStatusMark } from "./CalmStatusMark";
import { sessionPrMerged } from "../../lib/session-prs";
import { calmRows } from "./calm-rows";
import * as stylex from "@stylexjs/stylex";
import { sheetGlyph } from "../../ui/sheet-glyph";
import { a11y } from "../../ui/visually-hidden";
import { StatusDot, Dot } from "../../ui/status";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useShortcutKeys } from "../../hooks/useShortcutBindings";
import { hasDraft } from "../../lib/drafts";
import { markRead, markUnread } from "../../lib/reads";
import {
  SIDEBAR_RAIL,
  SIDEBAR_RAIL_GAP,
  sidebarRow,
  sidebarRowChip,
  sidebarRowChipStyles,
  SIDEBAR_SWIPE_GLYPH,
  sidebarSwipeActionStyles,
  SIDEBAR_ROW_META_INDENT,
  sidebarStyles,
} from "../../lib/sidebar-classes";
import {
  isClaimed,
  mineStatus,
  pinnedLane,
  runNeedsAttention,
  stripPrTitlePrefix,
} from "../../lib/sidebar-lanes";
import { sessionWasAgentStarted } from "../../lib/sidebar-placement";
import { useCloseCtxMenuOnPageMove } from "../../lib/sidebar-ctx";
import { shouldEmphasizeUnread } from "../../lib/sidebar-unread-session";
import {
  LONG_PRESS_MS,
  LONG_PRESS_SLOP,
  SWIPE_AXIS_LOCK_PX,
  SWIPE_COMMIT_MS,
  SWIPE_OPEN_THRESHOLD,
  SWIPE_REVEAL_PX,
  clampSwipe,
  fullSwipeThreshold,
  swipeActionForOffset,
  swipeCommitOffset,
  type SwipeAction,
} from "../../lib/sidebar-swipe";
import type { LaneChoice } from "../../lib/sidebar-types";
import type { UnifiedSession } from "../../lib/types";
import { sidebarRowMarker } from "../../ui/markers.stylex";
import {
  color,
  controlHeight,
  geometry,
  media,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { rowMetaScale } from "../../lib/sidebar.stylex";
import { Popover } from "../../ui/popover";
import {
  BottomSheet,
  SheetBody,
  SheetItem,
  SheetSeparator,
  SheetTitle,
} from "../../ui/sheet";
import { Tooltip } from "../../ui/tooltip";
import { DraftPencil } from "./DraftPencil";
import { RowCardPopup, useRowHoverCard } from "../SidebarRowCards";
import { AutoCreatedMark } from "./AutoCreatedMark";
import { KeepInSidebarMark } from "./KeepInSidebarMark";
import { mentionLabel } from "../../lib/mentions";
import {
  LanePickerPage,
  LaneStatusMark,
  SheetDrillInItem,
  lanePickerLabel,
} from "./MobileSheetPages";
import { OriginMark } from "./OriginMark";
import {
  IconArchive,
  IconInbox,
  IconMail,
  IconPencil,
  IconPin,
} from "../icons";
import { SessionCardBody, WsPrStatusMark } from "../sidebar/HoverCards";
import { SidebarCtxMenu } from "../sidebar/SidebarCtxMenu";
import { UserAvatar } from "../UserAvatar";
import React, { useEffect, useRef, useState } from "react";
import { ListRow } from "../../ui/list-row";
import { SidebarRowButton } from "./SidebarRowButton";
import { Input } from "../../ui/input";

type SwipeRowStyle = React.CSSProperties & { "--swipe-action-w": string };

/* The row, its title and its chips are sidebarRow, SIDEBAR_ROW_TITLE and
   sidebarRowChip in lib/sidebar-classes.ts.

   Pin + one trailing action, hover-revealed on desktop: Archive for your own
   sessions, Keep for somebody else's. They take the metadata's place at the
   far right so they don't crowd the title. Long titles run under that spot,
   and a solid chip would cut a hole in the translucent row behind it, so the
   row reserves the space instead (`chips` below) and the buttons carry nothing
   but their own hover lid. Team's add action is the exception: it stays
   visible with a 44px touch target because every row there is waiting to be
   added. */

const styles = stylex.create({
  railRow: { display: "flex", minWidth: 0, alignItems: "center" },
  linear: { color: color.purple },
  // The meta line's ink: faint, brighter on an unread row.
  metaInk: {
    whiteSpace: "nowrap",
    fontSize: { default: text.meta, [media.phone]: text.label },
    fontWeight: weight.regular,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":is([data-unread])", sidebarRowMarker)]: color.dim,
    },
  },
  metaInline: {
    marginLeft: "auto",
    display: "flex",
    minWidth: controlHeight.xl,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s4,
    paddingLeft: space.s10,
  },
  // On hover the trailing action takes the time's place.
  metaYields: {
    opacity: {
      default: null,
      [stylex.when.ancestor(":hover", sidebarRowMarker)]: {
        default: null,
        [media.hover]: 0,
      },
    },
  },
  metaBlock: {
    marginTop: space.s2,
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    overflow: "hidden",
  },
  separator: { opacity: rowMetaScale.separatorOpacity },
});

export function SidebarItem({
  session,
  selected,
  unread,
  mention,
  mine,
  showOwner = !mine,
  alwaysShowAddToSidebar = false,
  showRepoInCard = false,
  onKeepInSidebar,
  onClick,
  onArchive: onArchiveRequest,
  pinned,
  onTogglePin,
  shipsDirectlyToMain = false,
  onRename,
  onSetStatus,
}: {
  session: UnifiedSession;
  selected: boolean;
  /** New activity since this session was last opened — brightens and bolds the
	    title, like an unread Slack conversation. */
  unread: boolean;
  /** Who @-mentioned you in this session, if anyone. Cleared by opening it
	    (lib/mentions.ts), so it only ever marks a session you have not read
	    since being tagged. */
  mention?: string | null;
  /** The current user's own session — the owner name is redundant, so it's
	    dropped and the timestamp moves up onto the title line. */
  mine: boolean;
  /** Show the starter below the title. Person-group rows set this false because
	    their heading already names the starter without claiming the session as mine. */
  showOwner?: boolean;
  /** Team rows are all unkept work, so their add affordance stays visible. */
  alwaysShowAddToSidebar?: boolean;
  /** Name the repo in the hover card, for a list that does not group by it. */
  showRepoInCard?: boolean;
  /** Keeps the row through the viewer's own rule (unhide, then claim) rather
   *  than a lane claim. Set on the Viewing row, which always offers it. */
  onKeepInSidebar?: () => void;
  onClick: () => void;
  onArchive: (current: HTMLButtonElement | null) => void;
  pinned: boolean;
  onTogglePin: () => void;
  /** The session commits to the repo's default branch, so no PR is expected. */
  shipsDirectlyToMain?: boolean;
  onRename: (title: string) => void;
  /** Pin this session into a sidebar lane (null = back to derived). Present on
	    automation rows — it's how an automation run graduates into your lanes. */
  onSetStatus?: (status: LaneChoice | null) => void;
}) {
  const calm = useCalmLayout();
  const isPhone = useIsPhone();
  // The row's tooltips advertise whatever the user has these bound to.
  const pinKeys = useShortcutKeys("session-pin");
  const archiveKeys = useShortcutKeys("session-archive");
  const waitingForInput = !!session.waitingForInput;
  const failed = runNeedsAttention(session);
  const canKeepInSidebar =
    !!onKeepInSidebar || (!!onSetStatus && !mine && !isClaimed(session));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // Desktop right-click menu (mobile long-press opens the action sheet).
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  useCloseCtxMenuOnPageMove(!!ctxMenu, () => setCtxMenu(null));

  // Hover card: after a short dwell, the row's detail card — the same one
  // every other sidebar row raises. Held back while renaming (the input the
  // row turns into owns the interaction).
  const btnRef = useRef<HTMLButtonElement>(null);
  const card = useRowHoverCard(editing);
  const closeHover = card.close;
  const onArchive = () => onArchiveRequest(btnRef.current);

  // Mobile long-press → action sheet, and — importantly — the *tap* to open a
  // session is driven from `touchend`, not the synthesized `click`. The row
  // has `:hover` styles (the reveal-on-hover X, the hover background), and iOS
  // treats the first tap on a hover-styled element as a hover-in, swallowing the
  // click — so a click-driven open needs a second tap ("first tap doesn't work").
  // Firing on touchend sidesteps that entirely. A hold that stays roughly in
  // place for LONG_PRESS_MS opens the sheet instead; any real finger travel (a
  // scroll) cancels both.
  const [sheetOpen, setSheetOpen] = useState(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  const moved = useRef(false);
  const swipeOrigin = useRef<{ x: number; y: number; width: number } | null>(
    null,
  );
  const swiping = useRef(false);
  const swipeOffsetRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [swipeAction, setSwipeAction] = useState<SwipeAction | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  useEffect(() => {
    if (selected || !isPhone) {
      setSwipeOffset(0);
      swipeOffsetRef.current = 0;
      setSwipeAction(null);
      setDragging(false);
    }
  }, [isPhone, selected]);

  function clearPress() {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    pressOrigin.current = null;
  }
  function onTouchStart(e: React.TouchEvent<HTMLButtonElement>) {
    if (editing || e.touches.length !== 1) return;
    const t = e.touches[0];
    longPressed.current = false;
    moved.current = false;
    swiping.current = false;
    clearPress();
    // After clearPress (which nulls it) so it survives to onTouchMove/onTouchEnd.
    pressOrigin.current = { x: t.clientX, y: t.clientY };
    swipeOrigin.current = {
      x: t.clientX - swipeOffset,
      y: t.clientY,
      width: e.currentTarget.clientWidth,
    };
    setSwipeAction(null);
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      closeHover();
      navigator.vibrate?.(10);
      setSheetOpen(true);
    }, LONG_PRESS_MS);
  }
  function onTouchMove(e: React.TouchEvent<HTMLButtonElement>) {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const swipeO = swipeOrigin.current;
    if (swipeO && !longPressed.current) {
      const dx = t.clientX - swipeO.x;
      const dy = t.clientY - swipeO.y;
      const swipeDx = canKeepInSidebar && dx < 0 ? 0 : dx;
      if (
        swiping.current ||
        (Math.abs(swipeDx) > SWIPE_AXIS_LOCK_PX &&
          Math.abs(swipeDx) > Math.abs(dy))
      ) {
        swiping.current = true;
        moved.current = true;
        setDragging(true);
        clearPress();
        e.preventDefault();
        const offset = clampSwipe(swipeDx, swipeO.width);
        swipeOffsetRef.current = offset;
        // Position follows the finger without asking React to rebuild the row
        // and its popover tree on every touchmove. React only tracks which
        // action is showing; touchend reconciles the snapped offset.
        const row = e.currentTarget;
        row.style.transform = `translateX(${offset}px)`;
        row.parentElement?.style.setProperty(
          "--swipe-action-w",
          `${Math.max(SWIPE_REVEAL_PX, Math.abs(offset))}px`,
        );
        setSwipeAction(swipeActionForOffset(offset));
        return;
      }
    }
    const o = pressOrigin.current;
    if (!o) return;
    if (
      Math.abs(t.clientX - o.x) > LONG_PRESS_SLOP ||
      Math.abs(t.clientY - o.y) > LONG_PRESS_SLOP
    ) {
      moved.current = true;
      clearPress();
    }
  }
  function onTouchEnd(e: React.TouchEvent<HTMLButtonElement>) {
    const hadOrigin = pressOrigin.current !== null;
    const wasSwiping = swiping.current;
    const rowWidth = swipeOrigin.current?.width ?? e.currentTarget.clientWidth;
    const currentOffset = swipeOffsetRef.current;
    clearPress();
    swipeOrigin.current = null;
    swiping.current = false;
    setDragging(false);
    // The drag wrote these directly. Clear them before React applies the
    // committed offset below, or an unsnapped frame would keep winning.
    const row = e.currentTarget;
    row.style.removeProperty("transform");
    row.parentElement?.style.removeProperty("--swipe-action-w");
    if (editing) return;
    if (wasSwiping) {
      e.preventDefault();
      if (Math.abs(currentOffset) >= fullSwipeThreshold(rowWidth)) {
        const action: SwipeAction = currentOffset < 0 ? "archive" : "star";
        setSwipeAction(action);
        setSwipeOffset(swipeCommitOffset(action, rowWidth));
        window.setTimeout(() => {
          if (action === "archive") onArchive();
          else {
            onTogglePin();
            setSwipeOffset(0);
            window.setTimeout(() => setSwipeAction(null), SWIPE_COMMIT_MS);
          }
          swipeOffsetRef.current = 0;
        }, SWIPE_COMMIT_MS);
        return;
      }
      const snapped =
        Math.abs(currentOffset) > SWIPE_OPEN_THRESHOLD
          ? currentOffset > 0
            ? SWIPE_REVEAL_PX
            : -SWIPE_REVEAL_PX
          : 0;
      swipeOffsetRef.current = snapped;
      setSwipeOffset(snapped);
      return;
    }
    // A clean tap: it started on this row, never became a long-press, and
    // never turned into a scroll. Open now and swallow the ghost click iOS
    // would fire ~300ms later (which the :hover heuristic may drop anyway).
    if (hadOrigin && !longPressed.current && !moved.current) {
      e.preventDefault();
      if (swipeOffset !== 0) {
        setSwipeOffset(0);
        swipeOffsetRef.current = 0;
        return;
      }
      onClick();
    }
  }

  function commitRename() {
    onRename(draft.trim());
    setEditing(false);
  }

  const metaParts: React.ReactNode[] = [];
  // In "My sessions" and under a person's own heading, the owner is already
  // stated by the surrounding list, so repeating it makes every row two lines.
  if (showOwner && session.startedBy && !session.automation) {
    metaParts.push(<span key="u">{session.startedBy}</span>);
  }
  const compactMeta = mine || !showOwner;
  // No idle "time since" here: times only appear while a run is live. The
  // hover card dropped its "Updated 8m ago" for the same reason, and the Info
  // tab is where an exact last-activity stamp belongs.
  if (session.linearIssue) {
    metaParts.push(
      <span key="lin" {...stylex.props(styles.linear)}>
        {session.linearIssue.identifier}
      </span>,
    );
  }

  const visibleSwipeOffset = isPhone ? swipeOffset : 0;
  // The swipe row is "open" — a revealed action sits behind it, so the slide
  // back and forth runs at the shorter duration.
  const swipeOpen = swipeAction !== null || visibleSwipeOffset !== 0;
  // Which side the gesture has revealed. This used to ride the wrapper as
  // `is-swipe-archive` / `is-swipe-star` for a descendant selector to read;
  // the two actions read it directly now, so each one is handed exactly one
  // `display` instead of competing for it through the cascade.
  const openSide: SwipeAction | null =
    swipeAction === "archive" || visibleSwipeOffset < 0
      ? "archive"
      : swipeAction === "star" || visibleSwipeOffset > 0
        ? "star"
        : null;
  const swipeRowStyle: SwipeRowStyle | undefined = visibleSwipeOffset
    ? {
        "--swipe-action-w": `${Math.max(
          SWIPE_REVEAL_PX,
          Math.abs(visibleSwipeOffset),
        )}px`,
      }
    : undefined;

  return (
    <Popover.Root {...card.rootProps}>
      <div
        {...stylex.props(
          sidebarStyles.swipeRow,
          calm && selected && calmRows.elevation,
        )}
        data-swipe-row=""
        style={swipeRowStyle}
      >
        {isPhone && !canKeepInSidebar && (
          <ListRow
            variant="bare"
            xstyle={sidebarSwipeActionStyles({
              side: "archive",
              open: openSide === "archive",
              dragging: dragging,
            })}
            data-swipe-action="archive"
            onClick={(e) => {
              e.stopPropagation();
              setSwipeOffset(0);
              onArchive();
            }}
            title="Archive session"
          >
            <IconArchive size={22} className={SIDEBAR_SWIPE_GLYPH} />
            <span>Archive</span>
          </ListRow>
        )}
        {isPhone && (
          <ListRow
            variant="bare"
            xstyle={sidebarSwipeActionStyles({
              side: pinned ? "starOn" : "star",
              open: openSide === "star",
              dragging: dragging,
            })}
            data-swipe-action="star"
            onClick={(e) => {
              e.stopPropagation();
              setSwipeOffset(0);
              onTogglePin();
            }}
            title={pinned ? "Unpin session" : "Pin session"}
          >
            <IconPin
              size={22}
              fill={pinned ? "currentColor" : "none"}
              className={SIDEBAR_SWIPE_GLYPH}
            />
            <span>{pinned ? "Unpin" : "Pin"}</span>
          </ListRow>
        )}
        <Popover.Trigger
          {...card.triggerProps}
          render={
            <SidebarRowButton
              ref={btnRef}
              // Inside a swipe row: the wrapper owns the gap, the row owns the
              // slide. Hover paints over selected/waiting here, as it always
              // has, as a layer, so it lifts those states rather than
              // replacing them (see SIDEBAR_HOVER_LAYER).
              //
              // The row gives up its right end to the pin plus one trailing
              // action, the same reserve workspace rows make. Team's add
              // action is standing, so its first chip is reserved even at
              // rest. Other actions remain hover-only.
              //
              // "Needs you" paints no fill: the blue mark in the rail and the
              // bold title carry it, and the row's one background slot stays
              // with selection (see the workspace row, which matches).
              row={{
                layout: "block",
                swipe: true,
                selected,
                chips: pinned ? 2 : 1,
                standing: alwaysShowAddToSidebar,
                slide: dragging ? "drag" : swipeOpen ? "open" : "rest",
              }}
              data-sidebar-row=""
              data-sidebar-item-key={`session:${session.id}`}
              data-selected={selected || undefined}
              data-waiting={waitingForInput || undefined}
              data-failed={failed || undefined}
              data-running={session.isRunning || undefined}
              data-unread={unread || undefined}
              data-finished-unread={
                shouldEmphasizeUnread(unread, session.isRunning) || undefined
              }
              style={
                visibleSwipeOffset
                  ? { transform: `translateX(${visibleSwipeOffset}px)` }
                  : undefined
              }
              onClick={(e) => {
                // Touch taps are handled on touchend (and their ghost click is
                // preventDefault'd), so this path is the mouse/desktop one. Still
                // swallow a click that ends a long-press, as a belt-and-suspenders.
                if (longPressed.current) {
                  longPressed.current = false;
                  e.preventDefault();
                  return;
                }
                onClick();
              }}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              onTouchCancel={(event) => {
                clearPress();
                swipeOrigin.current = null;
                swiping.current = false;
                setDragging(false);
                event.currentTarget.style.removeProperty("transform");
                event.currentTarget.parentElement?.style.removeProperty(
                  "--swipe-action-w",
                );
                setSwipeOffset(swipeOffsetRef.current);
              }}
              onContextMenu={(e) => {
                // The sidebar's background carries a menu of its own, so this
                // row's has to claim the event rather than let both open.
                e.stopPropagation();
                // On touch this is the long-press callout: the action sheet
                // owns that gesture, so suppress the native text-selection
                // callout rather than stacking both.
                if (longPressed.current || pressOrigin.current) {
                  e.preventDefault();
                  return;
                }
                e.preventDefault();
                closeHover();
                setCtxMenu({ x: e.clientX, y: e.clientY });
              }}
            />
          }
        >
          {/* The shared rail gap, as every other family takes it: with the
			    SIDEBAR_RAIL slot in front, that pair is what puts every title on
			    one rail. */}
          <div
            className={`${stylex.props(styles.railRow).className} ${SIDEBAR_RAIL_GAP}`}
          >
            {/* Questions stay blue. A stopped run is red, so it cannot look as
				    though it is waiting for a reply. */}
            <span className={SIDEBAR_RAIL}>
              {waitingForInput && (
                <span {...stylex.props(a11y.visuallyHidden)}>
                  Waiting for your input
                </span>
              )}
              {failed && (
                <span {...stylex.props(a11y.visuallyHidden)}>
                  Last run failed
                </span>
              )}
              {calm ? (
                <CalmStatusMark
                  failed={failed}
                  waiting={waitingForInput}
                  running={session.isRunning}
                  unread={unread}
                  merged={sessionPrMerged(session)}
                />
              ) : waitingForInput ? (
                <StatusDot state="waiting" />
              ) : failed ? (
                <StatusDot state="failed" />
              ) : session.isRunning ? (
                <StatusDot state="running" />
              ) : (
                <WsPrStatusMark
                  sessions={[session]}
                  size={18}
                  shipsDirectlyToMain={shipsDirectlyToMain}
                />
              )}
            </span>
            {editing ? (
              <Input
                size="sm"
                xstyle={sidebarStyles.rename}
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  else if (e.key === "Escape") setEditing(false);
                  e.stopPropagation();
                }}
              />
            ) : (
              <span
                {...stylex.props(sidebarStyles.title, calm && calmRows.title)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setDraft(session.title);
                  setEditing(true);
                }}
              >
                {stripPrTitlePrefix(session.title)}
              </span>
            )}
            {/* Machine origin stays passive beside the title. Keep belongs with
				    the row's other actions at the right edge. */}
            {!calm && !editing && sessionWasAgentStarted(session) && (
              <AutoCreatedMark />
            )}
            {/* Started somewhere else: a Slack thread, a Linear issue. Same slot
				    and ink as the mark above, since both answer "where did this row
				    come from" for a list that mixes origins. */}
            {!calm && !editing && <OriginMark source={session.source} />}
            {mention &&
              !editing && (
                // Somebody tagged you here. It takes the slot the unread dot would
                // use and wins over it, because "you were asked" is the stronger
                // signal — and it names who asked, which a dot cannot.
                <span
                  {...stylex.props(sidebarStyles.mention)}
                  title={mentionLabel(mention, session.id)}
                  aria-label={mentionLabel(mention, session.id)}
                >
                  <UserAvatar name={mention} size={16} />
                  {/* The accent mark that says this face is asking for you, the
                    same accent an unread notification wears. */}
                  <Dot
                    tone="accent"
                    size="badge"
                    xstyle={sidebarStyles.mentionDot}
                  />
                </span>
              )}
            {/* Own sessions collapse to one line: the timestamp (+ any PR/Linear
				    badge) rides to the right of the title, flush with the row edge. On
				    hover it fades and the trailing action takes its place. */}
            {!calm && compactMeta && !editing && metaParts.length > 0 && (
              <span
                {...stylex.props(
                  styles.metaInk,
                  styles.metaInline,
                  !isPhone && styles.metaYields,
                )}
              >
                {metaParts.map((part, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && (
                      <span {...stylex.props(styles.separator)}>·</span>
                    )}
                    {part}
                  </React.Fragment>
                ))}
              </span>
            )}
            {!editing && hasDraft(`session:${session.id}`) && (
              <DraftPencil draftKey={`session:${session.id}`} offset="gap" />
            )}
          </div>
          {/* The block meta lives on its own line below the title. The row itself
			    clears the hover-revealed buttons, so this line needs no reserve of
			    its own. */}
          {!calm && !compactMeta && (
            <div
              className={`${stylex.props(styles.metaInk, styles.metaBlock).className} ${SIDEBAR_ROW_META_INDENT}`}
            >
              {metaParts.map((part, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <span {...stylex.props(styles.separator)}>·</span>}
                  {part}
                </React.Fragment>
              ))}
            </div>
          )}
          {/* Pin is not one of the row's standing actions. An unpinned row
			    reveals Archive or Keep alone, and pinning stays on the context menu, the
			    keyboard chord and the swipe. A pinned row gets the chip back,
			    because unpinning has to be reachable from the thing it marks. */}
          {!isPhone && pinned && (
            <Tooltip
              label="Unpin session"
              shortcut={selected ? (pinKeys ?? undefined) : undefined}
            >
              <span
                // One chip in from the archive: its width plus the 7px edge and
                // the 4px between them, the ws rows' cluster spelled as an
                // offset because these two are positioned rather than laid out.
                className={sidebarRowChip({ slot: "second", on: true })}
                data-on=""
                role="button"
                aria-label="Unpin session"
                onMouseEnter={closeHover}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin();
                }}
              >
                <IconPin size={20} fill="currentColor" />
              </span>
            </Tooltip>
          )}
          {!isPhone && !canKeepInSidebar && (
            <Tooltip
              label="Archive session"
              shortcut={selected ? (archiveKeys ?? undefined) : undefined}
            >
              <span
                className={sidebarRowChip({ slot: "edge" })}
                role="button"
                aria-label="Archive session"
                onMouseEnter={closeHover}
                onClick={(e) => {
                  e.stopPropagation();
                  onArchive();
                }}
              >
                <svg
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
              </span>
            </Tooltip>
          )}
          {(!isPhone || alwaysShowAddToSidebar) && canKeepInSidebar && (
            <KeepInSidebarMark
              label="Add to your sidebar"
              xstyle={sidebarRowChipStyles({
                slot: "edge",
                standing: alwaysShowAddToSidebar,
              })}
              onMouseEnter={closeHover}
              onKeep={onKeepInSidebar ?? (() => onSetStatus?.("mine"))}
            />
          )}
        </Popover.Trigger>
      </div>
      <RowCardPopup>
        <SessionCardBody session={session} showRepo={showRepoInCard} />
      </RowCardPopup>
      {sheetOpen && (
        <MobileActionSheet
          session={session}
          mine={mine}
          onRename={() => {
            setDraft(session.title);
            setEditing(true);
          }}
          onArchive={onArchive}
          onSetStatus={onSetStatus}
          onClose={() => setSheetOpen(false)}
        />
      )}
      {ctxMenu && (
        <SidebarCtxMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          onClose={() => setCtxMenu(null)}
          entries={[
            {
              kind: "item",
              icon: <IconMail size={20} />,
              // Offer the move you can actually make, not both directions.
              label: unread ? "Mark as read" : "Mark as unread",
              onClick: () =>
                unread
                  ? markRead(session.id, session.lastActivity)
                  : markUnread(session.id),
            },
            {
              kind: "item",
              icon: (
                <IconPin size={20} fill={pinned ? "currentColor" : "none"} />
              ),
              label: pinned ? "Unpin" : "Pin",
              onClick: onTogglePin,
            },
            ...(onSetStatus
              ? [
                  // Claim this run into your own lanes (per-user — it
                  // moves only in YOUR sidebar), where it then follows
                  // its live state instead of staying parked in the
                  // Automations band. Your own sessions are already
                  // there, so they don't offer it.
                  ...(!mine || isClaimed(session)
                    ? [
                        {
                          kind: "item",
                          icon: <IconInbox size={20} />,
                          label: isClaimed(session)
                            ? "Stop keeping in sidebar"
                            : "Add to your sidebar",
                          onClick: () =>
                            onSetStatus(isClaimed(session) ? null : "mine"),
                        } as const,
                      ]
                    : []),
                  {
                    kind: "status",
                    current: pinnedLane(session) ?? null,
                    onPick: onSetStatus,
                  } as const,
                ]
              : []),
            {
              kind: "item",
              icon: <IconPencil size={20} />,
              label: "Rename",
              onClick: () => {
                setDraft(session.title);
                setEditing(true);
              },
            },
            ...(!canKeepInSidebar
              ? [
                  { kind: "sep" } as const,
                  {
                    kind: "item",
                    icon: <IconArchive size={20} />,
                    label: "Archive",
                    onClick: onArchive,
                  } as const,
                ]
              : []),
          ]}
        />
      )}
    </Popover.Root>
  );
}

// The bottom sheet raised by long-pressing a session row on touch. It gathers
// the available per-session actions into thumb-sized rows on the shared
// `BottomSheet` — backdrop, grabber, drag-to-dismiss and focus handling come
// from the primitive.
function MobileActionSheet({
  session,
  mine,
  onRename,
  onArchive,
  onSetStatus,
  onClose,
}: {
  session: UnifiedSession;
  /** Your own session — it's already in your lanes, so no claim action. */
  mine: boolean;
  onRename: () => void;
  onArchive: () => void;
  /** Pin the session into a lane (see SidebarItem) — automation rows only. */
  onSetStatus?: (status: LaneChoice | null) => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState<"actions" | "status">("actions");
  const currentLane = pinnedLane(session) ?? null;
  const displayedLane = currentLane ?? mineStatus(session);
  const canKeepInSidebar = !!onSetStatus && !mine && !isClaimed(session);
  // Lock the page behind the sheet so a scroll drags the list, not the page.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <BottomSheet label={`Actions for ${session.title}`} onClose={onClose}>
      {(dismiss) => {
        if (page === "status" && onSetStatus) {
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
        return (
          <SheetBody>
            <SheetTitle>{session.title}</SheetTitle>
            <SheetItem
              onClick={() => {
                onRename();
                dismiss();
              }}
            >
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
            {/* Claim this run into your own lanes, where it follows its live
					    state — the phone twin of the row's right-click action. */}
            {onSetStatus && (!mine || isClaimed(session)) && (
              <SheetItem
                onClick={() => {
                  onSetStatus(isClaimed(session) ? null : "mine");
                  dismiss();
                }}
              >
                <IconInbox size={22} />
                {isClaimed(session)
                  ? "Stop keeping in sidebar"
                  : "Add to your sidebar"}
              </SheetItem>
            )}
            {onSetStatus && (
              <SheetDrillInItem
                icon={<LaneStatusMark value={displayedLane} />}
                label="Status"
                value={lanePickerLabel(displayedLane)}
                onClick={() => setPage("status")}
              />
            )}
            {!canKeepInSidebar && (
              <>
                <SheetSeparator />
                <SheetItem
                  tone="danger"
                  onClick={() => {
                    onArchive();
                    dismiss();
                  }}
                >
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
                  Archive
                </SheetItem>
              </>
            )}
          </SheetBody>
        );
      }}
    </BottomSheet>
  );
}
