/**
 * Ordered HTTP route handler chain. Handlers are grouped by domain; a handler
 * returns undefined to fall through. Order across modules is free because the
 * path families are disjoint — order WITHIN a family (e.g. /todos/search
 * before /todos/:id) is preserved inside its module. The WebSocket upgrade,
 * run-ws upgrades, SPA fallback and 404 stay in opensession.ts's fetch tail.
 */

import type { RouteHandler } from "./context";
import { handleAuthRoutes } from "./auth";
import { handleDemoModelRoutes } from "./demo-model";
import { handleMediaRoutes } from "./media";
import { handleStaticAssetsRoutes } from "./static-assets";
import { handlePlainRoutes } from "./plain";
import { handleFeedsRoutes } from "./feeds";
import { handleSlackChannelRoutes } from "./slack-channels";
import { handleMeetingNotesRoutes } from "./meeting-notes";
import { handleSlackComposeRoutes } from "./slack-compose";
import { handleSystemRoutes } from "./system";
import { handleMemoryDiagnosticsRoutes } from "./memory-diagnostics";
import { handleUploadRoutes } from "./uploads";
import { handleLocalFilesRoutes } from "./local-files";
import { handleLocalFolderRoutes } from "./local-folders";
import { handleForceMergeRoutes } from "./force-merge";
import { handleScriptRoutes } from "./scripts";
import { handleBuildRoutes } from "./builds";
import { handleSessionAssetsRoutes } from "./session-assets";
import { handleCommentThreadRoutes } from "./comment-threads";
import { handleCanvasRoutes } from "./canvas";
import { handleCoordinatorRoutes } from "./coordinator";
import { handleSessionContextRoutes } from "./session-context";
import { handleSessionVoiceRoutes } from "./session-voice";
import { handleClientDiagnosticsRoutes } from "./client-diagnostics";
import { handleComposerAutocompleteRoutes } from "./composer-autocomplete";
import { handleEffectiveConfigRoutes } from "./effective-config";
import { handleMentionsRoutes } from "./mentions";
import { handleNotificationsRoutes } from "./notifications";
import { handleMentionPaletteRoutes } from "./mention-palette";
import { handleSandboxRoutes } from "./sandbox";
import { handleSandboxesRoutes } from "./sandboxes";
import { handleSessionsRoutes } from "./sessions";
import { handleShippedChangeRoutes } from "./shipped-changes";
import { handlePrRoutes } from "./pr";
import { handleIssuesRoutes } from "./issues";
import { handleSessionGitRoutes } from "./session-git";
import { handleSessionBranchRoutes } from "./session-branch";
import { handlePreviewRoutes } from "./preview";
import { handleWorkspaceRoutes } from "./workspace";
import { handleWorkspaceCollaboratorRoutes } from "./workspace-collaborators";
import { handleAutomationsRoutes } from "./automations";
import { handleHumanAsksRoutes } from "./human-asks";
import { handleKeychainRoutes } from "./keychain";
import { handleMacKeychainRoutes } from "./mac-keychain";
import { handleDeployRoutes } from "./deploys";
import { handlePeopleRoutes } from "./people";
import { handleMemoryRoutes } from "./memory";
import { handlePrefsRoutes } from "./prefs";
import { handleProfileRoutes } from "./profile";
import { handleSecurityRoutes } from "./security";
import { handleGoalsRoutes } from "./goals";
import { handleConnectionsRoutes } from "./connections";
import { handleGithubAppsRoutes } from "./github-apps";
import { handleAccountsRoutes } from "./accounts";
import { handleModelsRoutes } from "./models";
import { handleRunnersRoutes } from "./runners";
import { handlePapercutsRoutes } from "./papercuts";
import { handleLibraryRoutes } from "./library";
import { handleDocsRoutes } from "./docs";
import { handleTodosRoutes } from "./todos";
import { handleDeskVoiceRoutes } from "./desk-voice";
import { handleDeskNavigationRoutes } from "./desk-navigation";
import { handleWorkflowsRoutes } from "./workflows";
import { handleReportsRoutes } from "./reports";
import { handleDatabasesRoutes } from "./databases";
import { handleAnalyticsRoutes } from "./analytics";
import { handleChartMogulRoutes } from "./chartmogul";
import { handleMcpAnalyticsRoutes } from "./mcp-analytics";
import { handleRoadmapRoutes } from "./roadmap";
import { handleSearchRoutes } from "./search";
import { handleSetupRoutes } from "./setup";
import { handleOs1UpdateRoutes } from "./os1-update";
import { handleSparkleFeedRoutes } from "./sparkle-feeds";
import { handleInstanceSettingsRoutes } from "./instance-settings";
import { handleLiveActivityRoutes } from "./live-activities";
import { handleIngressRoutes } from "./ingress";

export type { RouteContext, RouteHandler } from "./context";

export const routeHandlers: RouteHandler[] = [
  // First: the sign-in endpoints are exempt from the auth gate (which runs
  // before dispatch in opensession.ts) and must never be shadowed.
  handleAuthRoutes,
  handleDemoModelRoutes,
  handleMediaRoutes,
  handleStaticAssetsRoutes,
  handlePlainRoutes,
  handleFeedsRoutes,
  handleSlackChannelRoutes,
  handleMeetingNotesRoutes,
  handleSlackComposeRoutes,
  handleSystemRoutes,
  handleMemoryDiagnosticsRoutes,
  handleUploadRoutes,
  handleLocalFilesRoutes,
  handleLocalFolderRoutes,
  handleForceMergeRoutes,
  handleScriptRoutes,
  handleBuildRoutes,
  handleOs1UpdateRoutes,
  handleSparkleFeedRoutes,
  handleLiveActivityRoutes,
  handleIngressRoutes,
  // Before the generic session routes: /api/sessions/:id/assets* and
  // /api/sessions/:id/{threads,notes} are inside their path family and must not be
  // swallowed by broader matches.
  handleSessionAssetsRoutes,
  handleCommentThreadRoutes,
  handleCanvasRoutes,
  handleCoordinatorRoutes,
  handleSessionContextRoutes,
  handleSessionVoiceRoutes,
  handleComposerAutocompleteRoutes,
  handleEffectiveConfigRoutes,
  handleMentionsRoutes,
  handleNotificationsRoutes,
  handleMentionPaletteRoutes,
  handleSandboxesRoutes,
  handleSandboxRoutes,
  handleShippedChangeRoutes,
  handleSessionsRoutes,
  handlePrRoutes,
  handleIssuesRoutes,
  handleSessionGitRoutes,
  handleSessionBranchRoutes,
  handlePreviewRoutes,
  // Before the generic /api/workspaces/:id PATCH/DELETE.
  handleWorkspaceCollaboratorRoutes,
  handleWorkspaceRoutes,
  handleAutomationsRoutes,
  handleHumanAsksRoutes,
  handleKeychainRoutes,
  handleMacKeychainRoutes,
  handleDeployRoutes,
  handlePeopleRoutes,
  handleMemoryRoutes,
  handleDocsRoutes,
  handlePrefsRoutes,
  handleProfileRoutes,
  handleSecurityRoutes,
  handleGoalsRoutes,
  handleGithubAppsRoutes,
  handleConnectionsRoutes,
  handleAccountsRoutes,
  handleModelsRoutes,
  handleRunnersRoutes,
  handlePapercutsRoutes,
  handleLibraryRoutes,
  handleTodosRoutes,
  handleDeskVoiceRoutes,
  handleClientDiagnosticsRoutes,
  handleDeskNavigationRoutes,
  handleWorkflowsRoutes,
  handleReportsRoutes,
  handleDatabasesRoutes,
  handleAnalyticsRoutes,
  handleChartMogulRoutes,
  handleMcpAnalyticsRoutes,
  handleRoadmapRoutes,
  handleSearchRoutes,
  handleSetupRoutes,
  handleInstanceSettingsRoutes,
];
