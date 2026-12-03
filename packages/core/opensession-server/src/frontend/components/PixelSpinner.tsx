import * as stylex from "@stylexjs/stylex";
import { pixelSpinner } from "../lib/onboarding.stylex";
import {
  color,
  corner,
  motion,
  radius,
  stroke,
  tint,
} from "../ui/tokens.stylex";
import { sx } from "../ui/sx";

const glow = "var(--glow-color)";
const snakeTrail = stylex.keyframes({
  "0%": { backgroundColor: glow, boxShadow: "none", opacity: 0.78 },
  "15%": { backgroundColor: glow, boxShadow: "none", opacity: 0.7 },
  "30%": {
    backgroundColor: `color-mix(in srgb, ${glow} 70%, transparent)`,
    boxShadow: "none",
    opacity: 0.6,
  },
  "45%": {
    backgroundColor: `color-mix(in srgb, ${glow} 50%, transparent)`,
    boxShadow: "none",
    opacity: 0.5,
  },
  "60%": {
    backgroundColor: `color-mix(in srgb, ${glow} 35%, transparent)`,
    boxShadow: "none",
    opacity: 1,
  },
  "100%": {
    backgroundColor: `color-mix(in srgb, ${glow} 35%, transparent)`,
    boxShadow: "none",
    opacity: 1,
  },
});

/**
 * Pixel spinner — a 3×3 grid of tiny pixels that light up in a single,
 * consistent diagonal wave sweeping top-left → bottom-right. The wavefront
 * runs along successive anti-diagonals, so the number of lit pixels grows
 * 1 → 2 → 3 and then recedes 3 → 2 → 1 as it crosses the grid.
 * The pixels inherit the surrounding text
 * color (via `currentColor`), so the color is controlled by the caller's text
 * class (e.g. `text-fg` for a neutral black/white loader).
 *
 * Reserved for GENERATING: a model producing output. Anything that is merely
 * fetching, uploading or preparing wears the ring in ui/spinner instead, or a
 * skeleton in the shape of what is arriving. Worn on a slow fetch, the wave
 * says the agent is working on a request nobody made.
 *
 * The keyframe (`snakeTrail`) is defined above the styles.
 *
 * The pattern is intentionally fixed (not random per instance) so every
 * loader in the app looks identical — a row of session spinners reads as one
 * consistent indicator rather than a different animation each. `cycling` and
 * `interval` are kept for call-site compatibility but no longer switch the
 * pattern.
 */
interface Props {
  /** Retained for compatibility; the pattern no longer changes over time. */
  cycling?: boolean;
  /** Retained for compatibility; no longer used. */
  interval?: number;
  /** Slower, calmer cadence for ambient indicators. */
  slow?: boolean;
  className?: string;
}

const styles = stylex.create({
  /** The 3×3 grid. `--glow-color` is what the keyframe paints with; it
   *  resolves to the surrounding text colour, so a caller sets the colour
   *  with a text utility. */
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: stroke.hairline,
    "--glow-color": color.current,
  },
  /** One pixel at rest: 3px, which draws the 3×3 at 11px. The wave is set as
   *  animation longhands, so the per-pixel delay never collides with it. */
  pixel: {
    width: pixelSpinner.pixel,
    height: pixelSpinner.pixel,
    borderRadius: radius.xs,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.current34,
    transitionProperty: "background,box-shadow,opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    animationName: snakeTrail,
    animationTimingFunction: "ease-out",
    animationIterationCount: "infinite",
    animationDuration: pixelSpinner.wave,
  },
  /** Calm, ambient cadence — for indicators where 1.4s reads as jittery. */
  slow: { animationDuration: pixelSpinner.waveSlow },
  /** The wavefront sweeps along successive anti-diagonals, so a pixel's delay
   *  is its (row + column) step. */
  step0: { animationDelay: pixelSpinner.step0 },
  step1: { animationDelay: pixelSpinner.step1 },
  step2: { animationDelay: pixelSpinner.step2 },
  step3: { animationDelay: pixelSpinner.step3 },
  step4: { animationDelay: pixelSpinner.step4 },
});

const STEPS = [
  styles.step0,
  styles.step1,
  styles.step2,
  styles.step3,
  styles.step4,
];

/** The anti-diagonal of the nth cell of the 3×3 grid. */
function pixelDelayStep(i: number): number {
  return Math.floor(i / 3) + (i % 3);
}

export function PixelSpinner({ className, slow }: Props) {
  return (
    <div {...sx(styles.grid, className)} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <div
          key={i}
          {...stylex.props(
            styles.pixel,
            slow && styles.slow,
            STEPS[pixelDelayStep(i)],
          )}
        />
      ))}
    </div>
  );
}
