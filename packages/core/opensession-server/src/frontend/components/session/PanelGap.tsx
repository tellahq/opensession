import { useRef } from "react";
import { useShellHole } from "../../hooks/useShellHole";
import { cn } from "../../ui/cn";
import {
  GAP_CORNERS,
  GAP_CORNERS_BOTTOM,
  GAP_CORNERS_TOP,
  PANEL_GAP,
  PANEL_GAP_EDGE,
} from "../../lib/pane-gap-classes";

/**
 * The new layout's gap between the conversation and the side panel: the
 * window's chrome between two pages, as between a split's columns. Render it
 * just before the panel (PANEL_SHELL). Decorative; the panel's own resize
 * handle stays the thing to drag.
 */
export function PanelGap() {
  const gapRef = useRef<HTMLDivElement | null>(null);
  useShellHole("--panel-hole", gapRef);
  return (
    // `data-panel-gap` is WORKSPACE_SHELL's hook for cutting it out.
    <div ref={gapRef} className={PANEL_GAP} data-panel-gap aria-hidden="true">
      <span className={PANEL_GAP_EDGE}>
        <span className={cn(GAP_CORNERS, GAP_CORNERS_TOP)} />
        <span className={cn(GAP_CORNERS, GAP_CORNERS_BOTTOM)} />
      </span>
    </div>
  );
}
