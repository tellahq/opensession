import type { RefObject } from "react";
import { IconStyle, chromeGlyph } from "../ui/control-scale";
import { useAncestorFlag } from "../hooks/useAncestorFlag";
import type { useAppRoute } from "../hooks/useAppRoute";
import type { useAppShell } from "../hooks/useAppShell";
import type { useWebSocket } from "../hooks/useWebSocket";
import {
  APP_HEADER_ACTIONS,
  APP_HEADER_ACTIONS_DETAIL,
  APP_HEADER_LEADING,
  appHeaderStyle,
  HEADER_TITLE_AGENT,
  HEADER_TITLE_COL,
  headerTitlePill,
  HEADER_TITLE_REPO,
  HEADER_TITLE_ROW,
  HEADER_TITLE_STATUS,
  HEADER_TITLE_TEXT,
} from "../lib/app-header-classes";
import type { Route } from "../lib/app-route";
import { sessionWasAgentStarted } from "../lib/sidebar-placement";
import type { UnifiedSession, Workspace } from "../lib/types";
import { cn } from "../ui/cn";
import { OverflowFadeText } from "../ui/overflow-fade-text";
import {
  TopBar,
  TopBarActions,
  TopBarBack,
  TopBarLeading,
  TopBarSegment,
} from "../ui/top-bar";
import type { CommandMenuHandle } from "./CommandMenuHost";
import { OrganizationSwitcher } from "./OrganizationSwitcher";
import { UpdatePill } from "./UpdatePill";
import { InboxBarButton } from "./notifications/InboxBarButton";
import { IconRobot, IconSearch } from "./icons";

interface AppMobileHeaderProps {
  route: Route;
  mobileDetail: boolean;
  currentSession: UnifiedSession | null;
  activeWorkspaceId: string | null;
  workspaces: Workspace[];
  connected: boolean;
  addHandler: ReturnType<typeof useWebSocket>["addHandler"];
  navigate: ReturnType<typeof useAppRoute>["navigate"];
  goBack: () => void;
  /** Back returns to the session a PR or workspace link was opened from. */
  returnsToSession: boolean;
  topbarTitle: string;
  phoneTitleHandedOver: boolean;
  commandMenuRef: RefObject<CommandMenuHandle | null>;
  appHeaderEl: ReturnType<typeof useAppShell>["mobileTopbar"]["appHeaderEl"];
  setAppHeaderEl: ReturnType<
    typeof useAppShell
  >["mobileTopbar"]["setAppHeaderEl"];
  setHeaderRepoEl: ReturnType<
    typeof useAppShell
  >["mobileTopbar"]["setHeaderRepoEl"];
  setHeaderStatusEl: ReturnType<
    typeof useAppShell
  >["mobileTopbar"]["setHeaderStatusEl"];
  setHeaderActionsEl: ReturnType<
    typeof useAppShell
  >["mobileTopbar"]["setHeaderActionsEl"];
}

export function AppMobileHeader({
  route,
  mobileDetail,
  currentSession,
  activeWorkspaceId,
  workspaces,
  connected,
  addHandler,
  navigate,
  goBack,
  returnsToSession,
  topbarTitle,
  phoneTitleHandedOver,
  commandMenuRef,
  appHeaderEl,
  setAppHeaderEl,
  setHeaderRepoEl,
  setHeaderStatusEl,
  setHeaderActionsEl,
}: AppMobileHeaderProps) {
  // Home, Feed, a session and Support: the bar floats over the content.
  // Support scrolls under the bar like a session does: the queue under its
  // large title, a ticket under its subject. A workspace link is a session
  // too: it opens on the workspace's session once the list arrives, so a
  // docked bar there took 48px only to hand them back, and the whole pane
  // jumped up under the reader as the splash lifted.
  const floating =
    route.view === "prs" ||
    route.view === "feed" ||
    route.view === "session" ||
    (route.view === "workspace" && route.tab !== "review") ||
    route.view === "plain";
  // The pane reads "the bar floats over me" off the app root
  // (`--pane-header-h`, lib/app-shell-classes.ts).
  useAncestorFlag(appHeaderEl, ".app", "data-header-overlay", floating);
  return (
    <>
      {/* Mobile-only top bar. On the sidebar-root page the organization icon
				    opens the same switcher as the full sidebar row; on a pushed page a Back
				    chevron pops back to the root, iOS-style. On desktop this bar is hidden.
				    The catch-up deck renders its own header (back + "N Left" + new-workspace), so we
				    suppress this one there to avoid a duplicate back bar. */}
      {route.view !== "catchup" && (
        <TopBar
          as="header"
          ref={setAppHeaderEl}
          className={floating ? "app-header-overlay" : undefined}
          xstyle={appHeaderStyle({
            detail: mobileDetail,
            floating,
            archivedSearch: route.view === "archived",
          })}
        >
          <TopBarLeading className={APP_HEADER_LEADING}>
            {mobileDetail ? (
              <TopBarBack
                floating
                onClick={goBack}
                aria-label={
                  route.view === "session" && currentSession?.parentSessionId
                    ? "Back to the session that started this one"
                    : returnsToSession
                      ? "Back to session"
                      : route.view === "databases" && route.databaseId
                        ? "Back to Databases"
                        : route.view === "reports" &&
                            (route.automationId || route.reportId)
                          ? "Back to Reports"
                          : route.view === "goals" && route.id
                            ? "Back to Goals"
                            : route.view === "automations" && route.id
                              ? "Back to Automations"
                              : route.view === "settings" && route.repo
                                ? "Back to Repositories"
                                : "Back to sidebar"
                }
              />
            ) : (
              <>
                <OrganizationSwitcher
                  variant="topbar"
                  connected={connected}
                  onOpenSettings={(section) =>
                    navigate({ view: "settings", section })
                  }
                />
                <UpdatePill addHandler={addHandler} variant="pill" />
              </>
            )}
          </TopBarLeading>
          {/* Centered page title on pushed pages, iOS-sheet style. Sessions
					    show the workspace name (per-session titles live on the tabs) plus a
					    working dot while the engine runs; other views show their plain
					    title. Desktop hides the whole bar.
					    A page that heads itself and leaves `topbarTitle` blank (Analytics,
					    Reports) gets no pill at all: an empty one is a white lozenge with
					    nothing in it.
					    A page that heads itself and DOES have a title here keeps the pill
					    but not its ink: it fades in once its own heading has scrolled
					    under this bar, which is the large-title move on the platform it
					    was borrowed from. A session names a thing rather than a page, so
					    its pill is always up. */}
          {mobileDetail && (route.view === "session" || topbarTitle) && (
            <span
              data-shown={
                route.view === "session" || phoneTitleHandedOver || undefined
              }
              className={cn(
                headerTitlePill({
                  tappable: route.view === "session" && !!currentSession,
                  fade: route.view !== "session",
                  centered: route.view === "archived",
                }),
                // The hook the session settings menu anchors to.
                route.view === "session" &&
                  currentSession &&
                  "session-settings-trigger",
              )}
              {...(route.view === "session" && currentSession
                ? {
                    role: "button",
                    tabIndex: 0,
                    onClick: () =>
                      window.dispatchEvent(
                        new Event("opensession:toggle-session-settings"),
                      ),
                  }
                : {})}
            >
              {/* Slack-header layout: the repo tile leads the pill (portaled in
							    by SessionViewer), or the archive mark replaces it for archived
							    sessions. Just the name follows: model and usage stay with the
							    composer. The whole pill is one tap target that opens the
							    session's deeper info page. */}
              {route.view === "session" && currentSession && (
                <span className={HEADER_TITLE_REPO} ref={setHeaderRepoEl} />
              )}
              <span className={HEADER_TITLE_COL}>
                <span className={HEADER_TITLE_ROW}>
                  <OverflowFadeText className={HEADER_TITLE_TEXT}>
                    {route.view === "session"
                      ? // A worker names ITSELF here. The workspace name is what
                        // its parent shows, so borrowing it would leave the two
                        // reading identically with nothing to say you had gone a
                        // level down. Desktop says the same thing as a crumb.
                        currentSession?.parentSessionId
                        ? currentSession.title
                        : (activeWorkspaceId
                            ? workspaces.find((p) => p.id === activeWorkspaceId)
                                ?.name
                            : undefined) ||
                          currentSession?.title ||
                          ""
                      : topbarTitle}
                  </OverflowFadeText>
                  {currentSession && sessionWasAgentStarted(currentSession) && (
                    <IconRobot
                      size={20}
                      className={HEADER_TITLE_AGENT}
                      aria-label="Started by an agent"
                    />
                  )}
                  {route.view === "session" &&
                    currentSession && (
                      // Filled by SessionViewer's portal (the running dot).
                      <span
                        className={HEADER_TITLE_STATUS}
                        ref={setHeaderStatusEl}
                      />
                    )}
                </span>
              </span>
            </span>
          )}
          <TopBarActions
            className={
              mobileDetail ? APP_HEADER_ACTIONS_DETAIL : APP_HEADER_ACTIONS
            }
            ref={setHeaderActionsEl}
          >
            {/* On the root page the actions slot is otherwise empty (session
						    actions only portal in on pushed pages) — it carries Search,
						    which lives in the top bar on phones instead of the sidebar.
						    The grouped capsule sizes its glyphs (the sidebar's filter,
						    portaled in, takes the same). */}
            {!mobileDetail && (
              <IconStyle value={chromeGlyph.capsule}>
                <InboxBarButton onOpen={() => navigate({ view: "inbox" })} />
                <TopBarSegment
                  onClick={() => commandMenuRef.current?.open()}
                  aria-label="Open command menu"
                >
                  <IconSearch size={22} />
                </TopBarSegment>
              </IconStyle>
            )}
          </TopBarActions>
        </TopBar>
      )}
    </>
  );
}
