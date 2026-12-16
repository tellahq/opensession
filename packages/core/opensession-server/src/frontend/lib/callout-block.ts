/**
 * A GitHub callout (`> [!NOTE]` … `> [!CAUTION]`), emitted by lib/markdown.ts
 * in place of the blockquote: the kind's glyph tile beside a title in the
 * kind's colour over the quote's body as ordinary markdown. A soft wash of the
 * kind's colour, squircled, no border (frontend/AGENTS.md). The tile is what
 * keeps it from reading as a message bubble, which is a bare fill; it is the
 * same lit plate a Settings section leads with (components/GlyphTile,
 * lib/mark-tile.ts). The card spans the text column like the paragraphs
 * around it. The plain blockquote keeps its rule.
 */

import * as stylex from "@stylexjs/stylex";
import { type CalloutIconKind, calloutIconMarkup } from "../components/icons";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { richBlock, calloutRamp } from "./blocks.stylex";

export type CalloutKind = CalloutIconKind;

const styles = stylex.create({
  callout: {
    // The kind's ink, and its tile's ramp (light end, deep end): MARK_RAMPS
    // in lib/mark-tile.ts, the same in both themes so the white glyph holds.
    "--callout": color.dim,
    "--callout-tile-top": calloutRamp.grayTop,
    "--callout-tile-deep": calloutRamp.grayDeep,
    display: "grid",
    gridTemplateColumns: {
      default: `${richBlock.calloutTile} minmax(0, 1fr)`,
      [media.phone]: `${richBlock.calloutTilePhone} minmax(0, 1fr)`,
    },
    columnGap: { default: space.s10, [media.phone]: richBlock.calloutGapPhone },
    marginTop: space.s4,
    marginInline: 0,
    marginBottom: space.s10,
    paddingTop: space.s12,
    paddingRight: space.s14,
    paddingBottom: space.s12,
    paddingLeft: space.s12,
    backgroundColor: "color-mix(in srgb, var(--callout) 6%, transparent)",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  note: {
    "--callout": color.blue,
    "--callout-tile-top": calloutRamp.noteTop,
    "--callout-tile-deep": calloutRamp.noteDeep,
  },
  tip: {
    "--callout": color.green,
    "--callout-tile-top": calloutRamp.tipTop,
    "--callout-tile-deep": calloutRamp.tipDeep,
  },
  important: {
    "--callout": color.purple,
    "--callout-tile-top": calloutRamp.importantTop,
    "--callout-tile-deep": calloutRamp.importantDeep,
  },
  warning: {
    "--callout": color.yellow,
    "--callout-tile-top": calloutRamp.warningTop,
    "--callout-tile-deep": calloutRamp.warningDeep,
  },
  caution: {
    "--callout": color.red,
    "--callout-tile-top": calloutRamp.cautionTop,
    "--callout-tile-deep": calloutRamp.cautionDeep,
  },
  // GlyphTile's plate, since the markup is a string: the gloss over the
  // ramp, a lit rim, a contact shadow and a glow in the deep colour.
  icon: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: {
      default: richBlock.calloutTile,
      [media.phone]: richBlock.calloutTilePhone,
    },
    height: {
      default: richBlock.calloutTile,
      [media.phone]: richBlock.calloutTilePhone,
    },
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    color: color.onTone,
    backgroundImage: calloutRamp.plate,
    boxShadow: calloutRamp.plateShadow,
  },
  glyph: {
    flex: "none",
    filter: calloutRamp.glyphShadow,
  },
  body: { minWidth: 0 },
  title: {
    display: "flex",
    alignItems: "center",
    minHeight: {
      default: richBlock.calloutTile,
      [media.phone]: richBlock.calloutTilePhone,
    },
    marginBottom: space.s2,
    fontSize: text.label,
    fontWeight: weight.strong,
    lineHeight: richBlock.calloutTitleLeading,
    color: "var(--callout)",
  },
});

/** A callout's parts as classes, for one drawn as React (the Docs editor's
 *  node view, components/docs/nodes/CalloutView.tsx). */
export function calloutClasses(kind: CalloutKind) {
  return {
    root: CALLOUT_CLASS[kind],
    icon: classString(styles.icon),
    glyph: classString(styles.glyph),
    body: classString(styles.body),
    title: classString(styles.title),
  };
}

const CALLOUT_CLASS: Record<CalloutKind, string> = {
  note: classString(styles.callout, styles.note),
  tip: classString(styles.callout, styles.tip),
  important: classString(styles.callout, styles.important),
  warning: classString(styles.callout, styles.warning),
  caution: classString(styles.callout, styles.caution),
};

/**
 * The callout's markup around `bodyHtml` (the quote's own markdown). Two
 * hooks stay on it: `md-callout md-callout-<kind>`, which the renderer's
 * tests read, and `md-callout-body`, whose last child (marked's own
 * paragraph or list, which carries no class) drops its bottom margin in
 * styles/blocks.css.
 */
export function calloutMarkup(
  kind: CalloutKind,
  title: string,
  bodyHtml: string,
): string {
  return (
    `<div class="md-callout md-callout-${kind} ${CALLOUT_CLASS[kind]}">` +
    `<span class="${classString(styles.icon)}">` +
    calloutIconMarkup(kind, 16, {
      className: classString(styles.glyph),
      // A weight up from the app's 1.5: white on a bright plate reads thinner.
      strokeWidth: 2,
    }) +
    `</span>` +
    `<div class="md-callout-body ${classString(styles.body)}">` +
    `<div class="${classString(styles.title)}">${title}</div>` +
    bodyHtml +
    `</div></div>\n`
  );
}
