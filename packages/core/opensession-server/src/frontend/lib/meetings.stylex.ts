import * as stylex from "@stylexjs/stylex";

/** Lengths only the meeting notes views measure (components/Meetings.tsx,
 *  components/channels/MeetingsTab.tsx). */
export const meetingsGeometry = stylex.defineConsts({
  /** A note open beside its list: a thread's column, a little wider for
   *  the summary's lists. */
  noteWidth: "min(480px, 48%)",
  /** The note's scroll end, clear of a phone's home indicator. */
  noteEndPad: "max(24px, env(safe-area-inset-bottom))",
  /** The empty state's sentence, kept to a readable measure. */
  emptyWidth: "384px",
  /** How far each face in a note's pile tucks under the one before. */
  faceTuck: "-6px",
});
