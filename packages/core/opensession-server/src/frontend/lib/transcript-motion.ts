import * as stylex from "@stylexjs/stylex";
import { motion } from "../ui/tokens.stylex";
import { classString } from "../ui/sx";

const styles = stylex.create({
  /** A block arriving at the live edge fades up into place (keyframes in
   *  styles/base-keyframes.css). */
  enter: {
    animationName: "transcript-enter",
    animationDuration: motion.standard,
    animationTimingFunction: motion.ease,
  },
});

export const TRANSCRIPT_ENTER_CLASS = classString(styles.enter);

export function transcriptEnterClass(enter: boolean): string | undefined {
  return enter ? TRANSCRIPT_ENTER_CLASS : undefined;
}
