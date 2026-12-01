import * as stylex from "@stylexjs/stylex";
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
import { ListRow } from "../ui/list-row";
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

const COLUMN_TITLE =
  "m-0 text-item-title font-semibold text-fg phone:text-section-title";

const COUNT = "shrink-0 text-meta font-medium tabular-nums text-faint";

const SCROLL =
  "min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/** A ticket: a `ListRow` (corner, hover wash, `aria-current` for the open
 *  one). Two lines, so it sets its own vertical rhythm, a step denser than a
 *  report's because a queue is scanned rather than read. */
const ROW = "group mt-0.5 py-2.5 pr-3 pl-2.5";

/** In the sidebar a ticket's dot sits on the rail the session rows' marks
 *  do, with their gap before the name, so the two lists share a column. */
const SIDEBAR_ROW = cn(
  "group mt-0.5 py-2.5 pr-3 pl-[calc(var(--sidebar-icon-left)-var(--sidebar-nav-x))]",
  SIDEBAR_RAIL_GAP,
);

const ROW_HEAD = "flex min-w-0 items-baseline gap-2";

/** The customer, at a session row title's size and weight. */
const ROW_NAME =
  "min-w-0 flex-1 truncate text-body font-medium text-dim desktop:text-item-title " +
  "group-hover:text-fg group-data-active:text-fg";

const ROW_TIME = "shrink-0 text-right text-meta tabular-nums text-faint";

const ROW_SUBJECT =
  "mt-1 block truncate text-label text-faint group-data-active:text-dim";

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
          <span className="min-w-0 flex-1">
            <span className={ROW_HEAD}>
              <span className={ROW_NAME}>{customer}</span>
              {stamp && (
                <span
                  className={ROW_TIME}
                  title={new Date(stamp).toLocaleString()}
                >
                  {shortTime(stamp)}
                </span>
              )}
            </span>
            <span className={ROW_SUBJECT}>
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
            <span className="max-w-35 truncate">{label || "All labels"}</span>
          </Button>
        }
      />
      <Menu.Popup align="end" className="max-h-[min(480px,70vh)]">
        <Menu.RadioGroup
          value={label}
          onValueChange={(value) => setLabel(String(value))}
        >
          <Menu.RadioItem value="" closeOnClick>
            <span className="size-4.5 shrink-0" />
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
      <InlineAlert className="mt-2">{error}</InlineAlert>
    ) : threads === null || shown === null ? (
      <ListSkeleton
        variant="bare"
        lines={2}
        rows={8}
        label="Loading tickets"
        rowClassName="mt-0.5 py-2.5 pr-3 pl-8"
      />
    ) : error && threads.length === 0 ? (
      <InlineAlert className="mt-2">{error}</InlineAlert>
    ) : threads.length === 0 ? (
      // The same empty state Sessions shows with nothing to list.
      <EmptyState className="mx-4 my-8 py-0">
        Nothing waiting in Plain.
      </EmptyState>
    ) : shown.length === 0 ? (
      <EmptyState
        className="mx-4 my-8 py-0"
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
          "flex min-h-0 w-full flex-1 flex-col",
          SIDEBAR_DENSITY_VARS,
          SIDEBAR_NAV_X,
        )}
      >
        <div
          className={cn(
            SIDEBAR_PLACE_TITLE,
            SIDEBAR_PLACE_TITLE_GAP,
            "flex h-[var(--sidebar-band-slot)] shrink-0 items-center gap-2 pr-2 pl-4",
          )}
        >
          Support
          {/* Part of the title it counts, so it keeps the title's size and
              is set apart by ink, as every sidebar count is. */}
          {shown && (
            <span className={cn(SIDEBAR_GROUP_COUNT, "tabular-nums")}>
              {shown.length}
            </span>
          )}
          {labelMenu}
        </div>
        <div className={cn(SCROLL, "px-[var(--sidebar-nav-x)] pb-3")}>
          {body}
        </div>
      </nav>
    );

  // A phone: one scroll under the app's floating glass bar, led by an iOS
  // large title that the bar takes over once it scrolls out of sight
  // (useLargeTitleHandoff, keyed by `data-large-title`).
  if (isPhone)
    return (
      <div
        className={cn(
          SCROLL,
          "pt-[calc(var(--header-h)+8px)] pb-[max(24px,env(safe-area-inset-bottom,0px))]",
        )}
      >
        <div className="flex min-w-0 items-center gap-2 px-4 pt-1 pb-2">
          <h1
            data-large-title
            className="m-0 text-page-title font-title text-fg"
          >
            Support
          </h1>
          {shown && <span className={COUNT}>{shown.length}</span>}
          {labelMenu}
        </div>
        <div className="px-1.5">{body}</div>
      </div>
    );

  return (
    <>
      <div className={SUPPORT_COLUMN_BAR}>
        <h1 className={COLUMN_TITLE}>Support</h1>
        {shown && <span className={COUNT}>{shown.length}</span>}
        {labelMenu}
      </div>
      <div className={cn(SCROLL, "px-1.5 pt-2 pb-3")}>{body}</div>
    </>
  );
}
