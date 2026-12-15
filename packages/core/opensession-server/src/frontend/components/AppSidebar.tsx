import {
  ControlScaleReset,
  ControlScaleScope,
} from "../ui/control-scale-scope";
import { chromeGlyph } from "../ui/control-scale";
import * as stylex from "@stylexjs/stylex";
import {
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { duration, ease } from "../ui/motion";
import type { useAppDocumentInteractions } from "../hooks/useAppDocumentInteractions";
import type { useAppShell } from "../hooks/useAppShell";
import type { useAppViewState } from "../hooks/useAppViewState";
import type { useGithubConnectionState } from "../hooks/useGithubConnectionState";
import type { useSessionTabs } from "../hooks/useSessionTabs";
import type { useSessions } from "../hooks/useSessions";
import type { RepoInfo } from "../lib/api";
import {
  fetchSession,
  fetchWorkspaceState,
  renameSessionApi,
} from "../lib/api";
import {
  isLibraryPageRoute,
  settingsSectionOf,
  type Route,
} from "../lib/app-route";
import { sidebarStaysOpen } from "../lib/sidebar-stays-open";
import {
  conversationExists,
  sidebarDepthChange,
  sessionToOpen,
  type Place,
} from "../lib/new-layout-place";
import { getRecents } from "../lib/recents";
import { NEW_LAYOUT_ROW_HEIGHT } from "../lib/app-shell-classes";
import { Minibar, CalmFooter, CalmPlaces } from "./shell/Minibar";
import { useCalmLayout } from "../lib/calm-layout";
import { UpdatePill } from "./UpdatePill";
import type { UnifiedSession, Workspace } from "../lib/types";
import { cn } from "../ui/cn";
import { Tooltip } from "../ui/tooltip";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";
import { NotificationBell } from "./notifications/NotificationBell";
import { ServerHealthMonitor } from "./ServerHealthMonitor";
import { Button } from "../ui/button";
import {
  color,
  controlHeight,
  geometry,
  layer,
  media,
  motion,
  sidebarScale,
  space,
} from "../ui/tokens.stylex";
import { sidebarColumn } from "../lib/sidebar.stylex";
import { paneScale } from "../lib/shell.stylex";

const styles = stylex.create({
  column: {
    display: "flex",
    minHeight: 0,
    flexShrink: 0,
    flexDirection: "column",
    backgroundColor: color.sidebar,
    "--sidebar-icon-left": sidebarColumn.iconLeft,
    // Desktop and the exposed workspace gutter share one chrome material,
    // so opaque sticky headers scroll over the exact same surface. No
    // backdrop-filter: since the shell went opaque the blur sampled nothing
    // but our own flat background while re-rasterizing the whole sidebar
    // on any repaint behind it.
    backgroundImage: { default: null, [media.desktop]: sidebarColumn.material },
  },
  // On phones the sidebar is the root page of the iOS-style stack, full
  // bleed under the pushed detail pane, rather than a fixed-width column.
  columnPhone: {
    position: "absolute",
    inset: space.s0,
    zIndex: 1,
    width: "100%",
  },
  columnDesktop: { position: "relative", width: sidebarColumn.width },
  listPage: {
    display: "flex",
    flexDirection: "column",
    flex: "1 1 0%",
    minHeight: 0,
  },
  passthrough: { display: "contents" },
  clipPage: { overflowX: "clip" },
  // Collapsed hides the whole left column; on phones the page stack owns
  // the sidebar.
  collapsed: { display: { default: null, [media.desktop]: "none" } },
  brand: {
    display: "flex",
    height: sidebarColumn.headerHeight,
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "flex-start",
    gap: space.s8,
    paddingTop: space.s0,
    paddingBottom: space.s0,
    paddingRight: space.s12,
    paddingLeft: {
      default: sidebarColumn.brandPad,
      ":is(html.wco *)": sidebarColumn.brandPadLights,
    },
  },
  // Beside the minibar: in the desktop shell it clears what the minibar
  // leaves of the traffic lights.
  brandNewLayout: {
    paddingLeft: {
      default: sidebarColumn.brandPad,
      ":is(html.wco *)": sidebarColumn.brandPadWco,
    },
  },
  calmBrand: {
    paddingRight: {
      default: space.s8,
      [media.desktop]: `calc(${sidebarScale.navXDesktop} + (${controlHeight.md} - ${paneScale.chromeControl}) / 2)`,
    },
  },
  calmPhone: {
    paddingTop: geometry.safeTop,
    paddingBottom: geometry.safeBottom,
  },
  hidden: { display: "none" },
  brandActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  health: {
    containerType: "inline-size",
    containerName: "server-health",
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    alignItems: "center",
    justifyContent: "center",
  },
  // Drag the right edge to resize: a hover/active hairline over a wider
  // invisible grab strip, above both sticky header levels so the hairline
  // stays one uninterrupted edge while the list scrolls.
  resize: {
    position: "absolute",
    top: space.s0,
    right: sidebarColumn.handleOffset,
    zIndex: layer.shellOverlay,
    height: "100%",
    width: sidebarColumn.handleWidth,
    cursor: "col-resize",
    "::after": {
      content: "''",
      position: "absolute",
      top: space.s0,
      left: "50%",
      height: "100%",
      width: sidebarColumn.handleLine,
      translate: sidebarColumn.handleCenter,
      backgroundColor: {
        default: color.transparent,
        ":not(:is(body.resizing-sidebar *)):hover": {
          default: null,
          [media.hover]: color.lineStrong,
        },
        ":is(body.resizing-sidebar *)": color.faint,
      },
      transitionProperty: "background",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
});

/** On desktop this column is part of the grey chrome the minibar and
 *  the window row are, so it paints nothing of its own: the app body
 *  behind it owns the material, and painting it again here would double
 *  the wash. */
const NO_FILL = { background: "none" } as const;

interface AppSidebarProps {
  data: {
    route: Route;
    /** The new layout's place and the way back to your own list, both owned
     *  by the route controller (hooks/useAppRoute.ts). */
    places: {
      current: Place;
      openSessions: (
        stillThere?: (route: Route) => boolean | Promise<boolean>,
        fallback?: () => Route | null,
      ) => void;
      /** Another place's button: back to the page last open there. */
      openPlace: (
        place: Exclude<Place, "sessions">,
        openDefault: () => void,
      ) => void;
    };
    sessions: UnifiedSession[];
    registeredRepoInfo: RepoInfo[];
    sessionsError: ReturnType<typeof useSessions>["error"];
    loading: boolean;
    refresh: ReturnType<typeof useSessions>["refresh"];
    workspacesLoaded: boolean;
    workspaces: Workspace[];
    teamViewing: Array<{ user: string; sessionId: string }>;
    listedSession: UnifiedSession | null;
    connected: boolean;
    productEmpty: boolean;
    githubConnectionState: ReturnType<typeof useGithubConnectionState>;
  };
  appearance: {
    mobileDetail: boolean;
    showToast: (message: string) => void;
    panelIcon: ReactNode;
    sidebarToggleKeys: string[] | null;
    /** Feeds the Update nudge: beside Settings in the account footer, or an
     *  icon above Settings in the new layout's minibar. */
    addHandler: ComponentProps<typeof UpdatePill>["addHandler"];
  };
  shell: Pick<
    ReturnType<typeof useAppShell>["sidebar"],
    | "sidebarCollapsed"
    | "toggleSidebarCollapsed"
    | "sidebarWidth"
    | "sidebarColRef"
    | "startSidebarResize"
  > & {
    headerActionsEl: ReturnType<
      typeof useAppShell
    >["mobileTopbar"]["headerActionsEl"];
  };
  interactions: Pick<
    ReturnType<typeof useAppDocumentInteractions>,
    "isPhone" | "sidebarRef" | "setUnreadChats"
  >;
  navigation: {
    taskCount: ReturnType<typeof useAppViewState>["taskCount"];
    commandMenuRef: ReturnType<typeof useAppViewState>["commandMenuRef"];
    sidebarWorkspaceId: ReturnType<
      typeof useSessionTabs
    >["context"]["sidebarWorkspaceId"];
    renameWorkspaceFromSidebar: ReturnType<
      typeof useSessionTabs
    >["workspaceActions"]["renameWorkspaceFromSidebar"];
    deleteWorkspaceFromSidebar: ReturnType<
      typeof useSessionTabs
    >["workspaceActions"]["deleteWorkspaceFromSidebar"];
    archiveWorkspaceFromSidebar: ReturnType<
      typeof useSessionTabs
    >["workspaceActions"]["archiveWorkspaceFromSidebar"];
    archiveSessionFromSidebar: ReturnType<
      typeof useSessionTabs
    >["sessionActions"]["archiveSessionFromSidebar"];
    setSessionLanes: ReturnType<
      typeof useSessionTabs
    >["sessionActions"]["setSessionLanes"];
  };
}

export function AppSidebar({
  data: {
    route,
    places,
    sessions,
    registeredRepoInfo,
    sessionsError,
    loading,
    refresh,
    workspacesLoaded,
    workspaces,
    teamViewing,
    listedSession,
    connected,
    productEmpty,
    githubConnectionState,
  },
  appearance: {
    mobileDetail,
    showToast,
    panelIcon,
    sidebarToggleKeys,
    addHandler,
  },
  shell: {
    sidebarCollapsed,
    toggleSidebarCollapsed,
    sidebarWidth,
    sidebarColRef,
    startSidebarResize,
    headerActionsEl,
  },
  interactions: { isPhone, sidebarRef, setUnreadChats },
  navigation: {
    taskCount,
    commandMenuRef,
    sidebarWorkspaceId,
    renameWorkspaceFromSidebar,
    deleteWorkspaceFromSidebar,
    archiveSessionFromSidebar,
    archiveWorkspaceFromSidebar,
    setSessionLanes,
  },
}: AppSidebarProps) {
  // On desktop only the minibar sits on the chrome material. The sidebar
  // takes the page's fill, and every pinned heading inside it reads its
  // backing from the same two variables, so they are set once here.
  const desktop = !isPhone;
  const calm = useCalmLayout();
  const page = calm && desktop ? places.current : null;
  const previous = useRef(page);
  const listRef = useRef<HTMLDivElement>(null);
  // Animate the existing list, not a keyed copy. Keep the shell still and
  // never hold an outgoing list's subscriptions or controls during the swap.
  useLayoutEffect(() => {
    const direction = sidebarDepthChange(previous.current, page);
    previous.current = page;
    const list = listRef.current;
    if (
      !direction ||
      !list ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const animation = list.animate(
      [
        { transform: `translateX(${direction * 24}px)`, opacity: 0.25 },
        { transform: "none", opacity: 1 },
      ],
      {
        duration: duration.base * 1000,
        easing: `cubic-bezier(${ease.join(",")})`,
      },
    );
    return () => animation.cancel();
  }, [page]);
  const openSessions = () =>
    places.openSessions(
      (route) =>
        conversationExists(route, sessions, workspaces, {
          session: fetchSession,
          workspace: fetchWorkspaceState,
        }),
      () => sessionToOpen(sessions, getRecents()),
    );
  const sidebarStyle: CSSProperties & { "--sidebar-w": string } = {
    "--sidebar-w": `${sidebarWidth}px`,
  };
  return (
    <>
      {desktop && !calm && (
        <Minibar
          place={places.current}
          route={route}
          onRevealSidebar={() => {
            if (sidebarCollapsed) toggleSidebarCollapsed();
          }}
          onOpenSessions={openSessions}
          onOpenPlace={places.openPlace}
          connected={connected}
          accessory={<UpdatePill addHandler={addHandler} variant="icon" />}
        />
      )}
      {/* `sidebar-container` is a hook: the website's product demo
          (packages/clients/website/product-demo.css) reaches into it. */}
      <div
        ref={sidebarColRef}
        className={cn(
          "sidebar-container",
          stylex.props(
            styles.column,
            page && styles.clipPage,
            isPhone ? styles.columnPhone : styles.columnDesktop,
            calm && isPhone && styles.calmPhone,
            sidebarCollapsed && styles.collapsed,
          ).className,
          desktop && NEW_LAYOUT_ROW_HEIGHT,
        )}
        style={desktop ? { ...sidebarStyle, ...NO_FILL } : sidebarStyle}
      >
        {/* Desktop chrome row — identical on web and in the desktop shell
						    (the shell additionally insets it past the traffic lights and
						    makes it a drag region): collapse toggle on the left,
						    back/forward + search at the right edge. Organization identity
						    now leads the sidebar itself, above Feed. Hidden on mobile,
						    where navigation uses the floating top bar instead. */}
        {/* `wco-chrome` is what makes the row a window drag region in the
						    desktop shell (base-platform.css). `sidebar-brand` is a hook the
						    website's product demo draws its traffic lights on.
						    The brand trigger carries its own 8px of left padding, so the
						    row pulls its own in to keep the logo on the list icons'
						    --sidebar-icon-left column. */}
        <div
          className={cn(
            "sidebar-brand wco-chrome",
            stylex.props(
              styles.brand,
              // The minibar already covers its own width of the traffic
              // lights, so this row clears only what is left of them.
              desktop && !calm && styles.brandNewLayout,
              calm && styles.calmBrand,
              // Gated in JS rather than by width: the brand row is a
              // desktop affordance, and the top bar carries the brand on
              // phones.
              isPhone && !calm && styles.hidden,
            ).className,
            // No scroll hairline: the tools sit fixed below this row and
            // only the workspace list scrolls, so nothing passes under it.
          )}
        >
          {/* One size for the row's controls, open or closed: a 30px box
              with a 22px glyph, the bell and back/forward included. */}
          <ControlScaleScope
            scale={desktop ? "window" : null}
            glyph={desktop ? chromeGlyph.window : null}
          >
            <div {...stylex.props(styles.brandActions)}>
              {!sidebarStaysOpen(route, desktop) && (
                <Tooltip
                  label="Hide sidebar"
                  side="bottom"
                  shortcut={sidebarToggleKeys ?? undefined}
                >
                  <Button
                    variant="ghost"
                    icon={panelIcon}
                    onClick={isPhone ? openSessions : toggleSidebarCollapsed}
                    aria-label="Hide sidebar"
                  />
                </Tooltip>
              )}
            </div>
            {!isPhone &&
              !sidebarCollapsed && (
                // The health readout keeps its own sizes.
                <div {...stylex.props(styles.health)}>
                  <ControlScaleReset>
                    <ServerHealthMonitor />
                  </ControlScaleReset>
                </div>
              )}
            {/* Beside the back/forward/search cluster rather than inside it:
              TitleBar also renders a floating copy for a collapsed sidebar,
              and one bell is enough. */}
            <NotificationBell />
            <TitleBar onSearch={() => commandMenuRef.current?.open()} />
          </ControlScaleScope>
        </div>
        <div
          ref={listRef}
          {...stylex.props(page ? styles.listPage : styles.passthrough)}
        >
          {calm && (
            <CalmPlaces
              place={isPhone ? "sessions" : places.current}
              route={route}
              onOpenSessions={openSessions}
              onOpenPlace={places.openPlace}
            />
          )}
          <Sidebar
            ref={sidebarRef}
            sessions={sessions}
            registeredRepos={registeredRepoInfo.map((repo) => repo.id)}
            directToMainBranches={Object.fromEntries(
              registeredRepoInfo
                .filter((repo) => repo.sharedCheckout)
                .map((repo) => [repo.id, repo.defaultBranch]),
            )}
            sessionsError={sessionsError}
            sessionsLoading={loading}
            onRetrySessions={() => void refresh()}
            workspaceDataReady={!loading && workspacesLoaded}
            workspaces={workspaces}
            teamViewing={teamViewing}
            // Selection is navigation state, not hydrated session data. The
            // route changes synchronously when a row opens; waiting for detail
            // hydration makes the old row look selected while the new session
            // is already loading.
            selectedId={
              route.view === "session" ? (listedSession?.id ?? route.id) : null
            }
            prsActive={route.view === "prs"}
            issuesActive={route.view === "issues"}
            feedActive={route.view === "feed"}
            connected={connected}
            tasksActive={route.view === "tasks"}
            taskCount={taskCount}
            selectedWorkspaceId={sidebarWorkspaceId}
            plainActive={route.view === "plain"}
            supportTinderActive={route.view === "supporttinder"}
            reportsActive={route.view === "reports"}
            databasesActive={route.view === "databases"}
            analyticsActive={route.view === "analytics"}
            chartmogulActive={route.view === "chartmogul"}
            mcpAnalyticsActive={route.view === "mcpanalytics"}
            meetingsActive={route.view === "meetings"}
            roadmapActive={route.view === "roadmap"}
            libraryHomeActive={route.view === "library"}
            showDraftRow={productEmpty && githubConnectionState !== "loading"}
            draftRowActive={productEmpty && route.view === "prs"}
            onRenameWorkspace={renameWorkspaceFromSidebar}
            onDeleteWorkspace={deleteWorkspaceFromSidebar}
            onToast={showToast}
            // Only hand the sidebar the top-bar actions slot on the root
            // page — on a pushed page (session, etc.) the sidebar is still
            // mounted underneath and would portal its filter button into
            // the session's top bar.
            headerActionsEl={mobileDetail || calm ? null : headerActionsEl}
            catchUpActive={route.view === "catchup"}
            docsRoute={
              route.view === "docs"
                ? { space: route.space, path: route.path }
                : null
            }
            onUnreadChatsChange={setUnreadChats}
            archivedActive={route.view === "archived"}
            place={desktop ? places.current : calm ? "sessions" : undefined}
            toolPage={
              isLibraryPageRoute(route) ? settingsSectionOf(route) : undefined
            }
            channelId={
              route.view === "channels" ? (route.page ?? route.id) : undefined
            }
            supportThreadId={
              route.view === "plain" || route.view === "support"
                ? route.threadId
                : undefined
            }
            onArchive={archiveSessionFromSidebar}
            onArchiveWorkspace={archiveWorkspaceFromSidebar}
            onRename={async (s, title) => {
              await (async () => {
                await renameSessionApi(s.id, title);
              })().catch(async (e) => {
                console.error("Rename failed:", e);
              });
              refresh();
            }}
            onSetStatus={setSessionLanes}
          />
        </div>
        {calm && (
          <CalmFooter
            connected={connected}
            onOpenPlace={places.openPlace}
            accessory={
              desktop && <UpdatePill addHandler={addHandler} variant="footer" />
            }
          />
        )}
        {/* Drag the right edge to resize: a hover/active hairline over a
						    wider invisible grab strip. Hidden on mobile, where the drawer
						    is a fixed width. It sits above both primary (20) and nested
						    (15) sticky headers so the hairline stays one uninterrupted
						    edge while the list scrolls. */}
        <div
          {...stylex.props(styles.resize, isPhone && styles.hidden)}
          onMouseDown={startSidebarResize}
          aria-hidden="true"
        />
      </div>
    </>
  );
}
