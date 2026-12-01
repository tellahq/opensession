// Small rules for drawing rich text the way Slack's client does.
import * as stylex from "@stylexjs/stylex";
import type { RichStyle } from "../../shared/slack-richtext";
import { classString, type Styles } from "../ui/sx";
import {
  color,
  corner,
  font,
  geometry,
  radius,
  space,
  weight,
} from "../ui/tokens.stylex";
import { channelScale } from "./channels.stylex";

const BULLETS = ["disc", "circle", "square"] as const;
const NUMBERS = ["decimal", "lower-alpha", "lower-roman"] as const;

/** The list marker Slack uses at a nesting depth: bullets go disc, circle,
 *  square; numbers go 1, a, i; then round again. */
export function listMarker(
  style: "bullet" | "ordered",
  indent: number,
): string {
  const set = style === "bullet" ? BULLETS : NUMBERS;
  return set[indent % set.length]!;
}

const styles = stylex.create({
  bold: { fontWeight: weight.strong },
  italic: { fontStyle: "italic" },
  strikeUnderline: { textDecorationLine: "line-through underline" },
  strike: { textDecorationLine: "line-through" },
  underline: { textDecorationLine: "underline" },
  /** Inline code reads as Slack's red monospace on a soft well. */
  code: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    paddingInline: space.s4,
    paddingBlock: geometry.hairline,
    fontFamily: font.mono,
    fontSize: channelScale.inlineCode,
    color: color.red,
  },
});

/** The StyleX styles for a styled run, to pass in the run's own
 *  `stylex.props` call after its base look. */
export function richStyles(style: RichStyle | undefined): Styles {
  if (!style) return [];
  return [
    style.bold && styles.bold,
    style.italic && styles.italic,
    style.strike && style.underline
      ? styles.strikeUnderline
      : style.strike
        ? styles.strike
        : style.underline && styles.underline,
    style.code && styles.code,
  ];
}

/** `richStyles` as one class string, for a run that wears nothing else. */
export function richStyleClass(style: RichStyle | undefined): string {
  return classString(richStyles(style));
}

/** A date element in the reader's own time, as Slack shows it. */
export function richDate(ts: number, now = new Date()): string {
  const date = new Date(ts * 1000);
  const options: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" };
  if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return date.toLocaleDateString([], options);
}
