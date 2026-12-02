import type { PlanItem } from "@tellahq/opensession-protocol/todo-plan";
import * as stylex from "@stylexjs/stylex";
import { Dot } from "../ui/status";
import type { Styles } from "../ui/sx";
import {
  color,
  leading,
  motion,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/**
 * The model's plan rendered as a checklist — shared by the status flap above
 * the composer and the expanded TodoWrite row in the transcript, so the same
 * list reads the same way in both places. See packages/core/protocol/src/todo-plan.ts for why this is
 * "Plan" and not "todos".
 */
interface Props {
  items: readonly PlanItem[];
  /** Cap the rendered rows; the remainder folds into a "+N more" line. */
  max?: number;
  /** Pulse the current step when this checklist represents a live run. */
  live?: boolean;
  /** Where the caller puts the list (its inset inside a tool call's detail). */
  xstyle?: Styles;
}

export function PlanChecklist({ items, max, live = false, xstyle }: Props) {
  const shown = max && items.length > max ? items.slice(0, max) : items;
  const hidden = items.length - shown.length;
  return (
    <ol {...stylex.props(styles.list, xstyle)}>
      {shown.map((item, i) => (
        <li
          key={`${i}-${item.content}`}
          {...stylex.props(
            styles.item,
            item.status === "in_progress" && styles.current,
            item.status === "completed" && styles.done,
            item.status === "pending" && styles.ahead,
          )}
        >
          <PlanMark status={item.status} live={live} />
          <span {...stylex.props(styles.content)}>{item.content}</span>
        </li>
      ))}
      {hidden > 0 && <li {...stylex.props(styles.more)}>+{hidden} more</li>}
    </ol>
  );
}

/** One quiet marker language: green when done, amber while active, and the
 *  quiet line-grey dot for what's still ahead. */
function PlanMark({
  status,
  live,
}: {
  status: PlanItem["status"];
  live: boolean;
}) {
  return (
    <Dot
      tone={
        status === "completed"
          ? "green"
          : status === "in_progress"
            ? "yellow"
            : "line"
      }
      className={
        stylex.props(
          styles.mark,
          status === "in_progress" && live && styles.markLive,
        ).className
      }
    />
  );
}

/** The live breath the run-status flap, the plan checklist and the workers
 *  flap share. */
const agentsPulse = stylex.keyframes({
  "0%": { opacity: 1 },
  "50%": { opacity: 0.35 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  list: {
    margin: 0,
    display: "flex",
    listStyleType: "none",
    flexDirection: "column",
    gap: space.s6,
    padding: 0,
    fontSize: text.label,
    lineHeight: leading.box16,
  },
  item: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s8,
  },
  current: { fontWeight: weight.medium, color: color.fg },
  done: { color: color.dim },
  ahead: { color: color.faint },
  content: { minWidth: 0, flex: "1" },
  more: { paddingLeft: space.s16, color: color.faint },
  /** Placement only: the Dot draws its own size and tone. */
  mark: { marginTop: space.s4 },
  /** The step a live run is on breathes, as the composer's agent pill does. */
  markLive: {
    animationName: agentsPulse,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
});
