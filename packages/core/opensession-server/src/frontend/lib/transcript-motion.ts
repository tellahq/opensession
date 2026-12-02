import * as stylex from "@stylexjs/stylex";
import { motion } from "../ui/tokens.stylex";
import { classString } from "../ui/sx";

/** A block arriving at the live edge fades up into place instead of popping.
 *  Travel matches the phone workspace page's rise. */
const transcriptEnter = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(8px)" },
  to: { opacity: 1, transform: "translateY(0)" },
});

const styles = stylex.create({
  enter: {
    animationName: transcriptEnter,
    animationDuration: motion.standard,
    animationTimingFunction: motion.ease,
  },
});

export const TRANSCRIPT_ENTER_CLASS = classString(styles.enter);

export function transcriptEnterClass(enter: boolean): string | undefined {
  return enter ? TRANSCRIPT_ENTER_CLASS : undefined;
}
