import { useNotifications } from "../../hooks/useNotifications";
import { INBOX_LIST } from "../../lib/inbox-classes";
import { filterThreads, type InboxFilter } from "../../lib/notifications";
import { Segmented, SegmentedOption } from "../../ui/segmented";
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
        placement="page"
        icon={<IconInbox size={40} />}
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
