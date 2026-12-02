import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { sx, type Styles } from "./sx";
import { geometry, motion, opacity, space } from "./tokens.stylex";

/**
 * The waiting spinner: an arc that chases its own tail, for anything that is
 * fetching, uploading or preparing.
 *
 * It is deliberately not the PixelSpinner. That one is the app's *generating*
 * indicator: the wave a session wears while a model is producing output, so
 * wearing it to fetch a pull request reads as "the agent is working on this"
 * for a PR that has simply not arrived over the network yet. An arc says
 * "waiting", which is the truth on those surfaces.
 *
 * Two motions run at once, on different clocks so they never line up into a
 * visible loop: the whole mark turns (`spin`), and the arc grows and shrinks
 * along the circle (`arc`). With `pathLength` 100 the dash pattern is exactly
 * one lap, so both ends of the arc keep moving forward past the circle's
 * start: the front races ahead while the arc grows, then keeps creeping on
 * while the back catches up. It never shrinks below a short dash, so there is
 * always something moving. A faint track ring sits behind it, so the mark
 * reads as one circle even while the arc is short. `SpinnerHalo` below
 * drops the track to ring a glyph instead of replacing it.
 *
 * The stroke is `non-scaling`, so `weight` is in CSS pixels at every size and
 * a caller that resizes the mark with a class keeps the same line. It inherits
 * `currentColor`, so the caller's text class picks the hue. base-theme.css
 * keeps `[data-progress]` moving under prefers-reduced-motion, at half speed.
 */
export type SpinnerSize = "sm" | "md" | "lg";

const spin = stylex.keyframes({
  from: { transform: "rotate(0deg)" },
  to: { transform: "rotate(360deg)" },
});

const arc = stylex.keyframes({
  "0%": { strokeDasharray: "4 96", strokeDashoffset: "0" },
  "50%": { strokeDasharray: "72 28", strokeDashoffset: "-12" },
  "100%": { strokeDasharray: "4 96", strokeDashoffset: "-100" },
});

const styles = stylex.create({
  mark: {
    display: "inline-block",
    flexShrink: 0,
    animationName: spin,
    animationDuration: motion.spin,
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
  arc: {
    animationName: arc,
    animationDuration: motion.arc,
    animationTimingFunction: motion.arcEase,
    animationIterationCount: "infinite",
  },
  track: { opacity: opacity.spinnerTrack },
  halo: {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  haloRing: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    left: "50%",
    display: "flex",
    translate: "-50% -50%",
    scale: geometry.spinnerHaloScale,
    opacity: opacity.spinnerHalo,
  },
  sm: { width: space.s12, height: space.s12 },
  md: { width: space.s16, height: space.s16 },
  lg: { width: space.s20, height: space.s20 },
});

const WEIGHT: Record<SpinnerSize, number> = { sm: 1.5, md: 2, lg: 2 };

export function Spinner({
  size = "sm",
  weight = WEIGHT[size],
  track = true,
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"span"> & {
  /** StyleX merged after the primitive's own styles in one call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
  size?: SpinnerSize;
  /** Line thickness in CSS pixels. Defaults to the size's own. */
  weight?: number;
  /** The faint full ring behind the arc. Off for a halo around a glyph. */
  track?: boolean;
}) {
  return (
    <span
      aria-hidden
      // The reduced-motion policy in base-theme.css keeps progress moving;
      // it finds a spinner by this attribute.
      data-progress="arc"
      {...props}
      {...sx([styles.mark, styles[size], xstyle], className, style)}
    >
      <svg
        viewBox="0 0 24 24"
        width="100%"
        height="100%"
        display="block"
        overflow="visible"
      >
        {track && (
          <circle
            cx="12"
            cy="12"
            r="10.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={weight}
            vectorEffect="non-scaling-stroke"
            {...stylex.props(styles.track)}
          />
        )}
        <circle
          cx="12"
          cy="12"
          // Inset so the line stays inside the box at the default sizes;
          // `overflow: visible` covers a heavier caller weight.
          r="10.5"
          pathLength="100"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth={weight}
          vectorEffect="non-scaling-stroke"
          data-progress-arc=""
          {...stylex.props(styles.arc)}
        />
      </svg>
    </span>
  );
}

/**
 * A 20px glyph that keeps its place while something it stands for is
 * starting: a hairline arc turns just outside it, with no track, so it reads
 * as a halo and not a second outline. The arc takes the surrounding ink.
 * Used by the header's preview globe while a deploy builds and the Portal
 * play button while a Portal starts.
 */
export function SpinnerHalo({
  spinning,
  children,
}: {
  spinning: boolean;
  children: React.ReactNode;
}) {
  return (
    <span {...stylex.props(styles.halo)}>
      {spinning && (
        <span {...stylex.props(styles.haloRing)}>
          <Spinner size="lg" weight={1} track={false} />
        </span>
      )}
      {children}
    </span>
  );
}
