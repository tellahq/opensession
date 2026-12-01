import * as stylex from "@stylexjs/stylex";
import type { ThreadState } from "../../lib/session-threads";
import type { DotTone } from "../../ui/status";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";

/** The tone of the state dot (`Dot`, ui/status) every thread row and card
 *  leads with. A working thread's dot also breathes (`THREAD_DOT_WORKING`). */
export const THREAD_DOT: Record<ThreadState, DotTone> = {
  blocked: "blue",
  ready: "green",
  working: "yellow",
  idle: "line",
  shipped: "purple",
};

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

export const threadStyles = stylex.create({
  /**
   * A thread's row: ui/list-row's plain row, passed whole to a
   * `variant="bare"` ListRow so a caller's changes (a card's centred line,
   * a row whose frame carries the wash) settle in one `stylex.props` call
   * rather than against the primitive's own sheet. Pair it with
   * `focusStyles.ringInset`.
   */
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s10,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** A working thread's dot breathes, unless motion is reduced. */
  dotWorking: {
    animationName: { default: pulse, [media.reducedMotion]: "none" },
    animationDuration: motion.breath,
    animationTimingFunction: motion.breathEase,
    animationIterationCount: "infinite",
  },
  /** A caption that only labels (the PR list's): a size down from the rows,
   *  like sidebar lanes, its word on the rows' text column. The thread
   *  groups' captions fold their group, so they are quiet Buttons
   *  (ThreadsPanel). */
  caption: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s8,
    paddingTop: space.s12,
    paddingBottom: space.s4,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
});
