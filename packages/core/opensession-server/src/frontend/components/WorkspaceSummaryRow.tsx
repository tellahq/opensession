import type * as React from "react";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  media,
  motion,
  space,
} from "../ui/tokens.stylex";
import {
  summaryCard,
  wsGroupMarker,
  wsRowMarker,
} from "../lib/workspace.stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { wsSummary } from "../lib/workspace-summary-classes";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { sx } from "../ui/sx";

const styles = stylex.create({
  // What the shared row brings that the card's row grammar does not: the
  // touch height at phone width and the eased hover.
  row: {
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    backgroundColor: {
      default: null,
      ":is([aria-current])": color.selected,
    },
  },
  file: { height: summaryCard.fileRowHeight },
  // An empty section's add row stands in for its heading, so right under the
  // PR band it keeps a section's gap. Flush, it read as part of the PR. Only
  // right under it: after Review's rows it is one more row of the list, and
  // without a band it is the card's first row. The phone card's groups carry
  // no marker; they are spaced apart already.
  add: {
    marginTop: {
      default: null,
      [stylex.when.ancestor(
        ":is(.ws-summary-pr-group:has(> .ws-summary-band) + div, .ws-summary-pr-group:has(> .ws-summary-band) + .ws-summary-review-off + div)",
        wsGroupMarker,
      )]: space.s8,
    },
  },
});

/**
 * A row of the workspace summary card: the shared `ListRow`, in the card's
 * grammar (`wsSummary.row`: its pitch, rail gap and band behaviour). Also the
 * element a row-shaped menu or popover trigger renders.
 *
 * `kind="file"` is a file under Changes, a step shorter so the list reads as
 * that row's children. `kind="add"` is an empty section's add row; it carries
 * the `ws-summary-add-row` hook the card reads to give it a section's gap
 * under the PR band.
 *
 * `xstyle` is merged after the row's own styles, in the same call.
 */
export function WorkspaceSummaryRow({
  kind = "row",
  className,
  xstyle,
  ...props
}: React.ComponentProps<typeof ListRow> & {
  kind?: "row" | "file" | "add";
  xstyle?: StyleXStyles;
}) {
  return (
    <ListRow
      variant="bare"
      {...sx(
        [
          wsSummary.row,
          styles.row,
          focusStyles.ring,
          wsRowMarker,
          kind === "file" && styles.file,
          kind === "add" && styles.add,
          xstyle,
        ],
        kind === "add" ? `ws-summary-add-row ${className ?? ""}` : className,
      )}
      {...props}
    />
  );
}
