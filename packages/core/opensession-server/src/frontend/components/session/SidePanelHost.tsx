import {
  forwardRef,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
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
  PANEL_BODY,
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
import { cn } from "../../ui/cn";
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
      return <IconMessages size={ICON} className="shrink-0" />;
    case "slack":
      return <IconHash size={ICON} className="shrink-0" />;
    case "changes":
      return <IconFile size={ICON} className="shrink-0" />;
    case "review":
      return <IconPullRequest size={ICON} className="shrink-0" />;
    case "browser":
    case "portals":
      return <IconGlobe size={ICON} className="shrink-0" />;
    case "agents":
      return <IconStack size={ICON} className="shrink-0" />;
    case "terminal":
      return <IconTerminal size={ICON} className="shrink-0" />;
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
 */
const PanelTab = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<"div"> & { active: boolean }
>(function PanelTab({ active, className, ...props }, ref) {
  return (
    <div
      ref={ref}
      {...props}
      className={cn(
        PANEL_TAB,
        "group/ptab",
        active && PANEL_TAB_ACTIVE,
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
      <span className="shrink-0 tabular-nums text-faint @max-[380px]:hidden">
        {livePortals}
      </span>
    ) : tab === "agents" && runningAgents > 0 ? (
      <span className="shrink-0 tabular-nums text-yellow @max-[380px]:hidden">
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
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
        {shown.map((tab) => {
          const active = current === tab;
          const name = label(tab);
          // Changes is the overview the panel opens on, and a coordinator's
          // Threads tab is the work: neither closes.
          const closable =
            tab !== "changes" && !(tab === "threads" && pinnedThreads);
          const movable = !!onMoveToMain && isDockable(tab);
          return (
            <ContextMenu.Root key={tab} disabled={!closable && !movable}>
              <ContextMenu.Trigger render={<PanelTab active={active} />}>
                <TabSelect
                  selected={active}
                  className={PANEL_TAB_SELECT}
                  onClick={() => select(tab)}
                  title={name}
                >
                  {tabIcon(tab)}
                  <span className="truncate @max-[380px]:hidden">{name}</span>
                  {count(tab)}
                </TabSelect>
                {closable && (
                  // Shown on hover, like the main strip's close, and keeping
                  // its slot otherwise so tabs do not shift under the
                  // pointer. Always shown on the open tab and on touch.
                  <span
                    className={cn(
                      "-mr-1 inline-flex shrink-0 transition-opacity",
                      active
                        ? "opacity-100"
                        : // ui-audit-keep: a tab's close button shows on hover, as browser tabs do; the active tab always shows it.
                          "opacity-0 group-hover/ptab:opacity-100 has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100",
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
          <PanelTab active>
            <span role="tab" aria-selected className={PANEL_TAB_SELECT}>
              <IconPlus size={ICON} className="shrink-0" />
              <span className="truncate @max-[380px]:hidden">New tab</span>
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
    <div className="px-3 pt-4">
      <div className="px-3 pb-2 text-label font-semibold text-faint">Open</div>
      <div className={PANEL_NEW_ROWS}>
        {availableTabs.map((tab) => (
          <ListRow
            key={tab}
            align="center"
            className="text-label text-fg"
            onClick={() => select(tab)}
          >
            <span className="text-dim">{tabIcon(tab)}</span>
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
          <PanelGap />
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
            className={cn(
              PANEL_BODY,
              // Review and Browser bring their own scrollers and toolbars.
              (current === "review" ||
                current === "browser" ||
                current === "slack") &&
                "flex flex-col overflow-hidden",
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
                className={
                  current === "terminal"
                    ? "flex h-full min-h-0 flex-col"
                    : "hidden"
                }
              >
                <div className="min-h-0 flex-1">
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
