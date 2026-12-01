import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { Button } from "../ui/button";
import { color, geometry, space } from "../ui/tokens.stylex";
import { DeskBoard } from "./DeskBoard";

const styles = stylex.create({
  // The transcript's own reading column, so the board's rows and the
  // exchange under them share one edge.
  root: {
    display: "flex",
    flexDirection: "column",
    gap: space.s16,
    width: "100%",
    maxWidth: geometry.sessionColumn,
    marginInline: "auto",
    paddingBottom: space.s24,
  },
  // A quiet seam between the board and the conversation.
  seam: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingTop: space.s8,
    borderTopWidth: geometry.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.divider,
  },
});

/**
 * What the Desk shows above its conversation: the board of your other
 * sessions, then either openings for an empty Desk or the switch between
 * the latest exchange and the full history.
 */
export function DeskLead({
  refreshKey,
  history,
  children,
}: {
  refreshKey: unknown;
  /** Present when older turns exist: whether they are showing, and the switch. */
  history?: { showing: boolean; onToggle: () => void };
  children?: ReactNode;
}) {
  return (
    <div {...stylex.props(styles.root)}>
      <DeskBoard refreshKey={refreshKey} />
      {children}
      {history && (
        <div {...stylex.props(styles.seam)}>
          <Button variant="ghost" size="sm" onClick={history.onToggle}>
            {history.showing ? "Show latest only" : "Show earlier messages"}
          </Button>
        </div>
      )}
    </div>
  );
}
