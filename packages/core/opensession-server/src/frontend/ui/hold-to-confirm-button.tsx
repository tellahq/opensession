import React from "react";
import { useHoldToConfirm } from "./use-hold-to-confirm";
import { Button, type ButtonProps } from "./button";
import * as stylex from "@stylexjs/stylex";
import { color, layer, space } from "./tokens.stylex";

/** `color-mix` ink at a fixed strength over whatever surface is behind it. */
const ink = (c: string, pct: number) =>
  `color-mix(in oklab, ${c} ${pct}%, transparent)`;

const styles = stylex.create({
  // The fill that sweeps across the plate while it is held.
  fill: {
    pointerEvents: "none",
    position: "absolute",
    inset: space.s0,
    transformOrigin: "left",
    backgroundColor: ink(color.onScrim, 20),
  },
  label: { position: "relative", zIndex: layer.sticky },
  // The plate the fill sweeps inside: it clips the fill, and a press-and-hold
  // must not select text or scroll the page.
  host: {
    position: "relative",
    userSelect: "none",
    overflow: "hidden",
    touchAction: "none",
  },
});

export interface HoldToConfirmButtonProps extends Omit<
  ButtonProps,
  "onClick" | "children"
> {
  /** Idle label before holding (e.g. "Hold to merge anyway"). */
  label: string;
  /** Optional label while holding (defaults to `label`). */
  holdingLabel?: string;
  /** Optional label while the confirmed action is running. */
  busyLabel?: string;
  /** Whether the confirmed action is currently in flight. */
  busy?: boolean;
  /** Hold duration in milliseconds (default 900ms). */
  holdMs?: number;
  /** Fires once the hold completes. */
  onConfirm: () => void;
}

/**
 * Press-and-hold confirmation button for destructive or bypass actions (e.g.
 * force merging past branch protection). Prevents accidental single clicks
 * while staying one fluid gesture: press and hold with pointer or Space/Enter
 * until the fill completes; release early to cancel.
 */
export function HoldToConfirmButton({
  label,
  holdingLabel,
  busyLabel,
  busy = false,
  holdMs = 900,
  onConfirm,
  disabled,
  variant = "danger-strong",
  size = "lg",
  className,
  ...rest
}: HoldToConfirmButtonProps) {
  const { button: holding, handlers } = useHoldToConfirm(
    holdMs,
    !!disabled || busy,
    onConfirm,
  );

  const displayLabel = busy
    ? (busyLabel ?? label)
    : holding
      ? (holdingLabel ?? label)
      : label;

  return (
    <Button
      {...rest}
      type="button"
      variant={variant}
      size={size}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      aria-label={displayLabel}
      data-holding={holding ? "" : undefined}
      {...handlers}
      skin={styles.host}
      className={className}
    >
      <span
        aria-hidden="true"
        {...stylex.props(styles.fill)}
        style={{
          transform: holding ? "scaleX(1)" : "scaleX(0)",
          transition: holding
            ? `transform ${holdMs}ms linear`
            : "transform 140ms ease-out",
        }}
      />
      <span {...stylex.props(styles.label)}>{displayLabel}</span>
    </Button>
  );
}
