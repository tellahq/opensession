import * as stylex from "@stylexjs/stylex";
import { sourceChip } from "./composer.stylex";
import type { SessionSource } from "./types";
import { classString } from "../ui/sx";
import {
  color,
  radius,
  space,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";

/**
 * Source chips — the small pill naming where a session came from (slack,
 * linear, ask).
 *
 * The tone is a lookup from the session's origin to a StyleX class string.
 * The chip and its tone set different properties, so a caller joins the two.
 *
 * The tints themselves are tokens in base.css (`--chip-*`), so they re-tone
 * for the light theme on their own; see the note there.
 */
const styles = stylex.create({
  chip: {
    flexShrink: 0,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    paddingInline: space.s8,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.bold,
    letterSpacing: tracking.tight,
  },
  /** Neutral pill: the origins that get no hue of their own. */
  neutral: { backgroundColor: color.active, color: color.dim },
  slack: { backgroundColor: sourceChip.slackBg, color: sourceChip.slackFg },
  linear: { backgroundColor: sourceChip.linearBg, color: sourceChip.linearFg },
  // Green is what ask means across the product (the composer's Ask toggle,
  // the ask band in the sidebar), so the chip says it in the same colour.
  ask: { backgroundColor: color.greenSoft, color: color.green },
});

export const SOURCE_CHIP = classString(styles.chip);

const TONE = {
  slack: classString(styles.slack),
  linear: classString(styles.linear),
  ask: classString(styles.ask),
  cli: classString(styles.neutral),
};

const TONE_BY_SOURCE = new Map(Object.entries(TONE));

/**
 * The tone for a session origin. `opensession` deliberately resolves to no
 * tone: the chip is only rendered for origins that are worth calling out, and
 * an untinted chip is what the app shipped. (The teal `.source-backstage`
 * rule this replaced had been unreachable since the rename — no session
 * carries that source any more.)
 */
export function sourceChipTone(source: SessionSource | "ask" | string): string {
  return TONE_BY_SOURCE.get(source) ?? "";
}
