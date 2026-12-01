import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef } from "react";
import { voice } from "../lib/viewer.stylex";
import {
  startSessionVoiceOrb,
  type SessionVoiceOrbLevelsRef,
} from "../lib/session-voice-orb";

const styles = stylex.create({
  orb: {
    position: "relative",
    width: voice.orb,
    height: voice.orb,
    flexShrink: 0,
  },
  large: { width: voice.orbLarge, height: voice.orbLarge },
  /** The glow reaches a quarter past the box on every side. */
  canvas: {
    pointerEvents: "none",
    position: "absolute",
    inset: "-25%",
    width: "150%",
    height: "150%",
  },
});

/**
 * The luminous orb for a session voice call. The microphone deforms and lights
 * its rim, the speaker brightens its core; both read live levels from `levels`
 * every frame. During startup, a neutral pulse indicates connection progress;
 * once connected, speech drives its reactions. It is 48px, or 64px `large`
 * (the floating call dock); it fills its box.
 *
 * Decorative by default: the status text beside it already says what the call
 * is doing. Pass `label` when the orb stands alone and should be announced.
 */
export function SessionVoiceOrb({
  levels,
  active,
  connecting = false,
  large = false,
  label,
}: {
  /** Stable ref the parent's audio analysis writes 0..1 levels into. */
  levels: SessionVoiceOrbLevelsRef;
  /** Whether a call is live. Off, the orb settles into a quiet resting sphere. */
  active: boolean;
  /** A neutral startup pulse, separate from microphone and playback activity. */
  connecting?: boolean;
  /** The floating call dock's bigger orb. */
  large?: boolean;
  /** Accessible name; omitted, the orb is hidden from assistive tech. */
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return startSessionVoiceOrb(canvas, levels, { active, connecting });
  }, [levels, active, connecting]);

  return (
    <div
      {...stylex.props(styles.orb, large && styles.large)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <canvas ref={canvasRef} {...stylex.props(styles.canvas)} />
    </div>
  );
}
