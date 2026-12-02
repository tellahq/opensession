import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { motion } from "./tokens.stylex";

/* The glyph breathes in a muted tone: dim, then nearly full, and back. */
const breathe = stylex.keyframes({
  "0%, 100%": { opacity: 0.35 },
  "50%": { opacity: 0.85 },
});

const styles = stylex.create({
  root: {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  active: {
    animationName: breathe,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
});

/**
 * A header glyph that stays in its place while what it stands for is on its
 * way: the glyph itself breathes, with no spinner beside or around it. The
 * preview globe wears it while a deploy is pending, the Portal play button
 * while a Portal starts.
 *
 * It carries `data-pulse`, so base-theme.css keeps it breathing under
 * prefers-reduced-motion: it is pure opacity, and a frozen dim glyph would
 * read as disabled rather than starting.
 */
export function GlyphShimmer({
  active = true,
  children,
}: {
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      data-pulse={active ? "" : undefined}
      {...stylex.props(styles.root, active && styles.active)}
    >
      {children}
    </span>
  );
}
