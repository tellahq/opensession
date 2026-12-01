import { useMemo } from "react";
import * as stylex from "@stylexjs/stylex";
import { InlineTrigger } from "../ui/inline-trigger";
import { Popover } from "../ui/popover";
import { sx, type Styles } from "../ui/sx";
import { lineBreakdown } from "../lib/review-groups";
import { reviewColor, reviewSize } from "../lib/review.stylex";
import { color, space, stroke, text, weight } from "../ui/tokens.stylex";

interface DiffStatFile {
  path: string;
  additions: number;
  deletions: number;
}

/**
 * A "+N −M" diffstat that opens a breakdown of those lines by file role
 * (code, tests, docs, config, dependencies, generated) on hover or tap. With
 * one role or no file list it stays plain text, since a single row would
 * only repeat the headline.
 */
export function DiffStat({
  files,
  additions,
  deletions,
  className,
  xstyle,
  strong = false,
}: {
  files: readonly DiffStatFile[];
  /** Headline totals. Default to the sum of `files`; pass the provider's
   *  totals when its file list can be partial. */
  additions?: number;
  deletions?: number;
  className?: string;
  xstyle?: Styles;
  /** Set the counts in the strong weight, as a summary strip's headline. */
  strong?: boolean;
}) {
  const totalAdditions =
    additions ?? files.reduce((sum, file) => sum + file.additions, 0);
  const totalDeletions =
    deletions ?? files.reduce((sum, file) => sum + file.deletions, 0);
  const rows = useMemo(
    () =>
      lineBreakdown(files, {
        additions: totalAdditions,
        deletions: totalDeletions,
      }),
    [files, totalAdditions, totalDeletions],
  );
  const counts = (
    <>
      <span {...stylex.props(styles.add, strong && styles.total)}>
        +{totalAdditions}
      </span>
      <span {...stylex.props(styles.del, strong && styles.total)}>
        −{totalDeletions}
      </span>
    </>
  );

  if (rows.length < 2)
    return (
      <span {...sx([styles.plain, styles.numbers, xstyle], className)}>
        {counts}
      </span>
    );

  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={150}
        closeDelay={120}
        aria-label={`${totalAdditions} lines added, ${totalDeletions} removed. Show breakdown by file type`}
        render={<InlineTrigger hinted xstyle={xstyle} className={className} />}
      >
        {counts}
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="center"
        aria-label="Lines changed by file type"
        className={stylex.props(styles.popup).className}
      >
        <table {...stylex.props(styles.table)}>
          <tbody>
            {rows.map((row) => (
              <tr key={row.title}>
                <th scope="row" {...stylex.props(styles.cell, styles.title)}>
                  {row.title}
                </th>
                <td
                  {...stylex.props(
                    styles.cell,
                    styles.count,
                    row.additions ? styles.add : styles.zero,
                  )}
                >
                  +{row.additions}
                </td>
                <td
                  {...stylex.props(
                    styles.cell,
                    styles.count,
                    row.deletions ? styles.del : styles.zero,
                  )}
                >
                  −{row.deletions}
                </td>
              </tr>
            ))}
            <tr {...stylex.props(styles.totalRow)}>
              <th scope="row" {...stylex.props(styles.totalCell, styles.title)}>
                Total
              </th>
              <td
                {...stylex.props(
                  styles.totalCell,
                  styles.count,
                  styles.total,
                  styles.add,
                )}
              >
                +{totalAdditions}
              </td>
              <td
                {...stylex.props(
                  styles.totalCell,
                  styles.count,
                  styles.total,
                  styles.del,
                )}
              >
                −{totalDeletions}
              </td>
            </tr>
          </tbody>
        </table>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  plain: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
  },
  numbers: { fontVariantNumeric: "tabular-nums" },
  add: { color: reviewColor.diffAdd },
  del: { color: reviewColor.diffDel },
  zero: { color: color.faint },
  popup: {
    minWidth: reviewSize.breakdownMin,
    paddingInline: space.s14,
    paddingBlock: space.s10,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: text.label,
    fontVariantNumeric: "tabular-nums",
  },
  cell: { paddingBlock: space.s4 },
  totalCell: { paddingTop: space.s8, paddingBottom: space.s2 },
  title: {
    paddingRight: space.s20,
    textAlign: "left",
    fontWeight: weight.regular,
    color: color.dim,
  },
  count: { paddingLeft: space.s12, textAlign: "right" },
  total: { fontWeight: weight.strong },
  totalRow: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
  },
});
