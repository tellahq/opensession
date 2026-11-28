import * as stylex from "@stylexjs/stylex";
import {
  color,
  geometry,
  layer,
  leading,
  media,
  motion,
  space,
  text,
} from "./tokens.stylex";

/**
 * The composer's own parts: the draft field, the toolbar row under it and
 * where its hand-built menus float. The session composer and the Plain reply
 * panel share them.
 */
export const composer = stylex.create({
  /** The draft field. The code and completion mirrors behind it take the same
   *  style, which is what keeps them glyph-identical with the field. */
  field: {
    display: "block",
    maxHeight: {
      default: geometry.composerFieldMax,
      [media.phone]: geometry.composerFieldMaxPhone,
    },
    minHeight: 0,
    width: "100%",
    resize: "none",
    borderStyle: "none",
    backgroundColor: "transparent",
    fontSize: { default: text.body, [media.phone]: text.inputPhone },
    lineHeight: leading.body,
    outline: "none",
    paddingInline: 0,
    paddingTop: space.s2,
    paddingBottom: space.s4,
  },
  /** In the phone's resting pill the field is one row in a 4px-inset box: it
   *  carries the side breathing room and no vertical padding. */
  fieldMinimized: { paddingInline: space.s4, paddingBlock: 0 },
  /** The row under the draft: "+", the mode marker, the model pill, the mic
   *  and the send disc. */
  toolbar: {
    position: "relative",
    marginTop: { default: space.s10, [media.phone]: space.s6 },
    display: "flex",
    alignItems: "center",
    gap: { default: space.s8, [media.phone]: space.s6 },
  },
  /** The seam a scrolling draft earns: a hairline at the field's floor, shown
   *  only while text sits below it (`data-scroll-under`, written by the
   *  composer's scroll handler). It bleeds to the box's inner edges and hangs
   *  at the field's edge, the toolbar's whole top margin up, so the controls
   *  keep the gap. A pseudo-element, so appearing never moves the toolbar. */
  toolbarDivider: {
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      insetInline: {
        default: `calc(-1 * ${space.s14})`,
        [media.phone]: `calc(-1 * ${space.s12})`,
      },
      top: {
        default: `calc(-1 * ${space.s10})`,
        [media.phone]: `calc(-1 * ${space.s6})`,
      },
      height: geometry.hairline,
      backgroundColor: color.divider,
      opacity: { default: 0, ":is([data-scroll-under])": 1 },
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
  /** The phone's resting pill lifts the toolbar's buttons into the
   *  composer's own row, so the field can sit between "+" and send. */
  toolbarMinimized: { display: "contents" },
  /** Where the "+" and send-later menus float: above their trigger, over the
   *  page chrome. Hand-built only because a Base UI menu would take focus and
   *  drop the phone keyboard. */
  menu: {
    position: "absolute",
    bottom: `calc(100% + ${space.s6})`,
    zIndex: layer.chrome,
  },
  /** The send-later menu hangs off its trigger's right edge. */
  menuRight: { right: 0 },
  /** The "+" sits at the toolbar's left, so its menu grows rightward from the
   *  composer's outer left edge, not the button's. */
  menuLeft: { left: `calc(-1 * ${geometry.composerInsetLeft})` },
});
