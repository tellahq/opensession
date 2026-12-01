import { useNotifications } from "../../hooks/useNotifications";
import { INBOX_LIST } from "../../lib/inbox-classes";
import { filterThreads, type InboxFilter } from "../../lib/notifications";
import { Segmented, SegmentedOption } from "../../ui/segmented";
import { UnderlineTabs } from "../../ui/tabs";
import { EmptyState, ListSkeleton } from "../../ui/state";
import { IconInbox } from "../icons";
import { NotificationRow } from "./NotificationRow";

const EMPTY: Record<InboxFilter, { title: string; body: string }> = {
  unread: {
    title: "You're all caught up",
    body: "Reviews, mentions, workspace invites and reminders show up here.",
  },
  all: {
    title: "No notifications yet",
    body: "When a teammate needs you, it shows up here.",
  },
  done: {
    title: "Nothing marked done",
    body: "Rows you mark done move here.",
  },
};

export function InboxFilterControl({
  value,
  onChange,
  unread,
  size,
}: {
  value: InboxFilter;
  onChange: (value: InboxFilter) => void;
  unread: number;
  size?: "sm" | "md";
}) {
  return (
    <Segmented
      label="Show"
      size={size}
      value={value}
      onValueChange={(next) => {
        if (next === "all" || next === "unread" || next === "done")
          onChange(next);
      }}
    >
      <SegmentedOption value="unread">
        Unread{unread > 0 ? ` ${unread}` : ""}
      </SegmentedOption>
      <SegmentedOption value="all">All</SegmentedOption>
      <SegmentedOption value="done">Done</SegmentedOption>
    </Segmented>
  );
}

const FILTERS: readonly [InboxFilter, string][] = [
  ["unread", "Unread"],
  ["all", "All"],
  ["done", "Done"],
];

/** The bell's popover filters as tabs on a rule, the unread count beside
 *  Unread. */
export function InboxFilterTabs({
  value,
  onChange,
  unread,
  className,
}: {
  value: InboxFilter;
  onChange: (value: InboxFilter) => void;
  unread: number;
  className?: string;
}) {
  return (
    <UnderlineTabs.Root
      label="Show"
      value={value}
      onValueChange={(next) => {
        if (next === "all" || next === "unread" || next === "done")
          onChange(next);
      }}
      className={className}
    >
      {FILTERS.map(([key, label]) => (
        <UnderlineTabs.Tab
          key={key}
          value={key}
          count={key === "unread" && unread > 0 ? unread : undefined}
        >
          {label}
        </UnderlineTabs.Tab>
      ))}
    </UnderlineTabs.Root>
  );
}

export function NotificationList({
  filter,
  onOpen,
  dense = false,
}: {
  filter: InboxFilter;
  onOpen?: () => void;
  /** The bell's popover (NotificationRow `dense`). */
  dense?: boolean;
}) {
  const { threads, loaded } = useNotifications();
  if (!loaded)
    return (
      <ListSkeleton rows={4} variant="bare" label="Loading notifications" />
    );
  const rows = filterThreads(threads, filter);
  if (!rows.length)
    return (
      <EmptyState
        placement={dense ? "popup" : "page"}
        icon={<IconInbox size={22} />}
        title={EMPTY[filter].title}
      >
        {EMPTY[filter].body}
      </EmptyState>
    );
  return (
    <ul className={INBOX_LIST} aria-label="Notifications">
      {rows.map((thread) => (
        <NotificationRow
          key={thread.id}
          thread={thread}
          onOpen={onOpen}
          dense={dense}
        />
      ))}
    </ul>
  );
}
