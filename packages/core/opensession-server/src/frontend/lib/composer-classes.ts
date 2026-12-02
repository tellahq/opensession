import * as stylex from "@stylexjs/stylex";
import { composerBox as box } from "./composer.stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
} from "../ui/tokens.stylex";

/**
 * The composer box: the session composer, the Plain reply panel and the
 * new-session card wear it. The rest of the composer family is StyleX in
 * `ui/`: the field, toolbar and menu placement (ui/composer-styles), the flaps
 * (ui/composer-flap), the send disc (ui/send-disc) and the file chips
 * (ui/file-chip).
 *
 * `.composer` stays on the session composer's markup as a hook: the Glass
 * material repaints the box from base-material.css, and a phone gives it round
 * ends from base-platform.css.
 */
export const composerBoxStyles = stylex.create({
  /** The box. Its desktop edge is the soft ring tier tinted to the
   *  composer's border; Motion animates its radius between the two shapes
   *  below. */
  box: {
    position: "relative",
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: {
      default: color.composerLine,
      [media.desktop]: color.transparent,
    },
    backgroundColor: box.surface,
    boxShadow: { default: box.shadow, [media.desktop]: box.ringSoft },
    transitionProperty: "border-color, box-shadow",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** Resting/expanded box. `--composer-inset-left` is read by the "+" menu to
   *  line its left edge up with the composer's outer edge rather than the
   *  button's, so it travels with the padding it describes. */
  expanded: {
    borderRadius: radius.composer,
    ["cornerShape"]: corner.squircle,
    paddingInline: { default: space.s14, [media.phone]: space.s12 },
    paddingTop: { default: space.s14, [media.phone]: space.s10 },
    paddingBottom: space.s10,
    "--composer-inset-left": {
      default: box.insetExpanded,
      [media.phone]: box.insetExpandedPhone,
    },
  },
  /** Phone resting pill: one row, even 4px inset, held well clear of the
   *  screen edges. The inset is wider than the expanded box's on purpose: at
   *  rest the composer is a short capsule floating over the transcript, and
   *  running it edge to edge made it read as a bar rather than a pill. The
   *  internal padding stays at 4px, so the pill gets smaller through width,
   *  not tighter spacing. Matches the native iOS composer, which steps its
   *  resting pill in by the same 8pt on each side.
   *
   *  Motion animates the radius between this and the expanded box; the value
   *  is here so a first paint (and any non-animated host) lands on the same
   *  shape. A squircle capsule; at phone width base-platform.css rounds the
   *  ends of the session composer's `.composer` like an iOS field. */
  minimized: {
    marginInline: space.s14,
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    padding: space.s4,
    "--composer-inset-left": box.insetMinimized,
  },
  /** A mode's tint over the whole box (note mode, Ask on the new-session
   *  card): a pseudo-element under the box's children, so the tint sits on
   *  the surface and fades in and out with it intact. The box isolates, so
   *  the layer at z -1 paints over its fill and under everything in it. The
   *  host sets the tint as `--composer-wash`. */
  wash: {
    isolation: "isolate",
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      inset: 0,
      zIndex: -1,
      borderRadius: "inherit",
      ["cornerShape"]: "inherit",
      backgroundColor: box.wash,
      opacity: 0,
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
  washOn: { "::before": { opacity: 1 } },
});

/** The box as class strings, for a host outside this area that still
 *  composes it with its own classes (the Plain reply panel). */
export const composerBox = classString(composerBoxStyles.box);
export const composerBoxExpanded = classString(composerBoxStyles.expanded);
export const composerBoxMinimized = classString(composerBoxStyles.minimized);
