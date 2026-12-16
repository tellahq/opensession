import {
  forwardRef,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import * as stylex from "@stylexjs/stylex";
import type {
  SidePanelDockable,
  SidePanelPage,
  SidePanelTab,
} from "../../lib/side-panel-open";
import {
  getSidePanelState,
  setSidePanelMainDropHover,
  subscribeSidePanel,
} from "../../lib/side-panel-store";
import { trackPointerDrag } from "../../lib/pointer-drag";
import {
  PANEL_DROP_PREVIEW,
  PANEL_NEW_ROWS,
  PANEL_OVERLAY,
  PANEL_SHELL_HOOK,
  PANEL_TAB,
  PANEL_TAB_ACTIVE,
  PANEL_TAB_SELECT,
  panelShellStyles,
  panelTabsStyles,
} from "../../lib/session-panel-classes";
import { useCalmLayout } from "../../lib/calm-layout";
import {
  sidePanelQuery,
  sidePanelTabMarker,
} from "../../lib/transcript.stylex";
import { stepRow, stepRowStyles } from "../../lib/transcript-rows";
import { tabStyle, tabStyles } from "../../lib/session-tab-classes";
import { tabScale } from "../../lib/shell.stylex";
import { usePanelIsColumn } from "../../hooks/usePanelIsColumn";
import { classString as sx } from "../../ui/sx";
import { cn } from "../../ui/cn";
import {
  color,
  controlHeight,
  corner,
  layer,
  media,
  motion,
  opacity,
  radius,
  shadow,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { ContextMenu, MENU_ICON, MenuLabel } from "../../ui/menu";
import { ListRow } from "../../ui/list-row";
import { Tooltip } from "../../ui/tooltip";
import {
  IconExpand,
  IconFile,
  IconFloatingCard,
  IconGlobe,
  IconHash,
  IconMessages,
  IconPlus,
  IconPullRequest,
  IconStack,
  IconTerminal,
  IconX,
} from "../icons";
import { ShellPanel } from "../TerminalPanel";
import { Button } from "../../ui/button";
import { TabSelect } from "../../ui/tabs";
import { PanelEdgeHandle, PanelGap } from "./PanelGap";
import { SidePanelToggle } from "./SidePanelToggle";

interface SidePanelHostProps {
  hidden: boolean;
  isPhone: boolean;
  available: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The new layout's summary card and this panel are one surface at two
   * widths. Set there: closing also puts the card away, so it does not
   * spring back over the chat, and Changes can fold back into the card.
   */
  onShowAsCard?: () => void;
  onClose?: () => void;
  portalTarget?: HTMLElement | null;
  style?: CSSProperties;
  /** Starts a drag of the panel's width (useSidePanel). */
  onResizeStart: (e: React.MouseEvent<HTMLElement>) => void;
  hasWorkspace: boolean;
  page: SidePanelPage;
  onPageChange: (page: SidePanelPage) => void;
  /** The panel's open tabs, in strip order (browser-wide). */
  tabs: readonly SidePanelTab[];
  /** Tabs this session has something to show in. Others stay out of the strip. */
  availableTabs: readonly SidePanelTab[];
  onCloseTab: (tab: SidePanelTab) => void;
  /** Hand a tab's page to the main tab strip. */
  onMoveToMain?: (tab: SidePanelDockable) => void;
  /** The tabs onMoveToMain takes right now. */
  movableTabs?: readonly SidePanelDockable[];
  /** The Portals tab's name: the Portal it shows, else "Portals". */
  portalsLabel?: string;
  /** An action just opened the panel: slide it in (PANEL_ENTER). */
  entering?: boolean;
  livePortals: number;
  runningAgents: number;
  terminalMounted: boolean;
  onTerminalMount: () => void;
  sessionId: string;
  changes: ReactNode;
  review?: ReactNode;
  browser?: ReactNode;
  portals: ReactNode;
  agents: ReactNode;
  /** The Threads tab's page, for a conversation with threads. */
  threads?: ReactNode;
  /** The Slack tab's page: the thread a Slack mention started this from. */
  slack?: ReactNode;
  /** A coordinating session's Threads tab cannot be closed. */
  pinnedThreads?: boolean;
}

const ICON = 20;

/** The new-tab page is a short list of names, so the panel stays at its
 *  narrowest there whatever width the tabs were dragged to. */
const NEW_TAB_STYLE: CSSProperties & { "--panel-w": string } = {
  "--panel-w": "320px",
};

function tabIcon(tab: SidePanelTab) {
  switch (tab) {
    case "threads":
      return <IconMessages size={ICON} {...stylex.props(styles.tabIcon)} />;
    case "slack":
      return <IconHash size={ICON} {...stylex.props(styles.tabIcon)} />;
    case "changes":
      return <IconFile size={ICON} {...stylex.props(styles.tabIcon)} />;
    case "review":
      return <IconPullRequest size={ICON} {...stylex.props(styles.tabIcon)} />;
    case "browser":
    case "portals":
      return <IconGlobe size={ICON} {...stylex.props(styles.tabIcon)} />;
    case "agents":
      return <IconStack size={ICON} {...stylex.props(styles.tabIcon)} />;
    case "terminal":
      return <IconTerminal size={ICON} {...stylex.props(styles.tabIcon)} />;
  }
}

const TAB_LABELS: Record<SidePanelTab, string> = {
  threads: "Threads",
  slack: "Slack thread",
  changes: "Changes",
  review: "Review",
  browser: "Browser",
  portals: "Portals",
  agents: "Agents",
  terminal: "Terminal",
};

/**
 * One tab's plate in the strip: its select button and its close ride on it.
 * The tab's context menu renders its trigger as this. `group/ptab` reveals
 * the close on hover.
 *
 * `attached`: while the panel is a column of the window, the main strip's
 * tab (lib/session-tab-classes), so the window row has one kind of tab. The
 * open one is a piece of the panel's page, its foot curving into the
 * panel's top edge. The flares ride on the tab itself: it never clips, and
 * its select button is the `[aria-selected]` child they key on. `lead`: the
 * first tab stands on the panel's left edge, so it has no left flare.
 */
const PanelTab = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<"div"> & {
    active: boolean;
    variant: "attached" | "document" | "overlay";
    lead?: boolean;
    xstyle?: stylex.StyleXStyles;
  }
>(function PanelTab(
  { active, variant, lead = false, xstyle, className, ...props },
  ref,
) {
  const attached = variant === "attached";
  return (
    <div
      ref={ref}
      {...props}
      className={cn(
        variant !== "overlay"
          ? sx([
              attached && tabStyles.itemAttached,
              tabStyle({
                attached,
                calm: variant === "document",
                active,
                waiting: false,
                colored: false,
              }),
              styles.tabAttachedShrink,
              attached && lead && styles.tabAttachedLead,
            ])
          : cn(PANEL_TAB, active && PANEL_TAB_ACTIVE),
        // Marks the tab for its close button's hover reveal.
        stylex.props(sidePanelTabMarker, xstyle).className,
        className,
      )}
    />
  );
});

/** Changes stays in the panel; its full-width form opens beside it. */
function moveLabel(tab: SidePanelDockable): string {
  return tab === "changes" ? "Open full width" : "Move to main tabs";
}

/** How far a press travels before it is a drag rather than a click. */
const DRAG_SLOP = 4;

/** A panel tab being dragged toward the main pane. */
interface TabDrag {
  tab: SidePanelDockable;
  /** The ghost's box, following the pointer from where the tab was held. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Whether a point is over the main pane, clear of the panel. */
function overMainPane(x: number, y: number, panel: Element | null): boolean {
  const shell = panel?.closest("[data-workspace-shell]");
  const pane = shell?.querySelector(":scope > main")?.getBoundingClientRect();
  const edge = panel?.getBoundingClientRect().left ?? Infinity;
  return (
    !!pane &&
    x >= pane.left &&
    x < Math.min(pane.right, edge) &&
    y >= pane.top &&
    y <= pane.bottom
  );
}

/**
 * The right side panel: its own tab strip over its own page. Tabs open and
 * close like the main strip's, "+" opens a new-tab page listing what the panel
 * can hold, and a tab with a full-width form moves to the main strip by its
 * menu, the strip's expand button, or a drag onto the main pane.
 */
export function SidePanelHost({
  hidden,
  isPhone,
  available,
  open,
  onOpenChange,
  onShowAsCard,
  onClose,
  portalTarget,
  style,
  onResizeStart,
  hasWorkspace,
  page,
  onPageChange,
  tabs,
  availableTabs,
  onCloseTab,
  onMoveToMain,
  movableTabs = [],
  portalsLabel,
  entering = false,
  livePortals,
  runningAgents,
  terminalMounted,
  onTerminalMount,
  sessionId,
  changes,
  review,
  browser,
  portals,
  agents,
  threads,
  slack,
  pinnedThreads,
}: SidePanelHostProps) {
  const dropHover = useSyncExternalStore(
    subscribeSidePanel,
    () => getSidePanelState().dropHover,
    () => false,
  );
  // Only a column of the window has a row to attach to; from 920px down the
  // panel floats over the conversation and keeps its pill tabs.
  const calm = useCalmLayout();
  const column = usePanelIsColumn() && !isPhone;
  const variant = calm ? "document" : column ? "attached" : "overlay";
  const attached = variant === "attached";
  const [drag, setDrag] = useState<TabDrag | null>(null);
  // The click that ends a drag is not a select.
  const dragged = useRef(false);
  if (hidden) return null;

  const movable = (tab: SidePanelPage): tab is SidePanelDockable =>
    !!onMoveToMain && movableTabs.some((other) => other === tab);

  /** Press on a movable tab: past the slop it follows the pointer as a
   *  ghost, and letting go over the main pane moves it there. */
  const startDrag = (tab: SidePanelDockable, event: React.PointerEvent) => {
    if (isPhone || event.button !== 0 || event.pointerType === "touch") return;
    if (
      event.target instanceof Element &&
      event.target.closest("[data-panel-tab-close]")
    )
      return;
    const box = event.currentTarget.getBoundingClientRect();
    const panel = event.currentTarget.closest(`.${PANEL_SHELL_HOOK}`);
    const start = { x: event.clientX, y: event.clientY };
    let over = false;
    let moving = false;
    const finish = (drop: boolean) => {
      setDrag(null);
      setSidePanelMainDropHover(false);
      if (!moving) return;
      dragged.current = true;
      setTimeout(() => {
        dragged.current = false;
      }, 0);
      if (drop && over) onMoveToMain?.(tab);
    };
    trackPointerDrag({
      move: (move) => {
        const dx = move.clientX - start.x;
        const dy = move.clientY - start.y;
        if (!moving && Math.hypot(dx, dy) < DRAG_SLOP) return;
        moving = true;
        over = overMainPane(move.clientX, move.clientY, panel);
        setSidePanelMainDropHover(over);
        setDrag({
          tab,
          left: box.left + dx,
          top: box.top + dy,
          width: box.width,
          height: box.height,
        });
      },
      end: () => finish(true),
      cancel: () => finish(false),
    });
  };

  const shown = tabs.filter((tab) => availableTabs.includes(tab));
  // A selected tab this session cannot show (a Review tab over a session
  // with nothing to review) falls back to the first tab it can.
  const current: SidePanelPage =
    page === "new" || shown.includes(page) ? page : (shown[0] ?? "new");
  const label = (tab: SidePanelTab) =>
    tab === "portals" && portalsLabel ? portalsLabel : TAB_LABELS[tab];
  const select = (next: SidePanelPage) => {
    if (next === "terminal") onTerminalMount();
    onPageChange(next);
  };
  const count = (tab: SidePanelTab) =>
    // Named after the app it shows, the tab needs no count beside it.
    tab === "portals" && livePortals > 0 && !portalsLabel ? (
      <span {...stylex.props(styles.count, styles.faint)}>{livePortals}</span>
    ) : tab === "agents" && runningAgents > 0 ? (
      <span {...stylex.props(styles.count, styles.running)}>
        {runningAgents}
      </span>
    ) : null;

  const strip = (
    <div
      {...stylex.props(panelTabsStyles(calm))}
      role="tablist"
      aria-label="Side panel"
      data-panel-tabs
    >
      <div
        {...stylex.props(
          styles.tabs,
          attached && tabStyles.scrollAttached,
          attached && styles.tabsAttached,
        )}
      >
        {shown.map((tab, index) => {
          const active = current === tab;
          const name = label(tab);
          // Changes is the overview the panel opens on, and a coordinator's
          // Threads tab is the work: neither closes.
          const closable =
            tab !== "changes" && !(tab === "threads" && pinnedThreads);
          const canMove = movable(tab);
          return (
            <ContextMenu.Root key={tab} disabled={!closable && !canMove}>
              <ContextMenu.Trigger
                render={
                  <PanelTab
                    active={active}
                    variant={variant}
                    lead={index === 0}
                    xstyle={drag?.tab === tab ? styles.tabDragged : undefined}
                    onPointerDown={
                      canMove ? (event) => startDrag(tab, event) : undefined
                    }
                  />
                }
              >
                <TabSelect
                  selected={active}
                  className={PANEL_TAB_SELECT}
                  onClick={() => {
                    if (!dragged.current) select(tab);
                  }}
                  title={name}
                >
                  {tabIcon(tab)}
                  <span
                    {...stylex.props(
                      // An attached tab keeps its word in a narrow panel, as
                      // the main strip's do.
                      variant !== "overlay"
                        ? styles.tabNameAttached
                        : styles.tabName,
                    )}
                  >
                    {name}
                  </span>
                  {count(tab)}
                </TabSelect>
                {closable && (
                  // Shown on hover, like the main strip's close, and keeping
                  // its slot otherwise so tabs do not shift under the
                  // pointer. Always shown on the open tab and on touch.
                  <span
                    data-panel-tab-close
                    {...stylex.props(
                      styles.close,
                      !active && styles.closeHidden,
                    )}
                  >
                    <Button
                      variant="ghost"
                      size="xs"
                      icon={<IconX size={14} dense aria-hidden="true" />}
                      aria-label={`Close ${name}`}
                      onClick={() => onCloseTab(tab)}
                    />
                  </span>
                )}
              </ContextMenu.Trigger>
              <ContextMenu.Popup finalFocus={false}>
                {canMove && (
                  <ContextMenu.Item onClick={() => onMoveToMain?.(tab)}>
                    <IconExpand size={20} className={MENU_ICON} />
                    <MenuLabel>{moveLabel(tab)}</MenuLabel>
                  </ContextMenu.Item>
                )}
                {closable && (
                  <ContextMenu.Item onClick={() => onCloseTab(tab)}>
                    <IconX size={20} className={MENU_ICON} />
                    <MenuLabel>Close tab</MenuLabel>
                  </ContextMenu.Item>
                )}
              </ContextMenu.Popup>
            </ContextMenu.Root>
          );
        })}
        {current === "new" && (
          <PanelTab active variant={variant} lead={shown.length === 0}>
            <span
              role="tab"
              aria-selected
              // Laid out like TabSelect: the + beside the word, centred.
              className={cn(sx(styles.newTabSelect), PANEL_TAB_SELECT)}
            >
              <IconPlus size={ICON} {...stylex.props(styles.tabIcon)} />
              <span
                {...stylex.props(
                  variant !== "overlay"
                    ? styles.tabNameAttached
                    : styles.tabName,
                )}
              >
                New tab
              </span>
            </span>
          </PanelTab>
        )}
        {current !== "new" && (
          <Tooltip label="New tab">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconPlus size={ICON} />}
              aria-label="New tab"
              // Centred on the row's line with the tab labels, as the main
              // strip's + is.
              xstyle={
                attached
                  ? [tabStyles.controlPlace, tabStyles.controlAttached]
                  : undefined
              }
              onClick={() => select("new")}
            />
          </Tooltip>
        )}
      </div>
      {movable(current) && (
        <Tooltip label={moveLabel(current)}>
          <Button
            variant="ghost"
            size="sm"
            icon={<IconExpand size={ICON} />}
            aria-label={moveLabel(current)}
            onClick={() => onMoveToMain?.(current)}
          />
        </Tooltip>
      )}
      {/* The header's toggle moves here while the panel is open, so it keeps
          its top-right spot instead of riding the main area's edge. */}
      {onShowAsCard && current === "changes" && (
        <Tooltip label="Show as card">
          <Button
            variant="ghost"
            size="md"
            icon={<IconFloatingCard size={22} />}
            aria-label="Show as card"
            onClick={onShowAsCard}
          />
        </Tooltip>
      )}
      <SidePanelToggle
        inPanel
        onClick={() => (onClose ? onClose() : onOpenChange(false))}
      />
    </div>
  );

  const newTabPage = (
    <div {...stylex.props(styles.newTab)}>
      <div {...stylex.props(styles.newTabTitle)}>Open</div>
      <div className={PANEL_NEW_ROWS}>
        {availableTabs.map((tab) => (
          <ListRow
            key={tab}
            variant="bare"
            {...stepRow(
              styles.plainRow,
              stepRowStyles.center,
              styles.newTabRow,
            )}
            onClick={() => select(tab)}
          >
            <span {...stylex.props(styles.dim)}>{tabIcon(tab)}</span>
            <MenuLabel>{label(tab)}</MenuLabel>
            {count(tab)}
          </ListRow>
        ))}
      </div>
    </div>
  );

  const region = (
    <>
      {!isPhone && available && open && (
        <>
          <div className={PANEL_OVERLAY} onClick={() => onOpenChange(false)} />
          {!calm && (
            <PanelGap
              squareTopLeft={attached && current === shown[0]}
              onResizeStart={current !== "new" ? onResizeStart : undefined}
            />
          )}
        </>
      )}
      {!isPhone && available && open ? (
        <div
          className={cn(
            PANEL_SHELL_HOOK,
            sx(panelShellStyles(calm, !!entering)),
          )}
          style={current === "new" ? NEW_TAB_STYLE : style}
        >
          {current !== "new" && (
            <PanelEdgeHandle calm={calm} onResizeStart={onResizeStart} />
          )}
          {dropHover && (
            <div className={PANEL_DROP_PREVIEW} aria-hidden="true" />
          )}
          {strip}
          {drag &&
            createPortal(
              <div
                {...stylex.props(styles.ghost)}
                style={{
                  left: drag.left,
                  top: drag.top,
                  width: drag.width,
                  height: drag.height,
                }}
                aria-hidden="true"
              >
                {tabIcon(drag.tab)}
                <span {...stylex.props(styles.tabNameAttached)}>
                  {label(drag.tab)}
                </span>
              </div>,
              document.body,
            )}
          <div
            {...stylex.props(
              styles.body,
              // Review, Browser and Portals bring their own scrollers and
              // toolbars.
              (current === "review" ||
                current === "browser" ||
                current === "portals" ||
                current === "slack") &&
                styles.bodyClipped,
            )}
          >
            {current === "new"
              ? newTabPage
              : current === "threads"
                ? threads
                : current === "slack"
                  ? slack
                  : current === "changes"
                    ? changes
                    : current === "review"
                      ? review
                      : current === "browser"
                        ? browser
                        : current === "portals"
                          ? portals
                          : current === "agents"
                            ? agents
                            : null}
            {/* Keep terminals mounted while switching panel tabs so their PTYs
                survive. Closing the panel or its Terminal tab ends them. */}
            {hasWorkspace && terminalMounted && tabs.includes("terminal") && (
              <div
                {...stylex.props(
                  current === "terminal" ? styles.terminal : styles.hidden,
                )}
              >
                <div {...stylex.props(styles.terminalBody)}>
                  <ShellPanel
                    sessionId={sessionId}
                    visible={current === "terminal"}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );

  return portalTarget ? createPortal(region, portalTarget) : region;
}

const styles = stylex.create({
  tabIcon: { flexShrink: 0 },
  /** The tab left behind while its ghost follows the pointer. */
  tabDragged: { opacity: opacity.disabled },
  /** The dragged tab, over everything, where the pointer holds it. */
  ghost: {
    pointerEvents: "none",
    position: "fixed",
    zIndex: layer.dragGhost,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s10,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    boxShadow: shadow.ringMd,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
    cursor: "grabbing",
  },
  count: {
    flexShrink: 0,
    fontVariantNumeric: "tabular-nums",
    display: { default: null, [sidePanelQuery.narrow]: "none" },
  },
  faint: { color: color.faint },
  running: { color: color.yellow },
  dim: { color: color.dim },
  tabs: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s4,
    overflowX: "auto",
    scrollbarWidth: "none",
  },
  tabName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    display: { default: null, [sidePanelQuery.narrow]: "none" },
  },
  tabNameAttached: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  /** Added to the scroll for attached tabs: from the tab's top to the row's
   *  bottom line, so the open tab reaches it, starting on the panel's left
   *  edge (the strip's own inset taken back). The open tab and its flares
   *  fill with `--bg`, which here is the panel's page. */
  tabsAttached: {
    alignSelf: "stretch",
    gap: space.s2,
    marginInlineStart: `calc(-1 * ${space.s8})`,
    paddingTop: "var(--tab-top)",
    "--tab-top": tabScale.top,
    "--bg": color.panelSurface,
  },
  /** Unlike the main strip's, these give way in a narrow panel (its new-tab
   *  page is 320px), truncating their labels rather than scrolling the open
   *  tab out of sight. */
  tabAttachedShrink: { minWidth: 0, flexShrink: 1 },
  /** The first tab stands on the panel's left edge: no flare before it. */
  tabAttachedLead: { "::before": { display: "none" } },
  newTabSelect: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  // Shown on hover, like the main strip's close, and keeping its slot
  // otherwise so tabs do not shift under the pointer. Always shown on the
  // open tab and on touch.
  close: {
    marginInlineEnd: `-${space.s4}`,
    display: "inline-flex",
    flexShrink: 0,
    opacity: 1,
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  closeHidden: {
    // ui-audit-keep: a tab's close button shows on hover, as browser tabs do; the active tab always shows it.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", sidePanelTabMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
      ":has(:focus-visible)": 1,
      [media.touch]: 1,
    },
  },
  newTab: { paddingInline: space.s12, paddingTop: space.s16 },
  newTabTitle: {
    paddingInline: space.s12,
    paddingBottom: space.s8,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  /** ListRow's plain look, which the step row family composes on. */
  plainRow: {
    gap: space.s10,
    borderRadius: radius.sm,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  newTabRow: { fontSize: text.label, color: color.fg },
  // PANEL_BODY's scroller, here so the clipped form below replaces its
  // overflow in the same call.
  body: { isolation: "isolate", minHeight: 0, flex: 1, overflowY: "auto" },
  bodyClipped: {
    display: "flex",
    flexDirection: "column",
    overflowX: "hidden",
    overflowY: "hidden",
  },
  terminal: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  hidden: { display: "none" },
  terminalBody: { minHeight: 0, flex: 1 },
});
