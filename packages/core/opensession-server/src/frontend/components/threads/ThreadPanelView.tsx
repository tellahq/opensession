import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchTranscript } from "../../lib/api/sessions";
import { errorMessage } from "../../lib/error-message";
import { MessageCommentsSession } from "../../lib/message-comments";
import { useSessionRecord } from "../../lib/session-records";
import { threadState } from "../../lib/session-threads";
import {
  fetchModels,
  fetchProviderAccounts,
  type ModelOption,
  type ProviderAccountOption,
} from "../../lib/api";
import type { TranscriptEntry, WSClientMessage } from "../../lib/types";
import { Button } from "../../ui/button";
import { EmptyState, InlineAlert, TranscriptSkeleton } from "../../ui/state";
import { Tooltip } from "../../ui/tooltip";
import { IconChevronLeft, IconExpand } from "../icons";
import {
  type ReplyComposerCatalog,
  SessionReplyComposer,
} from "../SessionReplyComposer";
import { TranscriptBlocks } from "../TranscriptBlocks";
import { WorkspaceSummaryBody } from "../WorkspaceSummary";
import { THREAD_DOT, threadStyles } from "./thread-classes";
import { Dot } from "../../ui/status";
import { color, space, stroke, text, weight } from "../../ui/tokens.stylex";

const styles = stylex.create({
  view: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  bar: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  barButton: { flexShrink: 0 },
  heading: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  scroller: { minHeight: 0, flex: 1, overflowY: "auto" },
  summary: {
    display: "flex",
    flexDirection: "column",
    paddingBlock: space.s8,
  },
  conversation: {
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s12,
  },
  entries: { minWidth: 0 },
  reply: {
    flexShrink: 0,
    paddingInline: space.s12,
    paddingTop: space.s4,
    paddingBottom: space.s12,
  },
});

/** How many of the thread's latest entries the view reads. */
const TAIL = 400;
/** How often a working thread's view re-reads its transcript. */
const POLL_MS = 2_000;

/**
 * A thread opened inside the coordinator's Threads tab: its summary first
 * (the PR with its preview link and merge, the changes, the rest), then its
 * conversation, and a box to keep talking to it. Back returns to the list;
 * the expand button gives it a tab of its own when it needs the room.
 */
export function ThreadPanelView({
  threadId,
  send,
  onBack,
  onOpenTab,
  onOpenThread,
}: {
  threadId: string;
  /** The conversation's socket; messages name the thread they are for. */
  send?: (msg: WSClientMessage) => void;
  onBack: () => void;
  /** Open the thread in a tab of its own, with its full Review. */
  onOpenTab: () => void;
  /** Open another thread here (one this thread started). */
  onOpenThread: (id: string) => void;
}) {
  const thread = useSessionRecord(threadId);
  const catalog = useReplyCatalog(send);
  const state = thread ? threadState(thread) : null;
  const working = state === "working";
  const { entries, error, loading } = useThreadTranscript(threadId, working);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scroller, setScrollerElement] = useState<HTMLDivElement | null>(null);
  const setScroller = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node;
    setScrollerElement(node);
  }, []);
  // Opens on the summary. Once the reader scrolls to the end, new messages
  // keep them there.
  const follow = useRef(false);
  const shouldMaintainEnd = useCallback(() => follow.current, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [entries]);

  return (
    <div {...stylex.props(styles.view)}>
      <div {...stylex.props(styles.bar)}>
        <Tooltip label="Back to threads">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Back to threads"
            icon={<IconChevronLeft size={20} />}
            xstyle={styles.barButton}
            onClick={onBack}
          />
        </Tooltip>
        <span {...stylex.props(styles.heading)}>
          {state && (
            <Dot
              tone={THREAD_DOT[state]}
              className={
                stylex.props(working && threadStyles.dotWorking).className
              }
            />
          )}
          <span {...stylex.props(styles.title)} title={thread?.title}>
            {thread?.title || "Thread"}
          </span>
        </span>
        <Tooltip label="Open in a tab">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Open in a tab"
            icon={<IconExpand size={20} />}
            xstyle={styles.barButton}
            onClick={onOpenTab}
          />
        </Tooltip>
      </div>
      <div
        ref={setScroller}
        {...stylex.props(styles.scroller)}
        onScroll={(event) => {
          const el = event.currentTarget;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {thread && (
          <section
            aria-label="Thread summary"
            {...stylex.props(styles.summary)}
          >
            <WorkspaceSummaryBody
              session={thread}
              onOpenPanelTab={onOpenTab}
              onOpenPr={onOpenTab}
              onOpenChecks={onOpenTab}
              onOpenSession={onOpenThread}
              running={!!thread.isRunning}
              send={send}
              close={() => {}}
              hideCollaborators
              hideUncommitted
            />
          </section>
        )}
        <div {...stylex.props(styles.conversation)}>
          {loading ? (
            <TranscriptSkeleton label="Loading thread" />
          ) : error ? (
            <InlineAlert>{error}</InlineAlert>
          ) : entries.length > 0 ? (
            <div {...stylex.props(styles.entries)}>
              {/* Comments land on this thread. */}
              <MessageCommentsSession value={threadId}>
                <TranscriptBlocks
                  entries={entries}
                  sessionId={threadId}
                  scrollElement={scroller}
                  shouldMaintainEnd={shouldMaintainEnd}
                  live={working}
                />
              </MessageCommentsSession>
            </div>
          ) : (
            <EmptyState>Nothing in this thread yet.</EmptyState>
          )}
        </div>
      </div>
      {thread && (
        <div {...stylex.props(styles.reply)}>
          <SessionReplyComposer
            target={thread}
            catalog={catalog}
            placeholder="Message this thread"
          />
        </div>
      )}
    </div>
  );
}

/** What the reply box offers: models and subscriptions, read once per view.
 *  Empty until they load; the composer manages without them. */
function useReplyCatalog(
  send: ((msg: WSClientMessage) => void) | undefined,
): ReplyComposerCatalog {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [accounts, setAccounts] = useState<ProviderAccountOption[]>([]);
  useEffect(() => {
    let live = true;
    fetchModels()
      .then((m) => {
        if (!live) return;
        setModels(m.models);
        setDefaultModel(m.default);
      })
      .catch(() => {});
    fetchProviderAccounts()
      .then((next) => {
        if (live) setAccounts(next);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return {
    connected: !!send,
    models,
    defaultModel,
    accounts,
    send: send ?? (() => {}),
  };
}

/** The thread's latest entries, re-read while it works. */
function useThreadTranscript(threadId: string, working: boolean) {
  const [state, setState] = useState<{
    id: string;
    entries: TranscriptEntry[];
    error: string | null;
  }>();
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const read = () => {
      void fetchTranscript(threadId, TAIL)
        .then((entries) => {
          if (live) setState({ id: threadId, entries, error: null });
        })
        .catch((error) => {
          if (live)
            setState((prev) => ({
              id: threadId,
              entries: prev?.id === threadId ? prev.entries : [],
              error: errorMessage(error, "Couldn't load the thread"),
            }));
        })
        .finally(() => {
          if (live && working) timer = window.setTimeout(read, POLL_MS);
        });
    };
    read();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [threadId, working]);
  const current = state?.id === threadId ? state : null;
  return {
    entries: current?.entries ?? [],
    error: current?.error ?? null,
    loading: !current,
  };
}
