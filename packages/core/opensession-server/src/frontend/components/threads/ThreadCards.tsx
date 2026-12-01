import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import { openThreadTab } from "../../lib/thread-tabs";
import type { UnifiedSession } from "../../lib/types";
import {
  useGoalSessionRecord,
  useSessionRecord,
} from "../../lib/session-records";
import {
  threadState,
  threadStatusLine,
  type ThreadState,
} from "../../lib/session-threads";
import { focusStyles } from "../../ui/focus-styles";
import {
  MessageActionButtons,
  MessageThreadSummary,
} from "../comments/MessageActions";
import { ListRow } from "../../ui/list-row";
import { IconRobot, IconTarget } from "../icons";
import { THREAD_DOT, threadStyles } from "./thread-classes";
import { Dot } from "../../ui/status";
import { useThreadActivity } from "./useThreadActivity";
import {
  color,
  corner,
  leading,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { threadMark } from "../../lib/viewer.stylex";

const styles = stylex.create({
  cards: {
    marginTop: space.s4,
    display: "flex",
    flexDirection: "column",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s4,
  },
  card: { display: "flex", flexDirection: "column", gap: space.s4 },
  cardLine: { display: "flex", alignItems: "center", gap: space.s2 },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
  },
  /** The card's row: centred on its two lines, in the transcript's sans
   *  even where the turn around it is set otherwise. */
  row: {
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.lg,
    paddingBlock: space.s6,
    paddingLeft: space.s8,
    fontFamily: threadMark.sans,
  },
  /** A robot (a target for a goal) on a round tile. */
  mark: {
    position: "relative",
    display: "flex",
    width: threadMark.tile,
    height: threadMark.tile,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.page,
    color: color.dim,
  },
  /** The state dot on the tile's corner, cut out of the card's fill. */
  markDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    boxShadow: threadMark.dotCutout,
  },
  text: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    lineHeight: leading.box20,
    color: color.fg,
  },
  status: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    lineHeight: leading.box16,
    color: color.faint,
  },
  blocked: { color: color.blue },
});

/** A thread the turn started, and the prompt it was started on. */
export interface SpawnedThread {
  /** The tool call's entry id, stable across re-renders. */
  id: string;
  /** Null for a goal, whose session is found by `goalId`. */
  threadId: string | null;
  /** A goal the turn started: its session only exists from its first
   *  wake. */
  goalId?: string;
  /** What it was asked to do, or a goal's name. */
  prompt: string;
}

/** The session a card stands for: the thread itself, or the one a goal
 *  drives once it has woken. */
function useCardSession(spawned: SpawnedThread) {
  const goalSession = useGoalSessionRecord(spawned.goalId ?? null);
  const thread = useSessionRecord(spawned.threadId);
  return spawned.goalId ? goalSession : thread;
}

/**
 * The threads a turn started, as cards under the turn: an agent mark, what
 * it was asked to do, and one line on where it stands (its current step
 * while it works). Not a second copy of its report: the turn's reply says
 * what it found.
 */
export function ThreadCards({ threads }: { threads: SpawnedThread[] }) {
  return (
    <div {...stylex.props(styles.cards)}>
      {threads.map((thread) => (
        <ThreadCard key={thread.id} spawned={thread} />
      ))}
    </div>
  );
}

function ThreadCard({ spawned }: { spawned: SpawnedThread }) {
  const thread = useCardSession(spawned);
  const fallbackTitle =
    spawned.prompt.split("\n")[0]?.trim().slice(0, 80) ||
    (spawned.goalId ? "Goal" : "Thread");
  const message = {
    entryId: spawned.id,
    author: "Agent",
    text: `Thread: ${thread?.title || fallbackTitle}`,
  };
  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.cardLine)}>
        <ThreadCardBody spawned={spawned} fallbackTitle={fallbackTitle} />
        <div {...stylex.props(styles.actions)}>
          <MessageActionButtons message={message} />
        </div>
      </div>
      <MessageThreadSummary message={message} />
    </div>
  );
}

function ThreadCardBody({
  spawned,
  fallbackTitle,
}: {
  spawned: SpawnedThread;
  fallbackTitle: string;
}) {
  const navigation = useNavigation();
  const thread = useCardSession(spawned);
  const phone = useIsPhone();
  const working = thread ? threadState(thread) === "working" : false;
  const activity = useThreadActivity(thread?.id ?? "", working);
  const goal = !!spawned.goalId;
  return (
    <ListRow
      variant="bare"
      className={
        stylex.props(threadStyles.row, styles.row, focusStyles.ringInset)
          .className
      }
      aria-label={`Open ${goal ? "goal" : "thread"}: ${thread?.title || fallbackTitle}${thread ? `, ${cardStatus(thread)}` : ""}`}
      // A goal's session only exists from its first wake.
      disabled={!thread && goal}
      onClick={() => {
        const id = thread?.id ?? spawned.threadId;
        if (!id) return;
        // A tab of its own beside the conversation on desktop; a phone
        // opens the thread as its own page.
        if (!phone) openThreadTab(id);
        navigation.openSession(id);
      }}
    >
      {thread ? (
        <ThreadCardSummary thread={thread} activity={activity} />
      ) : (
        <>
          <AgentMark state={null} goal={goal} />
          <ThreadCardText
            title={fallbackTitle}
            status={goal ? "Goal, starting" : "Thread"}
          />
        </>
      )}
    </ListRow>
  );
}

/** A robot (a target for a goal) on a round tile, with the thread's state
 *  dot on its corner. */
function AgentMark({
  state,
  goal = false,
}: {
  state: ThreadState | null;
  goal?: boolean;
}) {
  return (
    <span aria-hidden="true" {...stylex.props(styles.mark)}>
      {goal ? <IconTarget size={20} /> : <IconRobot size={20} />}
      <Dot
        tone={state ? THREAD_DOT[state] : "line"}
        size="badge"
        className={
          stylex.props(
            styles.markDot,
            state === "working" && threadStyles.dotWorking,
          ).className
        }
      />
    </span>
  );
}

function ThreadCardText({
  title,
  status,
  activity,
  blocked = false,
}: {
  title: string;
  status: string;
  activity?: string | null;
  blocked?: boolean;
}) {
  return (
    <span {...stylex.props(styles.text)}>
      <span {...stylex.props(styles.title)}>{title}</span>
      <span {...stylex.props(styles.status)}>
        <span {...stylex.props(blocked && styles.blocked)}>{status}</span>
        {activity && (
          <span aria-live="polite" title={activity}>
            {" "}
            · {activity}
          </span>
        )}
      </span>
    </span>
  );
}

export function ThreadCardSummary({
  thread,
  activity,
}: {
  thread: UnifiedSession;
  /** The step a working thread is on now ("Editing checkout.ts"). */
  activity?: string | null;
}) {
  const state = threadState(thread);
  return (
    <>
      <AgentMark state={state} goal={!!thread.goalId} />
      <ThreadCardText
        title={thread.title}
        status={cardStatus(thread)}
        activity={state === "working" ? activity : null}
        blocked={state === "blocked"}
      />
    </>
  );
}

/** A goal between rounds is waiting for its next wake, not idle. */
function cardStatus(thread: UnifiedSession): string {
  if (thread.goalId && threadState(thread) === "idle")
    return "Goal, between rounds";
  return threadStatusLine(thread);
}
