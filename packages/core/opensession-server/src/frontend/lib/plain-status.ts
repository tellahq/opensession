/**
 * A Plain thread's status, as the app draws it: label, tone and glyph.
 *
 * Three statuses come out of Plain: TODO, SNOOZED, DONE. Anything else the
 * API sends falls through to a grey unknown rather than rendering a raw enum
 * name in a coloured chip.
 *
 * It was a word in a coloured pill until 2026-08. The pill's width was its
 * label's, so the three were 40/42/60px and the badge moved the layout around
 * it as a ticket changed state; now the badge is a fixed square, which is what
 * lets it lead a row (ConversationPane's top bar) instead of trailing the
 * title. The word survives as the tooltip and the accessible name, because a
 * glyph on a tint is quick to scan but not self-naming.
 *
 * A lookup rather than the old `plain-status-${status.toLowerCase()}`: a class
 * assembled at render time can never be proven unused, so it pins its rules in
 * the stylesheet permanently, and the whole point of the migration is to be
 * able to delete what nothing reaches.
 *
 * Snoozed was authored against `var(--amber, #d29922)`, and `--amber` is not a
 * token this app defines, so it always resolved to the literal fallback and
 * stayed the dark-theme yellow even in light mode. It uses the real `--yellow`
 * token now, which does re-resolve per theme.
 */
import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  radius,
  tint,
} from "../ui/tokens.stylex";
import {
  IconCheck,
  IconInbox,
  IconMoon,
  IconStatusRing,
} from "../components/icons";

export const STATUS_LABEL = Object.fromEntries([
  ["TODO", "Todo"],
  ["SNOOZED", "Snoozed"],
  ["DONE", "Done"],
]);

const styles = stylex.create({
  /**
   * The box. 26px is the `sm` Button's height, so in the Support bar the badge
   * sits level with the Done / Snooze / priority controls beside it rather than
   * setting a second height, and the control corner is theirs. The glyph
   * inside is the icon set's own 20px floor, which draws ~12px of ink and
   * leaves the tint reading as a disc around it.
   */
  badge: {
    display: "inline-flex",
    width: controlHeight.sm,
    height: controlHeight.sm,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.active,
    color: color.faint,
  },
  todo: { backgroundColor: tint.blue16, color: color.blue },
  done: { backgroundColor: tint.green16, color: color.green },
  snoozed: { backgroundColor: tint.yellow22, color: color.yellow },
  /** Just the state's ink, for a glyph that leads a label (the status
   *  picker, its menu rows) rather than sitting on the badge's tint. */
  inkTodo: { color: color.blue },
  inkDone: { color: color.green },
  inkSnoozed: { color: color.yellow },
  inkOther: { color: color.faint },
});

const TONES = Object.fromEntries([
  ["todo", styles.todo],
  ["done", styles.done],
  ["snoozed", styles.snoozed],
]);

/**
 * The glyphs. None of them is a circle: the badge is a rounded tint and a ring
 * or a clock face inside it reads as two concentric circles rather than as a
 * state. Todo is the inbox the queue is named after, Snoozed is asleep rather
 * than the clock its own Snooze button wears, and Done is the bare check.
 */
const ICONS = Object.fromEntries([
  ["todo", IconInbox],
  ["done", IconCheck],
  ["snoozed", IconMoon],
]);

export function plainStatusClass(status: string): string {
  return classString(styles.badge, TONES[status.toLowerCase()]);
}

const INKS = Object.fromEntries([
  ["todo", styles.inkTodo],
  ["done", styles.inkDone],
  ["snoozed", styles.inkSnoozed],
]);

export function plainStatusInk(status: string): string {
  return classString(INKS[status.toLowerCase()] ?? styles.inkOther);
}

export function plainStatusIcon(status: string): typeof IconCheck {
  return ICONS[status.toLowerCase()] ?? IconStatusRing;
}
