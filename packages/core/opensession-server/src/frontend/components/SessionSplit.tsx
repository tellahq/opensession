import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../ui/cn";
import { useWebSocket } from "../hooks/useWebSocket";
import { clampSplitRatio } from "../lib/split-tabs";
import { trackPointerDrag } from "../lib/pointer-drag";

type Socket = ReturnType<typeof useWebSocket>;
export type SplitSide = "left" | "right";

// The middle column is the divider hairline itself — no gutter around it. Its
// grab area is a wider ::after overlay (see DIVIDER) so pointing at it stays
// easy without a channel of background between the two panes. The left share
// is a variable on the pane rather than a number in this template, so the new
// layout's window row (SplitTabRow) puts each column's tabs over it from the
// same value, mid-drag included.
// The middle track is `--split-gap` wide: the 1px hairline, or in the new
// layout the strip of window chrome between two separate pages (DIVIDER).
const SPLIT_COLUMNS =
  "calc(var(--split-ratio, 0.5) * 100%) var(--split-gap, 1px) minmax(0, 1fr)";

/** Where the split's share lives: the pane, which holds the window row too. */
function ratioHost(root: HTMLElement): HTMLElement {
  return root.parentElement ?? root;
}

/**
 * A column. `.session-tabs` stays a real class name (SessionViewer's phone
 * chrome and legacy.css both key structural `:has()` rules off it), so the bar
 * still sizes to its content here while everything after it takes the rest.
 */
const COLUMN =
  "relative flex min-h-0 min-w-0 flex-col overflow-hidden " +
  "[&>.session-tabs]:shrink-0 [&>:not(.session-tabs)]:min-h-0 [&>:not(.session-tabs)]:flex-1";

/**
 * The right page lies over the left one: it casts a shadow across the
 * divider, so the split reads as two pages rather than one sheet with a rule
 * down it. The new layout parts them with a gap instead (DIVIDER). Each column is its own stacking context, the right one above the
 * left so the cast lands on it (the left one's own layers, such as its scroll
 * fades, stay inside it), and both below the divider so the grab area stays
 * on top.
 */
const RIGHT_COLUMN =
  "z-1 [box-shadow:var(--split-edge-shadow)] new-layout:[box-shadow:none]";

/**
 * The divider IS the seam: the right page's left edge, with the panes butted
 * straight onto it. It is drawn in the tab outline's colour (`--tab-edge`), so
 * in the new layout the right strip's first tab rises straight up from it. The grab area is an ::after spilling 4px over both panes, so
 * it takes no layout width of its own. It lights up while hovered and stays
 * lit for the whole drag.
 */
const DIVIDER =
  "relative z-5 cursor-col-resize touch-none bg-[var(--tab-edge,var(--border))] transition-[background-color] " +
  "after:absolute after:inset-y-0 after:-left-1 after:-right-1 after:content-[''] " +
  "hover:bg-accent [body.resizing-tab-split_&]:bg-accent " +
  // The new layout: two pages with the window's chrome between them, the
  // way the workspace sits on it at the window's edges. The gap is chrome
  // carried down from the window row, so it starts on the row's bottom line
  // and paints over the workspace outline (WORKSPACE_SHELL, z 30) where that
  // runs across it. Each page's inner edge is a hairline on either side, in
  // the outline's colour; DIVIDER_CORNERS rounds them.
  "new-layout:z-shell-overlay new-layout:-mt-px new-layout:bg-sidebar " +
  "new-layout:[box-shadow:-1px_0_0_var(--tab-edge),1px_0_0_var(--tab-edge)] " +
  "new-layout:hover:bg-accent new-layout:[body.resizing-tab-split_&]:bg-accent " +
  // Where the chrome is see-through (the desktop shell's window material)
  // or a gradient (Glass), no flat colour matches it, so the panel cuts the
  // gap and the corners out of itself instead (WORKSPACE_SHELL, from the
  // gap's box measured below). What this paints there is cut away with
  // it, so the hairlines either side light up in its place.
  "[html:is(.material-backdrop,[data-material=glass])_&]:new-layout:hover:[box-shadow:-1px_0_0_var(--accent),1px_0_0_var(--accent)] " +
  "[html:is(.material-backdrop,[data-material=glass])_&]:new-layout:[body.resizing-tab-split_&]:[box-shadow:-1px_0_0_var(--accent),1px_0_0_var(--accent)]";

const HOLE_VARS = [
  "--split-hole-x",
  "--split-hole-y",
  "--split-hole-w",
  "--split-hole-h",
] as const;

/**
 * The inner corners of the two pages, at the top and bottom of the gap: the
 * workspace's own corner (`--pane-r`, WORKSPACE_SHELL), painted the way it
 * paints its top ones. Each corner is a square that size just outside the
 * gap, showing only what the rounding takes away (`--pane-corner-*`):
 * `::after` paints that in the chrome, and `::before` under it the same shape
 * 1px smaller and further in, in the outline's colour, which leaves the
 * outline along the curve. The straight lines either side are the page's
 * own (DIVIDER's hairlines, the workspace outline). The right page's
 * top-left square is `--split-tl`, 0 while its first tab is the open one,
 * so that tab's side carries straight down into the page's edge.
 */
const DIVIDER_CORNERS =
  "pointer-events-none absolute -inset-x-(--pane-r) hidden h-(--pane-r) new-layout:block [--pane-r-in:calc(var(--pane-r)-1px)] " +
  "before:absolute before:inset-0 before:bg-[var(--tab-edge)] before:content-[''] " +
  "after:absolute after:inset-0 after:bg-[var(--sidebar-bg)] after:content-['']";
const DIVIDER_CORNERS_TOP =
  "top-0 [--split-tl-in:max(0px,var(--split-tl)-1px)] " +
  "before:[mask:var(--pane-corner-tr)_left_0_top_1px/var(--pane-r-in)_var(--pane-r-in)_no-repeat,var(--pane-corner-tl)_right_0_top_1px/var(--split-tl-in)_var(--split-tl-in)_no-repeat] " +
  "after:[mask:var(--pane-corner-tr)_left_top/var(--pane-r)_var(--pane-r)_no-repeat,var(--pane-corner-tl)_right_top/var(--split-tl)_var(--split-tl)_no-repeat]";
const DIVIDER_CORNERS_BOTTOM =
  "bottom-0 " +
  "before:[mask:var(--pane-corner-br)_left_0_bottom_1px/var(--pane-r-in)_var(--pane-r-in)_no-repeat,var(--pane-corner-bl)_right_0_bottom_1px/var(--pane-r-in)_var(--pane-r-in)_no-repeat] " +
  "after:[mask:var(--pane-corner-br)_left_bottom/var(--pane-r)_var(--pane-r)_no-repeat,var(--pane-corner-bl)_right_bottom/var(--pane-r)_var(--pane-r)_no-repeat]";

interface Props {
  /** Which column holds the focused tab — it owns the shared header chrome. */
  focusedSide: SplitSide;
  ratio: number;
  /**
   * The side filling the pane on its own (Focus pane), or null for both. The
   * other column stays mounted and hidden, so its scroll and draft survive.
   */
  zoomedSide?: SplitSide | null;
  onFocusSide: (side: SplitSide) => void;
  onRatioChange: (ratio: number) => void;
  /**
   * A whole column: its own tab bar above its own pane. Each side gets its own
   * socket so both panes stay live, not just the focused one.
   */
  renderColumn: (
    side: SplitSide,
    socket: Socket,
    focused: boolean,
  ) => React.ReactNode;
}

/**
 * Two side-by-side columns with a draggable divider. The split runs the full
 * height of the detail pane — each column carries its own tab bar, so the two
 * sides are independent tab strips rather than two panes sharing one strip.
 */
export function SessionSplit({
  focusedSide,
  ratio,
  zoomedSide = null,
  onFocusSide,
  onRatioChange,
  renderColumn,
}: Props) {
  // Both panes keep streaming, but only the selected pane may put this user's
  // face on a sidebar row. Otherwise whichever socket joined last wins global
  // presence, which makes an unfocused session look randomly watched.
  const leftSocket = useWebSocket(focusedSide === "left");
  const rightSocket = useWebSocket(focusedSide === "right");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const stopResizeRef = useRef<(() => void) | null>(null);
  const [draftRatio, setDraftRatio] = useState(() => clampSplitRatio(ratio));

  useEffect(() => setDraftRatio(clampSplitRatio(ratio)), [ratio]);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root)
      ratioHost(root).style.setProperty("--split-ratio", String(draftRatio));
  }, [draftRatio]);
  useEffect(
    () => () => {
      stopResizeRef.current?.();
      document.body.classList.remove("resizing-tab-split");
    },
    [],
  );
  useLayoutEffect(() => {
    const host = rootRef.current && ratioHost(rootRef.current);
    return () => {
      host?.style.removeProperty("--split-ratio");
    };
  }, []);
  // The gap's box in the workspace panel, for the panel to cut it out of
  // itself (WORKSPACE_SHELL). The left column resizes whenever the gap
  // moves (a drag, a window resize), so watching it and the split keeps up.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const divider = dividerRef.current;
    const shell = root?.closest<HTMLElement>("[data-workspace-shell]");
    if (!root || !divider || !shell || zoomedSide) return;
    const measure = () => {
      const outer = shell.getBoundingClientRect();
      const gap = divider.getBoundingClientRect();
      const box = [
        gap.left - outer.left,
        gap.top - outer.top,
        gap.width,
        gap.height,
      ];
      HOLE_VARS.forEach((name, i) =>
        shell.style.setProperty(name, `${box[i]}px`),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    if (root.firstElementChild) observer.observe(root.firstElementChild);
    return () => {
      observer.disconnect();
      HOLE_VARS.forEach((name) => shell.style.removeProperty(name));
    };
  }, [zoomedSide]);

  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const root = rootRef.current;
    if (!root) return;
    stopResizeRef.current?.();
    document.body.classList.add("resizing-tab-split");
    let next = draftRatio;
    const cleanup = () => {
      document.body.classList.remove("resizing-tab-split");
      stopResizeRef.current = null;
    };
    stopResizeRef.current = trackPointerDrag({
      move: (moveEvent) => {
        const rect = root.getBoundingClientRect();
        next = clampSplitRatio((moveEvent.clientX - rect.left) / rect.width);
        // Keep Motion's reorder items out of React's layout-projection cycle
        // while the grid moves, otherwise the right tab visibly trails its pane.
        ratioHost(root).style.setProperty("--split-ratio", String(next));
      },
      end: () => {
        cleanup();
        setDraftRatio(next);
        onRatioChange(next);
      },
      cancel: () => {
        ratioHost(root).style.setProperty("--split-ratio", String(draftRatio));
        cleanup();
      },
    });
  }

  const column = (side: SplitSide, socket: Socket) => {
    const focus = () => {
      if (focusedSide !== side) onFocusSide(side);
    };
    return (
      <div
        className={cn(
          COLUMN,
          side === "left" ? "z-0" : !zoomedSide && RIGHT_COLUMN,
          zoomedSide && zoomedSide !== side && "hidden",
        )}
        onFocusCapture={focus}
        onPointerDownCapture={focus}
      >
        {renderColumn(side, socket, focusedSide === side)}
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      // The new layout's gap reaches 1px up onto the window row's bottom line.
      className="grid min-h-0 min-w-0 flex-1 overflow-hidden new-layout:overflow-visible new-layout:[--split-gap:4px]"
      // The workspace panel cuts the gap out of itself while it shows.
      data-tab-split={zoomedSide ? undefined : ""}
      style={{
        gridTemplateColumns: zoomedSide ? "minmax(0, 1fr)" : SPLIT_COLUMNS,
      }}
    >
      {column("left", leftSocket)}
      <div
        ref={dividerRef}
        className={cn(DIVIDER, zoomedSide && "hidden")}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize split tabs"
        onPointerDown={startResize}
      >
        <span className={cn(DIVIDER_CORNERS, DIVIDER_CORNERS_TOP)} />
        <span className={cn(DIVIDER_CORNERS, DIVIDER_CORNERS_BOTTOM)} />
      </div>
      {column("right", rightSocket)}
    </div>
  );
}
