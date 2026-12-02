import { useSyncExternalStore } from "react";
import * as stylex from "@stylexjs/stylex";
import { appShellStyles as shell } from "../../lib/app-shell-classes";
import {
  getSidePanelState,
  subscribeSidePanel,
} from "../../lib/side-panel-store";

/**
 * Outlines the main pane while a side panel tab is dragged over it: letting
 * go there moves the tab to the main tabs (SidePanelHost).
 */
export function PanelTabDropPreview() {
  const hover = useSyncExternalStore(
    subscribeSidePanel,
    () => getSidePanelState().mainDropHover,
    () => false,
  );
  if (!hover) return null;
  return (
    <div
      {...stylex.props(shell.dropPreview, shell.dropPreviewFull)}
      aria-hidden="true"
    />
  );
}
