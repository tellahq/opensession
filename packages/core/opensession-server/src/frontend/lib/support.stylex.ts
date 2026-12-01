import * as stylex from "@stylexjs/stylex";

/** Lengths only the Support ticket measures. */
export const supportPhone = stylex.defineConsts({
  /** The thread's top, clear of the phone's floating glass bar and the fade
   *  under it, which the thread scrolls beneath like a transcript. */
  belowBar: "calc(var(--header-h) + 16px)",
  /** The resting reply capsule, clear of the home indicator. */
  replyPadBottom: "max(8px, env(safe-area-inset-bottom, 0px))",
});
