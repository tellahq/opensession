// Small rules for drawing rich text the way Slack's client does.
import type { RichStyle } from "../../shared/slack-richtext";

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

/** Tailwind classes for a styled run. Inline code reads as Slack's red
 *  monospace on a soft well. */
export function richStyleClass(style: RichStyle | undefined): string {
  if (!style) return "";
  const out: string[] = [];
  if (style.bold) out.push("font-semibold");
  if (style.italic) out.push("italic");
  if (style.strike && style.underline)
    out.push("[text-decoration-line:line-through_underline]");
  else if (style.strike) out.push("line-through");
  else if (style.underline) out.push("underline");
  if (style.code)
    out.push("rounded-sm bg-hover px-1 py-px font-mono text-[0.88em] text-red");
  return out.join(" ");
}

/** A date element in the reader's own time, as Slack shows it. */
export function richDate(ts: number, now = new Date()): string {
  const date = new Date(ts * 1000);
  const options: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" };
  if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return date.toLocaleDateString([], options);
}
