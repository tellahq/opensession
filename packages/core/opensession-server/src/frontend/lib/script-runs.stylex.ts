import * as stylex from "@stylexjs/stylex";

/** Lengths only the script runs flap measures (components/ScriptRunsFlap). */
export const scriptRunsScale = stylex.defineConsts({
  /** The log tail's height before it scrolls: a dozen lines, eight on a
   *  phone, so the flap never pushes the transcript out of view. */
  outputMax: "240px",
  outputMaxPhone: "192px",
});
