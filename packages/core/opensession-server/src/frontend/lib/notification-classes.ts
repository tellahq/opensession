import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  corner,
  layer,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
} from "../ui/tokens.stylex";
import { notice } from "./viewer.stylex";
import { updateToastScale } from "./sidebar.stylex";

/** A persistent card slides up into place, as the update control does. */
const cardIn = stylex.keyframes({
  from: { opacity: 0, transform: updateToastScale.from },
  to: { opacity: 1, transform: updateToastScale.to },
});

/**
 * Screen-level notification lanes, as StyleX class strings: ui/toast.tsx,
 * UpdatePill and AppContent compose them with their own.
 *
 * Live status stays near the app header. Toast receipts sit above the composer
 * at every width. Persistent prompts use the bottom-left desktop shelf; their
 * phone equivalents belong in the app header so they remain visible without
 * covering controls.
 */

const styles = stylex.create({
  /** Live status, clear of the reading column: the desktop corner under the
   *  header, full width under the phone header. */
  transientLane: {
    pointerEvents: "none",
    position: "fixed",
    zIndex: layer.notice,
    top: {
      default: notice.belowDesktopHeader,
      [media.phone]: notice.belowHeader,
    },
    right: { default: space.s16, [media.phone]: 0 },
    left: { default: null, [media.phone]: 0 },
    paddingInline: { default: null, [media.phone]: space.s12 },
  },
  /** Toast receipts, centred above the composer. */
  toastLane: {
    pointerEvents: "none",
    insetInline: 0,
    bottom: notice.composerClearance,
    zIndex: layer.notice,
  },
  /** Live status is product-wide rather than composer-aligned. On phones it
   *  clears the fixed header and an optional docked tab strip. */
  ongoing: {
    position: "fixed",
    bottom: { default: space.s40, [media.phone]: "auto" },
    top: { default: null, [media.phone]: notice.belowPaneChrome },
  },
  shelf: {
    pointerEvents: "none",
    position: "fixed",
    bottom: space.s8,
    left: space.s8,
    zIndex: layer.toast,
    display: "flex",
    width: "fit-content",
    maxWidth: notice.shelfMaxWidth,
    flexDirection: "column",
    gap: space.s8,
  },
  /** Card shared by durable update and desktop-link prompts. */
  card: {
    pointerEvents: "auto",
    display: "flex",
    width: "100%",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: notice.cardEdge,
    backgroundColor: notice.cardFill,
    boxShadow: { default: shadow.md, [media.phone]: notice.cardShadowPhone },
    paddingBlock: space.s6,
    paddingRight: space.s6,
    paddingLeft: space.s12,
    animationName: {
      default: cardIn,
      [media.reducedMotion]: "none",
    },
    animationDuration: motion.long,
    animationTimingFunction: motion.ease,
  },
  /** A card that animates itself in (motion), not with the sheet's rise. */
  cardStill: { animationName: "none" },
});

export const TRANSIENT_NOTICE_LANE = classString(styles.transientLane);

export const TOAST_NOTICE_LANE = classString(styles.toastLane);

export const ONGOING_TOAST_POSITION = classString(styles.ongoing);

export const PERSISTENT_NOTICE_SHELF = classString(styles.shelf);

export const PERSISTENT_NOTICE_CARD = classString(styles.card);

/** The card for a prompt that brings its own entrance (DesktopLinkToast). */
export const PERSISTENT_NOTICE_CARD_STILL = classString(
  styles.card,
  styles.cardStill,
);
