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
import { cn } from "../ui/cn";
import { IconSparkle } from "./icons";
import { errorMessage } from "../lib/error-message";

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
            className="size-dot-inline shrink-0 rounded-full"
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
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {headerInTopBar && (
        <div className={SUPPORT_COLUMN_BAR}>
          {/* Empty until the thread lands. The bar keeps its height, so
              nothing below it moves when the words arrive. Like a channel's
              header: the subject, then who it is from in the dim ink, then
              what you do to it. */}
          {thread && (
            <>
              <div className="flex min-w-0 flex-1 items-baseline gap-3">
                <h2
                  className="m-0 min-w-0 shrink truncate text-dialog-title font-bold text-fg"
                  title={thread.title || undefined}
                >
                  {thread.title || "No subject"}
                </h2>
                <span
                  className="min-w-0 shrink-[2] truncate text-label text-dim"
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
                className="shrink-0"
              >
                {agentButton}
              </PlainThreadActions>
            </>
          )}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            "mx-auto w-full max-w-page-narrow px-5 pb-5",
            headerInTopBar ? "pt-4" : "pt-6",
          )}
        >
          {loading && !thread ? (
            <LoadingState>Loading ticket…</LoadingState>
          ) : error && !thread ? (
            <InlineAlert>Couldn't load this Plain thread: {error}</InlineAlert>
          ) : (
            <>
              {!headerInTopBar && thread && (
                <div className="mb-3 flex flex-col gap-1">
                  <h2 className="m-0 text-section-title font-title text-fg">
                    {thread.title || "No subject"}
                  </h2>
                  <span
                    className="truncate text-label text-dim"
                    title={customerEmail || undefined}
                  >
                    {customerLabel}
                    {customerName && customerEmail && (
                      <span className="text-faint"> · {customerEmail}</span>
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
                    className="desktop:ml-2"
                  />
                </PlainThreadActions>
              )}
              {thread && !headerInTopBar && (
                <PlainThreadActions
                  threadId={threadId}
                  thread={thread}
                  onChanged={handleChanged}
                  layout="commands"
                  className="mt-3 flex-wrap"
                >
                  {agentButton}
                </PlainThreadActions>
              )}
              {triageError && (
                <InlineAlert appearance="plain" className="mt-3">
                  {triageError}
                </InlineAlert>
              )}

              <div className="mt-6 flex flex-col gap-6 border-t border-divider pt-6">
                {thread && thread.entries.length === 0 ? (
                  <div className="text-center text-label text-faint">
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
        <div className="mx-auto w-full max-w-page-narrow shrink-0 px-5 pb-5">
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
