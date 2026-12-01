import * as stylex from "@stylexjs/stylex";
import { space } from "../ui/tokens.stylex";
import { useIsPhone } from "../hooks/useIsPhone";
import { REPORTS_COLUMN } from "../lib/reports-classes";
import { latestSupportSessionsByThread } from "../lib/sidebar-derived";
import { SUPPORT_COLUMN_BAR } from "../lib/support-classes";
import { reloadSupportQueue, useSupportQueue } from "../lib/support-queue";
import type { UnifiedSession } from "../lib/types";
import { EmptyState } from "../ui/state";
import { ConversationPane } from "./ConversationPane";
import { IconLifebuoy } from "./icons";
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
  /** The phone top bar's action slot, where the open ticket puts its menu. */
  phoneActionsEl?: HTMLElement | null;
}

export function SupportInbox({
  threadId,
  sessions,
  onSelectThread,
  onOpenSession,
  phoneActionsEl,
}: Props) {
  const isPhone = useIsPhone();
  // Subscribing keeps the queue polled while the page is open, and gives the
  // open ticket the list's edit count.
  const { edits } = useSupportQueue();

  // Desktop lists the tickets in the sidebar. On phones list and ticket are
  // separate pages, with a back button between.
  const showList = isPhone && !threadId;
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
          {/* The bar over an empty page, so the window still has a top
              edge to drag by and the queue column beside it starts on the
              same line. An open ticket floats its actions over its own
              top instead, and a phone has the app's bar. */}
          {!threadId && !isPhone && <div className={SUPPORT_COLUMN_BAR} />}
          {threadId ? (
            <ConversationPane
              key={threadId}
              threadId={threadId}
              onOpenSession={onOpenSession}
              session={
                latestSupportSessionsByThread(sessions).get(threadId) || null
              }
              headerInBar
              phoneActionsEl={phoneActionsEl}
              refreshKey={edits}
              onTicketChanged={() => void reloadSupportQueue()}
            />
          ) : (
            <div {...stylex.props(styles.empty)}>
              <EmptyState
                placement="page"
                art="conversation"
                icon={<IconLifebuoy size={22} />}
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
