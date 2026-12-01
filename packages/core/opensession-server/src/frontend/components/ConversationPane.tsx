import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import type { PlainThread, UnifiedSession } from "../lib/types";
import { fetchPlainThreadById, startPlainTriageApi } from "../lib/api";
import { useIsPhone } from "../hooks/useIsPhone";
import { InlineAlert, LoadingState } from "../ui/state";
import { Tooltip } from "../ui/tooltip";
import { mineStatus } from "../lib/sidebar-lanes";
import { MINE_STATUS_META } from "../lib/sidebar-types";
import { SUPPORT_COLUMN_BAR } from "../lib/support-classes";
import {
  PlainEntryRow,
  PlainReplyBox,
  PlainThreadActions,
  PlainWaitingBanner,
} from "./PlainThreadPanel";
import { IconSparkle } from "./icons";
import { errorMessage } from "../lib/error-message";
import { sx } from "../ui/sx";
import {
  color,
  geometry,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  /** The session's state, as the dot on its button. */
  sessionDot: {
    width: geometry.dotInline,
    height: geometry.dotInline,
    flexShrink: 0,
    borderRadius: radius.pill,
  },
  pane: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  /** The bar's subject line: the title, then who it is from. */
  barTitle: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "baseline",
    gap: space.s12,
  },
  barSubject: {
    margin: 0,
    minWidth: 0,
    flexShrink: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.dialogTitle,
    fontWeight: weight.bold,
    color: color.fg,
  },
  /** Gives way before the subject does. */
  barFrom: {
    minWidth: 0,
    flexShrink: 2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  noShrink: { flexShrink: 0 },
  scroller: { minHeight: 0, flex: 1, overflowY: "auto" },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: space.s20,
    paddingBottom: space.s20,
  },
  columnUnderBar: { paddingTop: space.s16 },
  columnAlone: { paddingTop: space.s24 },
  heading: {
    marginBottom: space.s12,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  subject: {
    margin: 0,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  from: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  email: { color: color.faint },
  waiting: { marginLeft: { default: null, [media.desktop]: space.s8 } },
  commands: { marginTop: space.s12, flexWrap: "wrap" },
  error: { marginTop: space.s12 },
  entries: {
    marginTop: space.s24,
    display: "flex",
    flexDirection: "column",
    gap: space.s24,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.divider,
    paddingTop: space.s24,
  },
  empty: { textAlign: "center", fontSize: text.label, color: color.faint },
  /** The customer reply stays available while the ticket scrolls. */
  reply: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    flexShrink: 0,
    paddingInline: space.s20,
    paddingBottom: space.s20,
  },
});

interface Props {
  /** The Plain thread id — the pane's key. */
  threadId: string;
  /** Navigate into a session (the triage button resolves to one over HTTP). */
  onOpenSession: (id: string) => void;
  /** Hide the "Triage this ticket" affordance (e.g. the pane is already
   *  rendered inside the session that would answer it). */
  hideTriage?: boolean;
  /** A session already working this ticket. Shown at the top of the thread in
   *  place of the triage offer: on the Support page the ticket is all you can
   *  see, so without this there is nothing to say the agent has been here, and
   *  no way through to what it did. */
  session?: UnifiedSession | null;
  className?: string;
  /** Put the ticket's identity — subject, status, customer — in a top bar of
   *  the pane's own instead of at the top of the thread. For the Support
   *  inbox, where the pane has that bar to itself. */
  headerInBar?: boolean;
  /** Changes when something outside the pane edited this ticket (the Support
   *  queue's right-click menu), to load it again now rather than at the next
   *  poll. */
  refreshKey?: number;
  /** Called after the pane's own controls change the ticket, so a list
   *  beside it can catch up. */
  onTicketChanged?: () => void;
}

/**
 * The support-ticket Conversation surface: the full thread straight from Plain
 * (no LLM involved) with ticket admin (status/priority/assign/labels/spam), a
 * customer-reply / internal-note box, and the one-click triage affordance.
 * Rendered as a workspace view tab (the Conversation tab of ticket-backed
 * workspaces) and by the legacy session-less /support preview. Polls at 20s —
 * there's no live push for Plain.
 */
export function ConversationPane({
  threadId,
  onOpenSession,
  hideTriage,
  session,
  className,
  headerInBar,
  refreshKey,
  onTicketChanged,
}: Props) {
  const [thread, setThread] = useState<PlainThread | null>(null);
  const isPhone = useIsPhone();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [triaging, setTriaging] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Load on mount / thread change, then poll — the customer can reply while
  // the ticket is being read and there's no live push for Plain.
  const load = useCallback(() => {
    return fetchPlainThreadById(threadId)
      .then((t) => {
        if (!aliveRef.current) return;
        setThread(t);
        setError(null);
      })
      .catch((e) => {
        if (aliveRef.current) setError(e?.message || "Failed to load");
      })
      .finally(() => {
        if (aliveRef.current) setLoading(false);
      });
  }, [threadId]);
  useEffect(() => {
    setLoading(true);
    setThread(null);
    setError(null);
    load();
    const poll = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      load();
    }, 20000);
    return () => clearInterval(poll);
  }, [load]);
  useEffect(() => {
    if (refreshKey) void load();
  }, [refreshKey, load]);
  const handleChanged = () => {
    void load();
    onTicketChanged?.();
  };
  // The triage automation reuses a live session for this thread when one
  // exists, else boots a fresh run — that takes tens of seconds, so keep the
  // button in a visible in-progress state the whole way.
  async function handleTriage() {
    if (triaging) return;
    setTriaging(true);
    setTriageError(null);
    await (async () => {
      const sessionId = await startPlainTriageApi(threadId);
      if (aliveRef.current) onOpenSession(sessionId);
    })()
      .catch(async (error) => {
        if (aliveRef.current)
          setTriageError(
            errorMessage(error, "Failed to start the triage run."),
          );
      })
      .finally(async () => {
        if (aliveRef.current) setTriaging(false);
      });
  }

  const customerName = thread?.customer?.name || "";
  const customerEmail = thread?.customer?.email || "";
  const customerLabel = customerName || customerEmail || "Unknown customer";
  // Not on a phone: there the bar is where the app's own back control floats,
  // so the ticket keeps its subject at the top of the thread.
  const headerInTopBar = !!headerInBar && !isPhone;

  // A ticket with a session on it is being worked; offering to start that
  // work again would be the wrong thing to put in front of the reader, so the
  // two share one slot.
  const sessionState = session
    ? MINE_STATUS_META.find((m) => m.key === mineStatus(session))
    : null;
  // What the button says. Never the session's own title: a support session
  // is named after the ticket, so the title would repeat the subject beside
  // it. It names its destination, except in the two states that are a reason
  // to go there now: a run still working, or one stopped on a question. The
  // rest of the lane vocabulary is about pull requests, which says nothing
  // on a ticket; that state stays in the dot, where the sidebar keeps it too.
  const sessionLabel =
    sessionState?.key === "needsinput" || sessionState?.key === "inprogress"
      ? sessionState.label
      : "Open session";
  const agentButton = session ? (
    <Tooltip
      label={`Open the session on this ticket${
        session.title ? ` · ${session.title}` : ""
      }`}
    >
      <Button
        variant="default"
        icon={
          <span
            {...stylex.props(styles.sessionDot)}
            style={{
              backgroundColor: sessionState?.dotColor || "var(--text-faint)",
            }}
            aria-hidden
          />
        }
        onClick={() => onOpenSession(session.id)}
      >
        {sessionLabel}
      </Button>
    </Tooltip>
  ) : hideTriage ? null : triaging ? (
    <Button variant="default" icon={<Spinner />} disabled>
      Starting triage…
    </Button>
  ) : (
    <Tooltip label="Investigates, posts an internal note, and can open a PR for review.">
      <Button
        variant="default"
        icon={<IconSparkle size={20} />}
        onClick={handleTriage}
      >
        Triage
      </Button>
    </Tooltip>
  );

  return (
    <div {...sx(styles.pane, className)}>
      {headerInTopBar && (
        <div className={SUPPORT_COLUMN_BAR}>
          {/* Empty until the thread lands. The bar keeps its height, so
              nothing below it moves when the words arrive. Like a channel's
              header: the subject, then who it is from in the dim ink, then
              what you do to it. */}
          {thread && (
            <>
              <div {...stylex.props(styles.barTitle)}>
                <h2
                  {...stylex.props(styles.barSubject)}
                  title={thread.title || undefined}
                >
                  {thread.title || "No subject"}
                </h2>
                <span
                  {...stylex.props(styles.barFrom)}
                  title={customerEmail || undefined}
                >
                  {customerLabel}
                </span>
              </div>
              <PlainThreadActions
                threadId={threadId}
                thread={thread}
                onChanged={handleChanged}
                layout="commands"
                className={stylex.props(styles.noShrink).className}
              >
                {agentButton}
              </PlainThreadActions>
            </>
          )}
        </div>
      )}
      <div {...stylex.props(styles.scroller)}>
        <div
          {...stylex.props(
            styles.column,
            headerInTopBar ? styles.columnUnderBar : styles.columnAlone,
          )}
        >
          {loading && !thread ? (
            <LoadingState>Loading ticket…</LoadingState>
          ) : error && !thread ? (
            <InlineAlert>Couldn't load this Plain thread: {error}</InlineAlert>
          ) : (
            <>
              {!headerInTopBar && thread && (
                <div {...stylex.props(styles.heading)}>
                  <h2 {...stylex.props(styles.subject)}>
                    {thread.title || "No subject"}
                  </h2>
                  <span
                    {...stylex.props(styles.from)}
                    title={customerEmail || undefined}
                  >
                    {customerLabel}
                    {customerName && customerEmail && (
                      <span {...stylex.props(styles.email)}>
                        {" "}
                        · {customerEmail}
                      </span>
                    )}
                  </span>
                </div>
              )}

              {/* The ticket's fields, each a menu to change it, and whether
                  anyone is still owed an answer: Plain leads with that, so
                  this row does too. */}
              {thread && (
                <PlainThreadActions
                  threadId={threadId}
                  thread={thread}
                  onChanged={handleChanged}
                  layout="properties"
                >
                  <PlainWaitingBanner
                    thread={thread}
                    className={stylex.props(styles.waiting).className}
                  />
                </PlainThreadActions>
              )}
              {thread && !headerInTopBar && (
                <PlainThreadActions
                  threadId={threadId}
                  thread={thread}
                  onChanged={handleChanged}
                  layout="commands"
                  className={stylex.props(styles.commands).className}
                >
                  {agentButton}
                </PlainThreadActions>
              )}
              {triageError && (
                <InlineAlert
                  appearance="plain"
                  className={stylex.props(styles.error).className}
                >
                  {triageError}
                </InlineAlert>
              )}

              <div {...stylex.props(styles.entries)}>
                {thread && thread.entries.length === 0 ? (
                  <div {...stylex.props(styles.empty)}>
                    No messages in this thread yet.
                  </div>
                ) : (
                  thread?.entries.map((e) => (
                    <PlainEntryRow
                      key={e.id}
                      entry={e}
                      threadId={threadId}
                      threadTitle={thread?.title}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Keep the customer reply available while the ticket scrolls. */}
      {thread && (
        <div {...stylex.props(styles.reply)}>
          <PlainReplyBox
            key={threadId}
            threadId={threadId}
            customerName={
              thread.customer?.name || thread.customer?.email || null
            }
            onSent={load}
          />
        </div>
      )}
    </div>
  );
}
