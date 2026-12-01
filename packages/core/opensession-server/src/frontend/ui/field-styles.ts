import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  motion,
  opacity,
  radius,
  shadow,
  space,
  text,
} from "./tokens.stylex";

/** An `<input>`, as opposed to a textarea or a native select sharing the
 *  field. Zero specificity on the element part, like the class it replaces. */
const INPUT = ":where(input)";

/**
 * The field well every text input, textarea, native select and select
 * trigger shares: the soft `control` corner (a field is a well, a button is a
 * capsule), a filled well with no outline, and Button's heights step for step.
 *
 * The fill is the translucent hover ink, so one value reads as a well on the
 * page, a card or a popup alike. It deepens under the pointer and while you
 * type in it; focus draws no ring and no accent edge, since the deeper fill
 * and the caret already say where typing goes. The border stays as a
 * transparent hairline so a field's box is the same as it always was.
 */
// At phone width every field is the 44px touch height, the same height
// every Button takes there, so a field and its button sit level in a row,
// and its text is the phone input size, which keeps iOS from zooming in
// on focus.
export const field = stylex.create({
  base: {
    width: "100%",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: color.transparent,
    backgroundColor: {
      default: color.hover,
      ":hover": { default: null, [media.hover]: color.pressed },
      ":focus": color.pressed,
      ":disabled": color.hover,
    },
    color: { default: color.fg, "::placeholder": color.faint },
    outlineStyle: "none",
    cursor: { default: null, ":disabled": "default" },
    opacity: { default: null, ":disabled": opacity.disabled },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    // One line in a box of the step's height centres an input's text in
    // Chromium and WebKit alike (each size sets the matching line height).
    // Textareas and native selects keep their own.
    paddingBlock: { default: null, [INPUT]: space.s0 },
  },
  sm: {
    minHeight: {
      default: controlHeight.sm,
      [media.phone]: controlHeight.touch,
    },
    height: {
      default: null,
      [INPUT]: {
        default: controlHeight.sm,
        [media.phone]: controlHeight.touch,
      },
    },
    paddingInline: space.s8,
    fontSize: { default: text.label, [media.phone]: text.inputPhone },
    lineHeight: { default: leading.small, [INPUT]: leading.none },
  },
  md: {
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    height: {
      default: null,
      [INPUT]: {
        default: controlHeight.md,
        [media.phone]: controlHeight.touch,
      },
    },
    paddingInline: space.s10,
    fontSize: { default: text.label, [media.phone]: text.inputPhone },
    lineHeight: { default: leading.label, [INPUT]: leading.none },
  },
  lg: {
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    height: {
      default: null,
      [INPUT]: {
        default: controlHeight.lg,
        [media.phone]: controlHeight.touch,
      },
    },
    paddingInline: space.s12,
    fontSize: { default: text.body, [media.phone]: text.inputPhone },
    lineHeight: { default: leading.body, [INPUT]: leading.none },
  },
  /**
   * A label renamed where it stands (a tab, a header title): no height of its
   * own, the host's type and line, and the well's fill, which its negative
   * margin keeps from moving the row. The host sets the type and the width.
   */
  inline: {
    width: "auto",
    marginBlock: `calc(-1 * ${space.s2})`,
    borderRadius: radius.md,
    paddingInline: space.s4,
    paddingBlock: geometry.hairline,
    font: "inherit",
    color: "inherit",
    resize: "none",
  },
  /** Multi-line entry, padded like a paragraph. */
  textarea: { resize: "vertical", paddingBlock: space.s8 },
  /** A native select. */
  select: { cursor: { default: "pointer", ":disabled": "default" } },
  /**
   * The field-shaped trigger `ui/select` and `ui/combobox` share. The chevron
   * sits in flow in its own grid column, so the field's padding is what
   * separates it from the edge. It lifts slightly under the pointer; an open
   * popup reads like focus, with the deeper fill carrying that state.
   */
  trigger: {
    display: "inline-grid",
    cursor: { default: "pointer", ":disabled": "default" },
    alignItems: "center",
    gap: space.s8,
    paddingRight: space.s8,
    textAlign: "left",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    transitionProperty: "background-color, box-shadow",
    backgroundColor: {
      default: color.hover,
      ":enabled:hover": { default: null, [media.hover]: color.pressed },
      ":focus": color.pressed,
      ":is([data-popup-open])": color.pressed,
    },
    boxShadow: {
      default: null,
      ":enabled:hover": { default: null, [media.hover]: shadow.xs },
    },
  },
  triggerWithIcon: { gridTemplateColumns: "auto minmax(0, 1fr) auto" },
  // The trigger's parts. Every child sits on row 1 so the `sizeTo` copies
  // stack under the value and widen the column instead of the row.
  triggerIcon: {
    display: "flex",
    gridColumnStart: 1,
    gridRowStart: 1,
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.dim,
  },
  triggerLabel: {
    gridRowStart: 1,
    gridColumnStart: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  /** The label after a leading icon. */
  triggerLabelAfterIcon: { gridColumnStart: 2 },
  /** A width-reserving copy of an option the trigger can show. */
  triggerSizer: { visibility: "hidden" },
  triggerChevron: {
    gridRowStart: 1,
    gridColumnStart: 2,
    flexShrink: 0,
    color: color.faint,
  },
  triggerChevronAfterIcon: { gridColumnStart: 3 },
});
