/**
 * A data grid: columns across the top, rows beneath, for tabular results the
 * person scans rather than reads. The Databases view shows a table's rows
 * and a query's result through it, which is the two surfaces that make it a
 * primitive rather than a component-local table.
 *
 * Deliberately small. It draws what it is given and reports a header click;
 * paging and sorting are the caller's, because the rows usually live on a
 * server that orders them. Numbers sit on the right in tabular figures, a
 * NULL is named rather than left blank, and long text truncates on the cell
 * with the whole value on hover, so a wide row never sets the page's width.
 *
 * A grid is a card, the dashboard card (`[data-viz-card]`, so Glass gives it
 * the composer's material as it does Analytics and ChartMogul): rounded,
 * inset from the pane, scrolling inside its own corners, with the caller's
 * pager or count as its foot. A table never runs edge to edge under the
 * page header as a bare sheet.
 */

import React from "react";
import * as stylex from "@stylexjs/stylex";
import { Card, type CardStyles } from "./card";
import {
  color,
  corner,
  geometry,
  layer,
  media,
  radius,
  space,
  text,
  weight,
} from "./tokens.stylex";

const RULE = {
  borderBottomStyle: "solid",
  borderBottomWidth: geometry.hairline,
  borderBottomColor: color.divider,
} as const;

const styles = stylex.create({
  // Hugs its rows, and stops at the column's foot, where the rows scroll
  // inside the card instead.
  frame: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: "0 1 auto",
    flexDirection: "column",
    overflow: "hidden",
  },
  scroller: { minHeight: 0, minWidth: 0, flex: "1 1 auto", overflow: "auto" },
  table: {
    width: "max-content",
    minWidth: "100%",
    borderCollapse: "collapse",
    fontSize: text.label,
  },
  head: {
    position: "sticky",
    top: space.s0,
    zIndex: layer.tableHead,
    backgroundColor: color.cardFill,
  },
  headLabel: {
    display: "inline-flex",
    maxWidth: geometry.gridHeaderMax,
    alignItems: "center",
    gap: space.s4,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  arrow: { flexShrink: 0 },
  th: {
    ...RULE,
    whiteSpace: "nowrap",
    paddingInline: space.s12,
    paddingTop: space.s12,
    paddingBottom: space.s8,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  // The outer columns sit on the card's own padding, so the first and last
  // values line up with the foot's count and buttons.
  edgeStart: { paddingInlineStart: space.s16 },
  edgeEnd: { paddingInlineEnd: space.s16 },
  left: { textAlign: "left" },
  right: { textAlign: "right" },
  sort: {
    marginInline: `calc(-1 * ${space.s4})`,
    cursor: "pointer",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    backgroundColor: color.transparent,
    paddingInline: space.s4,
    paddingBlock: space.s2,
    font: "inherit",
    color: {
      default: "inherit",
      ":hover": { default: null, [media.hover]: color.fg },
    },
  },
  row: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  td: {
    ...RULE,
    maxWidth: geometry.gridCellMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingInline: space.s12,
    paddingBlock: space.s8,
    verticalAlign: "top",
    color: color.fg,
  },
  // The card's edge closes the last row; a rule there would be a second one.
  lastRow: { borderBottomWidth: space.s0 },
  foot: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    borderTopStyle: "solid",
    borderTopWidth: geometry.hairline,
    borderTopColor: color.divider,
    paddingInlineStart: space.s16,
    paddingInlineEnd: space.s8,
    paddingBlock: space.s6,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  numeric: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  null: { fontStyle: "italic", color: color.faint },
});
import { IconArrowDown, IconArrowUp } from "../components/icons";

export type DataGridCell = string | number | null;

export interface DataGridSort {
  column: string;
  dir: "asc" | "desc";
}

export function DataGrid({
  columns,
  rows,
  sort,
  onSort,
  footer,
  xstyle,
}: {
  columns: string[];
  rows: DataGridCell[][];
  /** The current server-side order, echoed on the header. */
  sort?: DataGridSort;
  /** Present when the caller can reorder; header cells become buttons. */
  onSort?: (sort: DataGridSort) => void;
  /** The card's foot: a count, a pager. Pinned while the rows scroll. */
  footer?: React.ReactNode;
  /** Where the card sits; by default it hugs its rows up to the column's height. */
  xstyle?: CardStyles;
}) {
  // A column is numeric when every present value in it is a number, so a
  // column of ids lines up on the right and a column of names on the left.
  // A number is the one cell value equal to its own numeric coercion; a
  // string of digits is not, which keeps "007" on the left where text goes.
  const numeric = columns.map(
    (_, index) =>
      rows.some((row) => row[index] !== null) &&
      rows.every((row) => {
        const cell = row[index];
        return cell === null || Number(cell) === cell;
      }),
  );
  const toggle = (column: string) => {
    if (!onSort) return;
    onSort({
      column,
      dir: sort?.column === column && sort.dir === "asc" ? "desc" : "asc",
    });
  };
  return (
    <Card data-viz-card="" surface="raised" xstyle={[styles.frame, xstyle]}>
      <div {...stylex.props(styles.scroller)}>
        <table {...stylex.props(styles.table)}>
          <thead {...stylex.props(styles.head)}>
            <tr>
              {columns.map((column, index) => {
                const active = sort?.column === column;
                const label = (
                  <span {...stylex.props(styles.headLabel)}>
                    <span {...stylex.props(styles.truncate)}>{column}</span>
                    {active &&
                      (sort.dir === "asc" ? (
                        <IconArrowUp
                          size={14}
                          dense
                          {...stylex.props(styles.arrow)}
                        />
                      ) : (
                        <IconArrowDown
                          size={14}
                          dense
                          {...stylex.props(styles.arrow)}
                        />
                      ))}
                  </span>
                );
                return (
                  <th
                    key={column}
                    scope="col"
                    aria-sort={
                      active
                        ? sort.dir === "asc"
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    {...stylex.props(
                      styles.th,
                      numeric[index] ? styles.right : styles.left,
                      index === 0 && styles.edgeStart,
                      index === columns.length - 1 && styles.edgeEnd,
                    )}
                  >
                    {onSort ? (
                      <button
                        type="button"
                        {...stylex.props(styles.sort)}
                        onClick={() => toggle(column)}
                      >
                        {label}
                      </button>
                    ) : (
                      label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} {...stylex.props(styles.row)}>
                {row.map((cell, index) => (
                  <td
                    key={index}
                    {...stylex.props(
                      styles.td,
                      numeric[index] && styles.numeric,
                      index === 0 && styles.edgeStart,
                      index === row.length - 1 && styles.edgeEnd,
                      rowIndex === rows.length - 1 && styles.lastRow,
                    )}
                    title={cell === null ? undefined : String(cell)}
                  >
                    {cell === null ? (
                      <span {...stylex.props(styles.null)}>NULL</span>
                    ) : (
                      String(cell)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer && <div {...stylex.props(styles.foot)}>{footer}</div>}
    </Card>
  );
}
