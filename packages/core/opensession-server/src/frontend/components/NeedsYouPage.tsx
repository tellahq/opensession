import * as stylex from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { channelPage, channelState } from "../lib/channel-page";
import { needsYouScale } from "../lib/pages.stylex";
import { stepUnread } from "../lib/channel-unreads-model";
import {
  answerHumanAsk,
  dropNeedsYou,
  refreshNeedsYou,
  useNeedsYou,
  type DeskBoardItem,
} from "../lib/desk";
import { errorMessage } from "../lib/error-message";
import {
  fetchModels,
  fetchProviderAccounts,
  type ModelOption,
  type ProviderAccountOption,
} from "../lib/api";
import {
  loadNeedsYouThreads,
  loadWholeThread,
  useNeedsYouThreads,
} from "../lib/needs-you-threads";
import { markRead } from "../lib/reads";
import { shortTime } from "../lib/time";
import type { UnifiedSession, WSClientMessage } from "../lib/types";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { Page } from "../ui/page";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { StatusDot } from "../ui/status";
import { toast } from "../ui/toast";
import { color, leading, space, text, weight } from "../ui/tokens.stylex";
import { IconInbox, IconViewGrid } from "./icons";
import { friendlyModelSlug, shortModelLabel } from "./ModelEffortSelect";
import { RepoTile } from "./RepoTile";
import { SessionReplyComposer } from "./SessionReplyComposer";
import { SessionThread } from "./SessionThread";

const INBOX_GLYPH = <IconInbox size={22} />;

/**
 * Needs you: every session waiting on you, the way Channels shows Unreads.
 * Each one shows its latest exchange, the answers to its question, and a
 * reply box that answers it, so you can go through them without opening
 * each. The conversations load ahead of the page (lib/needs-you-threads),
 * so it opens with every card filled in. Questions come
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
  onOpenBoard,
}: {
  sessions: UnifiedSession[];
  send: (msg: WSClientMessage) => void;
  connected: boolean;
  onOpenSession: (id: string) => void;
  /** The same work, with what still runs, as tiles. */
  onOpenBoard?: () => void;
}) {
  const items = useNeedsYou();
  const [error, setError] = useState<string | null>(null);
  const threads = useNeedsYouThreads();
  const [current, setCurrent] = useState<string>();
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
  // Normally loaded already by the list's own refresh; this covers a page
  // opened before that finished. What is loaded or loading is skipped.
  const itemsKey = shown
    .map((item) => `${item.sessionId}@${item.lastActivity}`)
    .join(",");
  const loadThreads = useEffectEvent(() => loadNeedsYouThreads(shown));
  useEffect(() => {
    if (itemsKey) loadThreads();
  }, [itemsKey]);

  /** The live list's copy, else the one fetched with the thread. */
  const sessionOf = (id: string) =>
    sessions.find((s) => s.id === id) ?? threads.session(id);

  /** The whole conversation in place of its first ask and latest turn. */
  function showAll(item: DeskBoardItem) {
    loadWholeThread(item).catch(() => onOpenSession(item.sessionId));
  }

  /** The agent by its model's name, as the composer shows it. */
  function agentName(model: string | undefined): string {
    if (!model) return "Agent";
    // A transcript names its model by the engine's bare id
    // ("claude-opus-5-5"), which the catalog may not list.
    return models.some((m) => m.id === model)
      ? shortModelLabel(model, models)
      : friendlyModelSlug(model.split("/").pop() ?? model);
  }

  /** Off the list: read, answered or replied to. */
  function settle(item: DeskBoardItem) {
    const session = sessionOf(item.sessionId);
    markRead(item.sessionId, session?.lastActivity || item.lastActivity);
    const at = ids.indexOf(item.sessionId);
    if (current === item.sessionId) setCurrent(ids[at + 1] ?? ids[at - 1]);
    dropNeedsYou(item.sessionId);
  }

  /** Answer the question a card shows, by button or typed. */
  function answer(item: DeskBoardItem, text: string) {
    const question = item.question;
    if (!question?.questionId) return;
    if (question.kind === "human") {
      answerHumanAsk(question.questionId, text).catch((e) =>
        toast(errorMessage(e, "Couldn't send the answer"), {
          variant: "error",
        }),
      );
    } else {
      send({
        type: "answer_question",
        sessionId: item.sessionId,
        questionId: question.questionId,
        answers: { [question.text]: text },
      });
    }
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
    <Page
      title="Needs you"
      count={ids.length || null}
      action={
        onOpenBoard && (
          <Button
            variant="ghost"
            icon={<IconViewGrid size={20} />}
            onClick={onOpenBoard}
          >
            Board
          </Button>
        )
      }
    >
      {items === null && !error ? (
        <LoadingState xstyle={channelState.pad48} />
      ) : error && items === null ? (
        <InlineAlert appearance="plain">{error}</InlineAlert>
      ) : !shown.length ? (
        <EmptyState placement="page" icon={INBOX_GLYPH} title="All caught up">
          Questions from your sessions and work they finished show here.
        </EmptyState>
      ) : (
        <div ref={listRef} {...stylex.props(channelPage.groups, styles.groups)}>
          {shown.map((item) => {
            const session = sessionOf(item.sessionId);
            const slice = threads.thread(item.sessionId);
            const isCurrent = item.sessionId === current;
            const question = item.question;
            // Without an id the question can only be answered in the session
            // (a multi-question card); the reply box then sends a message.
            const answerable = !!question?.questionId;
            const options = answerable ? (question?.options ?? []) : [];
            // Who is in the thread, as Channels names a thread's people,
            // then where and when.
            const meta = [
              `You and ${agentName(session?.model)}`,
              item.repo,
              shortTime(item.lastActivity),
            ]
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
                    {item.repo ? (
                      <RepoTile name={item.repo} size={32} />
                    ) : (
                      <span {...stylex.props(styles.dot)}>
                        <StatusDot state={question ? "waiting" : "idle"} />
                      </span>
                    )}
                    <span {...stylex.props(styles.names)}>
                      <span
                        {...stylex.props(
                          channelPage.groupTitle,
                          channelPage.truncate,
                          styles.title,
                        )}
                      >
                        {item.title}
                      </span>
                      <span
                        {...stylex.props(
                          channelPage.groupMeta,
                          channelPage.truncate,
                          styles.meta,
                        )}
                      >
                        {meta}
                      </span>
                    </span>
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
                <div {...stylex.props(channelPage.card, styles.card)}>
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
                    <SessionThread
                      sessionId={item.sessionId}
                      first={slice.first}
                      hidden={slice.hidden}
                      entries={slice.entries}
                      person={session?.startedBy || "You"}
                      agentName={agentName}
                      onShowMore={() => showAll(item)}
                    />
                  )}
                  {/* Under the messages' text, past the faces' gutter. */}
                  {(question || item.pr) && (
                    <div {...stylex.props(styles.under)}>
                      {question && (
                        <div {...stylex.props(styles.question)}>
                          <p {...stylex.props(styles.questionText)}>
                            {question.text}
                          </p>
                          {options.length > 0 && (
                            <div {...stylex.props(styles.actions)}>
                              {options.map((option) => (
                                <Button
                                  key={option}
                                  size="sm"
                                  variant="soft"
                                  disabled={!connected}
                                  onClick={() => {
                                    answer(item, option);
                                    settle(item);
                                  }}
                                >
                                  {option}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      {item.pr && <PrState pr={item.pr} />}
                    </div>
                  )}
                  {session && (
                    <div {...stylex.props(styles.reply)}>
                      <SessionReplyComposer
                        target={session}
                        restAsPill
                        placeholder={answerable ? "Answer…" : "Reply…"}
                        answer={
                          answerable ? (text) => answer(item, text) : undefined
                        }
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
  // Roomier than Channels' threads: each card is something to act on, read
  // one at a time.
  groups: { gap: space.s40 },
  headRow: { display: "flex", alignItems: "center", gap: space.s8 },
  // The session's tile stands in the faces' column and its title on the
  // messages' text edge, so the heading reads as the card's own.
  head: {
    minWidth: 0,
    paddingInlineStart: needsYouScale.faceEdge,
    gap: space.s8,
  },
  dot: { display: "grid", placeItems: "center", width: needsYouScale.face },
  // Three sizes on the page: the title, the messages, and what is about
  // them (who, where, when, what was done).
  title: { fontSize: text.body },
  meta: { fontSize: text.label },
  names: { display: "flex", minWidth: 0, flexDirection: "column" },
  spacer: { flex: "1 1 0%" },
  // The question and the PR sit under the messages' text: past the card
  // row's inset, the 36px faces and their gap.
  under: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s8,
    paddingInlineStart: needsYouScale.messageText,
    paddingInlineEnd: space.s20,
    paddingTop: space.s4,
    paddingBottom: space.s8,
  },
  question: { display: "flex", flexDirection: "column", gap: space.s8 },
  questionText: {
    margin: space.s0,
    fontSize: text.itemTitle,
    // The messages' own line, so the question reads as their last line.
    lineHeight: leading.normal,
    fontWeight: weight.strong,
    color: color.fg,
  },
  actions: { display: "flex", flexWrap: "wrap", gap: space.s6 },
  pr: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  good: { color: color.green },
  bad: { color: color.red },
  faint: { color: color.faint },
  merged: { color: color.purple },
  card: { borderRadius: needsYouScale.cardRadius },
  // The box sits the same small distance from the card's sides and bottom
  // (with the card's own 4px padding), concentric with its corners.
  reply: {
    paddingInline: space.s4,
    paddingTop: space.s8,
    paddingBottom: space.s4,
  },
});
