/**
 * The Databases page. Its list column is the Reports column (`reportsStyles`
 * in lib/reports-classes): the same paper, the same title bar, the same
 * two-line rows on the app's rail, because the two pages are the same shape
 * (an index down the left, the thing itself on the right) and a person moving
 * between them should not have to notice a change of grammar.
 *
 * What is local is the detail pane: the meta line, the toolbar and the query
 * editor, none of which Reports has. The rows are a `DataGrid`, edge to edge
 * under them, whose foot carries the pager.
 */
import * as stylex from "@stylexjs/stylex";
import {
  color,
  font,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { databasesScale } from "./pages.stylex";

export const databasesStyles = stylex.create({
  /**
   * The strip over the grid: the view and the table picker on the left, the
   * download for what is shown on the right. One row on desktop; on a phone
   * it wraps, and every control in it is a 44px target. No rule or fill of
   * its own: the grid's header row under it is the edge.
   */
  toolbar: {
    display: "flex",
    flexShrink: 0,
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
  },
  /** What the database says about itself under its name: description, then
   *  provenance. Two lines at most; the schema is the picker beside it. */
  meta: {
    flexShrink: 0,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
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
  /** The query editor: a monospace well that grows with the statement. */
  queryEditor: {
    minHeight: databasesScale.queryMin,
    width: "100%",
    fontFamily: font.mono,
    fontSize: { default: text.label, [media.phone]: text.inputPhone },
    lineHeight: leading.box20,
  },
});
