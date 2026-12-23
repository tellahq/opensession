import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  media,
  motion,
  radius,
  space,
} from "./tokens.stylex";

/**
 * A row of a page's list (Docs, Goals, Automations, Tasks): its text sits on
 * the page title's edge and its last value on the header action's, and only
 * its hover wash runs past them. The outdent and the padding that pays it back
 * are one style, so a list cannot take one without the other.
 *
 * A row that is one action is `<ListRow variant="page">`. A row that holds
 * more than one control spreads this on its own element instead.
 *
 * The hairline between rows is inset to the text. Each row but the first draws
 * the one above it, whether it is the list's child or fills an `<li>`, so the
 * rows need a list element of their own. `lit` goes on a
 * row that opens something: the hairlines clear around it under the pointer,
 * so its wash reads as one slab.
 */
export const pageRowStyles = stylex.create({
  row: {
    position: "relative",
    display: "flex",
    width: `calc(100% + 2 * ${space.s12})`,
    minWidth: 0,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    alignItems: "center",
    gap: space.s12,
    marginInline: `calc(-1 * ${space.s12})`,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s12,
    paddingBlock: space.s12,
    textAlign: "left",
    "::before": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      insetInline: space.s12,
      top: 0,
      height: geometry.hairline,
      backgroundColor: color.line,
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
    ":is(:first-child:not(li > *), li:first-child > *)::before": { opacity: 0 },
  },
  lit: {
    ":hover::before": { opacity: { default: null, [media.hover]: 0 } },
    ":is(:hover + *, li:hover + li > *)::before": {
      opacity: { default: null, [media.hover]: 0 },
    },
  },
});
