// Mark conversations read up to their latest message, as Slack's "Mark as
// read" on a row and "Mark all as read" on a section do.
import { markRead, type Conversation } from "./api/slack-channels";
import { setReadMark } from "./channel-read-marks";
import { markConversationSeen } from "./slack-conversations";

/** How many of `conversations` Slack marked read. */
export async function markConversationsRead(
  conversations: readonly Conversation[],
): Promise<number> {
  const unread = conversations.flatMap((c) =>
    (c.unread || c.unreadCount) && c.latestTs
      ? [{ id: c.id, ts: c.latestTs }]
      : [],
  );
  const results = await Promise.all(
    unread.map(({ id, ts }) =>
      markRead(id, ts)
        .then(() => {
          setReadMark(id, ts);
          markConversationSeen(id);
          return true;
        })
        .catch(() => false),
    ),
  );
  return results.filter(Boolean).length;
}
