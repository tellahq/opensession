import * as stylex from "@stylexjs/stylex";
import { srOnly } from "./composer.stylex";
import { stroke } from "../ui/tokens.stylex";

/**
 * Small StyleX styles the composer and new-session components share: text
 * kept for a screen reader, and one line that ends in an ellipsis.
 */
export const composerSx = stylex.create({
  /** Drawn nowhere, read aloud (Tailwind's `sr-only`). */
  srOnly: {
    position: "absolute",
    width: stroke.hairline,
    height: stroke.hairline,
    padding: 0,
    margin: srOnly.margin,
    overflow: "hidden",
    clip: "rect(0, 0, 0, 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  /** One line, ending in an ellipsis. */
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});
