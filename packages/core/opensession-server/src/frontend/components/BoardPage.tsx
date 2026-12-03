import * as stylex from "@stylexjs/stylex";
import { toolFamily } from "@tellahq/opensession-protocol/tool-presentation";
import { useEffect, useEffectEvent, useState } from "react";
import { useElementWidth } from "../hooks/useElementWidth";
import {
  agentTile,
  boardItems,
  byUrgency,
  columnCount,
  dealColumns,
  stepLabel,
  type TileBucket,
} from "../lib/agent-tiles";
import {
  fetchModels,
  fetchProviderAccounts,
  fetchSessionThread,
  type ModelOption,
  type ProviderAccountOption,
  type SessionThread,
} from "../lib/api";
import { channelState } from "../lib/channel-page";
import {
  dropNeedsYou,
  fetchDeskState,
  type DeskBoardItem,
  type DeskBoardState,
} from "../lib/desk";
import { errorMessage } from "../lib/error-message";
import { boardScale } from "../lib/pages.stylex";
import { markRead } from "../lib/reads";
import type {
  TranscriptEntry,
  UnifiedSession,
  WSClientMessage,
} from "../lib/types";
import { Button } from "../ui/button";
import { Page } from "../ui/page";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { media, space } from "../ui/tokens.stylex";
import { AgentTileCard } from "./board/AgentTileCard";
import { IconViewGrid } from "./icons";
import { toolSummary } from "./ToolCallBlock";

/** Rows per bucket the board asks for. */
const LIMIT = 12;
/** How often the board re-reads which sessions are where. */
const STATE_POLL_MS = 10_000;
/** How often a working tile re-reads its plan and steps. */
const WORKING_POLL_MS = 6_000;
/** Conversations loaded at the same time. */
const CONCURRENCY = 3;

const GRID_GLYPH = <IconViewGrid size={40} />;

const summarize = (entry: TranscriptEntry) =>
  entry.toolName
    ? stepLabel(
        toolFamily(entry.toolName),
        toolSummary(entry.toolName, entry.toolInput, ""),
      )
    : "";

/**
 * The Board: your sessions as tiles, each shaped by where its agent is. A
 * question shows its answers, running work its plan, finished work what it
 * did and the pictures it showed. Answering or replying here acts on the
 * session itself; nothing on this page runs a model of its own.
 */
export function BoardPage({
  sessions,
  send,
  connected,
  onOpenSession,
  onNewSession,
}: {
  sessions: UnifiedSession[];
  send: (msg: WSClientMessage) => void;
  connected: boolean;
  onOpenSession: (id: string) => void;
  onNewSession: () => void;
}) {
  const [state, setState] = useState<DeskBoardState | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Taken off the board here before the next read confirms it. */
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  const [threads, setThreads] = useState<
    ReadonlyMap<string, { key: string; thread: SessionThread }>
  >(new Map());
  const [tick, setTick] = useState(0);
  const [gridRef, width] = useElementWidth<HTMLDivElement>();

  // Which sessions are where, kept fresh while the page is visible.
  useEffect(() => {
    const abort = new AbortController();
    const read = () => {
      if (document.visibilityState !== "visible") return;
      fetchDeskState(abort.signal, LIMIT).then(
        (next) => {
          setState(next);
          setError(null);
        },
        (e) => {
          if (!abort.signal.aborted)
            setError(errorMessage(e, "Couldn't load your sessions"));
        },
      );
    };
    read();
    const timer = window.setInterval(read, STATE_POLL_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);

  // Working tiles re-read their plan on a beat of their own.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((t) => t + 1);
    }, WORKING_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Model and subscription options for the reply box, loaded once.
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [accounts, setAccounts] = useState<ProviderAccountOption[]>([]);
  useEffect(() => {
    fetchModels().then(
      (m) => {
        setModels(m.models);
        setDefaultModel(m.default);
      },
      () => {},
    );
    fetchProviderAccounts().then(setAccounts, () => {});
  }, []);

  const shown = (state ? boardItems(state) : []).filter(
    ({ item }) => !settled.has(item.sessionId),
  );
  // A conversation is read again once its session has moved on, and a
  // working one on every beat.
  const keyOf = (item: DeskBoardItem, bucket: TileBucket) =>
    bucket === "running"
      ? `${item.sessionId}@${tick}`
      : `${item.sessionId}@${item.lastActivity}`;
  const stale = shown.filter(
    ({ item, bucket }) =>
      threads.get(item.sessionId)?.key !== keyOf(item, bucket),
  );
  const staleKey = stale
    .map(({ item, bucket }) => keyOf(item, bucket))
    .join(",");

  const load = useEffectEvent(() => {
    const queue = [...stale];
    let alive = true;
    const next = () => {
      const entry = queue.shift();
      if (!entry || !alive) return;
      const key = keyOf(entry.item, entry.bucket);
      void fetchSessionThread(entry.item.sessionId).then(
        (thread) => {
          if (!alive) return;
          setThreads((prev) =>
            new Map(prev).set(entry.item.sessionId, { key, thread }),
          );
          next();
        },
        () => next(),
      );
    };
    for (let i = 0; i < CONCURRENCY; i++) next();
    return () => {
      alive = false;
    };
  });
  useEffect(() => {
    if (!staleKey) return;
    return load();
  }, [staleKey]);

  const sessionOf = (id: string) => sessions.find((s) => s.id === id);

  function settle(item: DeskBoardItem) {
    markRead(
      item.sessionId,
      sessionOf(item.sessionId)?.lastActivity || item.lastActivity,
    );
    dropNeedsYou(item.sessionId);
    setSettled((prev) => new Set(prev).add(item.sessionId));
  }

  function answer(item: DeskBoardItem, option: string) {
    const question = item.question;
    if (!question?.questionId) return;
    send({
      type: "answer_question",
      sessionId: item.sessionId,
      questionId: question.questionId,
      answers: { [question.text]: option },
    });
    settle(item);
  }

  const catalog = { connected, models, defaultModel, accounts, send };
  const tiles = byUrgency(
    shown.map(({ item, bucket }) => ({
      item,
      session: sessionOf(item.sessionId),
      tile: agentTile({
        item,
        bucket,
        session: sessionOf(item.sessionId),
        thread: threads.get(item.sessionId)?.thread,
        summarize,
      }),
    })),
  );
  const columns = dealColumns(tiles, width ? columnCount(width) : 1);

  return (
    <Page
      title="Board"
      count={tiles.length || null}
      width="full"
      action={
        <Button size="sm" onClick={onNewSession}>
          New session
        </Button>
      }
    >
      <div ref={gridRef} {...stylex.props(styles.board)}>
        {state === null && !error ? (
          <LoadingState xstyle={channelState.pad48} />
        ) : error && state === null ? (
          <InlineAlert appearance="plain">{error}</InlineAlert>
        ) : !tiles.length ? (
          <EmptyState
            placement="page"
            icon={GRID_GLYPH}
            title="Nothing on the board"
          >
            Questions, running work and finished results from your sessions show
            here.
          </EmptyState>
        ) : (
          <div {...stylex.props(styles.columns)}>
            {columns.map((column, i) => (
              <div key={i} {...stylex.props(styles.column)}>
                {column.map(({ item, session, tile }) => (
                  <AgentTileCard
                    key={item.sessionId}
                    tile={tile}
                    session={session}
                    catalog={catalog}
                    onOpen={() => onOpenSession(item.sessionId)}
                    onAnswer={(option) => answer(item, option)}
                    onSettle={() => settle(item)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}

const styles = stylex.create({
  board: {
    width: "100%",
    maxWidth: boardScale.column,
    marginInline: "auto",
    paddingInline: { default: space.s24, [media.phone]: space.s0 },
    paddingTop: space.s8,
    paddingBottom: space.s40,
  },
  columns: { display: "flex", alignItems: "flex-start", gap: space.s16 },
  column: {
    display: "flex",
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s16,
    minWidth: 0,
  },
});
