import {
  forwardRef,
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
  subscribeSidePanel,
} from "../../lib/side-panel-store";
import {
  PANEL_DROP_PREVIEW,
  PANEL_ENTER,
  PANEL_NEW_ROWS,
  PANEL_OVERLAY,
  PANEL_SHELL,
  PANEL_TAB,
  PANEL_TAB_ACTIVE,
  PANEL_TAB_SELECT,
  PANEL_TABS,
} from "../../lib/session-panel-classes";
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
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { ContextMenu, MENU_ICON, MenuLabel } from "../../ui/menu";
import { ListRow } from "../../ui/list-row";
import { Tooltip } from "../../ui/tooltip";
import {
  IconCollapse,
  IconExpand,
  IconFile,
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
import { PanelGap } from "./PanelGap";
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
  resizeHandle: ReactNode;
  hasWorkspace: boolean;
  page: SidePanelPage;
  onPageChange: (page: SidePanelPage) => void;
  /** The panel's open tabs, in strip order (browser-wide). */
  tabs: readonly SidePanelTab[];
  /** Tabs this session has something to show in. Others stay out of the strip. */
  availableTabs: readonly SidePanelTab[];
  onCloseTab: (tab: SidePanelTab) => void;
  /** Hand Review or Browser to the main tab strip. */
  onMoveToMain?: (tab: SidePanelDockable) => void;
  /** The Browser tab's name: the Portal it shows, else "Browser". */
  browserLabel?: string;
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
    attached?: boolean;
    lead?: boolean;
  }
>(function PanelTab(
  { active, attached = false, lead = false, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      {...props}
      className={cn(
        attached
          ? sx([
              tabStyles.itemAttached,
              tabStyle({ attached, active, waiting: false, colored: false }),
              styles.tabAttachedShrink,
              lead && styles.tabAttachedLead,
            ])
          : cn(PANEL_TAB, active && PANEL_TAB_ACTIVE),
        // Marks the tab for its close button's hover reveal.
        stylex.props(sidePanelTabMarker).className,
        className,
      )}
    />
  );
});

function isDockable(tab: SidePanelTab): tab is SidePanelDockable {
  return tab === "review" || tab === "browser";
}

/**
 * The right side panel: its own tab strip over its own page. Tabs open and
 * close like the main strip's, "+" opens a new-tab page listing what the panel
 * can hold, and Review and Browser can move over to the main strip.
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
  resizeHandle,
  hasWorkspace,
  page,
  onPageChange,
  tabs,
  availableTabs,
  onCloseTab,
  onMoveToMain,
  browserLabel,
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
  const attached = usePanelIsColumn() && !isPhone;
  if (hidden) return null;

  const shown = tabs.filter((tab) => availableTabs.includes(tab));
  // A selected tab this session cannot show (a Review tab over a session
  // with nothing to review) falls back to the first tab it can.
  const current: SidePanelPage =
    page === "new" || shown.includes(page) ? page : (shown[0] ?? "new");
  const label = (tab: SidePanelTab) =>
    tab === "browser" && browserLabel ? browserLabel : TAB_LABELS[tab];
  const select = (next: SidePanelPage) => {
    if (next === "terminal") onTerminalMount();
    onPageChange(next);
  };
  const count = (tab: SidePanelTab) =>
    tab === "portals" && livePortals > 0 ? (
      <span {...stylex.props(styles.count, styles.faint)}>{livePortals}</span>
    ) : tab === "agents" && runningAgents > 0 ? (
      <span {...stylex.props(styles.count, styles.running)}>
        {runningAgents}
      </span>
    ) : null;

  const strip = (
    <div
      className={PANEL_TABS}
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
          const movable = !!onMoveToMain && isDockable(tab);
          return (
            <ContextMenu.Root key={tab} disabled={!closable && !movable}>
              <ContextMenu.Trigger
                render={
                  <PanelTab
                    active={active}
                    attached={attached}
                    lead={index === 0}
                  />
                }
              >
                <TabSelect
                  selected={active}
                  className={PANEL_TAB_SELECT}
                  onClick={() => select(tab)}
                  title={name}
                >
                  {tabIcon(tab)}
                  <span
                    {...stylex.props(
                      // An attached tab keeps its word in a narrow panel, as
                      // the main strip's do.
                      attached ? styles.tabNameAttached : styles.tabName,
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
                    {...stylex.props(
                      styles.close,
                      // ui-audit-keep: a tab's close button shows on hover, as browser tabs do; the active tab always shows it.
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
                {onMoveToMain && isDockable(tab) && (
                  <ContextMenu.Item onClick={() => onMoveToMain(tab)}>
                    <IconExpand size={20} className={MENU_ICON} />
                    <MenuLabel>Move to main tabs</MenuLabel>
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
          <PanelTab active attached={attached} lead={shown.length === 0}>
            <span
              role="tab"
              aria-selected
              // Laid out like TabSelect: the + beside the word, centred.
              className={cn(sx(styles.newTabSelect), PANEL_TAB_SELECT)}
            >
              <IconPlus size={ICON} {...stylex.props(styles.tabIcon)} />
              <span
                {...stylex.props(
                  attached ? styles.tabNameAttached : styles.tabName,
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
      {onMoveToMain && current !== "new" && isDockable(current) && (
        <Tooltip label="Move to main tabs">
          <Button
            variant="ghost"
            size="sm"
            icon={<IconExpand size={ICON} />}
            aria-label="Move to main tabs"
            onClick={() => onMoveToMain(current)}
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
            icon={<IconCollapse size={22} />}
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
          <PanelGap squareTopLeft={attached && current === shown[0]} />
        </>
      )}
      {!isPhone && available && open ? (
        <div
          className={cn(PANEL_SHELL, entering && PANEL_ENTER)}
          style={current === "new" ? NEW_TAB_STYLE : style}
        >
          {current !== "new" && resizeHandle}
          {dropHover && (
            <div className={PANEL_DROP_PREVIEW} aria-hidden="true" />
          )}
          {strip}
          <div
            {...stylex.props(
              styles.body,
              // Review and Browser bring their own scrollers and toolbars.
              (current === "review" ||
                current === "browser" ||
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
    borderRadius: radius.md,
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
