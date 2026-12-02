import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { focusStyles } from "../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import { prListScale } from "./prs.stylex";

/**
 * The pull request list's geometry.
 *
 * Deliberately the archived list's idiom (lib/archived-classes.ts): one
 * page-wide list rather than a bordered card, inset hairlines carrying the
 * structure, and a rounded hover wash that the separators clear out of the way
 * for. This page lists the same kind of thing those pages do, a session's
 * work one row at a time, so it should not invent a second row look.
 */
export const prListStyles = stylex.create({
  /** Labels and row contents share the page's content edge; the list itself
   *  runs 12px past it so a hovered row's wash has room to breathe. */
  list: { marginInline: prListScale.listOutdent },
  /** The state a block of rows is in: Open, Merged, Closed. Sized as the
   *  heading it is, at the page title's weight so it does not read as the
   *  page's real title. */
  sectionLabel: {
    margin: 0,
    marginBottom: space.s14,
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    paddingInline: space.s12,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  /** A date group: the quiet label the archived list gives its own. The
   *  inline padding pays back the list's outdent, so every label on the page
   *  and the row content under it share one x. The air goes above it, under
   *  the state heading. */
  groupLabel: {
    margin: 0,
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    paddingInline: space.s12,
    paddingBottom: space.s6,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  /** The feed's day: the same quiet label the archived list and the inbox
   *  give their groups, so the rows carry the page rather than the headings.
   *  It sticks to the top of the page while its rows scroll under it; the
   *  phone page scrolls under a floating header instead, so it stays put
   *  there. Its fill is the page's, so rows pass under it. */
  feedDay: {
    position: { default: "sticky", [media.phone]: "static" },
    top: 0,
    zIndex: layer.sticky,
    margin: 0,
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    backgroundColor: color.page,
    paddingInline: space.s12,
    paddingTop: space.s12,
    paddingBottom: space.s6,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.faint,
  },
  /**
   * A row in the feed, in the inbox's idiom: who shipped it as a 32px
   * picture, the title over one quiet line saying where it landed, and when
   * at the row's end with its size under it. The separator is the row's own
   * `::after`, inset to the text so the pictures stand in an unbroken column,
   * and it clears out around the highlight.
   */
  feedRow: {
    position: "relative",
    display: "flex",
    width: "100%",
    cursor: "pointer",
    alignItems: { default: "center", [media.phone]: "flex-start" },
    gap: space.s12,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.hover },
    },
    paddingInline: space.s12,
    paddingBlock: { default: space.s10, [media.phone]: space.s12 },
    textAlign: "left",
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::after": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      right: space.s12,
      bottom: 0,
      left: prListScale.feedRule,
      height: geometry.hairline,
      backgroundColor: color.line,
      opacity: 1,
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
    ":last-child::after": { opacity: 0 },
    ":hover::after": { opacity: { default: 1, [media.hover]: 0 } },
    ":focus-visible::after": { opacity: 0 },
    ":has(+ button:hover)::after": { opacity: 0 },
    ":has(+ button:focus-visible)::after": { opacity: 0 },
  },
  /** Who shipped it: a face, or an automation's glyph in the same box. */
  feedLead: {
    display: "flex",
    width: controlHeight.md,
    height: controlHeight.md,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  feedBody: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s2,
  },
  /** The change's name. A phone gives it two lines rather than truncating. */
  feedTitle: {
    display: { default: "block", [media.phone]: "-webkit-box" },
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: { default: "nowrap", [media.phone]: "normal" },
    WebkitLineClamp: { default: null, [media.phone]: 2 },
    WebkitBoxOrient: { default: null, [media.phone]: "vertical" },
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    fontWeight: weight.medium,
    color: color.fg,
  },
  /** Where it landed, who shipped it and its reference, in one quiet line. */
  feedMeta: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  /** When, over how much it moved. */
  feedAside: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "flex-end",
    justifyContent: { default: "center", [media.phone]: "flex-start" },
    gap: space.s6,
    alignSelf: "stretch",
    paddingTop: { default: null, [media.phone]: space.s4 },
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.none,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  /**
   * A pull request row. `relative` is for the separator: the row's own
   * `::after`, placed on the grid from the title's column to the last one, so
   * it starts at the title and ends at the content edge. It is gone on the
   * last row, and it clears out around the highlight (the hovered row hides
   * its own and the row above a hovered one hides its), so a lit row reads as
   * a clean slab.
   */
  row: {
    position: "relative",
    display: "grid",
    width: "100%",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    gridTemplateColumns: {
      default: prListScale.rowColumns,
      [media.phone]: prListScale.rowColumnsPhone,
    },
    cursor: "pointer",
    alignItems: "center",
    gap: space.s10,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.hover },
    },
    paddingInline: space.s12,
    paddingBlock: space.s12,
    textAlign: "left",
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::after": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      insetInline: 0,
      bottom: 0,
      gridColumn: "3 / -1",
      height: geometry.hairline,
      backgroundColor: color.line,
      opacity: 1,
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
    ":last-child::after": { opacity: 0 },
    ":hover::after": { opacity: { default: 1, [media.hover]: 0 } },
    ":has(+ button:hover)::after": { opacity: 0 },
  },
});

export const PR_LIST = classString(prListStyles.list);
export const PR_SECTION_LABEL = classString(prListStyles.sectionLabel);
export const PR_GROUP_LABEL = classString(prListStyles.groupLabel);
export const FEED_DAY_LABEL = classString(prListStyles.feedDay);
export const FEED_ROW = classString(prListStyles.feedRow, focusStyles.ring);
export const FEED_ROW_LEAD = classString(prListStyles.feedLead);
export const FEED_ROW_BODY = classString(prListStyles.feedBody);
export const FEED_ROW_TITLE = classString(prListStyles.feedTitle);
export const FEED_ROW_META = classString(prListStyles.feedMeta);
export const FEED_ROW_ASIDE = classString(prListStyles.feedAside);
export const PR_ROW = classString(prListStyles.row, focusStyles.ring);
