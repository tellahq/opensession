import type { DocsPagePin } from "../../shared/docs/types";
import type { UnreadChat } from "./unread-chats";
import type { ComposerDraft } from "./drafts";
import type { NewSessionPrefill } from "./new-session-link";
import type { PortalTarget } from "./portals";
import type { ReviewQueueItem } from "./review-queue";
import type { SettingsSectionKey } from "./settings-sections";
import type {
  FeedDescriptor,
  FeedItem,
  SupportThread,
  UnifiedSession,
} from "./types";

export type NavigationNewSessionMode = "share" | "stack" | "ask";

export interface NavigationMorphOrigin {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface NavigationReportTarget {
  automationId: string;
  reportId: string;
}

export interface NavigationActions {
  goBack(): void;
  openNextChat(id?: string): void;
  unreadChats: readonly UnreadChat[];

  openPrs(): void;
  openIssues(): void;
  openFeed(): void;
  /** Your notifications as a page. */
  openInbox(): void;
  openSettings(section?: SettingsSectionKey): void;
  openTasks(): void;
  openAutomation(name: string): void;
  openPrItem(item: ReviewQueueItem): Promise<void>;
  /** The Support page, with `threadId`'s ticket open when given. */
  openPlain(threadId?: string): void;
  openSupportTinder(): void;
  openReports(target?: NavigationReportTarget): void;
  openDatabases(databaseId?: string): void;
  /** Docs: its home page, or a page in a space. */
  /** A Docs page; `pin` opens the page as it was written (a card's Open),
   *  for this navigation only. */
  openDocs(target?: { space: string; path?: string; pin?: DocsPagePin }): void;
  openAnalytics(): void;
  /** The company's subscription revenue (Library → ChartMogul). */
  openChartMogul(): void;
  /** How agents use the MCP server (Library → PostHog). */
  openMcpAnalytics(): void;
  /** Notes from every call you can see (Library → Meetings), or one note. */
  openMeetings(noteId?: string): void;
  /** Library's home: the dashboard Library opens on. */
  openLibrary(): void;
  /** The company roadmap (Library → Roadmap): the plan, or its ideas. */
  openRoadmap(target?: { tab?: "ideas"; id?: string }): void;
  openArchived(): void;
  openCatchUp(): void;
  /** The Channels place: a conversation id, `threads` or `drafts`, or
   *  whatever you last had open there. */
  openChannels(target?: string, thread?: string): void;

  openSession(id: string, created?: UnifiedSession | null): void;
  openWorkspace(id: string, preferredSessionId?: string): void;
  openSessionReview(session: UnifiedSession): void;
  /** A session with its chat in front, forgetting the pane its workspace
   *  last showed (a review ask comes for the report, not the diff). */
  openSessionChat(id: string): void;
  openTicket(ticket: SupportThread): Promise<void>;
  openFeedItem(feed: FeedDescriptor, item: FeedItem): Promise<void>;
  openPr(repo: string, branch: string): void;

  openNewWorkspace(): void;
  openNewSessionInRepo(repo: string): void;
  openDraft(): void;
  /** A new tab in this workspace. With `draft`, the tab opens holding a
   *  message moved out of the current session's composer. */
  openNewSessionInWorkspace(
    mode: NavigationNewSessionMode,
    origin?: NavigationMorphOrigin,
    draft?: ComposerDraft,
  ): Promise<void>;
  duplicateSession(messageId?: string): Promise<void>;
  startNewChat(session: UnifiedSession, prompt: string): void;
  openPrefilledSession(
    prefill: NewSessionPrefill & { workspaceId?: string },
  ): void;

  openReview(): void;
  /** Open the PR preview in this workspace's Browser tab. `background` adds
   *  the tab without bringing it to the front. */
  openStaging(options?: { background?: boolean }): void;
  /** Open a link in this workspace's Browser tab. */
  openBrowser(url: string): void;
  openPortal(target: PortalTarget): void;
  openAssets(): void;
  openTerminal(): void;
  /** Foreground the Sandbox desktop as a view tab in this workspace. */
  openDesktop(): void;
  openCurrentWorkspace(): void;
}
