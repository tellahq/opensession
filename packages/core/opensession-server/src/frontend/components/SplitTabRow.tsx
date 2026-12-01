import * as stylex from "@stylexjs/stylex";
import type { CSSProperties, ReactNode } from "react";
import { space } from "../ui/tokens.stylex";
import { splitScale } from "../lib/shell.stylex";
import type { SplitSide } from "./SessionSplit";

type SplitRowStyle = CSSProperties & { "--split-ratio-fallback": number };

const styles = stylex.create({
  row: { display: "flex", minWidth: 0, flex: 1, alignItems: "stretch" },
  strip: { display: "flex", minWidth: 0, alignItems: "stretch" },
  hidden: { display: "none" },
  fill: { flex: 1 },
  leftShare: { width: splitScale.leftStrip, flex: "none" },
  rightPastGap: { paddingLeft: space.s4 },
});

/**
 * A split's tabs in the new layout's window row: each column's strip sits
 * over that column, so the tabs stay at the top of the window instead of
 * dropping into a band inside each column.
 *
 * The left strip is as wide as the left column. The row is as wide as the
 * pane (the window row is a container), and SessionSplit keeps the left
 * share in `--split-ratio` on the pane, live while the divider is dragged.
 * The row's own leading inset (`--tabs-inset`, room for the collapsed
 * sidebar's controls) comes out of the left strip, so the right one starts
 * at the divider. The right strip takes the rest, up to the header's
 * controls.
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
    <div {...stylex.props(styles.row)} style={style}>
      <div
        {...stylex.props(
          styles.strip,
          zoomedSide === "left" ? styles.fill : styles.leftShare,
          zoomedSide === "right" && styles.hidden,
        )}
      >
        {left}
      </div>
      {/* Starts past the gap between the pages (SessionSplit's 4px), on the
          right page's edge, so the first tab's side is that edge carried
          straight up. */}
      <div
        {...stylex.props(
          styles.strip,
          styles.fill,
          zoomedSide === "left" && styles.hidden,
          !zoomedSide && styles.rightPastGap,
        )}
      >
        {right}
      </div>
    </div>
  );
}
