import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  leading,
  material,
  media,
  motion,
  opacity,
  radius,
  space,
} from "./tokens.stylex";

/**
 * The send disc: the one filled control in a composer and the one place a
 * circle is right. It is the only control whose whole job is "commit this",
 * and roundness keeps a full-strength fill from feeling heavy. 32px, 40px on
 * a phone. Pair `disc` with a plate: `send` or `stop`.
 */
export const sendDisc = stylex.create({
  disc: {
    display: "inline-flex",
    width: { default: controlHeight.md, [media.phone]: controlHeight.xl },
    height: { default: controlHeight.md, [media.phone]: controlHeight.xl },
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    lineHeight: leading.none,
    cursor: { default: null, ":disabled": "default" },
    opacity: { default: null, ":disabled": opacity.disabled },
    scale: { default: null, ":enabled:active": material.pressScale },
    backgroundImage: `${material.plateLight}, ${material.discGloss}`,
    transitionProperty: "background-color, border-color, color, filter, scale",
    transitionDuration: `${motion.micro}, ${motion.micro}, ${motion.micro}, ${motion.micro}, ${material.pressDuration}`,
    transitionTimingFunction: `${motion.ease}, ${motion.ease}, ${motion.ease}, ${motion.ease}, ${material.pressEase}`,
  },
  /** Send, queue and steer share one accent plate; the glyph says which. */
  send: {
    backgroundColor: {
      default: color.accent,
      ":enabled:hover": { default: null, [media.hover]: color.accentHover },
    },
    color: color.onAccent,
    boxShadow: `${material.plateRim}, ${material.accentGlow}`,
  },
  /** Stop: the only full-strength red plate. */
  stop: {
    backgroundColor: color.red,
    color: color.onRed,
    boxShadow: `${material.plateRim}, ${material.redGlow}`,
    filter: {
      default: null,
      ":enabled:hover": { default: null, [media.hover]: "brightness(110%)" },
    },
  },
  /** A bar of 44px touch targets (the new-session palette on a phone). */
  touch: {
    width: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.md, [media.phone]: controlHeight.touch },
  },
  /** Inside the phone's resting pill a 40px disc is a blob beside hairline
   *  glyphs. Keep the target, shrink the fill: padding plus a content-box
   *  background paints a 32px disc without moving the hit area. */
  inset: {
    backgroundClip: { default: null, [media.phone]: "content-box" },
    padding: { default: null, [media.phone]: space.s4 },
    // A shadow follows the border box, not the clipped fill, so the rim and
    // glow would ring the target rather than the disc.
    boxShadow: { default: null, [media.phone]: "none" },
  },
});
