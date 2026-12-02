import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import { openThreadTab } from "../../lib/thread-tabs";
import { threadState } from "../../lib/session-threads";
import type { UnifiedSession } from "../../lib/types";
import { composerFlap } from "../../ui/composer-flap";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { focusStyles } from "../../ui/focus-styles";
import { color, motion, space, text, weight } from "../../ui/tokens.stylex";
import { threadStyles } from "./thread-classes";
import { useThreadActivity } from "./useThreadActivity";

/** The live breath the run-status flap, the plan checklist and the workers
 *  flap share. */
const agentsPulse = stylex.keyframes({
  "0%": { opacity: 1 },
  "50%": { opacity: 0.35 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  flap: { width: "100%", gap: 0 },
  more: {
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  /** A list row hung past the flap's padding by its own, so the text keeps
   *  the flap's edge and the hover wash reaches past it. */
  row: {
    marginInline: `calc(-1 * ${space.s8})`,
    width: `calc(100% + ${space.s16})`,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.label,
    fontWeight: weight.medium,
  },
  /** Breathes on the run-status flap's rhythm. */
  dot: {
    animationName: agentsPulse,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  title: {
    minWidth: 0,
    maxWidth: "60%",
    flex: "none",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  detail: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.faint,
  },
});

/** Rows shown before the rest fold into a count. */
const MAX_ROWS = 3;

/**
 * The workspace's live workers, on a flap above the composer. A worker keeps
 * the workspace busy after its parent's turn has ended, and its thread card
 * has long scrolled out of view by then, so this is where you see that
 * something is still running and get to it in one click. One line per
 * worker: the live dot, its title, and the step it is on.
 */
export function WorkersFlap({ workers }: { workers: UnifiedSession[] }) {
  const hidden = workers.length - MAX_ROWS;
  return (
    <section
      {...stylex.props(composerFlap.flap, styles.flap)}
      aria-label={`${workers.length} running ${workers.length === 1 ? "worker" : "workers"}`}
      data-workers-flap
    >
      {workers.slice(0, MAX_ROWS).map((worker) => (
        <WorkerRow key={worker.id} worker={worker} />
      ))}
      {hidden > 0 && <div {...stylex.props(styles.more)}>+{hidden} more</div>}
    </section>
  );
}

function WorkerRow({ worker }: { worker: UnifiedSession }) {
  const navigation = useNavigation();
  const phone = useIsPhone();
  const working = threadState(worker) === "working";
  const activity = useThreadActivity(worker.id, working);
  const detail = working ? activity : "Waiting for an answer";
  return (
    // A list row hung past the flap's padding by its own, so the text keeps
    // the flap's edge and the hover wash reaches past it.
    <ListRow
      variant="bare"
      className={
        stylex.props(threadStyles.row, styles.row, focusStyles.ringInset)
          .className
      }
      aria-label={`Open worker: ${worker.title}`}
      onClick={() => {
        // A tab of its own beside the conversation on desktop, the same as
        // the thread card under the turn; a phone opens it as its own page.
        if (!phone) openThreadTab(worker.id);
        navigation.openSession(worker.id);
      }}
    >
      {/* Breathes on the run-status flap's rhythm; blue when it is
          stopped on a question for you. */}
      <Dot
        tone={working ? "yellow" : "blue"}
        className={stylex.props(styles.dot).className}
      />
      <span {...stylex.props(styles.title)}>{worker.title}</span>
      {detail && (
        <span
          {...stylex.props(styles.detail)}
          aria-live="polite"
          title={detail}
        >
          {detail}
        </span>
      )}
    </ListRow>
  );
}
