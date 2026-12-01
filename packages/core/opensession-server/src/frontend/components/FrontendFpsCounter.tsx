import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { createFrameRateMeter } from "../lib/frame-rate";
import { color, leading, space, text } from "../ui/tokens.stylex";

const styles = stylex.create({
  counter: {
    display: "inline-flex",
    width: space.s24,
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    fontSize: text.meta,
    lineHeight: leading.tight,
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
  unit: { color: color.faint },
});

/** Keep sampling and the once-per-second render isolated from the app shell. */
export function FrontendFpsCounter() {
  const [fps, setFps] = useState<number | null>(null);
  useEffect(() => {
    const meter = createFrameRateMeter();
    let frame = 0;
    const tick = (at: number) => {
      const next = meter.frame(at);
      if (next !== null) setFps(next);
      frame = requestAnimationFrame(tick);
    };
    const visibility = () => {
      cancelAnimationFrame(frame);
      meter.reset();
      setFps(null);
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  return (
    <span aria-label="Frontend FPS" {...stylex.props(styles.counter)}>
      <span>{fps ?? "–"}</span>
      <span {...stylex.props(styles.unit)}>FPS</span>
    </span>
  );
}
