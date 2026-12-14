import * as stylex from "@stylexjs/stylex";
import { useLayoutEffect, useRef } from "react";
import { useShellHole } from "../../hooks/useShellHole";
import { paneGapStyles } from "../../lib/pane-gap-classes";
import { sessionPanel } from "../../lib/session-panel-classes";

/**
 * The new layout's gap between the conversation and the side panel: the
 * window's chrome between two pages, as between a split's columns. Render it
 * just before the panel (PANEL_SHELL). It is also what drags the panel's
 * width (`onResizeStart`, useSidePanel); while there is no gap (the old
 * layout, or the panel floating over a narrow window) PanelEdgeHandle in the
 * panel does instead.
 *
 * `squareTopLeft`: the panel's first tab is the open one, so the panel gives
 * up its top-left corner and the tab's side runs straight down into its edge.
 * Published on the workspace panel as `--panel-side-tl`, because both this
 * gap's corner and the panel's mask (WORKSPACE_SHELL) read it.
 */
export function PanelGap({
  squareTopLeft = false,
  onResizeStart,
}: {
  squareTopLeft?: boolean;
  /** Omitted while the panel's width is fixed (the new-tab page). */
  onResizeStart?: (e: React.MouseEvent<HTMLElement>) => void;
}) {
  const gapRef = useRef<HTMLDivElement | null>(null);
  useShellHole("--panel-hole", gapRef);
  useLayoutEffect(() => {
    const shell = gapRef.current?.closest<HTMLElement>(
      "[data-workspace-shell]",
    );
    if (!shell || !squareTopLeft) return;
    shell.style.setProperty("--panel-side-tl", "0px");
    return () => {
      shell.style.removeProperty("--panel-side-tl");
    };
  }, [squareTopLeft]);
  return (
    // `data-panel-gap` is WORKSPACE_SHELL's hook for cutting it out.
    <div
      ref={gapRef}
      {...stylex.props(paneGapStyles.panelGap)}
      data-panel-gap
      aria-hidden="true"
    >
      <span {...stylex.props(paneGapStyles.panelGapEdge)}>
        <span
          {...stylex.props(paneGapStyles.corners, paneGapStyles.cornersTop)}
        />
        <span
          {...stylex.props(paneGapStyles.corners, paneGapStyles.cornersBottom)}
        />
      </span>
      {onResizeStart && (
        <div
          {...stylex.props(paneGapStyles.panelGapHandle)}
          // WORKSPACE_SHELL's hook for leaving the lit line in its cut.
          data-panel-gap-handle
          onMouseDown={onResizeStart}
        />
      )}
    </div>
  );
}

/** The panel's left-edge drag handle, inside PANEL_SHELL, for where there is
 *  no PanelGap to drag. */
export function PanelEdgeHandle({
  onResizeStart,
  calm,
}: {
  onResizeStart: (e: React.MouseEvent<HTMLElement>) => void;
  calm: boolean;
}) {
  return (
    <div
      {...stylex.props(sessionPanel.resize, !calm && sessionPanel.gapResize)}
      onMouseDown={onResizeStart}
      aria-hidden="true"
    />
  );
}
