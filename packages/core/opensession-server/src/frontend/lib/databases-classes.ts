/**
 * The Databases page. Its list column is the Reports column (`reportsStyles`
 * in lib/reports-classes): the same paper, the same title bar, the same
 * two-line rows on the app's rail, because the two pages are the same shape
 * (an index down the left, the thing itself on the right) and a person moving
 * between them should not have to notice a change of grammar.
 *
 * What is local is the detail pane: the database's own bar (name, actions,
 * provenance, views) and the query editor, none of which Reports has. The rows are a `DataGrid`, edge to edge
 * under them, whose foot carries the pager.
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
   * The open database's bar, in the shape of Review's: the name large with
   * its actions on the same line, the description and provenance under it,
   * then the views on a hairline that runs the pane's full width.
   */
  head: {
    flexShrink: 0,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingTop: { default: space.s16, [media.phone]: space.s8 },
  },
  titleRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
  },
  title: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflowWrap: "break-word",
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    lineHeight: leading.tight,
    color: color.fg,
  },
  /** The 32px actions centre on the title's first line without making the
   *  row taller. */
  titleActions: {
    marginBlock: `calc(-1 * ${space.s4})`,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  description: {
    margin: 0,
    marginTop: space.s8,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
  metaLine: {
    margin: 0,
    marginTop: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  /** The views on the hairline. The tabs' plates hang into the gutter so
   *  their words start on it; the line itself runs edge to edge. */
  tabRow: {
    display: "flex",
    minHeight: space.s40,
    alignItems: "stretch",
    gap: space.s8,
    marginTop: space.s12,
    marginInline: {
      default: `calc(-1 * ${space.s16})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: { default: space.s8, [media.phone]: space.s4 },
  },
  /** What the open view offers, at the tab line's far end. */
  viewControls: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s4,
    paddingBlock: space.s4,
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
