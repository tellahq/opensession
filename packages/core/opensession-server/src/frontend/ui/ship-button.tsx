import * as stylex from "@stylexjs/stylex";
import { useLayoutEffect } from "react";
import { IconRocket } from "../components/icons";
import { playShipChime } from "../lib/notify";
import { Button } from "./button";
import { floatingPill } from "./floating-pill";
import { focusStyles } from "./focus-styles";
import { toast } from "./toast";
import {
  controlHeight,
  launch,
  layer,
  media,
  radius,
  space,
} from "./tokens.stylex";
import { useHoldToConfirm } from "./use-hold-to-confirm";

const HOLD_MS = 1250;
const spectrum = [
  launch.gold,
  launch.mint,
  launch.cyan,
  launch.blue,
  launch.violet,
];

const styles = stylex.create({
  host: {
    position: "relative",
    touchAction: "none",
    userSelect: "none",
    WebkitTouchCallout: "none",
    "::after": {
      content: { default: null, [media.touch]: "''" },
      position: "absolute",
      insetInline: 0,
      top: "50%",
      transform: "translateY(-50%)",
      height: controlHeight.touch,
    },
  },
  glow: {
    position: "fixed",
    pointerEvents: "none",
    zIndex: layer.inlineFloat,
    borderRadius: radius.pill,
    boxShadow: launch.glow,
  },
  face: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
  },
  fill: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    justifyContent: "center",
    paddingInline: "inherit",
    borderRadius: "inherit",
    backgroundImage: launch.wash,
    color: launch.ink,
    clipPath: "inset(0 100% 0 0)",
  },
  trail: {
    position: "fixed",
    pointerEvents: "none",
    zIndex: layer.inlineFloat,
    height: space.s2,
    borderRadius: radius.pill,
    transformOrigin: "left center",
  },
});

// The composer scrolls horizontally, and its button disappears on send.
// Paint trails in viewport space so neither cuts off the burst.
function trails(button: HTMLElement, burst: boolean) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = button.getBoundingClientRect();
  const glow = document.createElement("span");
  glow.className = stylex.props(styles.glow).className ?? "";
  Object.assign(glow.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  });
  document.body.append(glow);
  glow.animate(
    burst
      ? [{ opacity: 1 }, { opacity: 0, transform: "scale(1.4)" }]
      : [{ opacity: 0 }, { opacity: 1 }],
    {
      duration: burst ? 380 : HOLD_MS,
      fill: "forwards",
    },
  ).onfinish = () => glow.remove();
  const count = burst ? 26 : 20;
  const nodes = Array.from({ length: count }, (_, i) => {
    const ray = document.createElement("span");
    ray.className = stylex.props(styles.trail).className ?? "";
    // Leave a gap either side for the change count and the chevron.
    const angle = (i % 2) * Math.PI + 0.32 + ((i * 1.53) % (Math.PI - 0.64));
    const color = spectrum[i % spectrum.length];
    const distance = 48 + ((i * 37) % 74);
    const near =
      r.height / 2 + 6 + (Math.abs(Math.cos(angle)) * (r.width - r.height)) / 2;
    Object.assign(ray.style, {
      left: `${r.left + r.width / 2}px`,
      top: `${r.top + r.height / 2}px`,
      width: `${10 + distance / 6}px`,
      background: `linear-gradient(${burst ? "90" : "270"}deg, transparent, ${color})`,
    });
    document.body.append(ray);
    const at = (offset: number, scale: number) =>
      `rotate(${angle}rad) translateX(${near + offset}px) scaleX(${scale})`;
    const animation = ray.animate(
      [
        { transform: at(burst ? 0 : distance, 0.1), opacity: 0 },
        {
          transform: at(distance * 0.38, 1),
          opacity: burst ? 1 : 0.8,
          offset: burst ? 0.22 : 0.65,
        },
        { transform: at(burst ? distance : 0, 0.1), opacity: 0 },
      ],
      {
        duration: burst ? 440 + distance : 460,
        delay: burst ? (i % 5) * 12 : 130 + ((HOLD_MS - 590) * i) / count,
        fill: "both",
      },
    );
    animation.onfinish = () => ray.remove();
    return ray;
  });
  return () => {
    glow.remove();
    nodes.forEach((node) => node.remove());
  };
}

/** Direct publication only. The chevron and PR actions remain ordinary taps. */
export function ShipButton({
  variant,
  target,
  disabled = false,
  busy = false,
  onShip,
}: {
  variant: "split" | "default" | "primary";
  target?: string;
  disabled?: boolean;
  busy?: boolean;
  onShip: () => void;
}) {
  const { button, handlers } = useHoldToConfirm(
    HOLD_MS,
    disabled || busy,
    (node) => {
      onShip();
      playShipChime();
      trails(node, true);
    },
    () => toast("Hold to ship", { duration: 1400 }),
  );

  useLayoutEffect(() => {
    if (!button) return;
    // The sweep is the hold clock, even with decorative motion turned off.
    const fill = button.querySelector("[data-ship-fill]")!;
    const sweep = fill.animate(
      [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }],
      { duration: HOLD_MS, fill: "forwards" },
    );
    const clear = trails(button, false);
    return () => {
      sweep.cancel();
      clear?.();
    };
  }, [button]);

  const props = {
    ...handlers,
    disabled: disabled || busy,
    "aria-label": busy ? "Shipping…" : "Hold to ship",
    title: `Hold to ship to ${target ?? "the default branch"} after checks pass`,
  };
  const face = (
    <>
      <IconRocket size={20} />
      {busy ? "Shipping…" : "Ship"}
    </>
  );
  const content = (
    <>
      <span {...stylex.props(styles.face)}>{face}</span>
      <span
        aria-hidden
        data-ship-fill=""
        {...stylex.props(styles.face, styles.fill)}
      >
        {face}
      </span>
    </>
  );
  return variant === "split" ? (
    <button
      type="button"
      {...props}
      {...stylex.props(
        floatingPill.splitPart,
        floatingPill.splitMain,
        focusStyles.ring,
        styles.host,
      )}
    >
      {content}
    </button>
  ) : (
    <Button {...props} variant={variant} skin={styles.host}>
      {content}
    </Button>
  );
}
