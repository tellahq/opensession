import type { ActiveViewTab } from "./active-view-tab";
import type { Workspace } from "./types";
import type { DotTone } from "../ui/status";

export type WorkspacePaneTab = "review" | "conversation" | "video";
export type PaneTabIcon = "globe" | "file";

export interface PaneTabDescriptor {
  id: string;
  label: string;
  active: boolean;
  dotTone: DotTone | null;
  icon?: PaneTabIcon;
}

interface BuildWorkspacePaneTabsInput {
  workspaceKey: string | null;
  sessionId?: string;
  activeViewTab: ActiveViewTab;
  reviewCapable: boolean;
  reviewIsDefault: boolean;
  reviewOpen: ReadonlySet<string>;
  reviewClosed: ReadonlySet<string>;
  reviewDotTone: DotTone | null;
  /** The PR the Review tab is about; shown in its label as "Review #123". */
  reviewPrNumber?: number | null;
  conversationThreadId: string | null;
  conversationClosed: ReadonlySet<string>;
  videoLabel: string | null;
  videoClosed: ReadonlySet<string>;
  stagingOpen: ReadonlySet<string>;
  portalLabel: string | null;
  desktopOpen: ReadonlySet<string>;
  assetsOpen: ReadonlySet<string>;
  /** The file the Assets tab shows; the tab takes its name. */
  assetsPath?: string | null;
  terminalOpen: ReadonlySet<string>;
  subagentLabel: string | null;
}

export function buildWorkspacePaneTabs({
  workspaceKey,
  sessionId,
  activeViewTab,
  reviewCapable,
  reviewIsDefault,
  reviewOpen,
  reviewClosed,
  reviewDotTone,
  reviewPrNumber,
  conversationThreadId,
  conversationClosed,
  videoLabel,
  videoClosed,
  stagingOpen,
  portalLabel,
  desktopOpen,
  assetsOpen,
  assetsPath,
  terminalOpen,
  subagentLabel,
}: BuildWorkspacePaneTabsInput): PaneTabDescriptor[] {
  if (!workspaceKey) return [];
  const tabs: PaneTabDescriptor[] = [];
  if (
    reviewCapable &&
    (reviewOpen.has(workspaceKey) ||
      (reviewIsDefault && !reviewClosed.has(workspaceKey)))
  ) {
    tabs.push({
      id: `review:${workspaceKey}`,
      label: reviewPrNumber != null ? `Review #${reviewPrNumber}` : "Review",
      active: activeViewTab === "review",
      dotTone: reviewDotTone,
    });
  }
  if (conversationThreadId && !conversationClosed.has(workspaceKey)) {
    tabs.push({
      id: `conversation:${workspaceKey}`,
      label: "Conversation",
      active: activeViewTab === "conversation",
      dotTone: null,
    });
  }
  if (videoLabel && !videoClosed.has(workspaceKey)) {
    tabs.push({
      id: `video:${workspaceKey}`,
      label: videoLabel,
      active: activeViewTab === "video",
      dotTone: null,
    });
  }
  if (!sessionId) return tabs;

  if (stagingOpen.has(workspaceKey)) {
    tabs.push({
      id: `staging:${workspaceKey}`,
      label: "Browser",
      active: activeViewTab === "staging",
      dotTone: null,
      icon: "globe",
    });
  }
  if (portalLabel) {
    tabs.push({
      id: `portal:${workspaceKey}`,
      label: portalLabel,
      active: activeViewTab === "portal",
      dotTone: "green",
      icon: "globe",
    });
  }
  if (desktopOpen.has(workspaceKey)) {
    tabs.push({
      id: `desktop:${workspaceKey}`,
      label: "Desktop",
      active: activeViewTab === "desktop",
      dotTone: null,
    });
  }
  if (assetsOpen.has(workspaceKey)) {
    tabs.push({
      id: `assets:${workspaceKey}`,
      label: assetsPath?.split("/").pop() || "Assets",
      active: activeViewTab === "assets",
      dotTone: null,
      icon: "file",
    });
  }
  if (terminalOpen.has(workspaceKey)) {
    tabs.push({
      id: `terminal:${workspaceKey}`,
      label: "Terminal",
      active: activeViewTab === "terminal",
      dotTone: null,
    });
  }
  if (subagentLabel) {
    tabs.push({
      id: `subagent:${sessionId}`,
      label: subagentLabel,
      active: activeViewTab === "subagent",
      dotTone: null,
    });
  }
  return tabs;
}

export function sessionlessWorkspacePanes(
  workspaceKey: string | null,
  workspace: Workspace | null,
  options: {
    reviewOpen: ReadonlySet<string>;
    reviewClosed: ReadonlySet<string>;
    conversationClosed: ReadonlySet<string>;
    videoClosed: ReadonlySet<string>;
    hasWebPanel: (workspace: Workspace) => boolean;
  },
): WorkspacePaneTab[] {
  if (!workspaceKey || !workspace) return [];
  const reviewIsDefault =
    workspace.prNumber !== undefined || workspace.key?.startsWith("ghpr-");
  const panes: WorkspacePaneTab[] = [];
  if (
    (workspace.prNumber !== undefined ||
      !!workspace.branch ||
      !!workspace.branches?.length) &&
    (options.reviewOpen.has(workspaceKey) ||
      (reviewIsDefault && !options.reviewClosed.has(workspaceKey)))
  ) {
    panes.push("review");
  }
  if (
    workspace.plainThreadId &&
    !options.conversationClosed.has(workspaceKey)
  ) {
    panes.push("conversation");
  }
  if (
    options.hasWebPanel(workspace) &&
    !options.videoClosed.has(workspaceKey)
  ) {
    panes.push("video");
  }
  return panes;
}

export function viewTabKind(id: string): Exclude<ActiveViewTab, null> | null {
  if (id.startsWith("subagent:")) return "subagent";
  if (id.startsWith("staging:")) return "staging";
  if (id.startsWith("assets:")) return "assets";
  if (id.startsWith("terminal:")) return "terminal";
  if (id.startsWith("portal:")) return "portal";
  if (id.startsWith("desktop:")) return "desktop";
  if (id.startsWith("conversation:")) return "conversation";
  if (id.startsWith("video:")) return "video";
  if (id.startsWith("review:")) return "review";
  return null;
}

/** View tabs that can move to the right side panel: Review and the browsers. */
export function movesToPanel(id: string): boolean {
  const kind = viewTabKind(id);
  return kind === "review" || kind === "staging" || kind === "portal";
}
