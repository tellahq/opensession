import * as stylex from "@stylexjs/stylex";
import { cn } from "../../ui/cn";
import { focusStyles } from "../../ui/focus-styles";
import type { Styles } from "../../ui/sx";
import { keepMarkScale } from "../../lib/sidebar.stylex";
import {
  color,
  corner,
  media,
  motion,
  radius,
  sidebarScale,
  space,
} from "../../ui/tokens.stylex";
import { Tooltip } from "../../ui/tooltip";
import { IconInbox, IconPlus } from "../icons";

const iconStyles = stylex.create({
  icon: { position: "relative", display: "inline-flex", flexShrink: 0 },
  glyph: {
    WebkitMaskImage: keepMarkScale.cutout,
    maskImage: keepMarkScale.cutout,
  },
  badge: {
    position: "absolute",
    right: keepMarkScale.hang,
    bottom: keepMarkScale.hang,
    display: "flex",
    width: keepMarkScale.badge,
    height: keepMarkScale.badge,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    color: color.onAccent,
  },
});

/** Inbox-plus mark shared by sidebar rows and the top bar. */
export function KeepInSidebarIcon({ className }: { className?: string }) {
  // `className` is a menu's icon ink (MENU_ICON), no property of these.
  return (
    <span className={cn(stylex.props(iconStyles.icon).className, className)}>
      {/* The gap around the badge is cut out of the glyph, not painted: a
		    ring in one colour showed as a white halo on a selected, hovered or
		    menu-highlighted row. The hole is centred on the badge (which hangs
		    4px past the glyph's box, so its centre is 2px inside the corner)
		    and 2px wider than it. */}
      <IconInbox size={20} {...stylex.props(iconStyles.glyph)} />
      <span aria-hidden="true" {...stylex.props(iconStyles.badge)}>
        <IconPlus size={20} />
      </span>
    </span>
  );
}

const styles = stylex.create({
  mark: {
    position: "relative",
    flexShrink: 0,
    cursor: "pointer",
    alignItems: "center",
    justifyContent: "center",
    // The badge hangs 4px past the glyph's right and bottom edges. Across,
    // 8px on the badge's side centres glyph plus badge in the hover wash.
    // Down, the inbox stays on the row's centre line, level with the title
    // and the robot beside it: centring glyph plus badge lifted the inbox
    // 4px above them. The 2px keeps a little of that balance in the wash,
    // the badge sitting low in it, and puts the glyph's box where a 20px
    // icon beside the title sits.
    paddingRight: space.s8,
    paddingBottom: space.s2,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    scale: {
      default: null,
      ":active": { default: motion.pressScale, [media.reducedMotion]: null },
    },
    transitionProperty: "color, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  // Merged after the row's chip so it wins on size. Phones keep the standing
  // chip's 44px touch box; the hover-only marks never show there.
  box: {
    width: {
      default: sidebarScale.keepMarkVar,
      [media.phone]: sidebarScale.touchTarget,
    },
    height: {
      default: sidebarScale.keepMarkVar,
      [media.phone]: sidebarScale.touchTarget,
    },
  },
});

/**
 * The inline claim affordance for a row that is visible but not yet kept.
 * `xstyle` is the row's chip (its box, slot and reveal), merged in the same
 * StyleX call so it out-ranks the mark's own position by argument order.
 */
export function KeepInSidebarMark({
  onKeep,
  label = "Keep in sidebar",
  xstyle,
  onMouseEnter,
}: {
  onKeep: () => void;
  label?: string;
  xstyle: Styles;
  onMouseEnter?: () => void;
}) {
  const keep = (event: { preventDefault(): void; stopPropagation(): void }) => {
    event.preventDefault();
    event.stopPropagation();
    onKeep();
  };
  return (
    <Tooltip label={label}>
      <span
        role="button"
        tabIndex={0}
        aria-label={label}
        data-sidebar-keep=""
        {...stylex.props(styles.mark, focusStyles.ring, xstyle, styles.box)}
        onClick={keep}
        onMouseEnter={onMouseEnter}
        onMouseDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
        onTouchEnd={keep}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") keep(event);
        }}
      >
        <KeepInSidebarIcon />
      </span>
    </Tooltip>
  );
}
