import * as stylex from "@stylexjs/stylex";
import type { Styles } from "../ui/sx";
import { color, corner, media, radius } from "../ui/tokens.stylex";
import { docsTreeRowMarker } from "./docs.stylex";
import { sidebarRowStyles } from "./sidebar-classes";

const styles = stylex.create({
  action: {
    display: "inline-flex",
    // ui-audit-keep: a tree row's add and options wait for the pointer, as in every page tree; touch shows the options at rest and long lists stay quiet.
    visibility: {
      default: "hidden",
      [stylex.when.ancestor(":hover", docsTreeRowMarker)]: {
        default: null,
        [media.hover]: "visible",
      },
      [stylex.when.ancestor(":focus-within", docsTreeRowMarker)]: "visible",
      [media.touch]: "visible",
    },
  },
  /** The options stay up while their menu is open. */
  actionOpen: {
    // ui-audit-keep: a tree row's add and options wait for the pointer, as in every page tree; touch shows the options at rest and long lists stay quiet.
    visibility: {
      default: "hidden",
      [stylex.when.ancestor(":hover", docsTreeRowMarker)]: {
        default: null,
        [media.hover]: "visible",
      },
      [stylex.when.ancestor(":focus-within", docsTreeRowMarker)]: "visible",
      // The trigger inside carries the open state: a `:has()` on the
      // options themselves, never on the row (styles/has-selectors.test.ts).
      ":has([data-popup-open])": "visible",
      [media.touch]: "visible",
    },
  },
  /** A phone leaves adding to the options menu. */
  actionDesktop: {
    display: { default: "inline-flex", [media.phone]: "none" },
  },
  chevron: {
    position: "absolute",
    inset: 0,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    // ui-audit-keep: the chevron swaps in for the page glyph under the pointer, as in the sidebar's group headings.
    visibility: {
      default: "hidden",
      [stylex.when.ancestor(":hover", docsTreeRowMarker)]: {
        default: null,
        [media.hover]: "visible",
      },
    },
  },
  /** The glyph the chevron takes the place of. */
  glyphSwapped: {
    visibility: {
      default: null,
      [stylex.when.ancestor(":hover", docsTreeRowMarker)]: {
        default: null,
        [media.hover]: "hidden",
      },
    },
  },
});

/** A page or folder row in a Docs tree: the sidebar's rail row, with room
 *  for its two trailing actions. */
export function docsTreeRowStyles(active: boolean): Styles {
  return sidebarRowStyles({ layout: "rail", chips: 2, selected: active });
}

/** The box around a tree row's trailing ⋯: it reveals with the row and
 *  stays while its menu is open. */
export const DOCS_TREE_OPTIONS: Styles = [styles.action, styles.actionOpen];

/** The box around a tree row's trailing +, which a phone leaves to the
 *  options menu. */
export const DOCS_TREE_ADD: Styles = [styles.action, styles.actionDesktop];

/** The expand chevron that takes the glyph's place under the pointer. */
export const DOCS_TREE_CHEVRON: Styles = styles.chevron;

/** The page glyph, hidden while the chevron stands in for it. */
export const DOCS_TREE_GLYPH_SWAPPED: Styles = styles.glyphSwapped;
