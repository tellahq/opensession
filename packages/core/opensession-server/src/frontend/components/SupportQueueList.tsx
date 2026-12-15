import * as stylex from "@stylexjs/stylex";
import { channelState } from "../lib/channel-page";
import { useState } from "react";
import { useIsPhone } from "../hooks/useIsPhone";
import { errorMessage } from "../lib/error-message";
import type { TicketChange } from "../lib/plain-ticket";
import {
  SIDEBAR_DENSITY_VARS,
  SIDEBAR_GROUP_COUNT,
  SIDEBAR_GROUP_NAME,
  SIDEBAR_LANE_COUNT,
  SIDEBAR_LANE_NAME,
  SIDEBAR_NAV_X,
  SIDEBAR_PLACE_TITLE,
  SIDEBAR_PLACE_TITLE_GAP,
  SIDEBAR_RAIL,
  SIDEBAR_RAIL_GAP,
  sidebarHeader,
} from "../lib/sidebar-classes";
import {
  SUPPORT_PRIORITY_DOT,
  SUPPORT_PRIORITY_GROUPS,
} from "../lib/sidebar-filter";
import { mineStatus } from "../lib/sidebar-lanes";
import { MINE_STATUS_META } from "../lib/sidebar-types";
import { SUPPORT_COLUMN_BAR } from "../lib/support-classes";
import {
  filterSupportThreadsByLabel,
  readSupportLabel,
  supportLabelOptions,
  writeSupportLabel,
} from "../lib/support-labels";
import {
  noteSupportTicketEdited,
  reloadSupportQueue,
  updateSupportQueue,
  useSupportQueue,
} from "../lib/support-queue";
import {
  applyTicketChange,
  sendTicketChange,
} from "../lib/support-ticket-changes";
import { latestSupportSessionsByThread } from "../lib/sidebar-derived";
import { shortTime } from "../lib/time";
import type { SupportThread, UnifiedSession } from "../lib/types";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { classString } from "../ui/sx";
import {
  color,
  media,
  sidebarScale,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { plainScale, supportRowMarker } from "../lib/channels.stylex";
import { ListRow } from "../ui/list-row";
import { PageLargeHead } from "../ui/page-header";
import { Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import { Dot } from "../ui/status";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { toast } from "../ui/toast";
import { IconTag } from "./icons";
import { SupportTicketContextMenu } from "./SupportTicketContextMenu";
import { useCurrentUser } from "./UserPicker";

/**
 * The Plain queue as a list: its name and count, a label filter, then the
 * tickets in the sidebar's priority lanes, each with a second line for its
 * subject.
 *
 * It renders in one of two homes. In the new layout it is the sidebar of the
 * Support place (`sidebar`), the way Channels lists your Slack there, with
 * the open ticket as the page beside it. Elsewhere it is the first column of
 * the Support page (`column`). Either way the queue itself lives in
 * lib/support-queue.ts, so the list and the ticket stay in step.
 */

const styles = stylex.create({
  columnTitle: {
    margin: 0,
    fontSize: { default: text.itemTitle, [media.phone]: text.sectionTitle },
    fontWeight: weight.strong,
    color: color.fg,
  },
  count: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  scroll: {
    minHeight: 0,
    flex: "1 1 0%",
    overflowY: "auto",
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  scrollSidebar: {
    paddingInline: sidebarScale.navXVar,
    paddingBottom: space.s12,
  },
  /** A phone: one scroll under the app's floating bar. */
  scrollPhone: {
    paddingTop: plainScale.phoneListTop,
    paddingBottom: plainScale.phoneListBottom,
  },
  /** The large title's room: the page's gutter, and the floating bar's
   *  clearance above it (`scrollPhone`), so the title lands where a Page's
   *  does under the same bar. */
  phoneHead: { paddingInline: space.s16, paddingTop: space.s8 },
  phoneBody: { paddingInline: space.s6 },
  scrollColumn: {
    paddingInline: space.s6,
    paddingTop: space.s8,
    paddingBottom: space.s12,
  },
  /** A ticket: a `ListRow` (corner, hover wash, `aria-current` for the open
   *  one). Two lines, so it sets its own vertical rhythm, a step denser than
   *  a report's because a queue is scanned rather than read. Longhands, so
   *  they settle over the row's own padding shorthands. */
  /** The sidebar's ticket starts its dot on the session rows' rail. */
  sidebarRow: { paddingLeft: sidebarScale.railPadVar },
  row: {
    marginTop: space.s2,
    paddingTop: space.s10,
    paddingBottom: space.s10,
    paddingRight: space.s12,
    paddingLeft: space.s10,
  },
  /** A loading row stands where a ticket will: past the rail. */
  ghostRow: {
    marginTop: space.s2,
    paddingTop: space.s10,
    paddingBottom: space.s10,
    paddingRight: space.s12,
    paddingLeft: space.s32,
  },
  rowBody: { minWidth: 0, flex: "1 1 0%" },
  rowHead: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  rowName: {
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    // The customer, at a session row title's size and weight.
    fontSize: { default: text.body, [media.desktop]: text.itemTitle },
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", supportRowMarker)]: {
        default: color.dim,
        [media.hover]: color.fg,
      },
      [stylex.when.ancestor(":is([data-active])", supportRowMarker)]: color.fg,
    },
  },
  rowTime: {
    flexShrink: 0,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  rowSubject: {
    marginTop: space.s4,
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":is([data-active])", supportRowMarker)]: color.dim,
    },
  },
  labelValue: {
    maxWidth: plainScale.assigneeMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  labelPopup: { maxHeight: plainScale.labelMenuMaxHeight },
  glyphSlot: {
    width: plainScale.menuAvatar,
    height: plainScale.menuAvatar,
    flexShrink: 0,
  },
  alert: { marginTop: space.s8 },
  /** On a phone the body is the rows' outdent (`phoneBody`); a box that is
   *  not a row sits on the large title's gutter instead. */
  alertPhone: { marginInline: space.s10 },
  tabular: { fontVariantNumeric: "tabular-nums" },
  nav: {
    display: "flex",
    minHeight: 0,
    width: "100%",
    flex: "1 1 0%",
    flexDirection: "column",
  },
  placeTitle: {
    display: "flex",
    height: sidebarScale.bandSlotVar,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingRight: space.s8,
    paddingLeft: space.s16,
  },
});

const ROW = classString(styles.row, supportRowMarker);

/** In the sidebar a ticket's dot sits on the rail the session rows' marks
 *  do, with their gap before the name, so the two lists share a column. */
const SIDEBAR_ROW = cn(
  classString(styles.row, styles.sidebarRow, supportRowMarker),
  SIDEBAR_RAIL_GAP,
);

/** The label filter sits at the bar's far end and gives way before the
 *  title does. */
const layout = stylex.create({
  end: { marginInlineStart: "auto", minWidth: 0 },
});

interface Props {
  variant: "sidebar" | "column";
  /** The sidebar's density, which sets its vertical scale. */
  density?: string;
  /** The open ticket, if any. */
  threadId: string | null;
  /** Live sessions, for the rail dot: a ticket already being worked on wears
   *  its session's status instead of its priority. */
  sessions: UnifiedSession[];
  onSelectThread: (threadId: string) => void;
}

export function SupportQueueList({
  variant,
  density,
  threadId,
  sessions,
  onSelectThread,
}: Props) {
  const isPhone = useIsPhone();
  const { threads, error } = useSupportQueue();
  const currentUser = useCurrentUser();
  // One Plain label narrowing the queue, like Plain's own Labels list.
  const [label, setLabelState] = useState(readSupportLabel);
  const setLabel = (next: string) => {
    setLabelState(next);
    writeSupportLabel(next);
  };

  // An edit from a row's right-click menu. The row changes first, so the
  // queue answers the click rather than Plain's round trip: a closed,
  // snoozed or spam ticket leaves the Todo queue, a new priority moves it to
  // that lane. Then the queue is fetched again either way, which keeps the
  // edit when Plain took it and puts the row back when it did not.
  async function changeTicket(t: SupportThread, change: TicketChange) {
    updateSupportQueue((prev) => applyTicketChange(prev, t.id, change));
    try {
      await sendTicketChange(t.id, change, currentUser);
    } catch (e) {
      toast(errorMessage(e, "Plain update failed"), { variant: "error" });
    }
    void reloadSupportQueue();
    if (t.id === threadId) noteSupportTicketEdited();
  }

  const sessionByThread = latestSupportSessionsByThread(sessions);
  const labelOptions = threads ? supportLabelOptions(threads) : [];
  // A picked label nobody carries right now stays listed, so it can be
  // seen and cleared rather than silently emptying the queue.
  if (label && !labelOptions.some((o) => o.name === label))
    labelOptions.push({ name: label, count: 0 });
  const shown = threads ? filterSupportThreadsByLabel(threads, label) : null;
  // On a phone the list is a page of its own, so nothing in it is open.
  const marksOpen = !isPhone;

  function renderRow(t: SupportThread) {
    const session = sessionByThread.get(t.id) || null;
    const customer = t.customer.name || t.customer.email || "Unknown";
    const dot =
      (session
        ? MINE_STATUS_META.find((m) => m.key === mineStatus(session))?.dotColor
        : SUPPORT_PRIORITY_DOT[t.priority ?? 2]) || "var(--text-faint)";
    const stamp = t.statusChangedAt || t.createdAt;
    const open = marksOpen && threadId === t.id;
    return (
      <SupportTicketContextMenu
        key={t.id}
        thread={t}
        onChange={(change) => void changeTicket(t, change)}
      >
        <ListRow
          className={variant === "sidebar" ? SIDEBAR_ROW : ROW}
          data-active={open || undefined}
          aria-current={open || undefined}
          onClick={() => onSelectThread(t.id)}
        >
          <span className={SIDEBAR_RAIL}>
            <Dot tone="current" style={{ color: dot }} />
          </span>
          <span {...stylex.props(styles.rowBody)}>
            <span {...stylex.props(styles.rowHead)}>
              <span {...stylex.props(styles.rowName)}>{customer}</span>
              {stamp && (
                <span
                  {...stylex.props(styles.rowTime)}
                  title={new Date(stamp).toLocaleString()}
                >
                  {shortTime(stamp)}
                </span>
              )}
            </span>
            <span {...stylex.props(styles.rowSubject)}>
              {t.title || t.previewText || "No subject"}
            </span>
          </span>
        </ListRow>
      </SupportTicketContextMenu>
    );
  }

  const labelMenu = labelOptions.length > 0 && (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            xstyle={layout.end}
            data-on={label ? true : undefined}
            icon={<IconTag size={20} />}
            iconTone={label ? "full" : "muted"}
            caret
          >
            <span {...stylex.props(styles.labelValue)}>
              {label || "All labels"}
            </span>
          </Button>
        }
      />
      <Menu.Popup align="end" xstyle={styles.labelPopup}>
        <Menu.RadioGroup
          value={label}
          onValueChange={(value) => setLabel(String(value))}
        >
          <Menu.RadioItem value="" closeOnClick>
            <span {...stylex.props(styles.glyphSlot)} />
            <MenuLabel>All labels</MenuLabel>
            <Menu.Shortcut>{threads?.length}</Menu.Shortcut>
            <Menu.Check on={!label} />
          </Menu.RadioItem>
          {labelOptions.map((o) => (
            <Menu.RadioItem key={o.name} value={o.name} closeOnClick>
              <IconTag size={20} className={MENU_ICON} />
              <MenuLabel>{o.name}</MenuLabel>
              <Menu.Shortcut>{o.count}</Menu.Shortcut>
              <Menu.Check on={label === o.name} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );

  const body =
    threads === null && error ? (
      <InlineAlert xstyle={[styles.alert, isPhone && styles.alertPhone]}>
        {error}
      </InlineAlert>
    ) : threads === null || shown === null ? (
      <ListSkeleton
        variant="bare"
        lines={2}
        rows={8}
        label="Loading tickets"
        rowClassName={classString(styles.ghostRow)}
      />
    ) : error && threads.length === 0 ? (
      <InlineAlert xstyle={[styles.alert, isPhone && styles.alertPhone]}>
        {error}
      </InlineAlert>
    ) : threads.length === 0 ? (
      // The same empty state Sessions shows with nothing to list.
      <EmptyState xstyle={channelState.sidebarEmpty}>
        Nothing waiting in Plain.
      </EmptyState>
    ) : shown.length === 0 ? (
      <EmptyState
        xstyle={channelState.sidebarEmpty}
        action={
          <Button variant="ghost" size="sm" onClick={() => setLabel("")}>
            Show all labels
          </Button>
        }
      >
        No tickets labelled {label}.
      </EmptyState>
    ) : (
      SUPPORT_PRIORITY_GROUPS.map((group) => {
        const items = shown.filter((t) => (t.priority ?? 2) === group.p);
        if (items.length === 0) return null;
        return (
          <div key={group.p}>
            {/* The sidebar's lane caption, not a heading of its own: same
                tokens, same colour per priority. */}
            <div className={sidebarHeader({ kind: "lane", inert: true })}>
              <span
                className={cn(
                  SIDEBAR_GROUP_NAME,
                  SIDEBAR_LANE_NAME,
                  group.p <= 1 && group.cls,
                )}
              >
                {group.label}
              </span>
              <span className={cn(SIDEBAR_LANE_COUNT, group.cls)}>
                {items.length}
              </span>
            </div>
            {items.map(renderRow)}
          </div>
        );
      })
    );

  if (variant === "sidebar")
    return (
      <nav
        aria-label="Support"
        data-density={density}
        className={cn(
          classString(styles.nav),
          SIDEBAR_DENSITY_VARS,
          SIDEBAR_NAV_X,
        )}
      >
        <div
          className={cn(
            SIDEBAR_PLACE_TITLE,
            SIDEBAR_PLACE_TITLE_GAP,
            classString(styles.placeTitle),
          )}
        >
          Support
          {/* Part of the title it counts, so it keeps the title's size and
              is set apart by ink, as every sidebar count is. */}
          {shown && (
            <span
              className={cn(SIDEBAR_GROUP_COUNT, classString(styles.tabular))}
            >
              {shown.length}
            </span>
          )}
          {labelMenu}
        </div>
        <div {...stylex.props(styles.scroll, styles.scrollSidebar)}>{body}</div>
      </nav>
    );

  // A phone: one scroll under the app's floating glass bar, led by an iOS
  // large title that the bar takes over once it scrolls out of sight
  // (useLargeTitleHandoff, keyed by `data-large-title`).
  if (isPhone)
    return (
      <div {...stylex.props(styles.scroll, styles.scrollPhone)}>
        <div {...stylex.props(styles.phoneHead)}>
          <PageLargeHead
            title="Support"
            count={shown?.length}
            action={labelMenu || undefined}
          />
        </div>
        <div {...stylex.props(styles.phoneBody)}>{body}</div>
      </div>
    );

  return (
    <>
      <div className={SUPPORT_COLUMN_BAR}>
        <h1 {...stylex.props(styles.columnTitle)}>Support</h1>
        {shown && <span {...stylex.props(styles.count)}>{shown.length}</span>}
        {labelMenu}
      </div>
      <div {...stylex.props(styles.scroll, styles.scrollColumn)}>{body}</div>
    </>
  );
}
