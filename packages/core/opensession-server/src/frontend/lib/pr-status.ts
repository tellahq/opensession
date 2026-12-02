import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { PrTone } from "./pr-refs";
import { color, tint } from "../ui/tokens.stylex";

/**
 * The PR glyph's color language, shared by every surface that paints a pull
 * request's state: purple = merged, faint = closed or draft, red = blocked
 * (conflict / failing checks / changes requested), yellow = checks running,
 * green = open and healthy.
 *
 * Callers normalize their own row shape into `PrStatusInput` — the sidebar's
 * `WsPrStatusMark` still carries its own copy for session-shaped input, since it
 * additionally paints "no PR" rows.
 */
export interface PrStatusInput {
  state?: "OPEN" | "MERGED" | "CLOSED" | null;
  isDraft?: boolean | null;
  /** APPROVED | CHANGES_REQUESTED | REVIEW_REQUIRED | "" */
  reviewDecision?: string | null;
  /** MERGEABLE | CONFLICTING | UNKNOWN — GitHub's async conflict probe. */
  mergeable?: string | null;
  checks?: { failed?: number; pending?: number } | null;
}

/**
 * The wash a surface paints behind the glyph when the state is a chip rather
 * than a bare mark. Same tones as the status strip's band (PR_BAR_BG), so a
 * PR's colour is the same wherever it is filled rather than drawn: purple and
 * yellow have no soft token and mix from their own variable, and the muted
 * states take translucent ink instead of a hue.
 */
const mark = stylex.create({
  purpleInk: { color: color.purple },
  faintInk: { color: color.faint },
  redInk: { color: color.red },
  yellowInk: { color: color.yellow },
  greenInk: { color: color.green },
  purpleWash: { backgroundColor: tint.purple10 },
  mutedWash: { backgroundColor: color.hover },
  redWash: { backgroundColor: color.redSoft },
  yellowWash: { backgroundColor: tint.yellow10 },
  greenWash: { backgroundColor: color.greenSoft },
});

const MARK_BG = {
  purple: mark.purpleWash,
  muted: mark.mutedWash,
  red: mark.redWash,
  yellow: mark.yellowWash,
  green: mark.greenWash,
} as const;

export interface PrStatusMark {
  /** The mark's ink, for `stylex.props`. */
  ink: StyleXStyles;
  /** The wash behind the mark when it is a chip. */
  wash: StyleXStyles;
  label: string;
  tone: PrTone;
  /**
   * The resting state: open, healthy, and waiting on nobody in particular.
   *
   * A list of open pull requests is almost entirely this, so a surface that
   * paints hundreds of rows can render the mark as structure rather than as
   * signal and keep hue for the rows that have something to say. On a surface
   * showing one PR the green is welcome, so this is a hint, not a colour.
   */
  quiet: boolean;
}

export function prStatusMark(pr: PrStatusInput): PrStatusMark {
  if (pr.state === "MERGED")
    return {
      ink: mark.purpleInk,
      wash: MARK_BG.purple,
      label: "PR merged",
      tone: "purple",
      quiet: false,
    };
  if (pr.state === "CLOSED")
    return {
      ink: mark.faintInk,
      wash: MARK_BG.muted,
      label: "PR closed",
      tone: "muted",
      quiet: false,
    };

  const conflicting = pr.mergeable === "CONFLICTING";
  const failed = (pr.checks?.failed || 0) > 0;
  const pending = (pr.checks?.pending || 0) > 0;
  const decision = (pr.reviewDecision || "").toUpperCase();
  const changesRequested = decision === "CHANGES_REQUESTED";

  if (conflicting)
    return {
      ink: mark.redInk,
      wash: MARK_BG.red,
      label: "PR has conflicts",
      tone: "red",
      quiet: false,
    };
  if (changesRequested)
    return {
      ink: mark.redInk,
      wash: MARK_BG.red,
      label: "PR changes requested",
      tone: "red",
      quiet: false,
    };
  if (failed)
    return {
      ink: mark.redInk,
      wash: MARK_BG.red,
      label: "PR checks failing",
      tone: "red",
      quiet: false,
    };
  if (pending)
    return {
      ink: mark.yellowInk,
      wash: MARK_BG.yellow,
      label: "PR checks running",
      tone: "yellow",
      quiet: false,
    };
  if (pr.isDraft)
    return {
      ink: mark.faintInk,
      wash: MARK_BG.muted,
      label: "Draft PR",
      tone: "muted",
      quiet: false,
    };
  if (decision === "APPROVED")
    return {
      ink: mark.greenInk,
      wash: MARK_BG.green,
      label: "PR approved",
      tone: "green",
      quiet: false,
    };
  return {
    ink: mark.greenInk,
    wash: MARK_BG.green,
    label: "PR open",
    tone: "green",
    quiet: true,
  };
}

const STATUS_TEXT = new Map([
  ["PR has conflicts", "Conflicts"],
  ["PR changes requested", "Changes requested"],
  ["PR checks failing", "Checks failing"],
  ["PR checks running", "Checks running"],
  ["Draft PR", "Draft"],
]);

export interface PrStatusDisplay {
  label: string;
  state: string;
  tone: PrTone;
}

/** Short status copy shared by compact PR references and their hover cards. */
export function prStatusDisplay(pr: PrStatusInput): PrStatusDisplay {
  const mark = prStatusMark(pr);
  const label =
    mark.label === "PR open" && pr.mergeable === "MERGEABLE"
      ? "Mergeable"
      : (STATUS_TEXT.get(mark.label) ??
        mark.label.replace(/^PR /, "").replace(/^./, (c) => c.toUpperCase()));
  return {
    label,
    state: label.toLowerCase().replaceAll(" ", "-"),
    tone: mark.tone,
  };
}
