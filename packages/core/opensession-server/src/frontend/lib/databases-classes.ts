/**
 * The Databases page. Its list column is the Reports column (`reportsStyles`
 * in lib/reports-classes): the same paper, the same title bar, the same
 * two-line rows on the app's rail, because the two pages are the same shape
 * (an index down the left, the thing itself on the right) and a person moving
 * between them should not have to notice a change of grammar.
 *
 * The open database heads its pane with `PaneHead` (ui/pane-head). What is
 * local is the query editor, which Reports does not have. The rows are a
 * `DataGrid`, edge to edge under the head, whose foot carries the pager.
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
  /** The query editor: a monospace well that grows with the statement. */
  queryEditor: {
    minHeight: databasesScale.queryMin,
    width: "100%",
    fontFamily: font.mono,
    fontSize: { default: text.label, [media.phone]: text.inputPhone },
    lineHeight: leading.box20,
  },
});
