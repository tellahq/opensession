import { useEffect, useRef, useState } from "react";
import { useNotifications } from "../../hooks/useNotifications";
import { useShortcutKeys } from "../../hooks/useShortcutBindings";
import {
  INBOX_POPUP,
  INBOX_POPUP_HEADER,
  INBOX_POPUP_LIST,
  INBOX_POPUP_FILTERS,
  INBOX_POPUP_TITLE,
} from "../../lib/inbox-classes";
import {
  markAllNotificationsRead,
  openInAppUrl,
  unreadNotificationCount,
  type InboxFilter,
} from "../../lib/notifications";
import { matchesShortcut } from "../../lib/shortcuts";
import { Button } from "../../ui/button";
import { Popover } from "../../ui/popover";
import { Tooltip } from "../../ui/tooltip";
import { IconCheckDouble, IconExpand, IconGear } from "../icons";
import { BellGlyph } from "./BellGlyph";
import { InboxFilterPills, NotificationList } from "./NotificationList";

/**
 * The bell in the sidebar's top row: a dot while anything is unread, and a
 * popover with the inbox in it. The Inbox page (/inbox) is the same list at full size,
 * and where the shortcut goes when this row is hidden.
 */
export function NotificationBell() {
  const { threads } = useNotifications();
  const unread = unreadNotificationCount(threads);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>("unread");
  const trigger = useRef<HTMLButtonElement>(null);
  const keys = useShortcutKeys("notifications");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!matchesShortcut(event, "notifications")) return;
      event.preventDefault();
      // A collapsed sidebar hides the bell; the page is the way in then.
      if (trigger.current?.offsetParent) setOpen((value) => !value);
      else openInAppUrl("/inbox");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const label = unread ? `Notifications, ${unread} unread` : "Notifications";

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Open on what needs you; an empty unread list shows everything.
        if (next) setFilter(unread ? "unread" : "all");
      }}
    >
      <Tooltip label="Notifications" side="bottom" shortcut={keys ?? undefined}>
        <Popover.Trigger
          ref={trigger}
          render={
            <Button
              variant="ghost"
              icon={<BellGlyph unread={unread > 0} />}
              aria-label={label}
            />
          }
        />
      </Tooltip>
      <Popover.Popup
        side="bottom"
        align="start"
        elevation="lg"
        initialFocus
        aria-label="Notifications"
        className={INBOX_POPUP}
      >
        <div className={INBOX_POPUP_HEADER}>
          <span className={INBOX_POPUP_TITLE}>Notifications</span>
          {unread > 0 && (
            <Tooltip label="Mark all as read" side="top">
              <Button
                size="sm"
                variant="ghost"
                aria-label="Mark all as read"
                icon={<IconCheckDouble size={20} />}
                onClick={markAllNotificationsRead}
              />
            </Tooltip>
          )}
          <Tooltip label="Notification settings" side="top">
            <Button
              size="sm"
              variant="ghost"
              aria-label="Notification settings"
              icon={<IconGear size={20} />}
              onClick={() => {
                setOpen(false);
                openInAppUrl("/settings/notifications");
              }}
            />
          </Tooltip>
          <Tooltip label="Open inbox" side="top">
            <Button
              size="sm"
              variant="ghost"
              aria-label="Open inbox"
              icon={<IconExpand size={20} />}
              onClick={() => {
                setOpen(false);
                openInAppUrl("/inbox");
              }}
            />
          </Tooltip>
        </div>
        <InboxFilterPills
          value={filter}
          onChange={setFilter}
          unread={unread}
          className={INBOX_POPUP_FILTERS}
        />
        <div className={INBOX_POPUP_LIST}>
          <NotificationList
            filter={filter}
            dense
            onOpen={() => setOpen(false)}
          />
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}
