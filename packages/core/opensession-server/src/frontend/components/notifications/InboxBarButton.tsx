import { useNotifications } from "../../hooks/useNotifications";
import { MOBILE_SEARCH_BTN } from "../../lib/app-header-classes";
import { unreadNotificationCount } from "../../lib/notifications";
import { BellGlyph } from "./BellGlyph";
import { ListRow } from "../../ui/list-row";

/** The phone top bar's bell: a segment beside Search that opens the Inbox. */
export function InboxBarButton({ onOpen }: { onOpen: () => void }) {
  const { threads } = useNotifications();
  const unread = unreadNotificationCount(threads);
  return (
    <ListRow
      variant="bare"
      type="button"
      className={MOBILE_SEARCH_BTN}
      onClick={onOpen}
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
    >
      <BellGlyph unread={unread > 0} />
    </ListRow>
  );
}
