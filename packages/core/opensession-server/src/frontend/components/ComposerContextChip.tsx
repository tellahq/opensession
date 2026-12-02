import React from "react";
import { motion } from "motion/react";
import * as stylex from "@stylexjs/stylex";
import { chip as chipGeometry } from "../lib/composer.stylex";
import {
  color,
  opacity,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { duration, ease } from "../ui/motion";
import { Tooltip } from "../ui/tooltip";
import { ChipRemove } from "../ui/chip-remove";

const styles = stylex.create({
  chip: {
    display: "inline-flex",
    height: chipGeometry.height,
    maxWidth: "100%",
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    paddingInline: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
  },
  glyph: { display: "inline-flex", flexShrink: 0, alignItems: "center" },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  meta: { flexShrink: 0, fontWeight: weight.regular, color: color.faint },
  /** Two boxes, because the chip is what changes the composer's height. */
  collapse: { overflow: "hidden" },
  arrival: { marginBottom: space.s4, display: "flex", transformOrigin: "left" },
});

/** Per-tone colour. Neutral keeps an edge against the plain composer. Note
 *  and Ask use their tinted fills alone for cleaner labels on the matching
 *  composer washes. */
const tones = stylex.create({
  neutralBox: {
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: tint.line60,
    backgroundColor: color.page,
    color: color.fg,
  },
  neutralIcon: { color: color.faint, opacity: opacity.glyphMuted },
  noteBox: { backgroundColor: tint.yellowTint16, color: color.yellow },
  noteIcon: { color: color.yellow },
  askBox: { backgroundColor: tint.green16, color: color.green },
  askIcon: { color: color.green },
});
const CHIP_TONE = {
  neutral: { box: tones.neutralBox, icon: tones.neutralIcon },
  note: { box: tones.noteBox, icon: tones.noteIcon },
  ask: { box: tones.askBox, icon: tones.askIcon },
};

/**
 * The row of context that sits directly above the composer's field: a small
 * pill naming something attached to the next send, with an ✕ that detaches it.
 *
 * Three things live here: the transcript selection ("Selected text"), note
 * mode ("Team note") and ask mode ("Ask"). They are the same object as
 * far as a reader is concerned, *this composer is not in its ordinary state,
 * and here is what that state is*, so they share one shape rather than each
 * inventing a marker. That is also what keeps two tinted surfaces apart: the
 * wash says something is different, the chip says which, and no state paints
 * the box without naming itself here.
 *
 * The ✕ is optional, because it has to be honest. Ask mode's exit cuts a
 * worktree and only the server can say whether this session may promote at
 * all; where it cannot, the chip renders as a label with no ✕ rather than
 * offering an exit that does not exist.
 */
export function ComposerContextChip({
  icon,
  label,
  meta,
  title,
  tone = "neutral",
  onRemove,
  removeLabel,
  disabled,
}: {
  /** Leading glyph, sized by the caller (15px is the house size here). */
  icon: React.ReactNode;
  label: string;
  /** Optional compact detail shown after the label, e.g. "+20 lines". */
  meta?: string;
  /** Text shown in the shared tooltip instead of a native `title` popup. */
  title?: string;
  /** `note` and `ask` tint the pill, because each sits on a surface that is
   *  already tinted in its own ink: a neutral chip on the yellow or green
   *  writing surface reads as a hole in it rather than as a label on it. */
  tone?: keyof typeof CHIP_TONE;
  /** Omit to render the chip as a label. See the note on the ✕ above. */
  onRemove?: () => void;
  /** Accessible name for the ✕: "Remove selected text", "Leave note mode". */
  removeLabel?: string;
  disabled?: boolean;
}) {
  const colours = CHIP_TONE[tone];
  const chip = (
    <div {...stylex.props(styles.chip, colours.box)}>
      {/* No optical nudge on either glyph. Every icon this chip carries is
			    drawn on the shared 24 grid with its ink centred (IconEye, IconNote,
			    IconX all span 4.75-19.25 about y=12), and a brand tile is a solid
			    square, so a translate here only pushes the mark off the row's
			    centre: measured, it sat 1px below while the label's ink sat 0.5px
			    above, which is the 1.5px step you can see at Retina. */}
      <span {...stylex.props(styles.glyph, colours.icon)}>{icon}</span>
      <span {...stylex.props(styles.label)}>{label}</span>
      {meta && <span {...stylex.props(styles.meta)}>{meta}</span>}
      {onRemove && (
        <ChipRemove
          onClick={onRemove}
          disabled={disabled}
          label={removeLabel}
        />
      )}
    </div>
  );
  return (
    // Two boxes, because the chip is what changes the composer's height and
    // the composer no longer animates its own size (see the note on the box
    // in Composer.tsx). The outer one collapses its height, so the composer
    // grows and shrinks with the chip on every frame rather than snapping
    // once the ✕ has already faded the chip out; `overflow-hidden` both clips
    // the collapse and keeps the inner margin inside the measured height. The
    // inner one carries the chip's own arrival.
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ type: "tween", duration: duration.base, ease }}
      {...stylex.props(styles.collapse)}
    >
      <motion.div
        initial={{ y: 2, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: "tween", duration: duration.micro, ease }}
        {...stylex.props(styles.arrival)}
      >
        {title ? <Tooltip label={title}>{chip}</Tooltip> : chip}
      </motion.div>
    </motion.div>
  );
}
