import * as stylex from "@stylexjs/stylex";
import { classString } from "./sx";
import {
  color,
  corner,
  geometry,
  leading,
  radius,
  space,
  text,
  weight,
} from "./tokens.stylex";

/**
 * The hover card's grammar: one shell and one set of parts for every card a
 * sidebar row, a PR row or a transcript chip raises. A card reads top down:
 * an optional head line (the diff, the review), the title, a status line,
 * an optional callout, a description, then its facts. Every step is on the
 * 4px scale: 4 between a line and the one that qualifies it, 6 from the head
 * to the title, 8 before a block.
 */
export const card = stylex.create({
  /** The card's own chrome inside the popover: width and an even 12px. */
  shell: {
    width: geometry.hoverCardWidth,
    padding: space.s12,
  },
  /** The line above the title: what changed, and the automated review. */
  head: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  title: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.strong,
    lineHeight: leading.tight,
  },
  afterHead: { marginTop: space.s6 },
  /** The state under the title, in its tone's ink (set by the caller). */
  status: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
  },
  /** A second line under the title: a description, a branch list. */
  line: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  faint: { color: color.faint },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  /** What needs you: a question, a failed run, queued prompts. */
  callout: {
    marginTop: space.s8,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.accentSoft,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  clamp2: {
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
  },
  clamp3: {
    display: "-webkit-box",
    WebkitLineClamp: 3,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
  },
  /** The label/value facts. */
  facts: {
    marginTop: space.s8,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  fact: {
    display: "flex",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
  },
  factLabel: {
    width: geometry.hoverCardFactLabel,
    flexShrink: 0,
    color: color.faint,
  },
  factValue: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
});

/** The shell as a class string, for the popover primitive's `className`. */
export const HOVER_CARD_SHELL = classString(card.shell);
