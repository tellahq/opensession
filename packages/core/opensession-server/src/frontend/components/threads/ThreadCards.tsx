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
  MessageMenuItems,
  MessageThreadSummary,
  type MessageRef,
} from "../comments/MessageActions";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Menu } from "../../ui/menu";
import { useMessageCommentsSession } from "../../lib/message-comments";
import { ListRow } from "../../ui/list-row";
import { IconDotsHorizontal, IconRobot, IconTarget } from "../icons";
import { THREAD_DOT, threadStyles } from "./thread-classes";
import { Dot } from "../../ui/status";
import { useThreadActivity } from "./useThreadActivity";
import {
  color,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { threadCardMarker, threadMark } from "../../lib/viewer.stylex";

const styles = stylex.create({
  /** One card for every thread the turn started, in the dashboard card's
   *  material (the composer's paper under Glass, the raised fill otherwise):
   *  the panel fill is the person's bubble, and a grey card under a turn read
   *  as a message. Its rows run edge to edge inside it: the hover fills the
   *  card's width, clipped to its corners, rather than a second rounded box
   *  inset in the first. */
  cards: {
    marginTop: space.s4,
    display: "flex",
    flexDirection: "column",
    maxWidth: geometry.threadCardMaxWidth,
    overflow: "hidden",
  },
  card: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty: "background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** A hairline between threads, from the text column to the card's edge,
   *  as in a grouped list. */
  divided: {
    "::before": {
      content: "''",
      position: "absolute",
      top: 0,
      right: 0,
      left: threadMark.textInset,
      height: stroke.hairline,
      backgroundColor: color.divider,
    },
  },
  cardLine: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    paddingRight: space.s12,
  },
  /** The row's reaction and comment buttons wait for its hover, like a
   *  message's: four cards read as four threads, not four toolbars. Keyboard
   *  focus and an open menu keep them up; touch screens always show them. */
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    // ui-audit-keep: a thread row's actions show with the row's hover, as a message's do; touch always shows them.
    opacity: {
      default: 0,
      [media.touch]: 1,
      ":has(:focus-visible)": 1,
      ":has([data-popup-open])": 1,
      [stylex.when.ancestor(":hover", threadCardMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
  },
  /** The card's row: the whole width up to the actions, centred on its two
   *  lines, in the transcript's sans even where the turn around it is set
   *  otherwise. The card carries the hover, so the row has none of its own. */
  row: {
    alignItems: "center",
    gap: space.s12,
    borderRadius: 0,
    paddingBlock: space.s8,
    paddingLeft: space.s12,
    paddingRight: space.s8,
    backgroundColor: null,
    fontFamily: threadMark.sans,
  },
  /** Reactions and comments on the thread, under its title. */
  summary: {
    paddingLeft: threadMark.textInset,
    paddingRight: space.s12,
    paddingBottom: space.s8,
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
    <Card surface="dashboard" xstyle={styles.cards}>
      {threads.map((thread, index) => (
        <ThreadCard key={thread.id} spawned={thread} divided={index > 0} />
      ))}
    </Card>
  );
}

function ThreadCard({
  spawned,
  divided,
}: {
  spawned: SpawnedThread;
  divided: boolean;
}) {
  const thread = useCardSession(spawned);
  const phone = useIsPhone();
  const fallbackTitle =
    spawned.prompt.split("\n")[0]?.trim().slice(0, 80) ||
    (spawned.goalId ? "Goal" : "Thread");
  const message = {
    entryId: spawned.id,
    author: "Agent",
    text: `Thread: ${thread?.title || fallbackTitle}`,
  };
  return (
    <div
      {...stylex.props(
        styles.card,
        divided && styles.divided,
        threadCardMarker,
      )}
    >
      <div {...stylex.props(styles.cardLine)}>
        <ThreadCardBody spawned={spawned} fallbackTitle={fallbackTitle} />
        <div {...stylex.props(styles.actions)}>
          {phone ? (
            <ThreadCardMenu message={message} />
          ) : (
            <MessageActionButtons message={message} />
          )}
        </div>
      </div>
      <MessageThreadSummary
        message={message}
        className={stylex.props(styles.summary).className}
      />
    </div>
  );
}

/** A phone has no hover and no width to spare beside the title, so the
 *  row's reactions and Comment share one quiet menu. */
function ThreadCardMenu({ message }: { message: MessageRef }) {
  if (!useMessageCommentsSession()) return null;
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="More thread actions"
        render={
          <Button
            variant="quiet"
            size="sm"
            icon={<IconDotsHorizontal size={20} />}
          />
        }
      />
      <Menu.Popup side="bottom" align="end" sideOffset={4}>
        <MessageMenuItems message={message} />
      </Menu.Popup>
    </Menu.Root>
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
