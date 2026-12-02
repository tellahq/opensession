import type { NotificationThread } from "./api/notifications";

/** Whose picture leads an inbox row, if anyone's. */
export interface InboxLeadPerson {
  name: string;
  /** A GitHub login, when that is what `name` is. */
  login?: string;
}

const OPENED_BY = /^Opened by (\S+)$/;

/**
 * The person a notification is from: its actor; for a review request
 * recorded before rows carried one, the author named in "Opened by <login>";
 * for your own reminder, you. Null when there is nobody to picture.
 */
export function inboxLeadPerson(
  thread: NotificationThread,
  me: string,
): InboxLeadPerson | null {
  const pr = thread.subject.type === "pr";
  const actor = thread.actor?.trim();
  if (actor) return pr ? { name: actor, login: actor } : { name: actor };
  const author = pr ? OPENED_BY.exec(thread.body.trim())?.[1] : undefined;
  if (author) return { name: author, login: author };
  if (thread.kind === "reminder" && me.trim()) return { name: me.trim() };
  return null;
}
