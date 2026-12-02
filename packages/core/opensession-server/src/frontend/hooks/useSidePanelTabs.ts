import { useEffect, useSyncExternalStore } from "react";
import { useNavigation } from "./useNavigation";
import type { ReviewRegion } from "../components/session-viewer/SessionViewerMainRegion";
import type { PanelBrowserTarget } from "../lib/portal-pin";
import type { PortalTarget } from "../lib/portals";
import {
  withOverviewTab,
  withSidePanelTab,
  type SidePanelDockable,
  type SidePanelPage,
  type SidePanelTab,
} from "../lib/side-panel-open";
import type { PanelBrowserContent } from "../components/session-viewer/SessionViewerSidePanel";
import {
  getSidePanelState,
  openSidePanelTab,
  registerSidePanelHost,
  addSidePanelTab,
  sidePanelKey,
  sidePanelTouched,
} from "../lib/side-panel-store";
import { summaryBrowserFrame } from "../lib/panel-browser-frame";
import { dropKeptFrame, keptFrameKey, viewTabScope } from "../lib/kept-frames";
import {
  getPreviewAutoOpenPref,
  onPreviewAutoOpenChanged,
} from "../lib/preview-auto-open-pref";
import { useLinksInBrowserTab } from "../lib/links-in-browser-tab";
import { useSessionRecord } from "../lib/session-records";
import { useIsCoordinating } from "../lib/coordinator-mode";
import { useSessionRecords } from "../lib/session-records";
import { useWorkspaceRecord } from "../lib/workspace-records";
import type { Workspace } from "../lib/types";
import { sessionSlackThread } from "../lib/slack-thread-prompt";

/** The Space tab's inputs: the space and the conversation coordinating it. */
/** The Threads tab: the session whose threads it lists, and whether the
 *  session coordinates (the tab then leads the strip and stays). */
export interface SidePanelThreads {
  workspace: Workspace | null;
  rootId: string;
  pinned: boolean;
}

interface PanelState {
  panelBrowser: PanelBrowserTarget | null;
  closePanelBrowser: () => void;
  takePanelBrowser: () => PanelBrowserTarget | null;
  panelTabs: SidePanelTab[];
  closePanelTab: (tab: SidePanelTab) => void;
  /** An action just opened the panel, so it slides in. */
  panelEntering: boolean;
  activePanelOpen: boolean;
  desktopPanelPage: string;
  setActivePanelOpen: (open: boolean) => void;
  setDesktopPanelPage: (page: SidePanelPage) => void;
  /** The main strip shows the PR preview. */
  showStaging: boolean;
  setPanelTerminalMounted: (mounted: boolean) => void;
}

interface SidePanelTabsOptions {
  /** This viewer's panel is the one on screen: focused, desktop, available. */
  canHost: boolean;
  hasWorkspace: boolean;
  /** The viewer's gated openers (unset where the session cannot open one). */
  navigation: {
    openReview?: () => void;
    openPortal?: (target: PortalTarget) => void;
  };
  /** Review's inputs, shared with the main region's Review canvas. */
  review: ReviewRegion;
  /** This session's first running Portal: what the Portals tab shows while
   *  none is pinned there. */
  livePortal: PortalTarget | null;
  /** The PR's preview deployment, the Browser tab's page when none was handed
   *  to the panel. */
  preview: Omit<PanelBrowserContent, "target">;
  panel: PanelState;
}

/**
 * The session viewer's side of the panel's tab strip: which tabs this session
 * can fill, closing them, and handing a tab's page to the main strip.
 * Returns SessionViewerSidePanel's `tabs`, `review` and `browser` props.
 */
export function useSidePanelTabs({
  canHost,
  hasWorkspace,
  navigation: { openReview, openPortal },
  review,
  livePortal,
  preview,
  panel,
}: SidePanelTabsOptions) {
  const navigation = useNavigation();
  const { panelBrowser: attached, closePanelBrowser, takePanelBrowser } = panel;
  const { closePanelTab, setPanelTerminalMounted, panelEntering } = panel;
  // A Portal handed to the panel shows in the Portals tab, which otherwise
  // shows this session's first running one; links and the PR preview show
  // in Browser.
  const pinnedPortal = attached?.kind === "portal" ? attached.target : null;
  const panelBrowser = attached?.kind === "portal" ? null : attached;
  const portal = pinnedPortal ?? livePortal;
  // A page attached to this session keeps its tab in the strip, even after
  // another session closed its own.
  const withBrowser = withOverviewTab(
    panelBrowser
      ? withSidePanelTab(panel.panelTabs, "browser")
      : pinnedPortal
        ? withSidePanelTab(panel.panelTabs, "portals")
        : panel.panelTabs,
  );
  // A coordinating session always leads its strip with the Threads tab; one
  // that merely started threads can open it like any other tab.
  const self = useSessionRecord(preview.sessionId);
  const workspace = useWorkspaceRecord(self?.workspaceId ?? null);
  const sessions = useSessionRecords();
  const coordinating = useIsCoordinating(self, workspace);
  const hasThreads = sessions.some(
    (s) => s.parentSessionId === preview.sessionId,
  );
  const threads: SidePanelThreads | null =
    self && (coordinating || hasThreads)
      ? { workspace, rootId: self.id, pinned: coordinating }
      : null;
  const panelTabs: SidePanelTab[] = coordinating
    ? ["threads", ...withBrowser.filter((tab) => tab !== "threads")]
    : threads
      ? withBrowser
      : withBrowser.filter((tab) => tab !== "threads");
  // While this viewer's panel is on screen, a Review or Browser tab dragged
  // onto it moves in (see sidePanelHostOnScreen).
  const hostKey = preview.sessionId;
  useEffect(
    () => (canHost ? registerSidePanelHost(hostKey) : undefined),
    [canHost, hostKey],
  );
  // The first time a coordinating session opens here, its panel opens on the
  // Threads tab: the threads are half of what it is. After that the person's
  // own open or closed choice sticks, like any session's.
  useEffect(() => {
    if (
      canHost &&
      coordinating &&
      !sidePanelTouched(getSidePanelState(), hostKey)
    )
      openSidePanelTab("threads", hostKey);
  }, [canHost, coordinating, hostKey]);

  // Review needs a workspace to diff; the Browser tab needs a page, either one
  // handed to the panel or the PR's preview. With links going to the browser,
  // the preview alone does not offer the tab.
  const linksInBrowserTab = useLinksInBrowserTab();
  const reviewAvailable = !!openReview && hasWorkspace;
  const availableTabs: SidePanelTab[] = [
    ...(threads ? (["threads"] as const) : []),
    ...(sessionSlackThread(self) ? (["slack"] as const) : []),
    "changes",
    ...(reviewAvailable ? (["review"] as const) : []),
    ...(panelBrowser || (linksInBrowserTab && preview.stagingUrl)
      ? (["browser"] as const)
      : []),
    "portals",
    "agents",
    ...(hasWorkspace ? (["terminal"] as const) : []),
  ];

  // What can show at full width in the main strip: Review and Browser
  // move, Portals while it shows a running app, and Changes opens Review's
  // Files changed, the same diff.
  const movableTabs: SidePanelDockable[] = [
    ...(openReview ? (["review"] as const) : []),
    "browser",
    ...(portal && openPortal ? (["portals"] as const) : []),
    ...(reviewAvailable ? (["changes"] as const) : []),
  ];

  /** Hand a tab's page to the main tab strip. */
  const moveToMain = (tab: SidePanelDockable) => {
    if (tab === "review") {
      closePanelTab("review");
      openReview?.();
      return;
    }
    if (tab === "changes") {
      // Changes is the overview and stays in the strip; the panel steps
      // off it so the diff is not on screen twice.
      review.setReviewPage("files");
      openReview?.();
      const next = panelTabs.find(
        (other) => other !== "changes" && availableTabs.includes(other),
      );
      if (panel.desktopPanelPage !== "changes") return;
      if (next) panel.setDesktopPanelPage(next);
      else panel.setActivePanelOpen(false);
      return;
    }
    if (tab === "portals") {
      if (!portal) return;
      closeTab("portals");
      openPortal?.(portal);
      return;
    }
    const target = takePanelBrowser();
    if (target?.kind === "portal") openPortal?.(target.target);
    else if (target?.kind === "url") navigation.openBrowser(target.url);
    else navigation.openStaging();
  };

  function closeTab(tab: SidePanelTab) {
    // The attached page goes with its own tab only.
    if (tab === "portals" && pinnedPortal) closePanelBrowser();
    else if (tab === "browser" && !pinnedPortal) closePanelBrowser();
    else {
      if (tab === "browser")
        dropKeptFrame(keptFrameKey("panel", sidePanelKey(preview.sessionId)));
      closePanelTab(tab);
    }
    if (tab === "terminal") setPanelTerminalMounted(false);
  }

  // The summary card previews the Browser tab's page while it is not on
  // screen, opening that tab when clicked.
  // Browser opens in the main tabs, so the card's page lives there, unless
  // this session's page was moved to the panel.
  const browserDock = panelBrowser ? "panel" : "main";
  const autoOpenPref = useSyncExternalStore(
    onPreviewAutoOpenChanged,
    getPreviewAutoOpenPref,
  );
  const autoOpen = linksInBrowserTab && autoOpenPref;
  const inPanel = browserDock === "panel";
  const summaryFrame = summaryBrowserFrame({
    ...preview,
    target: panelBrowser,
    dock: browserDock,
    showing: inPanel
      ? panel.activePanelOpen && panel.desktopPanelPage === "browser"
      : panel.showStaging,
    hasPanelTab: panelTabs.includes("browser"),
    autoOpen,
    scope: self ? viewTabScope(self) : null,
  });
  const summaryBrowser = summaryFrame && {
    frame: summaryFrame,
    onOpen: inPanel
      ? () => {
          addSidePanelTab("browser");
          panel.setDesktopPanelPage("browser");
          panel.setActivePanelOpen(true);
        }
      : () => navigation.openStaging(),
  };

  const browser: PanelBrowserContent = { ...preview, target: panelBrowser };

  return {
    review: reviewAvailable ? review : null,
    browser,
    summaryBrowser,
    threads,
    /** The Portals tab's app: the one pinned there, else the first running. */
    portal,
    tabs: {
      tabs: panelTabs,
      availableTabs,
      onCloseTab: closeTab,
      onMoveToMain: moveToMain,
      movableTabs,
      portalsLabel: portal?.name,
      entering: panelEntering,
    },
  };
}
