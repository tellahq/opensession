import React from "react";
import * as stylex from "@stylexjs/stylex";
import { media, stroke as strokeWidths } from "../ui/tokens.stylex";
import { IconStyle } from "../ui/control-scale";

/**
 * Icon set lifted from an `iconic-pro` library
 * (packages/core/webapp/src/frontend/assets/icons/iconic-pro) so Open Session's
 * session UI uses the same quality stroke icons as the product instead of emoji.
 * All are 24×24, `currentColor`, stroke-width 1.5 — size via the `size` prop.
 *
 * Size scale: `IconSize`, a closed union, so an off-scale size does not
 * compile.
 *   20 = inline/meta glyphs riding along with text (draft pencil, trailing
 *        chevrons, tool-status check/x, disclosure carets in rows)
 *   22 = standard standalone icons (the default: search, list rows, menus)
 *   24 = primary action buttons + overlay chrome (composer send/mic/plus,
 *        lightbox nav, mobile top-bar buttons, the footer settings gear)
 *   28 = a feature glyph on the website
 *   40 = the hero glyph of an empty state or a drop target
 * Note: the few hand-drawn 16-viewBox SVGs around the app render ~15% denser
 * than this 24-grid set, so their pixel sizes run smaller for the same visual
 * weight (a raw 17 ≈ iconic 20). Migrate them here when touched.
 */
export type IconSize = 20 | 22 | 24 | 28 | 40;

/**
 * The sizes a `dense` glyph may take: one riding INSIDE a small chip, where
 * the scale's 20 floor inverts its own reasoning. At 20 the icon, not the
 * text, sets the chip's height, so the chip grows to fit the glyph instead of
 * the glyph sitting with the word. Only for that case: a standalone icon that
 * looks too big is a container to rework, not a size to shrink.
 */
export type DenseIconSize = 12 | 14 | 16 | 18;

export type IconProps = React.SVGProps<SVGSVGElement> &
  ({ size?: IconSize; dense?: false } | { size: DenseIconSize; dense: true });

/** An icon from this set, for a prop or a table that holds one. */
export type IconComponent = (props: IconProps) => React.JSX.Element;

// The scale's smallest step: these 24-grid glyphs only draw ~60% of their
// box, so anything below 20px renders as a speck. Sub-20 sizes kept sneaking
// in (11-17px) and used to be clamped here at runtime, silently, so the number
// a call site wrote was not the size it got. The type now rules them out.
//
// Exported for anything that sizes a box around one of these glyphs from the
// size it passes the icon: `ui/copy`'s CopyCheck once drew a 15px box for a
// glyph the clamp had made 20, so the icon overflowed and read as badly
// centred.
export const MIN_ICON_SIZE = 20;

function Svg({
  size = 22,
  dense: _dense,
  children,
  className,
  ...rest
}: IconProps & { children: React.ReactNode }) {
  // A surface that sizes or colours the glyphs in it (a strip of chrome, a
  // sheet row) sets this around them (ui/control-scale).
  const surface = React.useContext(IconStyle);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      {...rest}
      className={
        surface
          ? [stylex.props(surface).className, className]
              .filter(Boolean)
              .join(" ")
          : className
      }
    >
      {children}
    </svg>
  );
}

const strokeStyles = stylex.create({
  // On a `GlyphTile`'s bright plate (`data-glyph-tile`) a white line draws a
  // weight up, 2 for the set's 1.5: it reads thinner there than on paper.
  path: {
    strokeWidth: {
      default: null,
      ":where([data-glyph-tile] *)": strokeWidths.double,
    },
  },
});

const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: stylex.props(strokeStyles.path).className,
};

const ARROW_UP_PATHS = ["M17.25 10.25L12 4.75L6.75 10.25", "M12 19.25V5.75"];
const ARROW_DOWN_PATHS = ["M17.25 13.75L12 19.25L6.75 13.75", "M12 4.75v13.5"];

export function IconArrowUp(p: IconProps) {
  return (
    <Svg {...p}>
      {ARROW_UP_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

/** Arrow up to a bar — "all the way to the start", vs IconArrowUp's one step. */
export function IconArrowUpToLine(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M5.75 4.75h12.5" />
      <path {...stroke} d="M17.25 13.25L12 8.25L6.75 13.25" />
      <path {...stroke} d="M12 19.25V9.25" />
    </Svg>
  );
}

/** The arrow drops out through the bottom of its clip box and falls back in
 *  from the top, like a download landing. It accelerates out and decelerates
 *  in, so the timing lives in the keyframes. */
const arrowDropKeyframes = stylex.keyframes({
  "0%": {
    transform: "translateY(0)",
    opacity: 1,
    animationTimingFunction: "cubic-bezier(0.55, 0, 1, 0.45)",
  },
  "40%": { transform: "translateY(80%)", opacity: 0 },
  "40.01%": {
    transform: "translateY(-80%)",
    opacity: 0,
    animationTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
  },
  "100%": { transform: "translateY(0)", opacity: 1 },
});

const arrowStyles = stylex.create({
  // The hover is the button's, wherever the icon sits inside it.
  drop: {
    animationName: {
      default: null,
      ":is(button:hover:not(:disabled) *)": {
        default: null,
        [media.motionOk]: arrowDropKeyframes,
      },
    },
    animationDuration: {
      default: null,
      ":is(button:hover:not(:disabled) *)": {
        default: null,
        [media.motionOk]: "0.6s",
      },
    },
  },
});

/** `arrowDrop` makes the arrow drop out of the icon's box and land again
 *  while the button holding it is hovered; the svg's own box clips it. */
export function IconArrowDown({
  arrowDrop = false,
  ...p
}: IconProps & { arrowDrop?: boolean }) {
  return (
    <Svg {...p} overflow="hidden">
      <g {...(arrowDrop ? stylex.props(arrowStyles.drop) : {})}>
        {ARROW_DOWN_PATHS.map((d) => (
          <path key={d} {...stroke} d={d} />
        ))}
      </g>
    </Svg>
  );
}

/** A stubby arrow, for a glyph beside a label inside a button (Push, Pull):
 *  IconArrowUp/Down's long stem towers over the label there. The stem is
 *  cut to the head's own width and the head drawn a little larger, so the
 *  glyph reads as a square mark rather than a tall one. */
export function IconArrowUpShort(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M18 12L12 6L6 12" />
      <path {...stroke} d="M12 18V7" />
    </Svg>
  );
}

export function IconArrowDownShort(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M18 12L12 18L6 12" />
      <path {...stroke} d="M12 6v11" />
    </Svg>
  );
}

/** Arrow down into a tray: save a file, where IconArrowDown is a direction. */
export function IconDownload(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 14.75v1.5a3 3 0 0 0 3 3h8.5a3 3 0 0 0 3-3v-1.5"
      />
      <path {...stroke} d="M8.75 10.75L12 14.25L15.25 10.75" />
      <path {...stroke} d="M12 14.25V4.75" />
    </Svg>
  );
}

export function IconMic(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M12 4.75c1.795 0 3.25 1.455 3.25 3.25v4a3.25 3.25 0 1 1-6.5 0V8c0-1.795 1.455-3.25 3.25-3.25Z"
      />
      <path {...stroke} d="M18.25 11.75V12a6.25 6.25 0 0 1-12.5 0v-.25" />
      <path {...stroke} d="M12 18.25v1" />
    </Svg>
  );
}

const SLIDERS_PATHS = ["M4.75 8h6", "M15.25 8h4", "M4.75 16h3", "M12.25 16h7"];
const SLIDERS_CIRCLES = [
  { cx: 13, cy: 8 },
  { cx: 10, cy: 16 },
];

export function IconSliders(p: IconProps) {
  return (
    <Svg {...p}>
      {SLIDERS_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
      {SLIDERS_CIRCLES.map(({ cx, cy }) => (
        <circle
          key={`${cx}-${cy}`}
          {...stroke}
          cx={cx}
          cy={cy}
          r="2.25"
          fill="none"
        />
      ))}
    </Svg>
  );
}

export function IconKeyboard(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="4.75" width="14.5" height="14.5" rx="2" />
      <path
        {...stroke}
        d="M8 8H8.01M12 8H12.01M16 8H16.01M8 12H8.01M12 12H12.01M16 12H16.01M7.75 16.25H16.25"
      />
    </Svg>
  );
}

/** Coordinator mode: one conversation handing work out to several. */
export function IconDelegate(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="6.25" r="2.25" />
      <circle {...stroke} cx="5.75" cy="17.75" r="2" />
      <circle {...stroke} cx="12" cy="17.75" r="2" />
      <circle {...stroke} cx="18.25" cy="17.75" r="2" />
      <path {...stroke} d="M12 8.5V15.75M10.5 8L6.75 15.9M13.5 8L17.25 15.9" />
    </Svg>
  );
}

export function IconChecklist(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="5.75" width="4.5" height="4.5" rx="1" />
      <path
        {...stroke}
        d="M4.75 13.75V17.25C4.75 17.8023 5.19772 18.25 5.75 18.25H9.25M12.75 6.75H19.25M12.75 9.25H19.25M12.75 14.75H19.25M12.75 17.25H19.25M6.75 15.25L8 16.75L10.25 12.75"
      />
    </Svg>
  );
}

export function IconFilter(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        d="M4.75 6C4.33579 6 4 6.33579 4 6.75C4 7.16421 4.33579 7.5 4.75 7.5H19.25C19.6642 7.5 20 7.16421 20 6.75C20 6.33579 19.6642 6 19.25 6H4.75Z"
        fill="currentColor"
      />
      <path
        d="M6.75 11.25C6.33579 11.25 6 11.5858 6 12C6 12.4142 6.33579 12.75 6.75 12.75H17.25C17.6642 12.75 18 12.4142 18 12C18 11.5858 17.6642 11.25 17.25 11.25H6.75Z"
        fill="currentColor"
      />
      <path
        d="M8.75 16.5C8.33579 16.5 8 16.8358 8 17.25C8 17.6642 8.33579 18 8.75 18H15.25C15.6642 18 16 17.6642 16 17.25C16 16.8358 15.6642 16.5 15.25 16.5H8.75Z"
        fill="currentColor"
      />
    </Svg>
  );
}

export function IconSidebarRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 4.75H17.25C18.3546 4.75 19.25 5.64543 19.25 6.75V17.25C19.25 18.3546 18.3546 19.25 17.25 19.25H6.75C5.64543 19.25 4.75 18.3546 4.75 17.25V6.75C4.75 5.64543 5.64543 4.75 6.75 4.75Z"
      />
      <path {...stroke} d="M14.75 4.75V19.25" />
    </Svg>
  );
}

/**
 * IconSidebarRight's frame with the column folded into a card floating in the
 * top-right corner: the side panel shown as the summary card instead. Kept in
 * the panel toggle's family so the two read as one surface, docked or floating,
 * and nothing like the expand arrows that move a tab to full width.
 */
export function IconFloatingCard(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 4.75H17.25C18.3546 4.75 19.25 5.64543 19.25 6.75V17.25C19.25 18.3546 18.3546 19.25 17.25 19.25H6.75C5.64543 19.25 4.75 18.3546 4.75 17.25V6.75C4.75 5.64543 5.64543 4.75 6.75 4.75Z"
      />
      <rect
        x="11.5"
        y="7.5"
        width="5"
        height="6.5"
        rx="1.25"
        fill="currentColor"
      />
    </Svg>
  );
}

// Mirror of IconSidebarRight — a framed panel with the divider on the left,
// marking the collapsible left column. Same 24-grid stroke so it matches the
// right toggle in size and weight.
export function IconSidebarLeft(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 4.75H17.25C18.3546 4.75 19.25 5.64543 19.25 6.75V17.25C19.25 18.3546 18.3546 19.25 17.25 19.25H6.75C5.64543 19.25 4.75 18.3546 4.75 17.25V6.75C4.75 5.64543 5.64543 4.75 6.75 4.75Z"
      />
      <path {...stroke} d="M9.25 4.75V19.25" />
    </Svg>
  );
}

export function IconChevronDown(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M6.75 10.25L12 15.25L17.25 10.25" />
    </Svg>
  );
}

export function IconChevronsUpDown(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M8.25 9.25L12 5.5L15.75 9.25" />
      <path {...stroke} d="M8.25 14.75L12 18.5L15.75 14.75" />
    </Svg>
  );
}

const CHEVRON_LEFT_PATH = "M13.75 6.75L8.75 12L13.75 17.25";

export function IconChevronLeft(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d={CHEVRON_LEFT_PATH} />
    </Svg>
  );
}

const CHEVRON_RIGHT_PATH = "M10.25 6.75L15.25 12L10.25 17.25";

export function IconChevronRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d={CHEVRON_RIGHT_PATH} />
    </Svg>
  );
}

export function IconArrowRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M5.25 12H18.75" />
      <path {...stroke} d="M13.5 6.75L18.75 12L13.5 17.25" />
    </Svg>
  );
}

const CHECK_PATH = "M5.75 12.75L9.5 16.25L18.25 7.75";

export function IconCheck(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d={CHECK_PATH} />
    </Svg>
  );
}

export function IconCheckCircle(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 12C4.75 7.99594 7.99594 4.75 12 4.75V4.75C16.0041 4.75 19.25 7.99594 19.25 12V12C19.25 16.0041 16.0041 19.25 12 19.25V19.25C7.99594 19.25 4.75 16.0041 4.75 12V12Z"
      />
      <path
        {...stroke}
        d="M9.75 12.75L10.1837 13.6744C10.5275 14.407 11.5536 14.4492 11.9564 13.7473L14.25 9.75"
      />
    </Svg>
  );
}

/** Solid status dot whose check is genuinely knocked out, so translucent
 * surfaces and artwork show through instead of being imitated with a fixed
 * background color. */
export function IconCheckCircleFilled(p: IconProps) {
  const maskId = React.useId();
  return (
    <Svg {...p}>
      <defs>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="24"
          height="24"
        >
          <rect width="24" height="24" fill="white" />
          <path
            d="M8.5 12.25L10.75 14.25L15.5 9.5"
            fill="none"
            stroke="black"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
    </Svg>
  );
}

export function IconQuestionCircle(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path
        {...stroke}
        d="M9.75 9.75C9.75 8.50736 10.7574 7.5 12 7.5C13.2426 7.5 14.25 8.50736 14.25 9.75C14.25 11.25 12 11.5 12 13"
      />
      <path {...stroke} d="M12 16.25H12.01" />
    </Svg>
  );
}

// Enter/return key glyph: a corner-down-left arrow. Used as the keyboard hint
// on the Create button (replaces the bare ↵ character).
export function IconReturn(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M17.25 8.25V10.5C17.25 11.88 16.13 13 14.75 13H7" />
      <path {...stroke} d="M10.25 16.5L6.75 13L10.25 9.5" />
    </Svg>
  );
}

export function IconBolt(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M10.75 13.25H6.75L13.25 4.75V10.75H17.25L10.75 19.25V13.25Z"
      />
    </Svg>
  );
}

export function IconArrowDownRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M17.25 8.75V17.25H8.75" />
      <path {...stroke} d="M17 17L6.75 6.75" />
    </Svg>
  );
}

export function IconArrowTurnDownRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 5.75V9.25C6.75 13.116 9.884 16.25 13.75 16.25H18.25"
      />
      <path {...stroke} d="M15.25 13.25L18.25 16.25L15.25 19.25" />
    </Svg>
  );
}

// ↗ open-in-new / external-link arrow — the icon-set replacement for the raw
// "↗" glyph on the Preview and Preview environment links.
export function IconArrowUpRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M8.75 15.25L15.25 8.75" />
      <path {...stroke} d="M9.25 8.75H15.25V14.75" />
    </Svg>
  );
}

export function IconShare(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M9.25 4.75H6.75C5.64543 4.75 4.75 5.64543 4.75 6.75V17.25C4.75 18.3546 5.64543 19.25 6.75 19.25H17.25C18.3546 19.25 19.25 18.3546 19.25 17.25V14.75M19.25 9.25V4.75H14.75M19 5L11.75 12.25"
      />
    </Svg>
  );
}

// Hash / number sign — the "Copy number" affordance on the PR chip menu.
export function IconHash(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M9.5 4.75L7.5 19.25" />
      <path {...stroke} d="M16.5 4.75L14.5 19.25" />
      <path {...stroke} d="M5 8.75H18.5" />
      <path {...stroke} d="M4.5 15.25H18" />
    </Svg>
  );
}

// Message formatting, for the Channels composer's toolbar (Slack's own row:
// bold, italic, strikethrough, link, lists, quote, code, code block).
export function IconBold(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M7.75 5.75h5a3 3 0 0 1 0 6h-5v-6Zm0 6h5.75a3.25 3.25 0 0 1 0 6.5H7.75v-6.5Z"
      />
    </Svg>
  );
}

export function IconItalic(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M10.75 5.75h6.5M6.75 18.25h6.5M14 5.75l-4 12.5" />
    </Svg>
  );
}

export function IconStrikethrough(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 12h14.5" />
      <path
        {...stroke}
        d="M16.25 7.5c-.6-1.2-2.1-1.95-4.15-1.95-2.4 0-4.1 1.15-4.1 3 0 .9.4 1.6 1.1 2.1M8 16.25c.55 1.3 2.15 2.2 4.25 2.2 2.55 0 4.25-1.25 4.25-3.15 0-.7-.2-1.3-.65-1.8"
      />
    </Svg>
  );
}

export function IconListBullet(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M10.75 6.75h8.5M10.75 12h8.5M10.75 17.25h8.5" />
      <circle cx="6" cy="6.75" r="1.25" fill="currentColor" />
      <circle cx="6" cy="12" r="1.25" fill="currentColor" />
      <circle cx="6" cy="17.25" r="1.25" fill="currentColor" />
    </Svg>
  );
}

export function IconListOrdered(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M10.75 6.75h8.5M10.75 12h8.5M10.75 17.25h8.5" />
      <path
        {...stroke}
        d="M5 5.25l1.25-.5v4M5 13.25c0-.75.55-1.25 1.25-1.25s1.25.45 1.25 1.1c0 .9-2.5 1.65-2.5 2.9h2.5"
      />
    </Svg>
  );
}

export function IconQuote(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.75 4.75v14.5M10.75 7.75h8.5M10.75 12h8.5M10.75 16.25h5.5"
      />
    </Svg>
  );
}

export function IconCode(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M8.25 7.75 4 12l4.25 4.25M15.75 7.75 20 12l-4.25 4.25M13.25 5.75l-2.5 12.5"
      />
    </Svg>
  );
}

export function IconCodeBlock(p: IconProps) {
  return (
    <Svg {...p}>
      <rect
        {...stroke}
        x="4.75"
        y="4.75"
        width="14.5"
        height="14.5"
        rx="2.25"
      />
      <path
        {...stroke}
        d="M10 9.75 7.75 12 10 14.25M14 9.75 16.25 12 14 14.25"
      />
    </Svg>
  );
}

// A plain face: the composer's emoji button (IconReactionAdd is the one
// with a plus, for reacting to a message).
export function IconSmile(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path {...stroke} d="M9 14.25c.75.9 1.8 1.5 3 1.5s2.25-.6 3-1.5" />
      <circle cx="9.5" cy="10" r="1" fill="currentColor" />
      <circle cx="14.5" cy="10" r="1" fill="currentColor" />
    </Svg>
  );
}

// "Aa": the channel composer's show and hide formatting toggle.
export function IconTextCapitalise(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 17.25 8 6.75l3.25 10.5M6 14.25h4" />
      <circle {...stroke} cx="16.5" cy="14.5" r="2.75" />
      <path {...stroke} d="M19.25 11.75v5.5" />
    </Svg>
  );
}

// A leaf with its vein: the emoji picker's Nature & food tab.
export function IconLeaf(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.75 18.25C5.75 10.75 9.75 5.75 18.25 5.75C18.25 14.25 13.25 18.25 5.75 18.25Z"
      />
      <path {...stroke} d="M5.75 18.25L12.75 11.25" />
    </Svg>
  );
}

// A cup with a handle and steam: the emoji picker's Food & drink tab.
export function IconCup(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.75 10.75H16.25V14.25A4 4 0 0 1 12.25 18.25H9.75A4 4 0 0 1 5.75 14.25Z"
      />
      <path {...stroke} d="M16.25 11.75H17A2 2 0 0 1 17 15.75H16" />
      <path {...stroke} d="M9 4.75V7.25M12.75 4.75V7.25" />
    </Svg>
  );
}

// A tennis ball's seams: the emoji picker's Activities tab.
export function IconBall(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path {...stroke} d="M6.75 7C9.25 9.5 9.25 14.5 6.75 17" />
      <path {...stroke} d="M17.25 7C14.75 9.5 14.75 14.5 17.25 17" />
    </Svg>
  );
}

// An outlined heart: the emoji picker's Symbols tab.
export function IconHeart(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M12 18.75C11.6 18.75 4.75 14.75 4.75 9.85A3.85 3.85 0 0 1 12 7.6A3.85 3.85 0 0 1 19.25 9.85C19.25 14.75 12.4 18.75 12 18.75Z"
      />
    </Svg>
  );
}

// A paper plane: send a chat message, as Slack draws it.
export function IconSend(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.4 4.95 19.25 12 5.4 19.05a.5.5 0 0 1-.7-.6L7 12 4.7 5.55a.5.5 0 0 1 .7-.6ZM7 12h5.75"
      />
    </Svg>
  );
}

// A curved arrow to the right: share or forward a message.
export function IconForward(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M14.25 6.25 19.25 11l-5 4.75M19 11h-7.25c-3.9 0-7 2.9-7 6.75"
      />
    </Svg>
  );
}

export function IconDotsVertical(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="6.5" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="17.5" r="1.4" fill="currentColor" />
    </Svg>
  );
}

// A key: the Keychain, credentials sessions borrow with your approval.
export function IconKey(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="8.25" cy="15.75" r="3.5" />
      <path {...stroke} d="M10.75 13.25L18.25 5.75" />
      <path {...stroke} d="M15.75 8.25L18 10.5" />
      <path {...stroke} d="M17.25 6.75L19.25 8.75" />
    </Svg>
  );
}

// A padlock: a private Slack channel in the Channels place.
export function IconLock(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="5.75" y="10.75" width="12.5" height="8.5" rx="2" />
      <path {...stroke} d="M8.75 10.5V8a3.25 3.25 0 0 1 6.5 0v2.5" />
    </Svg>
  );
}

// Filled play triangle — starts the local app preview (replaces the raw "▶" glyph). The
// round linejoin softens the tips so it matches the stroke set's rounding.
export function IconPlay(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} fill="currentColor" d="M9 7.5L16.5 12L9 16.5V7.5Z" />
    </Svg>
  );
}

// Pause bars on the same 24-unit grid as the transport controls.
export function IconPause(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M7 5.5h3v13H7zM14 5.5h3v13h-3z" />
    </Svg>
  );
}

// Outlined play triangle — same glyph, stroke-only so it reads like the rest of
// the icon set (used for the session-header preview affordance, where the state
// color carries the meaning and a filled wedge looked heavy). Drawn large in the
// 24-grid so it carries the same visual weight as the globe beside it (a plain
// triangle occupies less of its box than a circle at the same `size`).
export function IconPlayOutline(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M6.5 4.5L19.5 12L6.5 19.5V4.5Z" />
    </Svg>
  );
}

/** Play inside a screen outline, matching Apple's `play.rectangle`. */
export function IconPlayRectangle(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="3.75" y="6" width="16.5" height="12" rx="2.25" />
      <path {...stroke} d="M10 9L15 12L10 15V9Z" />
    </Svg>
  );
}

// Camera — snapshot the preview. Redrawn on the 24-grid so it carries the same
// weight as its split-button siblings (the old hand-drawn 16-viewBox one read
// denser and off-scale).
export function IconCamera(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 8.75C4.75 7.64543 5.64543 6.75 6.75 6.75H8L9 5.25H15L16 6.75H17.25C18.3546 6.75 19.25 7.64543 19.25 8.75V16.25C19.25 17.3546 18.3546 18.25 17.25 18.25H6.75C5.64543 18.25 4.75 17.3546 4.75 16.25V8.75Z"
      />
      <circle {...stroke} cx="12" cy="12.25" r="3" fill="none" />
    </Svg>
  );
}

// Picture: a framed photo, where IconCamera is the act of taking one. Both
// exist because a profile picture is a FILE you replace, not a shot the app
// captures. Frame spans the set's 4.75 → 19.25.
export function IconImage(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="4.75" width="14.5" height="14.5" rx="3" />
      <circle {...stroke} cx="9.5" cy="9.5" r="1.25" fill="none" />
      {/* The ridge runs into the frame's lower corners rather than stopping
          inside it: a hill floating in the middle of the box reads as a shape
          on a card, not as a photograph. */}
      <path
        {...stroke}
        d="M5.25 17.25L9.6 12.65C10.1 12.12 10.94 12.12 11.44 12.65L15.75 17.25"
      />
      <path
        {...stroke}
        d="M13.5 14.85L15.1 13.2C15.6 12.68 16.43 12.68 16.93 13.2L18.75 15.1"
      />
    </Svg>
  );
}

// Arms run 4.75 → 19.25, the same 14.5 of the 24 grid the sidebar, chart and
// link glyphs draw. The old 5.75 → 18.25 cross covered only 12.5, so a plus
// rendered visibly smaller than whatever sat beside it at the same size, and
// call sites kept compensating with a one-off bump (25 beside 22 buttons, 22
// on 20px menu rows). Those bumps also scaled the stroke, so the mark came
// back heavier than its neighbours instead of merely bigger. Drawing the
// set's span means a plus needs no exception: size it off the normal scale.
export function IconPlus(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M12 4.75V19.25" />
      <path {...stroke} d="M19.25 12L4.75 12" />
    </Svg>
  );
}

export function IconMinus(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M19.25 12H4.75" />
    </Svg>
  );
}

/* Repo glyph for the session-header breadcrumb: a 2×2 grid of tiles. */
export function IconRepo(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="4.75" width="6" height="6" rx="1.75" />
      <rect {...stroke} x="13.25" y="4.75" width="6" height="6" rx="1.75" />
      <rect {...stroke} x="4.75" y="13.25" width="6" height="6" rx="1.75" />
      <rect {...stroke} x="13.25" y="13.25" width="6" height="6" rx="1.75" />
    </Svg>
  );
}

export function IconPaperclip(p: IconProps) {
  return (
    <Svg viewBox="0 0 25 24" {...p}>
      <path
        {...stroke}
        d="M19.4496 11.9511L13.3335 17.8601C11.4156 19.7131 8.30597 19.7131 6.38804 17.8601C4.46306 16.0003 4.47116 12.9826 6.4061 11.1325L12.0503 5.70078C13.3626 4.43293 15.4902 4.43292 16.8025 5.70075C18.1196 6.97324 18.114 9.038 16.7901 10.3039L11.0824 15.7858C10.374 16.4702 9.22538 16.4702 8.51694 15.7858C7.80849 15.1013 7.80849 13.9916 8.51695 13.3071L13.2435 8.74069"
      />
    </Svg>
  );
}

export function IconAtSign(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="3.25" />
      <path
        {...stroke}
        d="M12 19.25C7.99594 19.25 4.75 16.0041 4.75 12C4.75 7.99594 7.99594 4.75 12 4.75C18.8125 4.75 19.25 9.125 19.25 12V13.25C19.25 14.3546 18.3546 15.25 17.25 15.25C16.1454 15.25 15.25 14.3546 15.25 13.25V8.75"
      />
    </Svg>
  );
}

export function IconCrosshair(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M18.25 12C18.25 15.4518 15.4518 18.25 12 18.25C8.54822 18.25 5.75 15.4518 5.75 12C5.75 8.54822 8.54822 5.75 12 5.75C15.4518 5.75 18.25 8.54822 18.25 12Z"
      />
      <path {...stroke} d="M12 4.75V9.25" />
      <path {...stroke} d="M19.25 12L14.75 12" />
      <path {...stroke} d="M12 14.75V19.25" />
      <path {...stroke} d="M9.25 12L4.75 12" />
    </Svg>
  );
}

export function IconCursor(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M8.25 7L17.75 11.75L13.5 13.25L11.75 17.5L8.25 7Z" />
      <path {...stroke} d="M5.25 8.5H3.75" />
      <path {...stroke} d="M6.25 6.25L5.25 5.25" />
      <path {...stroke} d="M8.5 5.25V3.75" />
    </Svg>
  );
}

export function IconBrowserTab(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M9.75 4.75H7.75C6.09315 4.75 4.75 6.09315 4.75 7.75V16.25C4.75 17.9069 6.09315 19.25 7.75 19.25H16.25C17.9069 19.25 19.25 17.9069 19.25 16.25V8.25M9.75 4.75V7.25C9.75 7.80228 10.1977 8.25 10.75 8.25H14.25M9.75 4.75H14.25M19.25 8.25V7.75C19.25 6.09315 17.9069 4.75 16.25 4.75H14.25M19.25 8.25H14.25M14.25 8.25V4.75"
      />
    </Svg>
  );
}

/* ── Tool icons (transcript work blocks) ─────────────────── */

export function IconTerminal(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M5.25 7.25L10.25 12L5.25 16.75" />
      <path {...stroke} d="M12.25 16.75H18.75" />
    </Svg>
  );
}

const FILE_PATHS = [
  "M7.75 19.25H16.25C17.3546 19.25 18.25 18.3546 18.25 17.25V9L14 4.75H7.75C6.64543 4.75 5.75 5.64543 5.75 6.75V17.25C5.75 18.3546 6.64543 19.25 7.75 19.25Z",
  "M18 9.25H13.75V5",
];

export function IconFile(p: IconProps) {
  return (
    <Svg {...p}>
      {FILE_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

/** File Text 2 — a folded page with readable text lines. */
export function IconFileText2(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M7.75 19.25H16.25C17.3546 19.25 18.25 18.3546 18.25 17.25V9L14 4.75H7.75C6.64543 4.75 5.75 5.64543 5.75 6.75V17.25C5.75 18.3546 6.64543 19.25 7.75 19.25Z"
      />
      <path {...stroke} d="M18 9.25H13.75V5" />
      <path {...stroke} d="M8.25 12H15.75" />
      <path {...stroke} d="M8.25 15.25H15.75" />
      <path {...stroke} d="M8.25 8.75H10.25" />
    </Svg>
  );
}

/** A page with a folded corner — the composer's team-note mode. */
export function IconNote(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M13.75 19.25H6.75C5.64543 19.25 4.75 18.3546 4.75 17.25V6.75C4.75 5.64543 5.64543 4.75 6.75 4.75H17.25C18.3546 4.75 19.25 5.64543 19.25 6.75V13.75M13.75 19.25L19.25 13.75M13.75 19.25V14.75C13.75 14.1977 14.1977 13.75 14.75 13.75H19.25"
      />
    </Svg>
  );
}

export function IconPencil(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 19.25L9 18.25L18.2929 8.95711C18.6834 8.56658 18.6834 7.93342 18.2929 7.54289L16.4571 5.70711C16.0666 5.31658 15.4334 5.31658 15.0429 5.70711L5.75 15L4.75 19.25Z"
      />
      <path {...stroke} d="M14.0234 7.03906L17.0234 10.0391" />
    </Svg>
  );
}

export function IconSearch(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="10.5" cy="10.5" r="5.75" />
      <path {...stroke} d="M14.85 14.85L18.75 18.75" />
    </Svg>
  );
}

export function IconHome(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 10.25L12 4.75L19.25 10.25" />
      <path {...stroke} d="M6.25 9.25V18.25H17.75V9.25" />
      <path {...stroke} d="M9.75 18.25V13.25H14.25V18.25" />
    </Svg>
  );
}

/**
 * A pulse, for the Feed: what the team has been shipping, as it lands.
 *
 * Two glyphs came before it. Three dots beside three lines was the picture
 * Tasks wears (IconListCircles) one row below it. Broadcast arcs replaced
 * that, and they say RSS: a stream you subscribe to from somewhere else,
 * when this page is your own team's merges. They also carry all their ink in
 * one corner, so the row sat off the glyph column its neighbours share.
 *
 * A pulse is centred on the grid, reads as activity rather than a source, and
 * is the one silhouette in the rail that isn't nodes, boxes or bars.
 */
export function IconFeed(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 12H7.75L10 5.75L13.75 18.25L16 12H19.25" />
    </Svg>
  );
}

export function IconPeople(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="9.75" cy="9.25" r="3.5" />
      <path
        {...stroke}
        d="M4.75 18.75C4.75 15.85 6.99 14.25 9.75 14.25C12.51 14.25 14.75 15.85 14.75 18.75"
      />
      <circle {...stroke} cx="17" cy="8.5" r="2.5" />
      <path {...stroke} d="M16.5 13.6C18.35 13.85 19.75 15.45 19.75 17.75" />
    </Svg>
  );
}

// One person rather than IconPeople's group: a single owner, as on a support
// ticket's assignee.
export function IconPerson(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M14.25 7C14.25 8.24264 13.2426 9.25 12 9.25C10.7574 9.25 9.75 8.24264 9.75 7C9.75 5.75736 10.7574 4.75 12 4.75C13.2426 4.75 14.25 5.75736 14.25 7Z"
      />
      <path
        {...stroke}
        d="M12 9.75C8.6 9.75 7.75 11.5 7.75 14.25H9.75V17.25C9.75 18.3546 10.6454 19.25 11.75 19.25H12.25C13.3546 19.25 14.25 18.3546 14.25 17.25V14.25H16.25C16.25 11.5 15.4 9.75 12 9.75Z"
      />
    </Svg>
  );
}

export function IconUser(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="8" r="3.25" />
      <path
        {...stroke}
        d="M6.8475 19.25H17.1525C18.2944 19.25 19.174 18.2681 18.6408 17.2584C17.8563 15.7731 16.068 14 12 14C7.93201 14 6.14367 15.7731 5.35924 17.2584C4.82597 18.2681 5.70558 19.25 6.8475 19.25Z"
      />
    </Svg>
  );
}

// IconUser with a plus beside it: add a person (invite a member).
export function IconUserPlus(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="10" cy="8" r="3.25" />
      <path
        {...stroke}
        d="M4.75 19.25C4.75 16.35 7.1 14.25 10 14.25C10.9 14.25 11.75 14.45 12.5 14.8"
      />
      <path {...stroke} d="M18 13.75V19.25" />
      <path {...stroke} d="M20.75 16.5H15.25" />
    </Svg>
  );
}

export function IconBadge(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M14.25 8.75L18.25 4.75H5.75L9.75 8.75" />
      <circle {...stroke} cx="12" cy="14" r="5.25" />
    </Svg>
  );
}

// Flag on a pole: priority, the way every ticket tool draws it.
export function IconFlag(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 5.75V19.25" />
      <path
        {...stroke}
        d="M19.25 15.25V5.75C19.25 5.75 18.5 6.25 16 6.25C13.5 6.25 12 4.75 9 4.75C6 4.75 4.75 5.75 4.75 5.75V15.25C4.75 15.25 6.5 14.25 9 14.25C11.5 14.25 13.5 16.25 16 16.25C18.5 16.25 19.25 15.25 19.25 15.25Z"
      />
    </Svg>
  );
}

export function IconTag(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="15" cy="9" r="1" fill="currentColor" />
      <path
        {...stroke}
        d="M12 4.75H19.25V12L12.5535 18.6708C11.7544 19.4668 10.4556 19.445 9.68369 18.6226L5.28993 13.941C4.54041 13.1424 4.57265 11.8895 5.36226 11.1305L12 4.75Z"
      />
    </Svg>
  );
}

export function IconGlobe(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path {...stroke} d="M4.75 12H19.25" />
      <path
        {...stroke}
        d="M12 4.75C13.6569 4.75 15 7.99594 15 12C15 16.0041 13.6569 19.25 12 19.25C10.3431 19.25 9 16.0041 9 12C9 7.99594 10.3431 4.75 12 4.75Z"
      />
    </Svg>
  );
}

export function IconSparkle(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M12 4.75C12.75 8.5 15.5 11.25 19.25 12C15.5 12.75 12.75 15.5 12 19.25C11.25 15.5 8.5 12.75 4.75 12C8.5 11.25 11.25 8.5 12 4.75Z"
      />
    </Svg>
  );
}

export function IconPin(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M8.75 7.75L7.75 4.75H16.25L15.25 7.75V10C18.25 11 18.25 14.25 18.25 14.25H5.75C5.75 14.25 5.75 11 8.75 10V7.75Z"
      />
      <path {...stroke} d="M12 14.5V19.25" />
    </Svg>
  );
}

const FOLDER_PATH =
  "M4.75 16.25V7.75C4.75 6.64543 5.64543 5.75 6.75 5.75H9.68934C9.88823 5.75 10.079 5.82902 10.2197 5.96967L12 7.75H17.25C18.3546 7.75 19.25 8.64543 19.25 9.75V16.25C19.25 17.3546 18.3546 18.25 17.25 18.25H6.75C5.64543 18.25 4.75 17.3546 4.75 16.25Z";

export function IconFolder(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d={FOLDER_PATH} />
    </Svg>
  );
}

export function IconFolderPlus(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 16.25V7.75C4.75 6.64543 5.64543 5.75 6.75 5.75H9.68934C9.88823 5.75 10.079 5.82902 10.2197 5.96967L12 7.75H17.25C18.3546 7.75 19.25 8.64543 19.25 9.75V16.25C19.25 17.3546 18.3546 18.25 17.25 18.25H6.75C5.64543 18.25 4.75 17.3546 4.75 16.25Z"
      />
      <path {...stroke} d="M12 10.75V15.25" />
      <path {...stroke} d="M9.75 13H14.25" />
    </Svg>
  );
}

export function IconGear(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M13.1191 5.61336C13.0508 5.11856 12.6279 4.75 12.1285 4.75H11.8715C11.3721 4.75 10.9492 5.11856 10.8809 5.61336L10.7938 6.24511C10.7382 6.64815 10.4403 6.96897 10.0622 7.11922C10.006 7.14156 9.95021 7.16484 9.89497 7.18905C9.52217 7.3524 9.08438 7.3384 8.75876 7.09419L8.45119 6.86351C8.05307 6.56492 7.49597 6.60451 7.14408 6.9564L6.95641 7.14408C6.60452 7.49597 6.56492 8.05306 6.86351 8.45118L7.09419 8.75876C7.33841 9.08437 7.3524 9.52216 7.18905 9.89497C7.16484 9.95021 7.14156 10.006 7.11922 10.0622C6.96897 10.4403 6.64815 10.7382 6.24511 10.7938L5.61336 10.8809C5.11856 10.9492 4.75 11.372 4.75 11.8715V12.1285C4.75 12.6279 5.11856 13.0508 5.61336 13.1191L6.24511 13.2062C6.64815 13.2618 6.96897 13.5597 7.11922 13.9378C7.14156 13.994 7.16484 14.0498 7.18905 14.105C7.3524 14.4778 7.3384 14.9156 7.09419 15.2412L6.86351 15.5488C6.56492 15.9469 6.60451 16.504 6.9564 16.8559L7.14408 17.0436C7.49597 17.3955 8.05306 17.4351 8.45118 17.1365L8.75876 16.9058C9.08437 16.6616 9.52216 16.6476 9.89496 16.811C9.95021 16.8352 10.006 16.8584 10.0622 16.8808C10.4403 17.031 10.7382 17.3519 10.7938 17.7549L10.8809 18.3866C10.9492 18.8814 11.3721 19.25 11.8715 19.25H12.1285C12.6279 19.25 13.0508 18.8814 13.1191 18.3866L13.2062 17.7549C13.2618 17.3519 13.5597 17.031 13.9378 16.8808C13.994 16.8584 14.0498 16.8352 14.105 16.8109C14.4778 16.6476 14.9156 16.6616 15.2412 16.9058L15.5488 17.1365C15.9469 17.4351 16.504 17.3955 16.8559 17.0436L17.0436 16.8559C17.3955 16.504 17.4351 15.9469 17.1365 15.5488L16.9058 15.2412C16.6616 14.9156 16.6476 14.4778 16.811 14.105C16.8352 14.0498 16.8584 13.994 16.8808 13.9378C17.031 13.5597 17.3519 13.2618 17.7549 13.2062L18.3866 13.1191C18.8814 13.0508 19.25 12.6279 19.25 12.1285V11.8715C19.25 11.3721 18.8814 10.9492 18.3866 10.8809L17.7549 10.7938C17.3519 10.7382 17.031 10.4403 16.8808 10.0622C16.8584 10.006 16.8352 9.95021 16.8109 9.89496C16.6476 9.52216 16.6616 9.08437 16.9058 8.75875L17.1365 8.4512C17.4351 8.05308 17.3955 7.49599 17.0436 7.1441L16.8559 6.95642C16.504 6.60453 15.9469 6.56494 15.5488 6.86353L15.2412 7.09419C14.9156 7.33841 14.4778 7.3524 14.105 7.18905C14.0498 7.16484 13.994 7.14156 13.9378 7.11922C13.5597 6.96897 13.2618 6.64815 13.2062 6.24511L13.1191 5.61336Z"
      />
      <path
        {...stroke}
        d="M13.25 12C13.25 12.6904 12.6904 13.25 12 13.25C11.3096 13.25 10.75 12.6904 10.75 12C10.75 11.3096 11.3096 10.75 12 10.75C12.6904 10.75 13.25 11.3096 13.25 12Z"
      />
    </Svg>
  );
}

export function IconLogOut(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M9.25 5.25h-2.5a2 2 0 0 0-2 2v9.5a2 2 0 0 0 2 2h2.5"
      />
      <path {...stroke} d="M14.25 8.25 18 12l-3.75 3.75" />
      <path {...stroke} d="M18 12H9.25" />
    </Svg>
  );
}

// Drawn 10.5 x 14.5 on the grid, centred on (12, 12): a narrow object at the
// set's full height, the same proportions as IconBolt. It used to be 8.5 x 11.5
// sitting 1.5 units low, which is why it read a size smaller than the glyph
// beside it in a menu and why call sites kept scaling it up by hand.
export function IconPlug(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 8.5H17.25V10.5C17.25 13.3995 14.8995 15.75 12 15.75C9.10051 15.75 6.75 13.3995 6.75 10.5V8.5Z"
      />
      <path {...stroke} d="M9.25 8.25V4.75" />
      <path {...stroke} d="M14.75 8.25V4.75" />
      <path {...stroke} d="M12 15.75V19.25" />
    </Svg>
  );
}

// Share-nodes glyph (one node linked to two) — matches the Connections nav
// item. Drawn on the 24-grid so it carries the same visual weight as the
// other composer icons (the old IconPlug read visibly smaller).
export function IconConnections(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="7" cy="12" r="2.25" fill="none" />
      <circle {...stroke} cx="16.5" cy="6.75" r="2.25" fill="none" />
      <circle {...stroke} cx="16.5" cy="17.25" r="2.25" fill="none" />
      <path {...stroke} d="M8.95 10.9L14.55 7.85" />
      <path {...stroke} d="M8.95 13.1L14.55 16.4" />
    </Svg>
  );
}

export function IconBook(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.75 19.25V6.75C5.75 5.64543 6.64543 4.75 7.75 4.75H18.25V16.25H7.5C6.5335 16.25 5.75 17.0335 5.75 18V19.25Z"
      />
      <path {...stroke} d="M5.75 19.25H18.25" />
    </Svg>
  );
}

/** Books on a shelf, one leaning: the Library place, a collection rather
 *  than one book to read. */
export function IconBooks(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 19.25V7.75C4.75 7.19772 5.19772 6.75 5.75 6.75H7.25C7.80228 6.75 8.25 7.19772 8.25 7.75V19.25"
      />
      <path
        {...stroke}
        d="M8.25 19.25V5.75C8.25 5.19772 8.69772 4.75 9.25 4.75H11.25C11.8023 4.75 12.25 5.19772 12.25 5.75V19.25"
      />
      <path {...stroke} d="M13.33 18.52L15.72 7.27L19.14 8L16.75 19.25Z" />
      <path {...stroke} d="M3.75 19.25H20.25" />
    </Svg>
  );
}

/** A lifebuoy: support, as a place rather than a mailbox. */
export function IconLifebuoy(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <circle {...stroke} cx="12" cy="12" r="3.25" />
      <path
        {...stroke}
        d="M9.75 9.75L6.9 6.9M14.25 9.75L17.1 6.9M14.25 14.25L17.1 17.1M9.75 14.25L6.9 17.1"
      />
    </Svg>
  );
}

export function IconBranches(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="7" cy="7" r="1.75" />
      <circle {...stroke} cx="7" cy="17" r="1.75" />
      <circle {...stroke} cx="17" cy="7" r="1.75" />
      <path {...stroke} d="M7 9V15.25" />
      <path
        {...stroke}
        d="M17 9C17 12 14 12.75 12 13C10 13.25 8.5 14 7.75 15"
      />
    </Svg>
  );
}

export function IconNewBranch(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 9.5V14.5M10.75 12.25H15.25C16.3546 12.25 17.25 11.3546 17.25 10.25V9.5M9.25 7C9.25 8.24264 8.24264 9.25 7 9.25C5.75736 9.25 4.75 8.24264 4.75 7C4.75 5.75736 5.75736 4.75 7 4.75C8.24264 4.75 9.25 5.75736 9.25 7ZM19.25 7C19.25 8.24264 18.2426 9.25 17 9.25C15.7574 9.25 14.75 8.24264 14.75 7C14.75 5.75736 15.7574 4.75 17 4.75C18.2426 4.75 19.25 5.75736 19.25 7ZM9.25 17C9.25 18.2426 8.24264 19.25 7 19.25C5.75736 19.25 4.75 18.2426 4.75 17C4.75 15.7574 5.75736 14.75 7 14.75C8.24264 14.75 9.25 15.7574 9.25 17Z"
      />
    </Svg>
  );
}

/**
 * Checklist glyph: an open circle per item, not a tick. Three ticks at 20px
 * (the tool-row size) collapse into a smudge, and they also read as "all
 * done", which a plan in progress is not.
 */
export function IconListCircles(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="6.25" cy="6.5" r="1.75" />
      <circle {...stroke} cx="6.25" cy="12" r="1.75" />
      <circle {...stroke} cx="6.25" cy="17.5" r="1.75" />
      <path {...stroke} d="M11.5 6.5H19.25" />
      <path {...stroke} d="M11.5 12H19.25" />
      <path {...stroke} d="M11.5 17.5H19.25" />
    </Svg>
  );
}

export function IconWrench(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M13.5 6.5C14.5 5.5 16.5 5 17.5 5.5L14.75 8.25L15.75 9.25L18.5 6.5C19 7.5 18.5 9.5 17.5 10.5C16.6 11.4 15.1 11.7 14 11.25L7.75 17.5C7.19772 18.0523 6.30228 18.0523 5.75 17.5C5.19772 16.9477 5.19772 16.0523 5.75 15.5L12 9.25C11.8 8.15 12.6 7.4 13.5 6.5Z"
      />
    </Svg>
  );
}

export function IconServer(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="4.75" width="14.5" height="5.5" rx="1" />
      <rect {...stroke} x="4.75" y="13.75" width="14.5" height="5.5" rx="1" />
      <path {...stroke} d="M16.25 5V10M16.25 14V19" />
    </Svg>
  );
}

export function IconDatabase(p: IconProps) {
  return (
    <Svg {...p}>
      <ellipse {...stroke} cx="12" cy="7" rx="7.25" ry="2.25" />
      <path
        {...stroke}
        d="M19.25 12C19.25 13.1046 15.866 14.25 12 14.25C8.13401 14.25 4.75 13.1046 4.75 12M19.25 7V17C19.25 18.1046 15.866 19.25 12 19.25C8.13401 19.25 4.75 18.1046 4.75 17V7"
      />
    </Svg>
  );
}

export function IconGauge(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M16.75 17.25H17.25C18.3546 17.25 19.25 16.3546 19.25 15.25V8.75C19.25 7.64543 18.3546 6.75 17.25 6.75H6.75C5.64543 6.75 4.75 7.64543 4.75 8.75V15.25C4.75 16.3546 5.64543 17.25 6.75 17.25H7.25M11 16L8.75 11.75M12 9.75V10.25M15.625 10.7213L15.375 11.1543"
      />
      <circle {...stroke} cx="12" cy="17" r="1.25" />
    </Svg>
  );
}

const EXPAND_PATHS = [
  "M14.75 4.75H19.25V9.25",
  "M19.25 4.75L13.75 10.25",
  "M9.25 19.25H4.75V14.75",
  "M4.75 19.25L10.25 13.75",
];

export function IconExpand(p: IconProps) {
  return (
    <Svg {...p}>
      {EXPAND_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

/** IconExpand reversed: the two corners drawn in toward the middle. */
const COLLAPSE_PATHS = [
  "M14.25 5.75V9.75H18.25",
  "M19.25 4.75L14.25 9.75",
  "M9.75 18.25V14.25H5.75",
  "M4.75 19.25L9.75 14.25",
];

export function IconCollapse(p: IconProps) {
  return (
    <Svg {...p}>
      {COLLAPSE_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

// ── Glyphs as markup ───────────────────────────────────────────────────────
// A few controls are built as an innerHTML string rather than as JSX, because
// the surface they sit on is itself injected HTML with no element for React to
// own: the expand button on a rendered mermaid diagram and the copy button on
// a code fence, both created by MarkdownBody (see there, and lib/code-copy.ts).
// Each shares its path data with the JSX icon above it, so there is still one
// drawing per glyph.

const STROKE_MARKUP =
  `stroke="currentColor" stroke-width="${stroke.strokeWidth}"` +
  ` stroke-linecap="${stroke.strokeLinecap}" stroke-linejoin="${stroke.strokeLinejoin}"`;

function iconMarkup(inner: string, size: number, className?: string): string {
  const cls = className ? ` class="${className}"` : "";
  return (
    `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"` +
    ` aria-hidden="true">${inner}</svg>`
  );
}

function pathsMarkup(paths: readonly string[]): string {
  return paths.map((d) => `<path d="${d}" ${STROKE_MARKUP}/>`).join("");
}

/** <IconExpand> as markup. */
export function expandIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(pathsMarkup(EXPAND_PATHS), size);
}

/** <IconCopy> as markup. */
export function copyIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(
    `<rect x="8.75" y="8.75" width="10.5" height="10.5" rx="2" ${STROKE_MARKUP}/>` +
      pathsMarkup([COPY_SHEET_PATH]),
    size,
  );
}

/** <IconSliders> as markup. */
export function slidersIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(
    pathsMarkup(SLIDERS_PATHS) +
      SLIDERS_CIRCLES.map(
        ({ cx, cy }) =>
          `<circle cx="${cx}" cy="${cy}" r="2.25" fill="none" ${STROKE_MARKUP}/>`,
      ).join(""),
    size,
  );
}

/** <IconCheck> as markup. */
export function checkIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(pathsMarkup([CHECK_PATH]), size);
}

/** <IconArrowUp> as markup. */
export function arrowUpIconMarkup(
  size = MIN_ICON_SIZE,
  className?: string,
): string {
  return iconMarkup(pathsMarkup(ARROW_UP_PATHS), size, className);
}

/** <IconArrowDown> as markup. */
export function arrowDownIconMarkup(
  size = MIN_ICON_SIZE,
  className?: string,
): string {
  return iconMarkup(pathsMarkup(ARROW_DOWN_PATHS), size, className);
}

// ── Callout glyphs ─────────────────────────────────────────────────────────
// One per GitHub admonition kind (`> [!NOTE]` … `> [!CAUTION]`), drawn by
// lib/markdown.ts into the callout's title. Same paths as the JSX icons below.

const INFO_CIRCLE_PATHS = ["M12 11.25V16.25", "M12 8.25H12.01"];
const LIGHTBULB_PATHS = [
  "M9.75 17.25V16.4C9.75 15.5 9.2 14.8 8.6 14.2C7.45 13.2 6.75 11.8 6.75 10.25C6.75 7.35 9.1 5 12 5C14.9 5 17.25 7.35 17.25 10.25C17.25 11.8 16.55 13.2 15.4 14.2C14.8 14.8 14.25 15.5 14.25 16.4V17.25",
  "M9.75 17.25H14.25",
  "M10.25 19.25H13.75",
];
const REPORT_PATHS = [
  "M4.75 6.75C4.75 5.645 5.645 4.75 6.75 4.75H17.25C18.355 4.75 19.25 5.645 19.25 6.75V14.25C19.25 15.355 18.355 16.25 17.25 16.25H13L8.75 19.25V16.25H6.75C5.645 16.25 4.75 15.355 4.75 14.25V6.75Z",
  "M12 8.25V11",
  "M12 13.75H12.01",
];
const WARNING_TRIANGLE_PATHS = [
  "M4.9 17.25L10.7 6.1C11.25 5.05 12.75 5.05 13.3 6.1L19.1 17.25C19.6 18.25 18.9 19.25 17.8 19.25H6.2C5.1 19.25 4.4 18.25 4.9 17.25Z",
  "M12 10V13.25",
  "M12 16H12.01",
];
const OCTAGON_ALERT_PATHS = [
  "M8.65 4.75H15.35L19.25 8.65V15.35L15.35 19.25H8.65L4.75 15.35V8.65L8.65 4.75Z",
  "M12 8.5V12.5",
  "M12 15.5H12.01",
];

export type CalloutIconKind =
  | "note"
  | "tip"
  | "important"
  | "warning"
  | "caution";

/** The callout title glyph for one admonition kind, as markup. `className`
 *  lands on the `<svg>`; `strokeWidth` replaces the shared 1.5 on every
 *  stroke (a callout's white glyph on a bright plate reads thinner). */
export function calloutIconMarkup(
  kind: CalloutIconKind,
  size = MIN_ICON_SIZE,
  { className, strokeWidth }: { className?: string; strokeWidth?: number } = {},
): string {
  const markup = calloutIconBody(kind);
  const inner =
    strokeWidth === undefined
      ? markup
      : markup.replaceAll(
          `stroke-width="${stroke.strokeWidth}"`,
          `stroke-width="${strokeWidth}"`,
        );
  return iconMarkup(inner, size, className);
}

function calloutIconBody(kind: CalloutIconKind): string {
  switch (kind) {
    case "note":
      return (
        `<circle cx="12" cy="12" r="7.25" ${STROKE_MARKUP}/>` +
        pathsMarkup(INFO_CIRCLE_PATHS)
      );
    case "tip":
      return pathsMarkup(LIGHTBULB_PATHS);
    case "important":
      return pathsMarkup(REPORT_PATHS);
    case "warning":
      return pathsMarkup(WARNING_TRIANGLE_PATHS);
    case "caution":
      return pathsMarkup(OCTAGON_ALERT_PATHS);
  }
}

export function IconInfoCircle(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      {INFO_CIRCLE_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

export function IconLightbulb(p: IconProps) {
  return (
    <Svg {...p}>
      {LIGHTBULB_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

/** A speech bubble with an exclamation mark: "this needs your attention". */
export function IconReport(p: IconProps) {
  return (
    <Svg {...p}>
      {REPORT_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

export function IconWarningTriangle(p: IconProps) {
  return (
    <Svg {...p}>
      {WARNING_TRIANGLE_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

export function IconOctagonAlert(p: IconProps) {
  return (
    <Svg {...p}>
      {OCTAGON_ALERT_PATHS.map((d) => (
        <path key={d} {...stroke} d={d} />
      ))}
    </Svg>
  );
}

/** <IconChevronLeft> as markup. */
export function chevronLeftIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(pathsMarkup([CHEVRON_LEFT_PATH]), size);
}

/** <IconChevronRight> as markup: the fold caret on a JSON tree row.
 *  `className` lands on the `<svg>` (the caret turns with its row). */
export function chevronRightIconMarkup(
  size = MIN_ICON_SIZE,
  className?: string,
): string {
  return iconMarkup(pathsMarkup([CHEVRON_RIGHT_PATH]), size, className);
}

/** <IconFile> as markup. */
export function fileIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(pathsMarkup(FILE_PATHS), size);
}

/** <IconFolder> as markup. */
export function folderIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(pathsMarkup([FOLDER_PATH]), size);
}

/** The two chevrons of IconChevronLeft and IconChevronRight pulled in to
 *  one glyph: the grip of a before/after slider (lib/compare-block.ts). */
export function chevronsLeftRightIconMarkup(size = MIN_ICON_SIZE): string {
  return iconMarkup(
    pathsMarkup([
      "M9.25 7.75L5 12L9.25 16.25",
      "M14.75 7.75L19 12L14.75 16.25",
    ]),
    size,
  );
}

export function IconTrash(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 7.75L7.59115 17.4233C7.68102 18.4568 8.54622 19.25 9.58363 19.25H14.4164C15.4538 19.25 16.319 18.4568 16.4088 17.4233L17.25 7.75"
      />
      <path
        {...stroke}
        d="M9.75 7.5V6.75C9.75 5.64543 10.6454 4.75 11.75 4.75H12.25C13.3546 4.75 14.25 5.64543 14.25 6.75V7.5"
      />
      <path {...stroke} d="M5 7.75H19" />
    </Svg>
  );
}

export function IconX(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M17.25 6.75L6.75 17.25" />
      <path {...stroke} d="M6.75 6.75L17.25 17.25" />
    </Svg>
  );
}

// Circle-slash: blocked, as in a customer marked spam. Distinct from IconX,
// which dismisses the thing in front of you.
export function IconForbid(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path {...stroke} d="M7 7L17 17" />
    </Svg>
  );
}

export function IconStopSquare(p: IconProps) {
  return (
    <Svg {...p}>
      <rect
        x="7.25"
        y="7.25"
        width="9.5"
        height="9.5"
        rx="2"
        fill="currentColor"
      />
    </Svg>
  );
}

export function IconClock(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path {...stroke} d="M12 8.25V12L14.75 14.25" />
    </Svg>
  );
}

export function IconDollarCircle(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <path
        {...stroke}
        d="M14.25 9.75C14.25 9.75 13.5 8.75 12 8.75C10.75 8.75 9.75 9.4 9.75 10.375C9.75 12.5 14.25 11.5 14.25 13.625C14.25 14.6 13.25 15.25 12 15.25C10.5 15.25 9.75 14.25 9.75 14.25M12 7.75V8.75M12 15.25V16.25"
      />
    </Svg>
  );
}

/** Two overlapping coins: a token count, as opposed to money. */
export function IconTokens(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="9.5" cy="9.5" r="4.75" />
      <path {...stroke} d="M14.24 9.76A4.75 4.75 0 1 1 9.76 14.24" />
    </Svg>
  );
}

export function IconTarget(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" />
      <circle {...stroke} cx="12" cy="12" r="4.25" />
      <circle {...stroke} cx="12" cy="12" r="1.25" />
    </Svg>
  );
}

export function IconShieldCheck(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M12 4.75L4.75 8C4.75 8 4 19.25 12 19.25C20 19.25 19.25 8 19.25 8L12 4.75Z"
      />
      <path {...stroke} d="M9.75 12.75L11 14.25L14.25 9.75" />
    </Svg>
  );
}

export function IconRocket(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M13.4556 6.85504C14.9314 5.50111 16.8613 4.74994 18.864 4.74994H19.2501V5.13607C19.2501 7.1388 18.4989 9.0687 17.145 10.5444L10.9948 17.2478L6.7522 13.0052L13.4556 6.85504Z"
      />
      <path
        {...stroke}
        d="M7.25 16.75L4.75 19.25M9.25 18.75L8.75 19.25M5.25 14.75L4.75 15.25M13 19.25L14.24 14L11 17.25L13 19.25ZM6.75 13L10 9.75L4.75 10.75L6.75 13Z"
      />
    </Svg>
  );
}

export function IconBandAid(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M19.25 14L10 4.75H8.75C6.54086 4.75 4.75 6.54086 4.75 8.75V10L14 19.25H15.25C17.4591 19.25 19.25 17.4591 19.25 15.25V14Z"
      />
      <path {...stroke} d="M11 10L10 11L13 14L14 13L11 10Z" />
    </Svg>
  );
}

export function IconCalendar(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 8.75C4.75 7.64543 5.64543 6.75 6.75 6.75H17.25C18.3546 6.75 19.25 7.64543 19.25 8.75V17.25C19.25 18.3546 18.3546 19.25 17.25 19.25H6.75C5.64543 19.25 4.75 18.3546 4.75 17.25V8.75Z"
      />
      <path {...stroke} d="M4.75 10.75H19.25" />
      <path {...stroke} d="M8.75 4.75V6.75" />
      <path {...stroke} d="M15.25 4.75V6.75" />
    </Svg>
  );
}

export function IconMessage(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 5.25H17.25C18.3546 5.25 19.25 6.14543 19.25 7.25V14.25C19.25 15.3546 18.3546 16.25 17.25 16.25H11.25L7.25 19.25V16.25H6.75C5.64543 16.25 4.75 15.3546 4.75 14.25V7.25C4.75 6.14543 5.64543 5.25 6.75 5.25Z"
      />
    </Svg>
  );
}

export function IconReactionAdd(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M19.1 12.75A7.25 7.25 0 1 1 11.25 4.79" />
      <path {...stroke} d="M9 14.25c.75.9 1.8 1.5 3 1.5s2.25-.6 3-1.5" />
      <path {...stroke} d="M9.25 10V9.75M14.75 10V9.75" />
      <path {...stroke} d="M18.25 3.75v5M15.75 6.25h5" />
    </Svg>
  );
}

export function IconHeadphones(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 16.25V12a7.25 7.25 0 0 1 14.5 0v4.25" />
      <path
        {...stroke}
        d="M4.75 14.75c0-.83.67-1.5 1.5-1.5h1c.83 0 1.5.67 1.5 1.5v3c0 .83-.67 1.5-1.5 1.5h-1c-.83 0-1.5-.67-1.5-1.5v-3ZM15.25 14.75c0-.83.67-1.5 1.5-1.5h1c.83 0 1.5.67 1.5 1.5v3c0 .83-.67 1.5-1.5 1.5h-1c-.83 0-1.5-.67-1.5-1.5v-3Z"
      />
    </Svg>
  );
}

export function IconScreenShare(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 7.75c0-1.1.9-2 2-2h10.5c1.1 0 2 .9 2 2v5.5c0 1.1-.9 2-2 2H6.75c-1.1 0-2-.9-2-2v-5.5Z"
      />
      <path {...stroke} d="M9.75 19.25h4.5M12 15.25v4" />
      <path {...stroke} d="M12 12.75v-4.5M9.75 10.25 12 8l2.25 2.25" />
    </Svg>
  );
}

export function IconMicOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M15.25 10.5V8a3.25 3.25 0 0 0-6.17-1.43M8.75 10.25V12a3.25 3.25 0 0 0 5.4 2.44"
      />
      <path
        {...stroke}
        d="M18.25 11.75V12c0 .9-.19 1.76-.53 2.53M5.75 11.75V12a6.25 6.25 0 0 0 10.2 4.84"
      />
      <path {...stroke} d="M12 18.25v1M4.75 4.75l14.5 14.5" />
    </Svg>
  );
}

export function IconMessages(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.75 5.25H14.25C15.3546 5.25 16.25 6.14543 16.25 7.25V12.25C16.25 13.3546 15.3546 14.25 14.25 14.25H10.25L6.75 17V14.25H5.75C4.64543 14.25 3.75 13.3546 3.75 12.25V7.25C3.75 6.14543 4.64543 5.25 5.75 5.25Z"
      />
      <path
        {...stroke}
        d="M17.25 8.75H18.25C19.3546 8.75 20.25 9.64543 20.25 10.75V15.25C20.25 16.3546 19.3546 17.25 18.25 17.25H17.25V19.5L14.25 17.25H12.75"
      />
    </Svg>
  );
}

export function IconMessageQuestion(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M6.75 5.25H17.25C18.3546 5.25 19.25 6.14543 19.25 7.25V14.25C19.25 15.3546 18.3546 16.25 17.25 16.25H11.25L7.25 19.25V16.25H6.75C5.64543 16.25 4.75 15.3546 4.75 14.25V7.25C4.75 6.14543 5.64543 5.25 6.75 5.25Z"
      />
      <path
        {...stroke}
        d="M10 9.25C10.35 8.35 11.15 7.75 12.15 7.75C13.35 7.75 14.25 8.55 14.25 9.65C14.25 10.55 13.75 11.05 12.9 11.55C12.3 11.9 12 12.25 12 13"
      />
      <path {...stroke} d="M12 14.75H12.01" />
    </Svg>
  );
}

/** Crescent moon for snoozed workspaces (quiet-until-later). */
export function IconMoon(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M18.25 15.03C17.3 15.49 16.24 15.75 15.11 15.75C11.13 15.75 7.9 12.52 7.9 8.54C7.9 7.16 8.29 5.87 8.96 4.77C6.48 5.97 4.75 8.52 4.75 11.47C4.75 15.58 8.08 18.9 12.18 18.9C14.79 18.9 17.08 17.56 18.25 15.03Z"
      />
    </Svg>
  );
}

/** IconSpeaker with its waves crossed out: sound off. */
export function IconSpeakerOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 9.75V14.25C4.75 14.8 5.2 15.25 5.75 15.25H8.25L12.25 18.75V5.25L8.25 8.75H5.75C5.2 8.75 4.75 9.2 4.75 9.75Z"
      />
      <path {...stroke} d="M15.75 9.75L20.25 14.25M20.25 9.75L15.75 14.25" />
    </Svg>
  );
}

/** A screen with a small window in its corner: picture in picture. */
export function IconPictureInPicture(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M19.25 11.25V7.75C19.25 6.65 18.35 5.75 17.25 5.75H6.75C5.65 5.75 4.75 6.65 4.75 7.75V16.25C4.75 17.35 5.65 18.25 6.75 18.25H10.25"
      />
      <rect {...stroke} x="13.25" y="13.75" width="6" height="4.5" rx="1" />
    </Svg>
  );
}

/** A video's play: a solid triangle with rounded corners, as tall as
 *  IconPauseFill's bars. Its outline sits 0.75 right of the grid's centre:
 *  a triangle centred by its outline reads left, and one nudged further
 *  reads right. */
export function IconPlayFill(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        fill="currentColor"
        d="M7.6 6.8V17.2A1 1 0 0 0 9.12 18.05L17.42 12.85A1 1 0 0 0 17.42 11.15L9.12 5.95A1 1 0 0 0 7.6 6.8Z"
      />
    </Svg>
  );
}

/** IconPause as two solid bars, for a video's transport beside IconPlay. */
export function IconPauseFill(p: IconProps) {
  return (
    <Svg {...p}>
      <rect
        {...stroke}
        fill="currentColor"
        x="7"
        y="6"
        width="3"
        height="12"
        rx="1"
      />
      <rect
        {...stroke}
        fill="currentColor"
        x="14"
        y="6"
        width="3"
        height="12"
        rx="1"
      />
    </Svg>
  );
}

export function IconSpeaker(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 9.75V14.25C4.75 14.8 5.2 15.25 5.75 15.25H8.25L12.25 18.75V5.25L8.25 8.75H5.75C5.2 8.75 4.75 9.2 4.75 9.75Z"
      />
      <path
        {...stroke}
        d="M15.25 9.75C15.88 10.37 16.25 11.14 16.25 12C16.25 12.86 15.88 13.63 15.25 14.25"
      />
      <path
        {...stroke}
        d="M17.75 7.25C18.99 8.5 19.75 10.17 19.75 12C19.75 13.83 18.99 15.5 17.75 16.75"
      />
    </Svg>
  );
}

export function IconPalette(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M12 4.75C7.99 4.75 4.75 7.99 4.75 12C4.75 16.01 7.99 19.25 12 19.25C12.97 19.25 13.5 18.6 13.5 17.85C13.5 17.42 13.3 17.1 13.06 16.83C12.82 16.56 12.64 16.24 12.64 15.83C12.64 15.04 13.28 14.4 14.07 14.4H15.75C17.68 14.4 19.25 12.83 19.25 10.9C19.25 7.47 16.01 4.75 12 4.75Z"
      />
      <circle cx="8.5" cy="11.5" r="1" fill="currentColor" />
      <circle cx="10.75" cy="8.25" r="1" fill="currentColor" />
      <circle cx="14.75" cy="8.75" r="1" fill="currentColor" />
    </Svg>
  );
}

export function IconBell(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M17.25 12V10C17.25 7.1 14.9 4.75 12 4.75C9.1 4.75 6.75 7.1 6.75 10V12L4.75 16.25H19.25L17.25 12Z"
      />
      <path
        {...stroke}
        d="M9.75 16.5C9.75 17.74 10.76 18.75 12 18.75C13.24 18.75 14.25 17.74 14.25 16.5"
      />
    </Svg>
  );
}

/** IconBell struck through: a conversation that tells you nothing. */
export function IconBellOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M17.25 12V10C17.25 7.1 14.9 4.75 12 4.75C9.1 4.75 6.75 7.1 6.75 10V12L4.75 16.25H19.25L17.25 12Z"
      />
      <path
        {...stroke}
        d="M9.75 16.5C9.75 17.74 10.76 18.75 12 18.75C13.24 18.75 14.25 17.74 14.25 16.5"
      />
      <path {...stroke} d="M4.75 4.75L19.25 19.25" />
    </Svg>
  );
}

export function IconInbox(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M5.25 10.25L7.05 5.85C7.357 5.121 8.07 4.75 8.861 4.75H15.139C15.93 4.75 16.643 5.121 16.95 5.85L18.75 10.25V17.25C18.75 18.3546 17.8546 19.25 16.75 19.25H7.25C6.14543 19.25 5.25 18.3546 5.25 17.25V10.25Z"
      />
      <path
        {...stroke}
        d="M5.25 10.25H9.25L10.25 12.25H13.75L14.75 10.25H18.75"
      />
    </Svg>
  );
}

export function IconStack(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="8.25" y="4.75" width="11" height="11" rx="2" />
      <path
        {...stroke}
        d="M15.75 19.25H6.75C5.64543 19.25 4.75 18.3546 4.75 17.25V8.25"
      />
    </Svg>
  );
}

// Isometric cube (a sealed container) — the sandbox glyph: the session-create
// "Run in sandbox" toggle and the sandbox badge on sandboxed sessions.
export function IconBox(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M12 4.75L18.75 8.5V15.5L12 19.25L5.25 15.5V8.5L12 4.75Z"
      />
      <path {...stroke} d="M5.5 8.75L12 12.25L18.5 8.75" />
      <path {...stroke} d="M12 12.5V19" />
    </Svg>
  );
}

// A drawn region, which is what the screenshot markup tool makes. IconBox is
// a 3D carton and reads as a package; this is the rectangle you drag around
// the thing that is wrong. Corners span the set's 4.75 → 19.25 on the wide
// axis, with the shorter axis inset so it reads as a frame rather than a
// square button.
export function IconRectangle(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="6.75" width="14.5" height="10.5" rx="2" />
    </Svg>
  );
}

// A handset for mobile experiences. Narrow body plus a home indicator, so it
// reads as a phone rather than as a card or a vertical panel.
export function IconPhone(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="8.25" y="4.75" width="7.5" height="14.5" rx="2" />
      <path {...stroke} d="M10.75 16.75H13.25" />
    </Svg>
  );
}

// A handset for a live call, as distinct from IconPhone's device and
// IconMic's dictation. One continuous stroke so it stays legible at 20px.
export function IconCall(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M7.4 4.75c.5 0 .95.3 1.14.76l1.12 2.7c.17.41.1.88-.19 1.22l-1.3 1.53a11.3 11.3 0 0 0 4.87 4.87l1.53-1.3c.34-.29.81-.36 1.22-.19l2.7 1.12c.46.19.76.64.76 1.14v1.9c0 .93-.8 1.68-1.73 1.6C10.53 19.36 4.64 13.47 3.9 6.48A1.6 1.6 0 0 1 5.5 4.75h1.9Z"
      />
    </Svg>
  );
}

// Voice chat: five level bars, tallest in the middle, as distinct from
// IconMic's dictation and IconCall's live handset.
export function IconVoice(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M4.75 10.5v3M8.375 7.75v8.5M12 4.75v14.5M15.625 7.75v8.5M19.25 10.5v3"
      />
    </Svg>
  );
}

// Friendly machine face for automation-owned sessions. Kept geometric and
// neutral so it reads as origin, not as a chat persona or assistant avatar.
export function IconRobot(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M12 4.75V7.25" />
      <circle {...stroke} cx="12" cy="4.75" r="1" />
      <rect {...stroke} x="5.25" y="7.25" width="13.5" height="11.5" rx="3" />
      <path {...stroke} d="M5.25 11H3.75V15H5.25M18.75 11H20.25V15H18.75" />
      <circle cx="9" cy="12.25" r="1" fill="currentColor" />
      <circle cx="15" cy="12.25" r="1" fill="currentColor" />
      <path {...stroke} d="M9.5 15.75H14.5" />
    </Svg>
  );
}

// Archive box (lidded crate with a pull slot), redrawn to this set's 24×24
// grammar — the reversible sibling of IconTrash.
export function IconArchive(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4" y="4.75" width="16" height="4" rx="1" />
      <path
        {...stroke}
        d="M5.5 8.75V17.25C5.5 18.3546 6.39543 19.25 7.5 19.25H16.5C17.6046 19.25 18.5 18.3546 18.5 17.25V8.75"
      />
      <path {...stroke} d="M10 12.25H14" />
    </Svg>
  );
}

// The archive crate with its contents lifting back out — the exact mirror of
// IconArchive, whose pull slot becomes an up arrow.
export function IconUnarchive(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4" y="4.75" width="16" height="4" rx="1" />
      <path
        {...stroke}
        d="M5.5 8.75V17.25C5.5 18.3546 6.39543 19.25 7.5 19.25H16.5C17.6046 19.25 18.5 18.3546 18.5 17.25V8.75"
      />
      <path {...stroke} d="M12 16.25V11.75M9.75 14L12 11.75L14.25 14" />
    </Svg>
  );
}

// Octicon-style git-pull-request, redrawn to this set's 24×24 stroke grammar.
export function IconPullRequest(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="7" cy="6.5" r="1.75" />
      <circle {...stroke} cx="7" cy="17.5" r="1.75" />
      <circle {...stroke} cx="17" cy="17.5" r="1.75" />
      <path {...stroke} d="M7 8.25V15.75" />
      <path {...stroke} d="M12.25 6.5H15C16.1046 6.5 17 7.39543 17 8.5V15.75" />
    </Svg>
  );
}

// iconic-pro circle-dot — GitHub's open-issue mark.
export function IconIssue(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="8.25" />
      <circle {...stroke} cx="12" cy="12" r="2.25" />
    </Svg>
  );
}

// iconic-pro rotate-clockwise: IconRestore mirrored, for reload rather than undo.
export function IconRefresh(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M11 18.25A6.25 6.25 0 1 1 17.25 12v2.385m-2.5-1.635L17 15.25l2.25-2.5"
      />
    </Svg>
  );
}

// iconic-pro rotate-anti-clockwise — the ⟲ "restore" glyph.
export function IconRestore(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M13 18.25A6.25 6.25 0 1 0 6.75 12v2.385m2.5-1.635L7 15.25l-2.25-2.5"
      />
    </Svg>
  );
}

// The restore arc plus clock hands: session history.
export function IconHistory(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M13 18.25A6.25 6.25 0 1 0 6.75 12v2.385m2.5-1.635L7 15.25l-2.25-2.5"
      />
      <path {...stroke} d="M12 9.25V12l2 1.5" />
    </Svg>
  );
}

// Revert / undo: a curved arrow doubling back on itself.
export function IconUndo(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M9 14.25L5.75 11L9 7.75" />
      <path {...stroke} d="M5.75 11H14.25a4 4 0 0 1 0 8H12" />
    </Svg>
  );
}

// Octicon-style git-merge: branch line curving into the merge target.
export function IconGitMerge(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="7" cy="6.5" r="1.75" />
      <circle {...stroke} cx="7" cy="17.5" r="1.75" />
      <circle {...stroke} cx="17" cy="13" r="1.75" />
      <path {...stroke} d="M7 8.25V15.75" />
      <path {...stroke} d="M7 9C7 11.5 10 13 15.25 13" />
    </Svg>
  );
}

// Octicon-style git-commit: one node on the line of history. Same 24-grid and
// node radius as the PR and merge glyphs above, so a commit reads as a sibling
// of those rather than a different family.
export function IconGitCommit(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="3.5" />
      <path {...stroke} d="M12 4.75V8.5M12 15.5V19.25" />
    </Svg>
  );
}

// An eye — "needs your eyes" / review. Distinct from the git-node PR glyphs.
export function IconEye(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M3.25 12C3.25 12 7 5.75 12 5.75C17 5.75 20.75 12 20.75 12C20.75 12 17 18.25 12 18.25C7 18.25 3.25 12 3.25 12Z"
      />
      <circle {...stroke} cx="12" cy="12" r="2.25" />
    </Svg>
  );
}

/** Solid IconEye with its iris knocked out around the pupil, so the mark
 * reads on any surface: a diff file the reader has reviewed. */
export function IconEyeFilled(p: IconProps) {
  const maskId = React.useId();
  return (
    <Svg {...p}>
      <defs>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="24"
          height="24"
        >
          <rect width="24" height="24" fill="white" />
          <circle cx="12" cy="12" r="3.5" fill="black" />
          <circle cx="12" cy="12" r="1.75" fill="white" />
        </mask>
      </defs>
      <path
        d="M2.5 12C2.5 12 6.5 5 12 5C17.5 5 21.5 12 21.5 12C21.5 12 17.5 19 12 19C6.5 19 2.5 12 2.5 12Z"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
    </Svg>
  );
}

/** IconEye with a slash — "hidden from view" (the sidebar's Hide action). */
export function IconEyeOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M9.75 6.15C10.47 5.89 11.22 5.75 12 5.75C17 5.75 20.75 12 20.75 12C20.75 12 19.79 13.6 18.25 15.09"
      />
      <path
        {...stroke}
        d="M15.4 17.66C14.35 18.05 13.21 18.25 12 18.25C7 18.25 3.25 12 3.25 12C3.25 12 4.72 9.55 7.11 7.86"
      />
      <path {...stroke} d="M10.41 10.41A2.25 2.25 0 0 0 13.59 13.59" />
      <path {...stroke} d="M4.75 4.75L19.25 19.25" />
    </Svg>
  );
}

const COPY_SHEET_PATH =
  "M15.25 4.75H6.75C5.64543 4.75 4.75 5.64543 4.75 6.75V15.25";

export function IconCopy(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="8.75" y="8.75" width="10.5" height="10.5" rx="2" />
      <path {...stroke} d={COPY_SHEET_PATH} />
    </Svg>
  );
}

// iconic-pro `link` — two chain hooks joined by a diagonal bar: copy/share a
// link. (Was a hand-drawn two-path variant, which read heavier and rounder
// than the rest of the set next to it in the session header.)
export function IconLink(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M16.75 13.25L18 12C19.6569 10.3431 19.6569 7.65685 18 6V6C16.3431 4.34315 13.6569 4.34315 12 6L10.75 7.25"
      />
      <path
        {...stroke}
        d="M7.25 10.75L6 12C4.34315 13.6569 4.34315 16.3431 6 18V18C7.65685 19.6569 10.3431 19.6569 12 18L13.25 16.75"
      />
      <path {...stroke} d="M14.25 9.75L9.75 14.25" />
    </Svg>
  );
}

// Envelope — "mark as unread".
export function IconMail(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="3.75" y="5.75" width="16.5" height="12.5" rx="2.5" />
      <path {...stroke} d="M4.5 7.5l6.6 4.9a1.5 1.5 0 0 0 1.8 0l6.6-4.9" />
    </Svg>
  );
}

// Dashed ring — "set status" (the status-lane dot, unfilled).
export function IconStatusRing(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="7.25" strokeDasharray="2.6 2.6" />
    </Svg>
  );
}

// iconic-pro `trending-up` glyph, used for Analytics.
export function IconChart(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 11.25L10.25 5.75" />
      <path
        {...stroke}
        d="M5.75 19.2502H6.25C6.80229 19.2502 7.25 18.8025 7.25 18.2502V15.75C7.25 15.1977 6.80229 14.75 6.25 14.75H5.75C5.19772 14.75 4.75 15.1977 4.75 15.75V18.2502C4.75 18.8025 5.19772 19.2502 5.75 19.2502Z"
      />
      <path
        {...stroke}
        d="M11.75 19.2502H12.25C12.8023 19.2502 13.25 18.8025 13.25 18.2502V12.75C13.25 12.1977 12.8023 11.75 12.25 11.75H11.75C11.1977 11.75 10.75 12.1977 10.75 12.75V18.2502C10.75 18.8025 11.1977 19.2502 11.75 19.2502Z"
      />
      <path
        {...stroke}
        d="M17.75 19.2502H18.25C18.8023 19.2502 19.25 18.8025 19.25 18.2502V5.75C19.25 5.19772 18.8023 4.75 18.25 4.75H17.75C17.1977 4.75 16.75 5.19772 16.75 5.75V18.2502C16.75 18.8025 17.1977 19.2502 17.75 19.2502Z"
      />
      <path {...stroke} d="M11.25 8.25V4.75H7.75" />
    </Svg>
  );
}

function IconSparkles(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M15 5.75C15 7.5 13.5 9 11.75 9C13.5 9 15 10.5 15 12.25C15 10.5 16.5 9 18.25 9C16.5 9 15 7.5 15 5.75ZM8 13.75C8 16 8 16 5.75 16C8 16 8 16 8 18.25C8 16 8 16 10.25 16C8 16 8 16 8 13.75ZM17 14.75L14.75 17L17 19.25L19.25 17L17 14.75ZM7 5.75L5.75 7L7 8.25L8.25 7L7 5.75Z"
      />
    </Svg>
  );
}

export { IconSparkles as "IconShapes" };

// ⋯ more options. Deliberately NOT iconic-pro's `dots-horizontal` geometry
// (8/12/16 at r=1): that spans only 10 of the 24 grid and renders visibly
// smaller than the stroke glyphs beside it, which draw ~14.5.
//
// Sized against the text `⋯` this replaced in the session header, measured by
// rasterising it at 20px in the app font: 15.5px total span, ~2.4px dots. An
// ellipsis carries far less ink than a stroke glyph, so it needs to run
// slightly WIDER than their 14.5 units to hold equal presence — matching
// their span makes it look shrunken.
//
// r=1.5 puts each dot at 3 units, 2× the set's 1.5 stroke. A filled dot reads
// lighter than a continuous stroke of the same width (there's simply less of
// it), so matching the stroke width 1:1 leaves the mark looking thin next to
// the glyphs beside it.
export function IconDotsHorizontal(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" />
    </Svg>
  );
}

// Six raised dots, the handle for a row that can be reordered.
export function IconGripVertical(p: IconProps) {
  return (
    <Svg {...p}>
      {[8, 12, 16].flatMap((cy) => [
        <circle key={`l-${cy}`} cx="9" cy={cy} r="1.1" fill="currentColor" />,
        <circle key={`r-${cy}`} cx="15" cy={cy} r="1.1" fill="currentColor" />,
      ])}
    </Svg>
  );
}

// The Desk: a desk lamp — the same object the native app puts on this surface
// (SF Symbols `lamp.desk`), so the two clients name the Desk with one mark.
// Traced from that symbol onto the 24 grid: shade up and to the right, its
// mouth open down-right; the arm folds back down-left over an elbow to a base
// bar. The elbow is what separates a desk lamp from a funnel at 24px — a
// straight arm reads as a watering can. The shade's two sides bow outward for
// the same reason: drawn as a flat triangle it reads as a pennant on a pole,
// and the mouth has to run ~1.6× the cone's length (the symbol's own ratio) or
// the lamp looks folded shut.
export function IconDesk(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        {...stroke}
        d="M10.9 4.4Q15.9 4.15 19.4 5.05L11.8 11.9Q9.75 8.1 10.9 4.4Z"
      />
      <path {...stroke} d="M10.9 4.4L5.2 11.9L8.35 15.4L8.9 19.25" />
      <path {...stroke} d="M4.75 19.25H14.1" />
    </Svg>
  );
}

// The Hub: one node with four spokes, the session that coordinates the
// others. The centre is drawn larger than the nodes so it reads as the one
// in charge at 20px; the spokes stop short of both so the joints stay open.
export function IconHub(p: IconProps) {
  return (
    <Svg {...p}>
      <circle {...stroke} cx="12" cy="12" r="2.75" fill="none" />
      <circle {...stroke} cx="5.25" cy="5.25" r="1.75" fill="none" />
      <circle {...stroke} cx="18.75" cy="5.25" r="1.75" fill="none" />
      <circle {...stroke} cx="5.25" cy="18.75" r="1.75" fill="none" />
      <circle {...stroke} cx="18.75" cy="18.75" r="1.75" fill="none" />
      <path {...stroke} d="M10.05 10.05L6.5 6.5" />
      <path {...stroke} d="M13.95 10.05L17.5 6.5" />
      <path {...stroke} d="M10.05 13.95L6.5 17.5" />
      <path {...stroke} d="M13.95 13.95L17.5 17.5" />
    </Svg>
  );
}

// The two sidebar densities, drawn as the thing they change: rows in a list.
// Both fill the same 6.75–17.25 band, so the pair differs in how many lines
// fit it and how much air each one gets — which is exactly what the setting
// does to the rail. Reading the count is what makes them legible side by side;
// spacing alone is too fine a difference at 20px.
//
// Four lines is the floor for the compact mark. At five the 1.5 stroke leaves
// about a pixel of air between rows once the glyph is scaled to 20px, and the
// whole thing sinters into a grey block.
export function IconDensityDefault(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 6.75H19.25" />
      <path {...stroke} d="M4.75 12H19.25" />
      <path {...stroke} d="M4.75 17.25H19.25" />
    </Svg>
  );
}

export function IconDensityCompact(p: IconProps) {
  return (
    <Svg {...p}>
      <path {...stroke} d="M4.75 6.75H19.25" />
      <path {...stroke} d="M4.75 10.25H19.25" />
      <path {...stroke} d="M4.75 13.75H19.25" />
      <path {...stroke} d="M4.75 17.25H19.25" />
    </Svg>
  );
}

// Diff layouts: one shared column for unified, two parallel columns for split.
export function IconDiffUnified(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="5.25" width="14.5" height="13.5" rx="1.5" />
      <path {...stroke} d="M8 9H16" />
      <path {...stroke} d="M8 12H14" />
      <path {...stroke} d="M8 15H16" />
    </Svg>
  );
}

export function IconDiffSplit(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="5.25" width="14.5" height="13.5" rx="1.5" />
      <path {...stroke} d="M12 5.25V18.75" />
      <path {...stroke} d="M7.25 9H9.5M14.5 9H16.75" />
      <path {...stroke} d="M7.25 12H9.5M14.5 12H16.75" />
      <path {...stroke} d="M7.25 15H9.5M14.5 15H16.75" />
    </Svg>
  );
}

// Asset layouts: four tiles for the pictures, named rows for the list. Both
// draw the SAME set, so the pair has to differ in shape rather than in count:
// the grid is all tile, the list is a small tile with its name beside it,
// which is what each mode actually puts on screen.
export function IconViewGrid(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="4.75" width="6" height="6" rx="1.5" />
      <rect {...stroke} x="13.25" y="4.75" width="6" height="6" rx="1.5" />
      <rect {...stroke} x="4.75" y="13.25" width="6" height="6" rx="1.5" />
      <rect {...stroke} x="13.25" y="13.25" width="6" height="6" rx="1.5" />
    </Svg>
  );
}

export function IconConnectApps(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="4.75" width="6" height="6" rx="1.5" />
      <rect {...stroke} x="13.25" y="4.75" width="6" height="6" rx="1.5" />
      <rect {...stroke} x="4.75" y="13.25" width="6" height="6" rx="1.5" />
      <path {...stroke} d="M13.25 16.25h6m-3-3v6" />
    </Svg>
  );
}

export function IconViewList(p: IconProps) {
  return (
    <Svg {...p}>
      <rect {...stroke} x="4.75" y="5.25" width="3.5" height="3.5" rx="1" />
      <path {...stroke} d="M11.25 7H19.25" />
      <rect {...stroke} x="4.75" y="10.25" width="3.5" height="3.5" rx="1" />
      <path {...stroke} d="M11.25 12H19.25" />
      <rect {...stroke} x="4.75" y="15.25" width="3.5" height="3.5" rx="1" />
      <path {...stroke} d="M11.25 17H19.25" />
    </Svg>
  );
}
