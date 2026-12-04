import type { CSSProperties } from "react";
import * as stylex from "@stylexjs/stylex";
import { sx, type Styles } from "./sx";
import { space } from "./tokens.stylex";

const BAND =
  "linear-gradient(90deg, transparent 25%, black 45%, black 55%, transparent 75%)";

// The masked window and its duplicate text move in opposite directions: the
// transforms cancel for the glyphs, so they stay registered with the label
// while the mask crosses it on a compositor layer, with no repaint per frame.
const sweepWindow = stylex.keyframes({
  from: { transform: "translateX(-100%)" },
  to: { transform: "translateX(100%)" },
});
const sweepCopy = stylex.keyframes({
  from: { transform: "translateX(100%)" },
  to: { transform: "translateX(-100%)" },
});

const styles = stylex.create({
  root: { position: "relative", display: "inline-block", contain: "paint" },
  highlight: {
    pointerEvents: "none",
    position: "absolute",
    inset: space.s0,
    userSelect: "none",
    color: "var(--text-shimmer-highlight)",
    maskImage: BAND,
    maskRepeat: "no-repeat",
    maskSize: "100% 100%",
    willChange: "transform",
  },
  copy: { display: "block", width: "100%", willChange: "transform" },
  /** One line with an ellipsis; the band's copy of the words truncates too,
   *  so the sweep never uncovers the glyphs the ellipsis hides. */
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const sweepAnimation: CSSProperties = {
  animationName: sweepWindow,
  animationDuration: "var(--text-shimmer-duration, 2s)",
  animationTimingFunction: "var(--text-shimmer-easing, linear)",
  animationDelay: "var(--text-shimmer-delay, 0s)",
  animationIterationCount: "infinite",
  animationFillMode: "both",
};

const copyAnimation: CSSProperties = {
  ...sweepAnimation,
  animationName: sweepCopy,
};

/**
 * A compositor-only highlight sweep over a short text label.
 *
 * The masked window and its text copy move in opposite directions, so the
 * duplicate glyphs stay registered with the visible label while only the mask
 * travels. Both animations change `transform`, avoiding the per-frame paint
 * caused by animating a clipped gradient's background position.
 */
export function TextShimmer({
  children,
  truncate = false,
  className,
  xstyle,
}: {
  children: string;
  /** Hold to one line with an ellipsis, the sweep included. */
  truncate?: boolean;
  className?: string;
  /** StyleX merged last in the primitive's own stylex.props call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
}) {
  return (
    <span
      {...sx([styles.root, truncate && styles.truncate, xstyle], className)}
      data-text-shimmer=""
    >
      <span>{children}</span>
      <span
        aria-hidden="true"
        {...stylex.props(styles.highlight)}
        style={sweepAnimation}
      >
        <span
          {...stylex.props(styles.copy, truncate && styles.truncate)}
          style={copyAnimation}
        >
          {children}
        </span>
      </span>
    </span>
  );
}
