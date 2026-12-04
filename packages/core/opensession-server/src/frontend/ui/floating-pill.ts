import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  material,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "./tokens.stylex";

/**
 * The floating pill: "Load all" at the head of a transcript, "Scroll to the
 * bottom" at its foot, the support thread's agent rail, and the loading state
 * each of them swaps to.
 *
 * They float over live content, so they are a lid: an opaque popup surface
 * with the floating ring (--floating-ring, softer than a menu's in light).
 * Glass let the words under a pill read through it wherever the text runs the
 * full column (the support thread), so every floating pill is opaque; one
 * surface, wherever it floats.
 *
 * The padding is asymmetric on purpose. Every pill carries a leading icon,
 * and an icon brings its own whitespace to the edge, so the leading side is
 * 4px shorter to keep the two ends in optical balance.
 */
export const floatingPill = stylex.create({
  pill: {
    display: "inline-flex",
    minHeight: controlHeight.md,
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    paddingInlineStart: space.s10,
    paddingInlineEnd: space.s14,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
    backgroundColor: color.popup,
    "--smooth-ring-color": color.floatingRing,
    boxShadow: `${material.rim}, ${shadow.ringSm}`,
  },
  /**
   * The small quiet form, a reply suggestion: dim ink at medium weight,
   * because it is optional and must not outshout the pills that act. A true
   * pill: at 28px a squircle reads as a blunt lozenge.
   */
  chip: {
    display: "inline-flex",
    height: {
      default: geometry.floatingChip,
      [media.phone]: geometry.floatingChipPhone,
    },
    alignItems: "center",
    gap: space.s6,
    whiteSpace: "nowrap",
    borderRadius: radius.pill,
    paddingInline: { default: space.s12, [media.phone]: space.s14 },
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
      ":focus-visible": color.fg,
    },
    textDecoration: "none",
    backgroundColor: color.popup,
    "--smooth-ring-color": color.floatingRing,
    boxShadow: shadow.ringMd,
    transitionProperty: "color, scale",
  },
  /**
   * A chip that acts rather than offers: the session's next step (Create PR,
   * Merge, Archive) at the front of the reply row. The chip's size, so the
   * row keeps one height, in full ink at strong weight, so it reads as the
   * thing to press beside the optional replies.
   */
  action: {
    color: color.fg,
    fontWeight: weight.strong,
  },
  /**
   * A split chip (`ui/floating-split-button`): an action and the chevron
   * holding its alternatives in one capsule, so the chevron reads as part of
   * the action rather than a loose glyph beside it. The capsule is the
   * `action` chip's surface and size; each half is its own button with its
   * own hover wash, split by a hairline.
   */
  split: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "stretch",
    height: {
      default: geometry.floatingChip,
      [media.phone]: geometry.floatingChipPhone,
    },
    borderRadius: radius.pill,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
    backgroundColor: color.popup,
    "--smooth-ring-color": color.floatingRing,
    boxShadow: shadow.ringMd,
    pointerEvents: "auto",
  },
  splitPart: {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    margin: 0,
    borderWidth: 0,
    backgroundColor: color.transparent,
    color: "inherit",
    font: "inherit",
    whiteSpace: "nowrap",
    cursor: { default: "pointer", ":disabled": "default" },
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      inset: 0,
      borderRadius: "inherit",
      backgroundColor: {
        default: "transparent",
        ":hover": { default: null, [media.hover]: color.hover },
        ":active": color.pressed,
        ":is([data-popup-open])": color.hover,
      },
      transitionProperty: "background-color",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
  splitMain: {
    borderStartStartRadius: radius.pill,
    borderEndStartRadius: radius.pill,
    paddingInlineStart: { default: space.s12, [media.phone]: space.s14 },
    paddingInlineEnd: { default: space.s10, [media.phone]: space.s12 },
  },
  /** The chevron half: its own 40px segment on a phone, a thumb's target. */
  splitMore: {
    justifyContent: "center",
    borderStartEndRadius: radius.pill,
    borderEndEndRadius: radius.pill,
    color: color.dim,
    paddingInline: { default: space.s8, [media.phone]: 0 },
    width: { default: null, [media.phone]: controlHeight.xl },
  },
  splitDivider: {
    flexShrink: 0,
    width: stroke.hairline,
    marginBlock: { default: space.s6, [media.phone]: space.s8 },
    backgroundColor: color.line,
  },
  /** A bare spinner ring carries no side bearing, so it asks for 2px more. */
  loading: { gap: space.s8 },
  /** The glyph-only form: a 32px circle. */
  icon: {
    display: "inline-flex",
    width: controlHeight.md,
    height: controlHeight.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    color: color.fg,
    backgroundColor: color.popup,
    "--smooth-ring-color": color.floatingRing,
    boxShadow: `${material.rim}, ${shadow.ringSm}`,
  },
  /** An `icon` circle as a 44px touch target (the phone's scroll arrow
   *  beside Next up). */
  iconTouch: { width: controlHeight.touch, height: controlHeight.touch },
  /**
   * The pinned prompt a long turn answers (StickyActivePrompt): the person's
   * bubble in short, one line, right-aligned on the column. Regular weight,
   * since it quotes their words rather than naming an action.
   */
  prompt: {
    display: "inline-flex",
    minWidth: 0,
    maxWidth: geometry.stickyPromptMaxWidth,
    borderRadius: radius.capsule,
    paddingInline: space.s14,
    paddingBlock: space.s6,
    textAlign: "left",
    fontSize: text.label,
    color: color.fg,
    backgroundColor: color.bubbleUser,
    boxShadow: shadow.sm,
  },
  /**
   * The pressable form. The hover wash paints on `::before` so it layers
   * over the surface instead of replacing it, following the pill's corner.
   * `::after` is the hit target, a few pixels past the visible edge; it
   * paints nothing.
   */
  pressable: {
    position: "relative",
    cursor: "pointer",
    transitionProperty: "scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: { default: null, ":active": motion.pressScale },
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      inset: 0,
      borderRadius: "inherit",
      ["cornerShape"]: "inherit",
      backgroundColor: {
        default: "transparent",
        ":hover": { default: null, [media.hover]: color.hover },
      },
      transitionProperty: "background-color",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
    "::after": {
      content: "''",
      position: "absolute",
      inset: `calc(-1 * ${space.s4})`,
    },
  },
  /** The circle's hit target reaches 2px further: it is smaller. */
  pressableWide: {
    "::after": { inset: `calc(-1 * ${space.s6})` },
  },
});
