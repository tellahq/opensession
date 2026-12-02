import * as stylex from "@stylexjs/stylex";
import { useId, type ReactNode } from "react";
import {
  bubbleHostMarker,
  bubbleScale,
  bubbleTone,
} from "../../lib/shell.stylex";
import { media, radius } from "../../ui/tokens.stylex";

/** The place you are in, on the tile the bubble sits on. */
const OPEN = ":is([aria-current='page'])";
/** A place you are not in, and not pointing at. */
const RESTING = ":not([aria-current='page'], :hover)";

const styles = stylex.create({
  wrap: { position: "relative", display: "inline-flex" },
  bubble: {
    position: "relative",
    display: "grid",
    placeItems: "center",
    width: bubbleScale.size,
    height: bubbleScale.size,
    borderRadius: radius.pill,
    isolation: "isolate",
    backgroundImage: bubbleScale.body,
    "--bubble-ring": {
      default: bubbleScale.noRing,
      [stylex.when.ancestor(OPEN, bubbleHostMarker)]: bubbleScale.openRing,
    },
    boxShadow: bubbleScale.edge,
    transitionProperty: {
      default: bubbleScale.transitionProperty,
      [media.reducedMotion]: "none",
    },
    transitionDuration: bubbleScale.transitionDuration,
    transitionTimingFunction: bubbleScale.transitionEase,
    // A little give under the pointer.
    scale: {
      default: null,
      [stylex.when.ancestor(":hover:not(:active)", bubbleHostMarker)]: {
        default: bubbleScale.hoverScale,
        [media.reducedMotion]: null,
      },
      [stylex.when.ancestor(":active", bubbleHostMarker)]: {
        default: bubbleScale.pressScale,
        [media.reducedMotion]: null,
      },
    },
    // "Bubbly": the places you are not in step back a little, so the open
    // one leads without a plate behind it.
    filter: {
      default: null,
      [stylex.when.ancestor(RESTING, bubbleHostMarker)]: bubbleScale.restFilter,
    },
    opacity: {
      default: null,
      [stylex.when.ancestor(RESTING, bubbleHostMarker)]:
        bubbleScale.restOpacity,
    },
    // The gloss: a bright cap over the top half, over the glyph too.
    "::after": {
      content: '""',
      position: "absolute",
      inset: bubbleScale.glossInset,
      height: bubbleScale.glossHeight,
      zIndex: 2,
      pointerEvents: "none",
      borderRadius: bubbleScale.glossRadius,
      backgroundImage: bubbleScale.gloss,
    },
  },
  /** "When open": grey glass until its tile is the open place or hovered. */
  quiet: {
    filter: {
      default: null,
      [stylex.when.ancestor(RESTING, bubbleHostMarker)]:
        bubbleScale.quietFilter,
    },
  },
  lime: {
    "--bubble-1": bubbleTone.lime1,
    "--bubble-2": bubbleTone.lime2,
    "--bubble-3": bubbleTone.lime3,
  },
  cyan: {
    "--bubble-1": bubbleTone.cyan1,
    "--bubble-2": bubbleTone.cyan2,
    "--bubble-3": bubbleTone.cyan3,
  },
  pink: {
    "--bubble-1": bubbleTone.pink1,
    "--bubble-2": bubbleTone.pink2,
    "--bubble-3": bubbleTone.pink3,
  },
  coral: {
    "--bubble-1": bubbleTone.coral1,
    "--bubble-2": bubbleTone.coral2,
    "--bubble-3": bubbleTone.coral3,
  },
  magenta: {
    "--bubble-1": bubbleTone.magenta1,
    "--bubble-2": bubbleTone.magenta2,
    "--bubble-3": bubbleTone.magenta3,
  },
  amber: {
    "--bubble-1": bubbleTone.amber1,
    "--bubble-2": bubbleTone.amber2,
    "--bubble-3": bubbleTone.amber3,
  },
  svg: {
    zIndex: 1,
    width: bubbleScale.glyph,
    height: bubbleScale.glyph,
    overflow: "visible",
    filter: bubbleScale.glyphShadow,
  },
  lightTop: { stopColor: "white" },
  lightBottom: { stopColor: bubbleScale.lightBottom },
  backTop: { stopColor: bubbleScale.backTop },
  backBottom: { stopColor: bubbleScale.backBottom },
  shade: {
    floodColor: bubbleScale.shade,
    floodOpacity: bubbleScale.shadeOpacity,
  },
  shine: { floodColor: "white", floodOpacity: bubbleScale.shineOpacity },
  gap: {
    fill: "none",
    stroke: "var(--bubble-2)",
    strokeWidth: bubbleScale.gapWidth,
    strokeLinejoin: "round",
  },
  detail: { fill: bubbleScale.detail, opacity: bubbleScale.detailOpacity },
  // Ringed in the chrome's colour so it stands clear of the bubble, and
  // outside the dimming, so it stays at full strength.
  badge: {
    position: "absolute",
    top: bubbleScale.badgeBleed,
    right: bubbleScale.badgeBleed,
    zIndex: 3,
    width: bubbleScale.badge,
    height: bubbleScale.badge,
    borderRadius: radius.pill,
    backgroundImage: bubbleScale.badgeFill,
    boxShadow: bubbleScale.badgeEdge,
  },
});

/**
 * A minibar place drawn as a glossy jelly bubble, for the Bubbly minibar
 * icons setting (lib/minibar-icons-pref.ts). The glyph is made of the
 * bubble's own material rather than stamped on it: a pale fill tinted by the
 * bubble, a back layer in a deeper tint behind a bubble-coloured gap, inner
 * light along the top and shade along the bottom, cut-outs in the bubble's
 * dark tone, and the gloss running over all of it. The tile it sits on
 * carries `bubbleHostMarker`, which its hover, press and open state read.
 *
 * These are artwork, not interface icons, so they live here rather than in
 * components/icons.tsx: each is a filled re-drawing of the place's stroked
 * glyph on the same 24-unit grid.
 */
export type BubbleGlyphId =
  | "sessions"
  | "channels"
  | "team"
  | "support"
  | "library"
  | "meetings";

interface Art {
  tone: "lime" | "cyan" | "pink" | "coral" | "magenta" | "amber";
  /** The part behind, in the deeper tint. */
  back?: ReactNode;
  /** The main shape, in the pale fill. */
  front: ReactNode;
  /** Draw `front` as thick strokes instead of fills (the hash). */
  strokeFront?: boolean;
  /** Cut-outs in the bubble's dark tone. */
  detail?: ReactNode;
}

const SESSIONS_FRONT =
  "M6.5 3.5H12.5A3.6 3.6 0 0 1 16.1 7.1V10.4A3.6 3.6 0 0 1 12.5 14H9.8L6.4 16.8C6 17.1 5.4 16.85 5.4 16.3V13.85A3.6 3.6 0 0 1 2.9 10.4V7.1A3.6 3.6 0 0 1 6.5 3.5Z";
const TEAM_FRONT_HEAD = { cx: 9.3, cy: 8.2, r: 3.7 };
const TEAM_FRONT_BODY =
  "M2.9 19.6C2.9 15.9 5.7 13.3 9.3 13.3S15.7 15.9 15.7 19.6C15.7 20.15 15.25 20.6 14.7 20.6H3.9C3.35 20.6 2.9 20.15 2.9 19.6Z";

const ART: Record<BubbleGlyphId, Art> = {
  sessions: {
    tone: "lime",
    back: (
      <path d="M11.5 8.5H17.5A3.5 3.5 0 0 1 21 12V14.5A3.5 3.5 0 0 1 18.6 17.8V20.1C18.6 20.6 18 20.9 17.6 20.6L14.4 18H11.5A3.5 3.5 0 0 1 8 14.5V12A3.5 3.5 0 0 1 11.5 8.5Z" />
    ),
    front: <path d={SESSIONS_FRONT} />,
    detail: (
      <>
        <circle cx="7.1" cy="8.9" r="1.05" />
        <circle cx="11.9" cy="8.9" r="1.05" />
      </>
    ),
  },
  channels: {
    tone: "cyan",
    strokeFront: true,
    front: (
      <>
        <path d="M9.6 4.2L7.4 19.8" />
        <path d="M16.6 4.2L14.4 19.8" />
        <path d="M4.6 8.7H19.2" />
        <path d="M4.2 15.3H18.8" />
      </>
    ),
  },
  team: {
    tone: "pink",
    back: (
      <>
        <circle cx="16.6" cy="7.9" r="2.9" />
        <path d="M12.4 18.6C12.4 15.3 14.3 12.9 16.6 12.9S21 15.3 21 18.6C21 19.15 20.55 19.6 20 19.6H13.4C12.85 19.6 12.4 19.15 12.4 18.6Z" />
      </>
    ),
    front: (
      <>
        <circle {...TEAM_FRONT_HEAD} />
        <path d={TEAM_FRONT_BODY} />
      </>
    ),
  },
  support: {
    tone: "coral",
    front: (
      <path
        fillRule="evenodd"
        d="M12 3.4A8.6 8.6 0 1 1 12 20.6A8.6 8.6 0 1 1 12 3.4ZM12 8.2A3.8 3.8 0 1 0 12 15.8A3.8 3.8 0 1 0 12 8.2Z"
      />
    ),
    detail: (
      <>
        <rect x="10.4" y="3.6" width="3.2" height="4.4" rx="1" />
        <rect x="10.4" y="16" width="3.2" height="4.4" rx="1" />
        <rect x="3.6" y="10.4" width="4.4" height="3.2" rx="1" />
        <rect x="16" y="10.4" width="4.4" height="3.2" rx="1" />
      </>
    ),
  },
  library: {
    tone: "magenta",
    back: (
      <rect
        x="14.4"
        y="6.4"
        width="4.4"
        height="14"
        rx="1.3"
        transform="rotate(13 16.6 20.4)"
      />
    ),
    front: (
      <>
        <rect x="3" y="6.6" width="5.2" height="14" rx="1.4" />
        <rect x="8.8" y="3.6" width="5.2" height="17" rx="1.4" />
      </>
    ),
    detail: (
      <>
        <rect x="4.2" y="9" width="2.8" height="1.3" rx="0.65" />
        <rect x="4.2" y="17" width="2.8" height="1.3" rx="0.65" />
        <rect x="10" y="6.2" width="2.8" height="1.3" rx="0.65" />
        <rect x="10" y="17" width="2.8" height="1.3" rx="0.65" />
      </>
    ),
  },
  // A note with a folded corner, a second sheet tipped behind it.
  meetings: {
    tone: "amber",
    back: (
      <rect
        x="9.2"
        y="2.8"
        width="11.4"
        height="14.2"
        rx="2.2"
        transform="rotate(10 14.9 9.9)"
      />
    ),
    front: (
      <path d="M5.6 6.2H14.4A2.2 2.2 0 0 1 16.6 8.4V16.2L12.4 20.4H5.6A2.2 2.2 0 0 1 3.4 18.2V8.4A2.2 2.2 0 0 1 5.6 6.2Z" />
    ),
    detail: (
      <>
        <rect x="6" y="9.4" width="7.8" height="1.4" rx="0.7" />
        <rect x="6" y="12.4" width="7.8" height="1.4" rx="0.7" />
        <rect x="6" y="15.4" width="4.2" height="1.4" rx="0.7" />
        <path d="M16.6 16.2H13.6A1.2 1.2 0 0 0 12.4 17.4V20.4Z" />
      </>
    ),
  },
};

export function BubbleGlyph({
  id,
  quiet = false,
  unread = false,
}: {
  id: BubbleGlyphId;
  /** Grey glass until its tile is open or hovered. */
  quiet?: boolean;
  /** Something new waits there: a glossy red badge on the rim, which no
   *  bubble colour or accent can swallow. */
  unread?: boolean;
}) {
  // SVG ids must be unique on the page and safe inside url(#…).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const art = ART[id];
  const ref = (name: string) => `url(#${name}${uid})`;
  return (
    // The badge sits beside the bubble, not in it, so the dimming of a place
    // you are not in leaves it at full strength.
    <span {...stylex.props(styles.wrap)} aria-hidden="true">
      <span
        {...stylex.props(
          styles.bubble,
          styles[art.tone],
          quiet && styles.quiet,
        )}
      >
        <svg viewBox="0 0 24 24" {...stylex.props(styles.svg)}>
          <defs>
            <linearGradient
              id={`l${uid}`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="3"
              x2="0"
              y2="21"
            >
              <stop {...stylex.props(styles.lightTop)} offset="0" />
              <stop {...stylex.props(styles.lightBottom)} offset="1" />
            </linearGradient>
            <linearGradient
              id={`k${uid}`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="5"
              x2="0"
              y2="21"
            >
              <stop {...stylex.props(styles.backTop)} offset="0" />
              <stop {...stylex.props(styles.backBottom)} offset="1" />
            </linearGradient>
            {/* Inner light along the top edge and shade along the bottom,
              so the glyph reads as rounded jelly. */}
            <filter id={`e${uid}`} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur in="SourceAlpha" stdDeviation="0.6" result="b" />
              <feOffset in="b" dy="-0.9" result="up" />
              <feComposite
                in="SourceAlpha"
                in2="up"
                operator="out"
                result="low"
              />
              <feFlood {...stylex.props(styles.shade)} result="sc" />
              <feComposite in="sc" in2="low" operator="in" result="shade" />
              <feOffset in="b" dy="0.8" result="dn" />
              <feComposite
                in="SourceAlpha"
                in2="dn"
                operator="out"
                result="top"
              />
              <feFlood {...stylex.props(styles.shine)} result="hc" />
              <feComposite in="hc" in2="top" operator="in" result="lite" />
              <feMerge>
                <feMergeNode in="SourceGraphic" />
                <feMergeNode in="shade" />
                <feMergeNode in="lite" />
              </feMerge>
            </filter>
          </defs>
          {art.back && (
            <>
              <g filter={ref("e")} fill={ref("k")}>
                {art.back}
              </g>
              <g {...stylex.props(styles.gap)}>{art.front}</g>
            </>
          )}
          {art.strokeFront ? (
            <g
              filter={ref("e")}
              fill="none"
              stroke={ref("l")}
              strokeWidth="3.6"
              strokeLinecap="round"
            >
              {art.front}
            </g>
          ) : (
            <g filter={ref("e")} fill={ref("l")}>
              {art.front}
            </g>
          )}
          {art.detail && <g {...stylex.props(styles.detail)}>{art.detail}</g>}
        </svg>
      </span>
      {unread && <span {...stylex.props(styles.badge)} />}
    </span>
  );
}
