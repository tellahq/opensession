import { useEffect, useState } from "react";
import { useNotifications } from "../../hooks/useNotifications";
import { docTitle, DEFAULT_DOC_TITLE } from "../../lib/brand";
import { INBOX_PAGE_ACTIONS, INBOX_PAGE_LIST } from "../../lib/inbox-classes";
import {
  markAllNotificationsDone,
  markAllNotificationsRead,
  unreadNotificationCount,
  type InboxFilter,
} from "../../lib/notifications";
import { Button } from "../../ui/button";
import { Page } from "../../ui/page";
import { toast } from "../../ui/toast";
import { InboxFilterControl, NotificationList } from "./NotificationList";

/**
 * Every notification, at full size: the phone's way in (the bell in the top
 * bar opens it) and the desktop's when the sidebar, and its bell, is hidden.
 */
export function InboxPage() {
  const { threads } = useNotifications();
  const unread = unreadNotificationCount(threads);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const anyOpen = threads.some((thread) => !thread.done);
  const markAllDone = () => {
    const undo = markAllNotificationsDone();
    if (undo)
      toast("Marked all as done", { action: { label: "Undo", onClick: undo } });
  };

  useEffect(() => {
    document.title = docTitle("Notifications");
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, []);

  return (
    <Page
      title="Notifications"
      count={unread || null}
      controls={
        <InboxFilterControl
          size="sm"
          value={filter}
          onChange={setFilter}
          unread={unread}
        />
      }
      action={
        unread || anyOpen ? (
          <div className={INBOX_PAGE_ACTIONS}>
            {unread > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={markAllNotificationsRead}
              >
                Mark all as read
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={markAllDone}>
              Mark all as done
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className={INBOX_PAGE_LIST}>
        <NotificationList filter={filter} />
      </div>
    </Page>
  );
}
