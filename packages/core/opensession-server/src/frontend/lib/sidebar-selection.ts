/**
 * Paint a workspace selection before the route render finishes.
 *
 * The sidebar is intentionally one large inventory, and a route change can take
 * more than a frame to reconcile it. React still owns the attributes: this only
 * bridges the pointer/keyboard interaction until that render commits.
 */
export function previewSidebarSelection(
  root: HTMLElement | null,
  row: HTMLButtonElement,
): void {
  if (!root || row.hasAttribute("data-selected")) return;
  for (const selected of root.querySelectorAll<HTMLButtonElement>(
    "button[data-sidebar-row][data-selected]",
  )) {
    selected.removeAttribute("data-selected");
  }
  // The row's fill keys off the attribute (sidebarRow in sidebar-classes).
  row.setAttribute("data-selected", "");
}

interface Span {
  top: number;
  bottom: number;
}

/**
 * Where the sidebar should scroll so a selected row shows, or null when it
 * already does. `view` is the scrollport's box with its scroll-padding (the
 * pinned lane caption) taken off the top. A row cut off by an edge moves just
 * enough to clear it, like keyboard navigation; a row wholly out of sight, the
 * case of a session opened from a link elsewhere, lands in the middle so the
 * rows around it come along.
 */
export function sidebarRevealScrollTop(
  row: Span,
  view: Span,
  scrollTop: number,
): number | null {
  if (row.top >= view.top && row.bottom <= view.bottom) return null;
  const height = row.bottom - row.top;
  if (
    row.bottom <= view.top ||
    row.top >= view.bottom ||
    height > view.bottom - view.top
  )
    return (
      scrollTop + (row.top + row.bottom) / 2 - (view.top + view.bottom) / 2
    );
  return row.top < view.top
    ? scrollTop - (view.top - row.top)
    : scrollTop + (row.bottom - view.bottom);
}

/**
 * Scroll the sidebar so its selected row shows. Several copies of a row can
 * be rendered (Pinned above its lane); if any already shows, nothing moves,
 * otherwise the first one is brought in. Only the sidebar's own scrollport
 * moves, never the page around it. Returns false while no row is selected,
 * so the caller can try again once the list has rendered it.
 */
export function revealSidebarSelection(root: HTMLElement): boolean {
  const rows = Array.from(
    root.querySelectorAll<HTMLElement>(
      "button[data-sidebar-row][data-selected]",
    ),
  );
  if (rows.length === 0) return false;
  const port = root.getBoundingClientRect();
  // A hidden sidebar (the phone's other screen) has nothing to scroll.
  if (port.height === 0) return true;
  const padTop = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
  const view = { top: port.top + padTop, bottom: port.bottom };
  let target: number | null = null;
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    if (box.height === 0) continue;
    const next = sidebarRevealScrollTop(box, view, root.scrollTop);
    if (next === null) return true;
    target ??= next;
  }
  if (target === null) return true;
  const reduce = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  root.scrollTo({ top: target, behavior: reduce ? "instant" : "smooth" });
  return true;
}

// Frames to wait for the selected row to render: a session opened from a
// link can be in a lane the list has not re-sorted into yet.
const REVEAL_FRAMES = 30;

/** Reveal the selected row once it renders; returns the cancel. */
export function revealSidebarSelectionSoon(
  getRoot: () => HTMLElement | null,
): () => void {
  let frames = 0;
  let frame = requestAnimationFrame(function tick() {
    const root = getRoot();
    if (root && revealSidebarSelection(root)) return;
    frames += 1;
    if (frames < REVEAL_FRAMES) frame = requestAnimationFrame(tick);
  });
  return () => cancelAnimationFrame(frame);
}
