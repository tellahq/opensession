import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../ui/focus-styles";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { listScale, reportsRowMarker } from "./pages.stylex";

/**
 * The Reports page's list column: the automations down the left, and the
 * header band that column shares with the report beside it.
 *
 * The column used to be the odd surface in the app. It painted `bg-panel`
 * (#f0f0f0) inside DETAIL_PANE, which is already white paper (see
 * app-shell-classes: WORKSPACE_SHELL declares "paper starts here" with a seam
 * and a shadow), so one window read chrome, seam, chrome, paper, and the least
 * important column was the heaviest thing on screen. It is paper now, and a
 * hairline is the only thing between the two. What separates them is the
 * density difference between a list of rows and a document, which is how Mail
 * and Linear separate the same two panes.
 *
 * The rows are the app's own row grammar rather than a second one invented
 * here: the 22px leading rail, its 7px gap, the hover LAYER and the
 * translucent `bg-selected` all come from lib/sidebar-classes, so a report row
 * on this page and the one in the sidebar (components/sidebar/
 * AutomationReportRow) sit on the same left edge and light up the same way.
 * Only the two-line box is local, because a sidebar row is one line.
 *
 * Each part is one StyleX style; an element wears all of its styles in one
 * `stylex.props` call, so two that set a property are settled by argument
 * order. The time badge spells its own box rather than overriding the
 * sidebar row time (sidebarRowTime).
 */

/**
 * A row's look as a `ListRow` draws it (its corner, hover wash, selected fill
 * and motion, a 44px target on a phone), for rows that pass `variant="bare"`
 * because they set their own box. Restated rather than layered on ListRow's
 * own class: two StyleX strings on one element are settled by stylesheet
 * order, which nobody chose.
 */
export const pageRowStyles = stylex.create({
  look: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s10,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([aria-current])": color.selected,
    },
    color: { default: null, ":is([aria-current])": color.fg },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  center: { alignItems: "center" },
  /** ListRow's `plain` corner and padding. */
  plain: {
    borderRadius: radius.md,
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
});

/** The row look plus the inset focus ring, ready to spread before a row's
 *  own box. */
export const PAGE_ROW = [pageRowStyles.look, focusStyles.ringInset] as const;

export const reportsStyles = stylex.create({
  /**
   * The column. Paper, like the pane it sits in, separated by the chrome
   * seam token. Not `border-line`, which it had: that is the token for the
   * edge of a control, and it is part of why the column read as a form field.
   *
   * Phones render this same element as the whole page (the report is a
   * separate pushed page there), so both widths are conditions rather than a
   * branch in the component.
   */
  column: {
    display: "flex",
    minHeight: 0,
    flexDirection: "column",
    width: {
      default: null,
      [media.phone]: "100%",
      [media.desktop]: listScale.column,
    },
    flex: { default: null, [media.phone]: 1 },
    flexShrink: { default: null, [media.desktop]: 0 },
    borderRightStyle: { default: null, [media.desktop]: "solid" },
    borderRightWidth: { default: null, [media.desktop]: stroke.hairline },
    borderColor: { default: null, [media.desktop]: color.divider },
  },
  /**
   * The column's heading, at both widths: a title bar, not a label over a
   * list. It names the page, which nothing else does on this route, and its
   * right side is a slot for what acts on the whole list.
   *
   * It sits ABOVE the scroller rather than inside it, so it is fixed by
   * construction and the rows disappear under it as they travel.
   *
   * `--desktop-header-h` is the app's own bar height, the one the chat
   * header and the sidebar's brand row take, so this bar lines up with them
   * across the top of the window. Desktop keeps its pane divider. On a phone
   * this is the full page surface, so a rule underneath it only cuts the
   * page into two grey bands.
   */
  columnHeader: {
    display: "flex",
    height: geometry.desktopHeaderHeight,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    backgroundColor: color.page,
    paddingInline: space.s16,
    borderBottomStyle: { default: null, [media.desktop]: "solid" },
    borderBottomWidth: { default: null, [media.desktop]: stroke.hairline },
    borderColor: { default: null, [media.desktop]: color.divider },
  },
  /**
   * What the column can say about itself, on the heading's right. `meta` is
   * the step the scale reserves for a count, and tabular digits keep it from
   * shifting width as reports land.
   */
  columnCount: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  /**
   * The heading itself, set the way the app sets every other title in a bar.
   * The rows under it step up to 16px on a phone, so the phone takes the
   * section step: a title cannot be the smallest thing in its own column.
   */
  columnTitle: {
    margin: 0,
    fontSize: { default: text.itemTitle, [media.phone]: text.sectionTitle },
    fontWeight: weight.strong,
    color: color.fg,
  },
  /**
   * The scrolling list, outdented past the column's gutter so a row's pill
   * overflows the content edge; it is what lands the row content on the
   * app's 16px rail (6px of outdent plus the row's own 10px).
   *
   * Its scrollbar is hidden for the reason the sidebar and the settings nav
   * hide theirs: a track down the middle of the window cuts the list off
   * from the report it indexes.
   */
  list: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    paddingInline: space.s6,
    paddingTop: space.s12,
    paddingBottom: space.s12,
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  /**
   * A row: an automation, with the headline of its latest report under it.
   * Two lines, paced for reading rather than for fitting. The name and the
   * headline step up under the pointer and on the open row (`data-active`),
   * through `reportsRowMarker`.
   */
  row: {
    marginTop: space.s6,
    paddingTop: space.s14,
    paddingBottom: space.s14,
    paddingRight: space.s12,
    paddingLeft: space.s10,
    borderRadius: radius.md,
  },
  /** The name and the time share the row's first line. */
  rowHead: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  rowName: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", reportsRowMarker)]: color.fg,
      [stylex.when.ancestor(":is([data-active])", reportsRowMarker)]: color.fg,
    },
  },
  /**
   * The latest report's title, faint under a dim name so the row reads its
   * name first. Both step up one when the row is the open one.
   */
  rowLatest: {
    marginTop: space.s4,
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":is([data-active])", reportsRowMarker)]: color.dim,
    },
  },
  /**
   * When it landed. The sidebar row time's box without the gutter it
   * reserves for the sidebar's pin/archive cluster.
   */
  rowTime: {
    flexShrink: 0,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
});

/** The list column as one class string, for the Support inbox, which takes
 *  the same column. */
export const REPORTS_COLUMN = classString(reportsStyles.column);
