/**
 * How the workspace summary lays out its Assets: one row that scrolls
 * sideways, or a grid that wraps and fills the column.
 *
 * The strip keeps the card short, which is right while assets are one thing
 * among the PR and the browser. A session that made dozens of captures is
 * read through its assets, and two frames at a time is a keyhole: the grid
 * shows as many as the column holds, wider columns holding more.
 *
 * Stored rather than held in the component, because it is a standing choice:
 * it survives a reload and follows you from one session to the next, and the
 * header card and the side panel's copy of it answer to the same setting.
 */
import { useEffect, useState } from "react";

export type SummaryAssetsLayout = "strip" | "grid";

export const SUMMARY_ASSETS_LAYOUT_KEY = "opensession-summary-assets-layout";

/** Same-tab notification that the preference changed. `storage` only fires in
 *  the OTHER tabs. */
export const SUMMARY_ASSETS_LAYOUT_EVENT =
  "opensession-summary-assets-layout-changed";

/** How many tiles the grid loads before it hands over to the Assets tab. */
export const SUMMARY_ASSETS_GRID_SHOWN = 48;

export function summaryAssetsLayout(): SummaryAssetsLayout {
  return localStorage.getItem(SUMMARY_ASSETS_LAYOUT_KEY) === "grid"
    ? "grid"
    : "strip";
}

export function setSummaryAssetsLayout(layout: SummaryAssetsLayout): void {
  localStorage.setItem(SUMMARY_ASSETS_LAYOUT_KEY, layout);
  window.dispatchEvent(new Event(SUMMARY_ASSETS_LAYOUT_EVENT));
}

export function useSummaryAssetsLayout(): [
  SummaryAssetsLayout,
  (layout: SummaryAssetsLayout) => void,
] {
  const [layout, setLayout] =
    useState<SummaryAssetsLayout>(summaryAssetsLayout);
  useEffect(() => {
    const sync = () => setLayout(summaryAssetsLayout());
    const syncStorage = (event: StorageEvent) => {
      if (event.key === SUMMARY_ASSETS_LAYOUT_KEY) sync();
    };
    window.addEventListener(SUMMARY_ASSETS_LAYOUT_EVENT, sync);
    window.addEventListener("storage", syncStorage);
    return () => {
      window.removeEventListener(SUMMARY_ASSETS_LAYOUT_EVENT, sync);
      window.removeEventListener("storage", syncStorage);
    };
  }, []);
  return [layout, setSummaryAssetsLayout];
}
