import type { CSSProperties, ReactNode } from "react";
import { cn } from "../ui/cn";
import type { SplitSide } from "./SessionSplit";

type SplitRowStyle = CSSProperties & { "--split-ratio-fallback": number };

/**
 * A split's tabs in the new layout's window row: each column's strip sits
 * over that column, so the tabs stay at the top of the window instead of
 * dropping into a band inside each column.
 *
 * The left strip is as wide as the left column. The row is as wide as the
 * pane (PANE_TOP_ROW is a container), and SessionSplit keeps the left share
 * in `--split-ratio` on the pane, live while the divider is dragged. The
 * row's own leading inset (`--tabs-inset`, room for the collapsed sidebar's
 * controls) comes out of the left strip, so the right one starts at the
 * divider. The right strip takes the rest, up to the header's controls.
 *
 * While one side fills the pane (Focus pane) only its strip is shown.
 */
export function SplitTabRow({
  ratio,
  zoomedSide,
  left,
  right,
}: {
  ratio: number;
  zoomedSide: SplitSide | null;
  left: ReactNode;
  right: ReactNode;
}) {
  const style: SplitRowStyle = { "--split-ratio-fallback": ratio };
  return (
    <div className="flex min-w-0 flex-1 items-stretch" style={style}>
      <div
        className={cn(
          "flex min-w-0 items-stretch",
          zoomedSide === "right" && "hidden",
          zoomedSide === "left"
            ? "flex-1"
            : "w-[calc(var(--split-ratio,var(--split-ratio-fallback))_*_100cqw_-_var(--tabs-inset,0px))] flex-none",
        )}
      >
        {left}
      </div>
      {/* Starts past the gap between the pages (SessionSplit's 6px), on the
          right page's edge, so the first tab's side is that edge carried
          straight up. */}
      <div
        className={cn(
          "flex min-w-0 flex-1 items-stretch",
          zoomedSide === "left" && "hidden",
          !zoomedSide && "pl-1.5",
        )}
      >
        {right}
      </div>
    </div>
  );
}
