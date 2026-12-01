/**
 * The tool call block's code surfaces and row chrome.
 *
 * Two pieces that compose: `pre` is the monospace body, `codeWell` is the
 * sunk surface it usually sits on. They land either nested (a well `div`
 * wrapping a highlighted `pre`) or on the same element (a bare `pre` that is
 * its own well). The well sets the ink through `--tool-pre-ink`, which the
 * body reads, so one rule covers both shapes and a body nested any depth
 * under the well (the highlighter's own wrapper included).
 *
 * The well's colours are theme variables (`--code-well*` in base-theme.css):
 * the surface needs a value per theme, and only a variable re-resolves under
 * `html[data-theme]`.
 */

import * as stylex from "@stylexjs/stylex";
import { classString, type Styles } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  font,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { stepRow } from "./transcript-rows";
import {
  toolInk,
  toolRowMarker,
  toolScale,
  transcriptColor,
} from "./transcript.stylex";

export const toolStyles = stylex.create({
  /** Monospace body. Ink is the dim text unless a well says otherwise.
   *
   * `tabSize` is not decoration: code output is full of tab indentation
   * (`cat -n` / `rg -n`), and at the default 8 columns a deeply indented line
   * out-runs a phone-width pane. */
  pre: {
    margin: 0,
    maxHeight: toolScale.preMax,
    overflowY: "auto",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    tabSize: toolScale.tabSize,
    color: toolInk.pre,
  },
  /** The sunk surface a snippet sits on. It hands its ink and gutter colour
   *  down to the body and to shiki's gutter (base-markdown.css). */
  codeWell: {
    overflowX: "auto",
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: transcriptColor.codeWellLine,
    backgroundColor: transcriptColor.codeWell,
    paddingInline: space.s10,
    paddingBlock: space.s8,
    tabSize: toolScale.tabSize,
    ["cornerShape"]: corner.squircle,
    "--tool-pre-ink": transcriptColor.codeWellInk,
    "--shiki-gutter-ink": transcriptColor.codeWellGutter,
  },
  /** Image and video grids under a tool result. */
  resultMedia: {
    marginTop: space.s6,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  /**
   * The tool row's trailing drill-in chip: "Open ↗" on a file the call
   * wrote, "Watch ↗" on a sub-agent still running. It matches the chip tier
   * in `SessionRelations`: a compact pill with a translucent plate instead of
   * a hairline box that reads like an input.
   */
  rowChip: {
    display: "inline-flex",
    flexShrink: 0,
    alignSelf: "center",
    alignItems: "center",
    gap: space.s2,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.hover,
      ":hover": { default: color.hover, [media.hover]: color.pressed },
    },
    paddingBlock: space.s2,
    paddingLeft: space.s8,
    paddingRight: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    lineHeight: leading.box16,
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
    transitionProperty: "color, background-color, scale",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    scale: { default: null, ":active": motion.pressScale },
  },
  /**
   * Says a collapsed row is holding media the agent didn't ask to show: a
   * Read of a screenshot, a path that turned up in output. Not a control: the
   * row itself is the button, and this only has to make the media
   * discoverable, so it sits in the trailing meta at the same weight as the
   * duration rather than competing with the "Open ↗" chip beside it. It
   * firms with the row's hover (`toolRowMarker`).
   */
  rowMediaHint: {
    display: "inline-flex",
    flexShrink: 0,
    alignSelf: "center",
    alignItems: "center",
    gap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.box16,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", toolRowMarker)]: {
        default: color.faint,
        [media.hover]: color.dim,
      },
    },
    transitionProperty: "color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  /**
   * A quiet heading line over work: "Worked for 22s ›" over a turn's fold,
   * "CI: Running ›" over a check-back. Faint ink that firms under the
   * pointer; the 4px outdent hangs the hover wash past the text, so the words
   * keep the column's edge. On a phone it is a 44px target, where the step
   * rows under it are not: it stands alone.
   *
   * It is the whole look of a `ListRow variant="bare"`: the step row
   * (lib/transcript-rows.ts) plus this, so no two class strings fight over a
   * gap.
   */
  workHeading: {
    marginInline: toolScale.headingBleed,
    marginBlock: space.s2,
    width: "fit-content",
    maxWidth: toolScale.headingMax,
    gap: space.s6,
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.dim },
    },
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
});

/** The work heading as a whole row, for `ListRow variant="bare"`. */
export function workHeadingRow(...extra: Styles[]) {
  return stepRow(toolStyles.workHeading, ...extra);
}

/*
 * Class strings for the code surfaces outside the transcript (CodeHighlight,
 * LazyCode). `tool-pre-code` is the hook base-markdown.css uses to undo
 * shiki's own `pre` inside the highlighter's wrapper.
 */
export const TOOL_PRE = classString(toolStyles.pre);
export const TOOL_PRE_CODE = `tool-pre-code ${TOOL_PRE}`;
