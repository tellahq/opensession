import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import type { PlainThread, UnifiedSession } from "../lib/types";
import { fetchPlainThreadById, startPlainTriageApi } from "../lib/api";
import { useIsPhone } from "../hooks/useIsPhone";
import { InlineAlert, TranscriptSkeleton } from "../ui/state";
import { Tooltip } from "../ui/tooltip";
import { mineStatus } from "../lib/sidebar-lanes";
import { MINE_STATUS_META } from "../lib/sidebar-types";
import { createPortal } from "react-dom";
import { setSupportTicketTitle } from "../lib/support-ticket-title";
import { FloatingPillButton } from "../ui/floating-pill-button";
import { Menu, MENU_ICON, MenuLabel } from "../ui/menu";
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
import { notice } from "../lib/viewer.stylex";
import { supportPhone } from "../lib/support.stylex";

const styles = stylex.create({
  /** The session's state, as the dot on its button. */
  sessionDot: {
    width: geometry.dotInline,
    height: geometry.dotInline,
    flexShrink: 0,
    borderRadius: radius.pill,
  },
  /** The dot in a menu row's 20px glyph slot. */
  dotSlot: {
    display: "flex",
    width: space.s20,
    height: space.s20,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: { color: color.dim },
  pane: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  /** The window's top edge to drag by, with the ticket's commands floating
   *  at its end. It draws nothing, so the thread scrolls up under the pills,
   *  which carry their own lid. */
  floatingBar: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    top: 0,
    zIndex: 5,
    display: "flex",
    height: geometry.desktopHeaderHeight,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingInline: space.s16,
  },
  live: { pointerEvents: "auto" },
  scroller: { minHeight: 0, flex: 1, overflowY: "auto" },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: space.s20,
    paddingBottom: space.s20,
    paddingTop: space.s24,
  },
  /** Under the floating pills: the window row plus 8px. */
  columnFloating: { paddingTop: notice.belowDesktopHeader },
  columnInPhoneBar: { paddingTop: supportPhone.belowBar },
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
  byline: {
    display: "flex",
    minWidth: 0,
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s4,
  },
  from: {
    minWidth: 0,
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
    display: "flex",
    flexDirection: "column",
    gap: space.s24,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.divider,
    marginTop: space.s24,
    paddingTop: space.s24,
  },
  /** A phone drops the rule: the glass bar and spacing set the thread off. */
  entriesInPhoneBar: {
    marginTop: space.s16,
    paddingTop: 0,
    borderTopWidth: 0,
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
  /** The phone composer is the session's: a capsule held in from the edges
   *  by its own margin, clear of the home indicator. */
  replyInPhoneBar: {
    paddingInline: 0,
    paddingBottom: supportPhone.replyPadBottom,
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
  /** The pane is the whole page (the Support inbox) rather than a tab: its
   *  commands float over the top of the thread on a desktop, and on a phone
   *  the subject and one menu go in the app's top bar. */
  headerInBar?: boolean;
  /** The phone top bar's action slot, for the ticket's menu. */
  phoneActionsEl?: HTMLElement | null;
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
  phoneActionsEl,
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
  // The pane is the whole page: on a desktop its commands float over the
  // thread; on a phone the app's bar names it and holds its one menu.
  const floating = !!headerInBar && !isPhone;
  const inPhoneBar = !!headerInBar && isPhone;

  // The phone bar names the open ticket, and lets go of it on the way out.
  const subject = thread ? thread.title || "No subject" : "";
  useEffect(() => {
    if (!inPhoneBar) return;
    setSupportTicketTitle(subject);
    return () => setSupportTicketTitle("");
  }, [inPhoneBar, subject]);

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
  const sessionDot = session && (
    <span
      {...stylex.props(styles.sessionDot)}
      style={{
        backgroundColor: sessionState?.dotColor || "var(--text-faint)",
      }}
      aria-hidden
    />
  );
  const sessionTip = session
    ? `Open the session on this ticket${session.title ? ` · ${session.title}` : ""}`
    : "";
  const triageTip =
    "Investigates, posts an internal note, and can open a PR for review.";

  // As a pill floating over the thread, as a button in a row, or as the
  // first item of the phone's menu.
  const agentPill = session ? (
    <Tooltip label={sessionTip}>
      <FloatingPillButton onClick={() => onOpenSession(session.id)}>
        {sessionDot}
        {sessionLabel}
      </FloatingPillButton>
    </Tooltip>
  ) : hideTriage ? null : triaging ? (
    <FloatingPillButton disabled>
      <Spinner />
      Starting triage…
    </FloatingPillButton>
  ) : (
    <Tooltip label={triageTip}>
      <FloatingPillButton onClick={handleTriage}>
        <IconSparkle size={20} {...stylex.props(styles.glyph)} aria-hidden />
        Triage
      </FloatingPillButton>
    </Tooltip>
  );
  const agentButton = session ? (
    <Tooltip label={sessionTip}>
      <Button
        variant="default"
        icon={sessionDot}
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
    <Tooltip label={triageTip}>
      <Button
        variant="default"
        icon={<IconSparkle size={20} />}
        onClick={handleTriage}
      >
        Triage
      </Button>
    </Tooltip>
  );
  const agentItem = session ? (
    <Menu.Item onClick={() => onOpenSession(session.id)}>
      <span {...stylex.props(styles.dotSlot)}>{sessionDot}</span>
      <MenuLabel>{sessionLabel}</MenuLabel>
    </Menu.Item>
  ) : hideTriage ? null : (
    <Menu.Item disabled={triaging} onClick={handleTriage}>
      <IconSparkle size={20} className={MENU_ICON} />
      <MenuLabel>{triaging ? "Starting triage…" : "Triage"}</MenuLabel>
    </Menu.Item>
  );

  return (
    <div {...sx(styles.pane, className)}>
      {floating && (
        // `wco-chrome`: the window drags by this row on the desktop shell.
        <div {...sx(styles.floatingBar, "wco-chrome")}>
          {thread && (
            <PlainThreadActions
              threadId={threadId}
              thread={thread}
              onChanged={handleChanged}
              layout="floating"
              className={stylex.props(styles.live).className}
            >
              {agentPill}
            </PlainThreadActions>
          )}
        </div>
      )}
      {inPhoneBar && phoneActionsEl && thread
        ? createPortal(
            <PlainThreadActions
              threadId={threadId}
              thread={thread}
              onChanged={handleChanged}
              layout="menu"
            >
              {agentItem && (
                <>
                  {agentItem}
                  <Menu.Separator />
                </>
              )}
            </PlainThreadActions>,
            phoneActionsEl,
          )
        : null}
      <div {...stylex.props(styles.scroller)}>
        <div
          {...stylex.props(
            styles.column,
            floating && styles.columnFloating,
            !floating && inPhoneBar && styles.columnInPhoneBar,
          )}
        >
          {loading && !thread ? (
            <TranscriptSkeleton label="Loading ticket" />
          ) : error && !thread ? (
            <InlineAlert>Couldn't load this Plain thread: {error}</InlineAlert>
          ) : (
            <>
              {thread && (
                <div {...stylex.props(styles.heading)}>
                  {!inPhoneBar && (
                    <h2 {...stylex.props(styles.subject)}>{subject}</h2>
                  )}
                  <div {...stylex.props(styles.byline)}>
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
                    {inPhoneBar && <PlainWaitingBanner thread={thread} />}
                  </div>
                </div>
              )}

              {/* The ticket's fields, each a menu to change it, and whether
                  anyone is still owed an answer: Plain leads with that, so
                  this row does too. On a phone they are in the bar's menu. */}
              {thread && !inPhoneBar && (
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
              {thread && !headerInBar && (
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

              <div
                {...stylex.props(
                  styles.entries,
                  inPhoneBar && styles.entriesInPhoneBar,
                )}
              >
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
        <div
          {...stylex.props(styles.reply, inPhoneBar && styles.replyInPhoneBar)}
        >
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
