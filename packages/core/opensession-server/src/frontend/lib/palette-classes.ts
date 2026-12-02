import * as stylex from "@stylexjs/stylex";
import { picker } from "./composer.stylex";
import {
  color,
  controlHeight,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

/**
 * Shared StyleX styles for the `palette-*` family: the model/effort
 * pill that the composer toolbar and the new-session palette footer both
 * build their rows out of. Their quiet icon button is `PaletteIconButton`
 * (ui/palette-icon-button).
 *
 * Pass them as the trigger's `xstyle`, with the caller's own metrics after
 * them in the same list, so a caller's value replaces the one it overrides.
 */

/* ── The model/effort pill ────────────────────────────────────────
   ModelEffortSelect's trigger, in the composer toolbar and in the new-session
   palette footer. It stays a pill: it is a text readout you can change, not a
   plate you press.

   A round pill, not a squircle: this control has never been one (the
   stylesheet said a bare `border-radius: 999px` with no `corner-shape`), so
   it says `cornerShape: round` rather than taking the squircle.

   The border is transparent: a quiet pill, no outline at rest, a hover wash
   only. */
export const paletteStyles = stylex.create({
  pill: {
    position: "relative",
    display: "inline-flex",
    minHeight: controlHeight.md,
    maxWidth: picker.pillMaxWidth,
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.transparent,
    paddingInline: space.s12,
    paddingBlock: space.s4,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty: "background, border-color, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    cursor: { default: null, ":disabled": "default" },
    opacity: { default: null, ":disabled": picker.quiet },
  },
});
