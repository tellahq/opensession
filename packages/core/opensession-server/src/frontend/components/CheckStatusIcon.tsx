import * as stylex from "@stylexjs/stylex";
import { Spinner } from "../ui/spinner";
import { space } from "../ui/tokens.stylex";
import type { CheckVisual } from "../lib/pr-checks";

export function CheckStatusIcon({ kind }: { kind: CheckVisual }) {
  if (kind === "pending")
    return (
      // The 16px glyph box of its siblings, with the ring inside it.
      <span {...stylex.props(styles.box)} aria-hidden>
        <Spinner />
      </span>
    );
  if (kind === "success")
    return (
      <svg {...stylex.props(styles.glyph)} viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="8" fill="currentColor" />
        <path
          d="M4.4 8.3l2.3 2.3 4.9-4.9"
          fill="none"
          stroke="#fff"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  if (kind === "failure")
    return (
      <svg {...stylex.props(styles.glyph)} viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="8" fill="currentColor" />
        <path
          d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2"
          stroke="#fff"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  return (
    <svg {...stylex.props(styles.glyph)} viewBox="0 0 16 16" aria-hidden>
      <circle
        cx="8"
        cy="8"
        r="7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray="2.4 2.2"
      />
    </svg>
  );
}

const styles = stylex.create({
  box: {
    display: "flex",
    width: space.s16,
    height: space.s16,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    display: "block",
    width: space.s16,
    height: space.s16,
  },
});
