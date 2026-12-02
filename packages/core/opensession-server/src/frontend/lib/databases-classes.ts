/**
 * The Databases page. Its list column is the Reports column (`reportsStyles`
 * in lib/reports-classes): the same paper, the same title bar, the same
 * two-line rows on the app's rail, because the two pages are the same shape
 * (an index down the left, the thing itself on the right) and a person moving
 * between them should not have to notice a change of grammar.
 *
 * What is local is the detail pane: the toolbar under the header, the meta
 * line, the query editor and the pager, none of which Reports has.
 */
import * as stylex from "@stylexjs/stylex";
import {
  color,
  font,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { databasesScale } from "./pages.stylex";

export const databasesStyles = stylex.create({
  /**
   * The strip under the detail header: the table picker or the query editor
   * on the left, the actions that act on what is shown on the right. One row
   * on desktop; on a phone it wraps, and every control in it is a 44px
   * target.
   */
  toolbar: {
    display: "flex",
    flexShrink: 0,
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    backgroundColor: color.page,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingBlock: space.s8,
  },
  /** What the database says about itself under its name: description, then
   *  provenance. Two lines at most; the schema is the picker beside it. */
  meta: {
    flexShrink: 0,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingTop: space.s12,
    paddingBottom: space.s4,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
  metaLine: {
    margin: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  /**
   * The pager at the bottom of a rows view: a count on the left, previous and
   * next on the right. Sits on the surface, above the grid's scroller, so it
   * holds still while the rows travel.
   */
  pager: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.divider,
    backgroundColor: color.page,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingBlock: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  /** The query editor: a monospace well that grows with the statement. */
  queryEditor: {
    minHeight: databasesScale.queryMin,
    width: "100%",
    fontFamily: font.mono,
    fontSize: { default: text.label, [media.phone]: text.inputPhone },
    lineHeight: leading.box20,
  },
});
