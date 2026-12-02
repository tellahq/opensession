import { useEffect, useState, useSyncExternalStore } from "react";
import type { PanelBrowserTarget } from "../lib/portal-pin";
import { PANEL_SHELL_HOOK } from "../lib/session-panel-classes";
import {
  isWideSidePanelPage,
  type SidePanelPage,
  type SidePanelTab,
} from "../lib/side-panel-open";
import {
  closeSidePanelTab,
  finishSidePanelOpening,
  getSidePanelState,
  openSidePanelOverview,
  sidePanelBrowserOf,
  sidePanelOpening,
  selectSidePanelPage,
  setSidePanelBrowser,
  setSidePanelOpen,
  sidePanelViewOf,
  subscribeSidePanel,
} from "../lib/side-panel-store";
import { trackPointerDrag } from "../lib/pointer-drag";
import { beginShellResize } from "../lib/shell-resize";
import { suppressLayoutAnimations } from "../ui/motion";

/**
 * The right side panel's open state, tabs and width, shared by every surface
 * that shows one: the session viewer and the session-less workspace route.
 *
 * Open state, the selected tab and the Browser tab's page are each session's
 * own (`key`), kept in one module store (lib/side-panel-store) with the shared
 * tab strip, so a Review or Browser request from the app shell lands in
 * whichever panel is on screen, across browser tabs too.
 *
 * Width also remains in localStorage, once for the tool tabs and once for the
 * wide ones (Review, Browser), so opening a page beside the conversation makes
 * room for it and switching back to Changes gives that room back. The panel
 * is dragged by its left edge (PanelEdgeHandle), or in the new layout by the
 * gap before it (PanelGap).
 */
const WIDTH_KEY = "opensession-panel-w";
const WIDE_WIDTH_KEY = "opensession-panel-w-wide";
/** A wide tab's share of the window until someone drags it. */
const WIDE_DEFAULT = "50%";
const MIN_W = 320;
const MAX_W = 2400;

interface SidePanelStyle extends React.CSSProperties {
  "--panel-w": string;
}

export interface SidePanel {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Open on the overview (see openSidePanelOverview): the toggle's action. */
  openOverview: () => void;
  page: SidePanelPage;
  /** Select a page; a tab that is not in the strip yet is added. */
  setPage: (page: SidePanelPage) => void;
  tabs: SidePanelTab[];
  closeTab: (tab: SidePanelTab) => void;
  /** The page this session's Browser tab shows, if one is attached. */
  browser: PanelBrowserTarget | null;
  setBrowser: (target: PanelBrowserTarget | null) => void;
  /** An action just opened the panel: slide it in (see PANEL_ENTER). */
  entering: boolean;
  /** `--panel-w` for PANEL_SHELL; undefined while no width is stored. */
  style: React.CSSProperties | undefined;
  /** Starts a drag of the panel's left edge, from PanelEdgeHandle or the
   *  new layout's PanelGap. */
  onResizeStart: (e: React.MouseEvent<HTMLElement>) => void;
}

function storedWidth(key: string): number {
  const stored = Number(localStorage.getItem(key));
  return stored >= MIN_W && stored <= MAX_W ? stored : 0;
}

/** Roughly how wide a wide tab (Browser, Review) opens, in pixels. */
export function wideSidePanelWidth(): number {
  return storedWidth(WIDE_WIDTH_KEY) || Math.round(window.innerWidth / 2);
}

/** How long the panel takes to slide in or change width: `--dur-lg`. */
const RESIZE_MS = 280;

export function useSidePanel(key: string): SidePanel {
  const current = useSyncExternalStore(subscribeSidePanel, getSidePanelState);
  const { open, page } = sidePanelViewOf(current, key);
  const { tabs } = current;
  const entering = sidePanelOpening(current, key);
  useEffect(() => {
    if (!entering) return;
    const timer = window.setTimeout(
      () => finishSidePanelOpening(key),
      RESIZE_MS + 50,
    );
    return () => window.clearTimeout(timer);
  }, [entering, key]);
  const wide = isWideSidePanelPage(page);

  const [widths, setWidths] = useState(() => ({
    tool: storedWidth(WIDTH_KEY),
    wide: storedWidth(WIDE_WIDTH_KEY),
  }));
  const width = wide ? widths.wide : widths.tool;
  function startResize(e: React.MouseEvent<HTMLElement>) {
    if (e.button !== 0) return;
    // The handle is inside the panel, or in the gap just before it.
    const panel =
      e.currentTarget.closest<HTMLElement>(`.${PANEL_SHELL_HOOK}`) ??
      e.currentTarget.closest("[data-panel-gap]")?.nextElementSibling;
    if (!(panel instanceof HTMLElement)) return;
    e.preventDefault();
    const which = wide ? "wide" : "tool";
    document.body.classList.add("resizing-panel");
    // Snap Motion layout morphs while dragging — the composer re-measures on
    // every step, so springing it reads as funky text (mirrors the sidebar).
    const restoreMotion = suppressLayoutAnimations();
    const endResize = beginShellResize();
    // Follow the pointer's travel from the press, from the width the panel
    // has on screen: reading the pointer's x as the edge jumped the panel by
    // the grab's offset on the first move, and a stored width the layout
    // could not give (past the max) left a dead stretch on the way back.
    const startWidth = panel.getBoundingClientRect().width;
    const startX = e.clientX;
    let next = startWidth;
    let moved = false;
    let frame = 0;
    // Only the panel reads the width mid-drag, as `--panel-w`. Going through
    // state on every pointer event re-ran the whole session view at pointer
    // rate; the state catches up once, on drop.
    const paint = () => {
      frame = 0;
      panel.style.setProperty("--panel-w", `${next}px`);
    };
    const finish = () => {
      if (frame) cancelAnimationFrame(frame);
      // The last step lands before the class goes, so it does not glide.
      if (moved) paint();
      document.body.classList.remove("resizing-panel");
      restoreMotion();
      endResize();
      if (!moved) return;
      setWidths((prev) => ({ ...prev, [which]: next }));
      localStorage.setItem(
        which === "wide" ? WIDE_WIDTH_KEY : WIDTH_KEY,
        String(next),
      );
    };
    trackPointerDrag({
      move: (ev) => {
        // Wide enough to review code side-by-side: only reserve room for the
        // left sidebar + a readable session column instead of a fixed cap.
        const max = Math.max(480, Math.round(window.innerWidth - 620));
        next = Math.min(
          max,
          Math.max(MIN_W, Math.round(startWidth + startX - ev.clientX)),
        );
        moved = true;
        if (!frame) frame = requestAnimationFrame(paint);
      },
      end: finish,
      cancel: finish,
    });
  }

  const style: SidePanelStyle | undefined = width
    ? { "--panel-w": `${width}px` }
    : wide
      ? { "--panel-w": WIDE_DEFAULT }
      : undefined;

  return {
    open,
    setOpen: (next) => setSidePanelOpen(key, next),
    openOverview: () => openSidePanelOverview(key),
    page,
    setPage: (next) => selectSidePanelPage(key, next),
    tabs,
    closeTab: (tab) => closeSidePanelTab(key, tab),
    browser: sidePanelBrowserOf(current, key),
    setBrowser: (target) => setSidePanelBrowser(key, target),
    entering,
    style,
    onResizeStart: startResize,
  };
}
