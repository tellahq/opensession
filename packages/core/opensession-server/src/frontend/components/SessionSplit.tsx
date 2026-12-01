import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { splitScale } from "../lib/shell.stylex";
import { appBodyMarker } from "../ui/markers.stylex";
import { color, layer, media, motion, space } from "../ui/tokens.stylex";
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

const RESIZING = ":is(body.resizing-tab-split *)";
/** Where the chrome is see-through (the desktop shell's window material) or
 *  a gradient (Glass), no flat colour matches it, so the panel cuts the gap
 *  and the corners out of itself instead (WORKSPACE_SHELL, from the gap's
 *  box measured below). What the divider paints there is cut away with it,
 *  so the hairlines either side light up in its place. */
const SEE_THROUGH =
  ":is(html:is(.material-backdrop, [data-material=glass]) [data-new-layout] *)";
const lit = <T,>(rest: T, value: T) => ({
  default: rest,
  ":hover": { default: null, [media.hover]: value },
  [RESIZING]: value,
});

const styles = stylex.create({
  root: {
    display: "grid",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    // The new layout's gap reaches 1px up onto the window row's bottom line.
    overflow: {
      default: "hidden",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        "visible",
    },
    "--split-gap": {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        splitScale.gap,
    },
  },
  /**
   * A column: its own tab bar above its own pane. The bar keeps its height
   * (the strip does not shrink) and the pane takes the rest.
   */
  column: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flexDirection: "column",
    overflow: "hidden",
  },
  left: { zIndex: 0 },
  /**
   * The right page lies over the left one: it casts a shadow across the
   * divider, so the split reads as two pages rather than one sheet with a
   * rule down it. The new layout parts them with a gap instead. Each column
   * is its own stacking context, the right one above the left so the cast
   * lands on it, and both below the divider so the grab area stays on top.
   */
  right: {
    zIndex: 1,
    boxShadow: {
      default: "var(--split-edge-shadow)",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
  },
  hidden: { display: "none" },
  /**
   * The divider IS the seam: the right page's left edge, with the panes
   * butted straight onto it, in the tab outline's colour so the right
   * strip's first tab rises straight up from it. The grab area is an
   * ::after spilling 4px over both panes, so it takes no layout width. It
   * lights up while hovered and stays lit for the whole drag.
   *
   * The new layout: two pages with the window's chrome between them. The
   * gap is chrome carried down from the window row, so it starts on the
   * row's bottom line and paints over the workspace outline where that runs
   * across it. Each page's inner edge is a hairline either side.
   */
  divider: {
    position: "relative",
    zIndex: {
      default: 5,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        layer.shellOverlay,
    },
    cursor: "col-resize",
    touchAction: "none",
    marginTop: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        splitScale.lift,
    },
    backgroundColor: {
      ...lit(splitScale.edge, color.accent),
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: lit(
        color.sidebar,
        color.accent,
      ),
    },
    boxShadow: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        splitScale.edges,
      [SEE_THROUGH]: lit(splitScale.edges, splitScale.edgesLit),
    },
    transitionProperty: "background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::after": {
      content: '""',
      position: "absolute",
      insetBlock: 0,
      left: `calc(-1 * ${space.s4})`,
      right: `calc(-1 * ${space.s4})`,
    },
  },
  /**
   * The inner corners of the two pages, at the top and bottom of the gap:
   * the workspace's own corner, painted the way it paints its top ones.
   * `::after` paints what the rounding takes away in the chrome, and
   * `::before` under it the same shape 1px smaller and further in, in the
   * outline's colour, which leaves the outline along the curve. The right
   * page's top-left square is `--split-tl`, 0 while its first tab is the
   * open one, so that tab's side carries straight down into the page.
   */
  corners: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: "calc(-1 * var(--pane-r))",
    display: {
      default: "none",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "block",
    },
    height: "var(--pane-r)",
    "--pane-r-in": splitScale.cornerInner,
    "::before": {
      content: '""',
      position: "absolute",
      inset: 0,
      backgroundColor: "var(--tab-edge)",
    },
    "::after": {
      content: '""',
      position: "absolute",
      inset: 0,
      backgroundColor: color.sidebar,
    },
  },
  cornersTop: {
    top: 0,
    "--split-tl-in": splitScale.cornerInnerTl,
    "::before": { mask: splitScale.cornerTopOutline },
    "::after": { mask: splitScale.cornerTopChrome },
  },
  cornersBottom: {
    bottom: 0,
    "::before": { mask: splitScale.cornerBottomOutline },
    "::after": { mask: splitScale.cornerBottomChrome },
  },
});

const HOLE_VARS = [
  "--split-hole-x",
  "--split-hole-y",
  "--split-hole-w",
  "--split-hole-h",
] as const;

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
        {...stylex.props(
          styles.column,
          side === "left" ? styles.left : !zoomedSide && styles.right,
          zoomedSide && zoomedSide !== side && styles.hidden,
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
      {...stylex.props(styles.root)}
      // The workspace panel cuts the gap out of itself while it shows.
      data-tab-split={zoomedSide ? undefined : ""}
      style={{
        gridTemplateColumns: zoomedSide ? "minmax(0, 1fr)" : SPLIT_COLUMNS,
      }}
    >
      {column("left", leftSocket)}
      <div
        ref={dividerRef}
        {...stylex.props(styles.divider, zoomedSide && styles.hidden)}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize split tabs"
        onPointerDown={startResize}
      >
        <span {...stylex.props(styles.corners, styles.cornersTop)} />
        <span {...stylex.props(styles.corners, styles.cornersBottom)} />
      </div>
      {column("right", rightSocket)}
    </div>
  );
}
