import type * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { field } from "../ui/field-styles";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

export type ModelPickerTriggerVariant = "pill" | "menu-row" | "field" | "hero";

const OPEN = ":is([data-popup-open])";

const styles = stylex.create({
  /** The menu-row trigger: the full-width model row in session info. */
  menuRow: {
    display: "flex",
    width: "100%",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    whiteSpace: "nowrap",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.lineStrong,
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
      [OPEN]: color.hover,
    },
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.fg },
      [OPEN]: color.fg,
    },
  },
  /** The hero trigger: the model name centred under a new-session input. */
  hero: {
    display: "inline-flex",
    minHeight: controlHeight.touch,
    minWidth: 0,
    maxWidth: "100%",
    cursor: "pointer",
    alignItems: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    borderStyle: "solid",
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
      [OPEN]: color.hover,
    },
    paddingInline: space.s6,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
      [OPEN]: color.fg,
    },
    transitionProperty: "color, background-color, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: { default: null, ":active": motion.pressScale },
  },
  /** The pill: its caller's palette pill (`xstyle`) supplies the shape. */
  pill: {
    borderColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.transparent },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
});

/**
 * The control that opens the model menu, in each of the shapes the picker
 * takes: a composer pill, a settings field, a session-info row, or the
 * new-session hero line. The model menu renders its trigger as this
 * (`render={<ModelPickerTrigger … />}`), so the look lives here rather than
 * on the trigger. A pill's caller passes its pill as `xstyle`, merged in the
 * same call so the two settle by argument order.
 */
export function ModelPickerTrigger({
  variant,
  xstyle,
  className,
  ...props
}: React.ComponentProps<"button"> & {
  variant: ModelPickerTriggerVariant;
  xstyle?: stylex.StyleXStyles;
}) {
  const own = stylex.props(
    focusStyles.ring,
    variant === "menu-row"
      ? styles.menuRow
      : variant === "field"
        ? [field.base, field.md, field.trigger, field.triggerWithIcon]
        : variant === "hero"
          ? styles.hero
          : styles.pill,
    xstyle,
  ).className;
  return (
    <ListRow
      variant="bare"
      // Base UI's trigger merges its own class names in through `className`.
      className={className ? `${own ?? ""} ${className}` : own}
      {...props}
    />
  );
}
