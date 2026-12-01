import * as stylex from "@stylexjs/stylex";
import { space } from "../ui/tokens.stylex";
import { useIsPhone } from "../hooks/useIsPhone";
import { useNewLayoutPref } from "../lib/new-layout-pref";
import { REPORTS_COLUMN } from "../lib/reports-classes";
import { latestSupportSessionsByThread } from "../lib/sidebar-derived";
import { SUPPORT_COLUMN_BAR } from "../lib/support-classes";
import { reloadSupportQueue, useSupportQueue } from "../lib/support-queue";
import type { UnifiedSession } from "../lib/types";
import { EmptyState } from "../ui/state";
import { ConversationPane } from "./ConversationPane";
import { IconMail } from "./icons";
import { SupportQueueList } from "./SupportQueueList";

/**
 * The Plain queue as a place of its own: the tickets in a list, the one you
 * picked open next to them, and no chat anywhere.
 *
 * It is the second way into the same queue, beside the Plain band at the
 * bottom of the sidebar rather than replacing it. The band opens a ticket's
 * workspace, so the answer arrives with a session, a tab strip and a
 * transcript around it; this opens the ticket itself, and a session is
 * something you go to from it: the pane's own "Triage this ticket", or, once
 * a run exists, the pill that replaces it.
 *
 * In the new layout the list is the Support place's sidebar (Sidebar renders
 * SupportQueueList there), so this page is only the open ticket. Elsewhere,
 * and on a phone where the new layout's sidebar does not run, the list is a
 * column of this page. The ticket is ConversationPane, the same surface the
 * workspace Conversation tab renders.
 */

/** The column. Paper like the pane it sits in, separated by the chrome seam:
 *  the Reports page's list column, whose doc argues that shape at length. On a
 *  phone the two panes are separate pages, so it is the whole width there. */
const COLUMN = REPORTS_COLUMN;

interface Props {
  /** The open ticket, or null for the list on its own. */
  threadId: string | null;
  /** Live sessions, for the rail dot and the ticket's session pill. */
  sessions: UnifiedSession[];
  /** Open a ticket (drives the route, so the pane is deep-linkable). */
  onSelectThread: (threadId: string) => void;
  /** Navigate into a session: what the pane's triage button resolves to. */
  onOpenSession: (id: string) => void;
}

export function SupportInbox({
  threadId,
  sessions,
  onSelectThread,
  onOpenSession,
}: Props) {
  const isPhone = useIsPhone();
  const listInSidebar = useNewLayoutPref() && !isPhone;
  // Subscribing keeps the queue polled while the page is open, and gives the
  // open ticket the list's edit count.
  const { edits } = useSupportQueue();

  // Phone: list and ticket are separate pages, with a back button between.
  const showList = !listInSidebar && (!isPhone || !threadId);
  const showTicket = !isPhone || !!threadId;

  return (
    <div {...stylex.props(styles.page)}>
      {showList && (
        <aside className={COLUMN}>
          <SupportQueueList
            variant="column"
            threadId={threadId}
            sessions={sessions}
            onSelectThread={onSelectThread}
          />
        </aside>
      )}

      {showTicket && (
        <section {...stylex.props(styles.ticket)}>
          {/* An open ticket brings its own bar, with its subject and
              customer in it. This is the one for when nothing is open, and
              for phones, where the app's floating back control sits here
              and the ticket keeps its header inline: a second back button
              would be the same gesture twice. Either way the two columns
              start on one line. */}
          {(!threadId || isPhone) && <div className={SUPPORT_COLUMN_BAR} />}
          {threadId ? (
            <ConversationPane
              key={threadId}
              threadId={threadId}
              onOpenSession={onOpenSession}
              session={
                latestSupportSessionsByThread(sessions).get(threadId) || null
              }
              headerInBar
              refreshKey={edits}
              onTicketChanged={() => void reloadSupportQueue()}
            />
          ) : (
            <div {...stylex.props(styles.empty)}>
              <EmptyState
                placement="page"
                icon={<IconMail size={22} />}
                title="No ticket selected"
              >
                Pick a ticket to read the conversation, reply, and set its
                status without leaving this page.
              </EmptyState>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

const styles = stylex.create({
  page: { display: "flex", minHeight: 0, flex: "1 1 0%" },
  ticket: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  empty: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    alignItems: "center",
    overflowY: "auto",
    paddingInline: space.s32,
    paddingBottom: space.s32,
  },
});
