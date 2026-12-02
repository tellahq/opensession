import * as stylex from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { channelPage, channelState } from "../lib/channel-page";
import { needsYouScale } from "../lib/pages.stylex";
import { stepUnread } from "../lib/channel-unreads-model";
import {
  deskLatestExchange,
  dropNeedsYou,
  refreshNeedsYou,
  useNeedsYou,
  type DeskBoardItem,
} from "../lib/desk";
import { errorMessage } from "../lib/error-message";
import {
  fetchModels,
  fetchProviderAccounts,
  fetchTranscript,
  type ModelOption,
  type ProviderAccountOption,
} from "../lib/api";
import { markRead } from "../lib/reads";
import { shortTime } from "../lib/time";
import type {
  TranscriptEntry,
  UnifiedSession,
  WSClientMessage,
} from "../lib/types";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { Page } from "../ui/page";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { StatusDot } from "../ui/status";
import {
  color,
  controlHeight,
  geometry,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { IconInbox } from "./icons";
import { SessionReplyComposer } from "./SessionReplyComposer";
import { TranscriptBlocks } from "./TranscriptBlocks";

const INBOX_GLYPH = <IconInbox size={22} />;
/** Transcripts loaded at the same time. */
const CONCURRENCY = 3;
/** Entries read from the end of a transcript: enough for the last exchange. */
const TAIL = 60;

type Loaded = { entries: TranscriptEntry[] } | { error: string };

/**
 * Needs you: every session waiting on you, the way Channels shows Unreads.
 * Each one shows its latest exchange, the answers to its question, and a
 * reply box, so you can go through them without opening each. Questions come
 * first, then finished work you have not opened since. J and K move between
 * them, Esc marks the current one read.
 *
 * Nothing here runs a model: answering, replying and marking read act on the
 * session itself.
 */
export function NeedsYouPage({
  sessions,
  send,
  connected,
  onOpenSession,
}: {
  sessions: UnifiedSession[];
  send: (msg: WSClientMessage) => void;
  connected: boolean;
  onOpenSession: (id: string) => void;
}) {
  const items = useNeedsYou();
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Loaded>>(new Map());
  const [current, setCurrent] = useState<string>();
  const [replying, setReplying] = useState<string>();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    refreshNeedsYou(abort.signal).then(
      () => setError(null),
      (e) => {
        if (!abort.signal.aborted)
          setError(errorMessage(e, "Couldn't load what needs you"));
      },
    );
    return () => abort.abort();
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

  const shown = items ?? [];
  const ids = shown.map((item) => item.sessionId);
  // A session's last exchange is loaded again once it has moved on.
  const keyOf = (item: DeskBoardItem) =>
    `${item.sessionId}@${item.lastActivity}`;
  const missing = shown.filter((item) => !loaded.has(keyOf(item)));
  const missingKey = missing.map(keyOf).join(",");

  const load = useEffectEvent(() => {
    const queue = [...missing];
    let alive = true;
    const next = () => {
      const item = queue.shift();
      if (!item || !alive) return;
      void fetchTranscript(item.sessionId, TAIL)
        .then(
          (entries): Loaded => ({
            entries: deskLatestExchange(entries, undefined).entries,
          }),
          (e): Loaded => ({
            error: errorMessage(e, "Couldn't load the conversation"),
          }),
        )
        .then((result) => {
          if (!alive) return;
          setLoaded((prev) => new Map(prev).set(keyOf(item), result));
          next();
        });
    };
    for (let i = 0; i < CONCURRENCY; i++) next();
    return () => {
      alive = false;
    };
  });
  useEffect(() => {
    if (!missingKey) return;
    return load();
  }, [missingKey]);

  const sessionOf = (id: string) => sessions.find((s) => s.id === id);

  /** Off the list: read, answered or replied to. */
  function settle(item: DeskBoardItem) {
    const session = sessionOf(item.sessionId);
    markRead(item.sessionId, session?.lastActivity || item.lastActivity);
    const at = ids.indexOf(item.sessionId);
    if (current === item.sessionId) setCurrent(ids[at + 1] ?? ids[at - 1]);
    if (replying === item.sessionId) setReplying(undefined);
    dropNeedsYou(item.sessionId);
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

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    )
      return;
    if (document.querySelector("[role=dialog],[role=menu]")) return;
    if (event.key === "j" || event.key === "k") {
      event.preventDefault();
      const next = stepUnread(ids, current, event.key === "j" ? 1 : -1);
      setCurrent(next);
      listRef.current
        ?.querySelector(`[data-needs-you="${next}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else if (event.key === "Escape") {
      const id = current && ids.includes(current) ? current : ids[0];
      const item = shown.find((i) => i.sessionId === id);
      if (!item) return;
      event.preventDefault();
      settle(item);
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Page title="Needs you" count={ids.length || null}>
      {items === null && !error ? (
        <LoadingState xstyle={channelState.pad48} />
      ) : error && items === null ? (
        <InlineAlert appearance="plain">{error}</InlineAlert>
      ) : !shown.length ? (
        <EmptyState placement="page" icon={INBOX_GLYPH} title="All caught up">
          Questions from your sessions and work they finished show here.
        </EmptyState>
      ) : (
        <div ref={listRef} {...stylex.props(channelPage.groups)}>
          {shown.map((item) => {
            const session = sessionOf(item.sessionId);
            const slice = loaded.get(keyOf(item));
            const isCurrent = item.sessionId === current;
            const question = item.question;
            const options =
              question?.kind === "session" && question.questionId
                ? (question.options ?? [])
                : [];
            const meta = [item.repo, shortTime(item.lastActivity)]
              .filter(Boolean)
              .join(" · ");
            return (
              <section
                key={item.sessionId}
                data-needs-you={item.sessionId}
                aria-label={item.title}
                aria-current={isCurrent ? "true" : undefined}
                {...stylex.props(channelPage.group)}
              >
                <div {...stylex.props(styles.headRow)}>
                  <ListRow
                    onClick={() => onOpenSession(item.sessionId)}
                    variant="bare"
                    title="Open the session"
                    xstyle={[
                      channelPage.groupHead,
                      isCurrent && channelPage.groupHeadCurrent,
                      focusStyles.ringInset,
                      styles.head,
                    ]}
                  >
                    <span {...stylex.props(styles.dot)}>
                      <StatusDot state={question ? "waiting" : "idle"} />
                    </span>
                    <span {...stylex.props(channelPage.groupTitle)}>
                      {item.title}
                    </span>
                    {meta && (
                      <span
                        {...stylex.props(channelPage.groupMeta, styles.meta)}
                      >
                        {meta}
                      </span>
                    )}
                  </ListRow>
                  <span {...stylex.props(styles.spacer)} />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => settle(item)}
                  >
                    Mark as read
                  </Button>
                </div>
                <div {...stylex.props(channelPage.card)}>
                  <div {...stylex.props(styles.exchange)}>
                    {!slice ? (
                      <LoadingState xstyle={channelState.pad24} />
                    ) : "error" in slice ? (
                      <InlineAlert
                        appearance="plain"
                        xstyle={channelState.inCard}
                      >
                        {slice.error}
                      </InlineAlert>
                    ) : (
                      <TranscriptBlocks
                        entries={slice.entries}
                        owner={session?.startedBy ?? undefined}
                        sessionId={item.sessionId}
                        virtualize={false}
                      />
                    )}
                  </div>
                  <div {...stylex.props(styles.below)}>
                    <div {...stylex.props(styles.column)}>
                      {question && (
                        <div {...stylex.props(styles.question)}>
                          <p {...stylex.props(styles.questionText)}>
                            {question.text}
                          </p>
                          <div {...stylex.props(styles.actions)}>
                            {options.map((option) => (
                              <Button
                                key={option}
                                size="sm"
                                variant="soft"
                                disabled={!connected}
                                onClick={() => answer(item, option)}
                              >
                                {option}
                              </Button>
                            ))}
                            {options.length === 0 && (
                              <Button
                                size="sm"
                                variant="soft"
                                onClick={() => onOpenSession(item.sessionId)}
                              >
                                Answer in the session
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                      {(item.pr || session) && (
                        <div {...stylex.props(styles.footer)}>
                          {item.pr && <PrState pr={item.pr} />}
                          <span {...stylex.props(styles.spacer)} />
                          {session && replying !== item.sessionId && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setReplying(item.sessionId)}
                            >
                              Reply
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  {session && replying === item.sessionId && (
                    <div {...stylex.props(styles.reply)}>
                      <SessionReplyComposer
                        target={session}
                        catalog={{
                          connected,
                          models,
                          defaultModel,
                          accounts,
                          send,
                        }}
                        onReplied={() => settle(item)}
                      />
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}

/** The session's pull request and how its checks stand. */
function PrState({ pr }: { pr: NonNullable<DeskBoardItem["pr"]> }) {
  const checks = pr.checks;
  const status = !checks
    ? null
    : checks.failed > 0
      ? { tone: styles.bad, label: `${checks.failed} failing` }
      : checks.pending > 0
        ? { tone: styles.faint, label: `${checks.pending} running` }
        : checks.passed > 0
          ? { tone: styles.good, label: "Checks passed" }
          : null;
  const merged = pr.state?.toLowerCase() === "merged";
  return (
    <span {...stylex.props(styles.pr)}>
      PR #{pr.number}
      {merged ? (
        <span {...stylex.props(styles.merged)}>Merged</span>
      ) : (
        status && <span {...stylex.props(status.tone)}>{status.label}</span>
      )}
    </span>
  );
}

const styles = stylex.create({
  headRow: { display: "flex", alignItems: "center", gap: space.s8 },
  head: { minWidth: 0 },
  dot: { display: "grid", placeItems: "center", width: controlHeight.xs },
  // The repo and time give way before the title does.
  meta: {
    flexShrink: 4,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  spacer: { flex: "1 1 0%" },
  // The last exchange can be long; the card stays a glance and scrolls.
  exchange: {
    maxHeight: needsYouScale.exchangeMax,
    overflowY: "auto",
    paddingInline: space.s12,
  },
  // The question and the footer stand in the chat's column, as the
  // messages above them do, so all of it shares one left edge.
  below: { paddingInline: space.s12 },
  column: {
    width: "100%",
    maxWidth: geometry.sessionColumn,
    marginInline: "auto",
  },
  question: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    paddingBlock: space.s8,
  },
  questionText: {
    margin: space.s0,
    fontSize: text.body,
    fontWeight: weight.medium,
    color: color.fg,
  },
  actions: { display: "flex", flexWrap: "wrap", gap: space.s6 },
  footer: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingBlock: space.s4,
  },
  pr: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    color: color.dim,
  },
  good: { color: color.green },
  bad: { color: color.red },
  faint: { color: color.faint },
  merged: { color: color.purple },
  reply: { paddingInline: space.s4, paddingBottom: space.s4 },
});
