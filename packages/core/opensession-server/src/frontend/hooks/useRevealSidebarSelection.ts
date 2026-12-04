import { useEffect } from "react";
import { revealSidebarSelectionSoon } from "../lib/sidebar-selection";

/**
 * Bring the selected row into the sidebar's view whenever the selection
 * changes, so opening a session from a link in a chat shows where it lives.
 * A row clicked in the sidebar already shows, so that leaves the list alone.
 * The list settling counts as a change too: on load the row is not there yet.
 */
export function useRevealSidebarSelection(
  sidebarScrollRef: React.RefObject<HTMLDivElement | null>,
  selectionKey: string | null,
  listSettled: boolean,
) {
  useEffect(() => {
    if (!selectionKey) return;
    return revealSidebarSelectionSoon(() => sidebarScrollRef.current);
  }, [sidebarScrollRef, selectionKey, listSettled]);
}
