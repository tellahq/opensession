import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../ui/focus-styles";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import {
  inboxPopupListMarker,
  inboxRowItemMarker,
  inboxRowMarker,
  inboxScale,
} from "./channels.stylex";

/**
 * The notification inbox: the bell's popover on desktop and the Inbox page at
 * both widths (components/notifications/). Rows follow the Archived list
 * (lib/archived-classes.ts): an open-button stretched over the whole row, a
 * hairline separator, hover actions on desktop and a labelled swipe action on
 * phones.
 *
 * Each export is one StyleX class string the notification components wear as
 * their `className`. What one part reads off another (the popover's list
 * reshaping its rows, a row's `<li>` hiding its separator, a row's hover
 * fading its time) goes through the markers in lib/channels.stylex.ts.
 */

const styles = stylex.create({
  popup: {
    display: "flex",
    maxHeight: inboxScale.popupMaxHeight,
    width: inboxScale.popupWidth,
    flexDirection: "column",
    overflow: "hidden",
  },
  popupHeader: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    paddingTop: space.s10,
    paddingRight: space.s8,
    paddingLeft: space.s16,
  },
  popupTitle: {
    marginRight: "auto",
    fontSize: text.dialogTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  popupFilters: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    paddingInline: space.s16,
    paddingTop: space.s6,
    paddingBottom: space.s4,
  },
  pillCount: {
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  popupList: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    overflowY: "auto",
    padding: space.s6,
  },
  pageList: {
    marginInline: `calc(-1 * ${space.s12})`,
  },
  popupFooter: {
    marginInline: space.s8,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
    paddingBlock: space.s6,
  },
  pageActions: {
    display: { default: "flex", [media.phone]: "grid" },
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(0, 1fr)",
    alignItems: "center",
    gap: space.s8,
    width: { default: null, [media.phone]: "100%" },
  },
  list: {
    margin: 0,
    listStyleType: "none",
    padding: 0,
  },
  swipeRow: {
    position: "relative",
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  swipeAction: {
    position: "absolute",
    insetBlock: 0,
    display: { default: "none", [media.phone]: "flex" },
    alignItems: "center",
    justifyContent: "center",
    gap: space.s6,
    borderStyle: "none",
    paddingInline: space.s12,
    fontSize: text.label,
    fontWeight: weight.strong,
    opacity: { default: 0, ":is([data-open])": 1 },
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    touchAction: { default: null, [media.phone]: "manipulation" },
    color: color.onAccent,
  },
  swipeRead: {
    left: 0,
    width: inboxScale.swipeReadWidth,
    backgroundColor: color.accent,
  },
  swipeDone: {
    right: 0,
    width: inboxScale.swipeDoneWidth,
    backgroundColor: color.green,
  },
  row: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    borderRadius: {
      default: radius.control,
      [stylex.when.ancestor(":is(*)", inboxPopupListMarker)]: radius.popupRow,
    },
    ["cornerShape"]: corner.squircle,
    paddingBlock: {
      default: space.s10,
      [media.phone]: {
        default: space.s14,
        [stylex.when.ancestor(":is(*)", inboxPopupListMarker)]: space.s8,
      },
      [stylex.when.ancestor(":is(*)", inboxPopupListMarker)]: space.s8,
    },
    paddingInline: {
      default: space.s12,
      [media.phone]: {
        default: space.s14,
        [stylex.when.ancestor(":is(*)", inboxPopupListMarker)]: space.s10,
      },
      [stylex.when.ancestor(":is(*)", inboxPopupListMarker)]: space.s10,
    },
    transitionProperty: "color, background-color, transform",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    backgroundColor: {
      default: null,
      [media.phone]: { default: color.page, ":focus-within": color.hover },
      ":hover": { default: null, [media.hover]: color.hover },
      ":focus-within": color.hover,
    },
    zIndex: { default: null, [media.phone]: 1 },
    touchAction: { default: null, [media.phone]: "pan-y" },
    transform: { default: null, [media.phone]: inboxScale.swipeOffset },
    "::after": {
      content: '""',
      display: {
        default: null,
        [stylex.when.ancestor(":is(*)", inboxPopupListMarker)]: "none",
      },
      pointerEvents: "none",
      position: "absolute",
      right: space.s12,
      bottom: 0,
      left: {
        default: inboxScale.ruleStart,
        [media.phone]: inboxScale.ruleStartPhone,
      },
      height: stroke.hairline,
      backgroundColor: color.line,
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
      opacity: {
        default: null,
        ":hover": 0,
        ":focus-within": 0,
        [stylex.when.ancestor(":last-child", inboxRowItemMarker)]: 0,
        [stylex.when.ancestor(":has(+ li:hover)", inboxRowItemMarker)]: 0,
        [stylex.when.ancestor(":has(+ li:focus-within)", inboxRowItemMarker)]:
          0,
      },
    },
  },
  lead: {
    position: "relative",
    display: "flex",
    width: controlHeight.md,
    height: controlHeight.md,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  kindTile: {
    display: "flex",
    width: controlHeight.md,
    height: controlHeight.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: inboxScale.avatarRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.active,
    color: color.dim,
  },
  avatarCut: {
    WebkitMaskImage: inboxScale.avatarCut,
    maskImage: inboxScale.avatarCut,
  },
  kindBadge: {
    position: "absolute",
    right: inboxScale.badgeBleed,
    bottom: inboxScale.badgeBleed,
    display: "flex",
    width: space.s16,
    height: space.s16,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.active,
    color: color.fg,
  },
  rowOpen: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    cursor: "pointer",
    flexDirection: "column",
    gap: space.s2,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: color.transparent,
    padding: 0,
    textAlign: "left",
    "::after": {
      content: '""',
      position: "absolute",
      inset: 0,
    },
  },
  rowTitle: {
    display: "block",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    color: color.fg,
    fontWeight: {
      default: null,
      [stylex.when.ancestor(":is([data-unread])", inboxRowMarker)]:
        weight.strong,
    },
  },
  rowMeta: {
    display: "block",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  rowContext: { color: color.faint },
  rowAside: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: space.s6,
    alignSelf: "stretch",
  },
  rowTime: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.none,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  rowAsideHover: { minWidth: geometry.popupRow },
  rowFade: {
    transitionProperty: "opacity",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    opacity: {
      default: null,
      [media.touch]: 0,
      [stylex.when.ancestor(":focus-within", inboxRowMarker)]: 0,
      [stylex.when.ancestor(":hover", inboxRowMarker)]: {
        default: null,
        [media.hover]: 0,
      },
    },
  },
  rowActions: {
    position: "relative",
    zIndex: 1,
    marginBlock: `calc(-1 * ${space.s2})`,
    display: { default: "flex", [media.phone]: "none" },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    alignSelf: "center",
  },
  rowActionsHover: {
    position: "absolute",
    insetBlock: 0,
    right: 0,
    zIndex: 1,
    display: "flex",
    alignItems: "center",
    transitionProperty: "opacity",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    opacity: {
      default: 0,
      [media.touch]: 1,
      [stylex.when.ancestor(":focus-within", inboxRowMarker)]: 1,
      [stylex.when.ancestor(":hover", inboxRowMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
  },
  bellGlyph: { position: "relative", display: "inline-flex" },
  bellCut: {
    WebkitMaskImage: inboxScale.bellCut,
    maskImage: inboxScale.bellCut,
  },
  bellDot: {
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    right: 0,
  },
});

/** The popover. Wide enough for a title and its second line. It wears the
 *  menus' glass (ui/popover); what is inside follows the menu's row too. */
export const INBOX_POPUP = classString(styles.popup);

/** Title, then settings and Open inbox as icon buttons; the bulk actions
 *  sit in the footer. The title starts on the rows' content edge (the
 *  list's 6px plus a row's 10px). */
export const INBOX_POPUP_HEADER = classString(styles.popupHeader);

export const INBOX_POPUP_TITLE = classString(styles.popupTitle);

/** The filter as floating pills under the title, no rule: the first pill's
 *  plate starts on the title's edge. */
export const INBOX_POPUP_FILTERS = classString(styles.popupFilters);

/** Unread's count inside its pill: the label's size, a fainter ink. */
export const INBOX_PILL_COUNT = classString(styles.pillCount);

/** The rows as a menu holds them: 6px in from the glass, each row its own
 *  rounded wash, and no rules between them (the page list keeps its rules).
 *  An empty list fills the body, so its picture sits in the middle. */
export const INBOX_POPUP_LIST = classString(
  styles.popupList,
  inboxPopupListMarker,
);

/** Mark all as read and Mark all as done, one click each, under a rule
 *  inset the way a menu separates a group. */
export const INBOX_POPUP_FOOTER = classString(styles.popupFooter);

/** The page's list reaches past the content edge so the hover wash can
 *  breathe, as Archived's does; rows put their text back on the edge. */
export const INBOX_PAGE_LIST = classString(styles.pageList);

/** The page's bulk actions side by side; on a phone they share the row
 *  in equal parts. */
export const INBOX_PAGE_ACTIONS = classString(styles.pageActions);

export const INBOX_LIST = classString(styles.list);

/** Swipe frame: the actions sit behind the row's opaque surface. */
export const INBOX_SWIPE_ROW = classString(styles.swipeRow);

/** Revealed by swiping right: read or unread. */
export const INBOX_SWIPE_READ = classString(
  styles.swipeAction,
  styles.swipeRead,
);

/** Revealed by swiping left: done. */
export const INBOX_SWIPE_DONE = classString(
  styles.swipeAction,
  styles.swipeDone,
);

/**
 * A row. Its content edge lines up with the heading above the list; the
 * unread dot rides at the other end, under the time.
 */
export const INBOX_ROW = classString(styles.row, inboxRowMarker);

/** The last row, and the row above a lit one, drop their separator. */
export const INBOX_ROW_ITEM = classString(inboxRowItemMarker);

/** Who it is from: their picture, with what kind of news it is on a small
 *  badge at its corner (lib/inbox-lead.ts picks the person). */
export const INBOX_LEAD = classString(styles.lead);

/** A row with nobody to picture: the kind's glyph on a tile the avatar's
 *  size and shape, so the column never has a hole in it. */
export const INBOX_KIND_TILE = classString(styles.kindTile);

/** The gap around the badge is cut out of the picture, not painted: a ring
 *  in one colour shows as a halo on the hover wash and on glass. */
export const INBOX_AVATAR_CUT = classString(styles.avatarCut);

/** The kind on a neutral plate: it is a label, not a state, so it carries
 *  no colour of its own. */
export const INBOX_KIND_BADGE = classString(styles.kindBadge);

/** Stretched over the row, so a click anywhere opens the notification. */
export const INBOX_ROW_OPEN = classString(styles.rowOpen, focusStyles.ring);

/** The thing's name. Unread rows set it a weight up, like an unread mail. */
export const INBOX_ROW_TITLE = classString(styles.rowTitle);

/** The second line: why and what was said, after where (repo, PR) in a
 *  fainter ink. */
export const INBOX_ROW_META = classString(styles.rowMeta);

export const INBOX_ROW_CONTEXT = classString(styles.rowContext);

/** When, over the unread dot, at the row's end. */
export const INBOX_ROW_ASIDE = classString(styles.rowAside);

export const INBOX_ROW_TIME = classString(styles.rowTime);

/** In the popover, the time and dot step aside for Done while the row is
 *  lit; without a hover (a touch screen) Done stays and the bold title
 *  marks what is unread. */
export const INBOX_ROW_ASIDE_HOVER = classString(styles.rowAsideHover);

export const INBOX_ROW_FADE = classString(styles.rowFade);

/** Desktop actions at the row's end, always shown; a phone swipes instead.
 *  Above the stretched open target so they keep their own clicks. */
export const INBOX_ROW_ACTIONS = classString(styles.rowActions);

/** The popover's Done, over the time, shown while the row is lit. */
// ui-audit-keep: Done takes the time's place in a lit row, so the popover's
// titles keep their width; with no hover (touch) it always shows.
export const INBOX_ROW_ACTIONS_HOVER = classString(styles.rowActionsHover);

/** The bell with something unread: a dot on its shoulder, the gap around
 *  it cut out of the glyph (as INBOX_AVATAR_CUT) rather than ringed in a
 *  colour, which showed as a pale bubble on the hover wash and on glass. */
export const BELL_GLYPH = classString(styles.bellGlyph);

export const BELL_CUT = classString(styles.bellCut);

export const BELL_DOT = classString(styles.bellDot);
