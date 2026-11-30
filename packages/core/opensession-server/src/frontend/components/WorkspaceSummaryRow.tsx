import type * as React from "react";
import { WS_SUMMARY_ROW } from "../lib/workspace-summary-classes";
import { cn } from "../ui/cn";
import { ListRow } from "../ui/list-row";

/**
 * A row of the workspace summary card: the shared `ListRow`, in the card's
 * grammar (WS_SUMMARY_ROW: its pitch, rail gap and band behaviour). Also the
 * element a row-shaped menu or popover trigger renders.
 *
 * `kind="file"` is a file under Changes, a step shorter so the list reads as
 * that row's children. `kind="add"` is an empty section's add row; it carries
 * the `ws-summary-add-row` hook the card reads to give it a section's gap
 * under the PR band.
 */
export function WorkspaceSummaryRow({
  kind = "row",
  className,
  ...props
}: React.ComponentProps<typeof ListRow> & { kind?: "row" | "file" | "add" }) {
  return (
    <ListRow
      className={cn(
        WS_SUMMARY_ROW,
        kind === "file" && "h-7",
        kind === "add" && "ws-summary-add-row",
        className,
      )}
      {...props}
    />
  );
}
