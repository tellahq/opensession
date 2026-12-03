import type { useAppRoute } from "../hooks/useAppRoute";
import type { useSessionTabs } from "../hooks/useSessionTabs";
import { PRODUCT_NAME } from "../lib/brand";
import { settingsPaletteActions } from "../lib/settings-sections";
import { absoluteLink, copyToClipboard } from "../lib/share-link";
import { shortcutPrimaryKeys } from "../lib/shortcuts";
import { channelsRoute } from "../lib/slack-conversations";
import { setThemePref, type EffectiveTheme } from "../lib/theme";
import { copySessionTranscript } from "../lib/transcript-copy";
import { TRANSCRIPT_FIND_EVENT } from "../lib/transcript-find";
import type { UnifiedSession } from "../lib/types";
import type { CommandPaletteAction } from "./SessionSearch";
import {
  IconArchive,
  IconBell,
  IconBook,
  IconChart,
  IconChevronRight,
  IconCopy,
  IconFeed,
  IconDatabase,
  IconFile,
  IconGear,
  IconInbox,
  IconViewGrid,
  IconListCircles,
  IconMail,
  IconMoon,
  IconPlus,
  IconHash,
  IconIssue,
  IconPullRequest,
  IconSearch,
  IconSidebarLeft,
  IconStack,
  IconUnarchive,
  IconWrench,
} from "./icons";

interface BuildAppCommandActionsOptions {
  currentSession: UnifiedSession | null;
  /** The viewer manages the organization (offered admin-only settings). */
  managesOrganization: boolean;
  currentTheme: EffectiveTheme;
  copyLinkPath: string | null;
  isPhone: boolean;
  nextChatAvailable: boolean;
  openNextChat: () => void;
  restorableArchived: UnifiedSession[];
  sidebarCollapsed: boolean;
  /** The sidebar cannot be hidden here (lib/sidebar-stays-open.ts). */
  sidebarLocked: boolean;
  navigate: ReturnType<typeof useAppRoute>["navigate"];
  openPalette: () => void;
  handleNewSession: ReturnType<
    typeof useSessionTabs
  >["sessionActions"]["handleNewSession"];
  closeSession: ReturnType<
    typeof useSessionTabs
  >["sessionActions"]["closeSession"];
  unarchiveSession: ReturnType<
    typeof useSessionTabs
  >["archive"]["unarchiveSession"];
  reopenLastArchived: ReturnType<
    typeof useSessionTabs
  >["archive"]["reopenLastArchived"];
  toggleSidebarCollapsed: () => void;
  showToast: (message: string) => void;
  openNeedsYou: () => void;
}

export function buildAppCommandActions({
  currentSession,
  managesOrganization,
  currentTheme,
  copyLinkPath,
  isPhone,
  nextChatAvailable,
  openNextChat,
  restorableArchived,
  sidebarCollapsed,
  sidebarLocked,
  navigate,
  openPalette,
  handleNewSession,
  closeSession,
  unarchiveSession,
  reopenLastArchived,
  toggleSidebarCollapsed,
  showToast,
  openNeedsYou,
}: BuildAppCommandActionsOptions): CommandPaletteAction[] {
  // Same target as the ⌘G/⌘⇧G chords: the primary branch's PR, else the
  // first linked repo PR on a multi-repo session.
  const prUrl =
    currentSession?.prUrl ??
    currentSession?.prs?.find((ref) => ref.url)?.url ??
    null;
  return [
    {
      id: "new-session",
      label: "New session",
      description: "Start a new ask or code session",
      category: "Actions",
      keywords: ["create", "session", "workspace"],
      shortcut: shortcutPrimaryKeys("session-new") ?? undefined,
      tone: "sky" as const,
      icon: <IconPlus size={20} />,
      run: () => openPalette(),
    },
    ...(currentSession
      ? [
          ...(!currentSession.desk
            ? [
                {
                  id: "new-session-workspace",
                  label: "New session in this workspace",
                  description: "Share the current workspace and worktree",
                  category: "Actions" as const,
                  keywords: ["tab", "conversation", "sibling"],
                  shortcut:
                    shortcutPrimaryKeys("session-new-sibling") ?? undefined,
                  tone: "sky" as const,
                  icon: <IconPlus size={20} />,
                  run: () => void handleNewSession("share"),
                },
              ]
            : []),
          ...(nextChatAvailable
            ? [
                {
                  id: "next-unread-workspace",
                  label: "Next unread",
                  description: "Open the next unread session",
                  category: "Navigate" as const,
                  keywords: ["next", "unread", "ready", "attention"],
                  shortcut:
                    shortcutPrimaryKeys("workspace-next-unread") ?? undefined,
                  tone: "orange" as const,
                  icon: <IconChevronRight size={20} />,
                  run: openNextChat,
                },
              ]
            : []),
          {
            id: "find-in-session",
            label: "Find in session",
            description: "Search the messages in this session",
            category: "Actions" as const,
            keywords: ["search", "transcript", "messages"],
            shortcut: shortcutPrimaryKeys("transcript-find") ?? undefined,
            tone: "indigo" as const,
            icon: <IconSearch size={20} />,
            run: () => window.dispatchEvent(new Event(TRANSCRIPT_FIND_EVENT)),
          },
          {
            id: "copy-transcript",
            label: "Copy conversation",
            description: "Copy a concise version of the current transcript",
            category: "Actions" as const,
            keywords: ["transcript", "clipboard"],
            shortcut:
              shortcutPrimaryKeys("session-copy-transcript") ?? undefined,
            tone: "teal" as const,
            icon: <IconCopy size={20} />,
            run: () =>
              void copySessionTranscript(currentSession, "concise", showToast),
          },
          {
            id: currentSession.archived
              ? "unarchive-session"
              : "archive-session",
            label: currentSession.archived
              ? "Unarchive current session"
              : "Archive current session",
            description: currentSession.archived
              ? "Return this session to the active workspace"
              : "Close this session and keep it recoverable in Archived",
            category: "Actions" as const,
            keywords: currentSession.archived
              ? ["restore", "open"]
              : ["close", "remove"],
            shortcut: shortcutPrimaryKeys("session-archive") ?? undefined,
            tone: "orange" as const,
            icon: <IconArchive size={20} />,
            run: () =>
              void (currentSession.archived
                ? unarchiveSession(currentSession)
                : closeSession(currentSession)),
          },
        ]
      : []),
    ...(restorableArchived.length
      ? [
          {
            id: "reopen-archived",
            label: "Reopen closed session",
            description:
              restorableArchived.length > 1
                ? `Bring back the ${restorableArchived.length} sessions you just archived`
                : `Bring back "${restorableArchived[0].title || "the session you just archived"}"`,
            category: "Actions" as const,
            keywords: ["unarchive", "restore", "undo", "closed", "reopen"],
            shortcut: shortcutPrimaryKeys("session-reopen") ?? undefined,
            tone: "green" as const,
            icon: <IconUnarchive size={20} />,
            run: () => void reopenLastArchived(),
          },
        ]
      : []),
    ...(copyLinkPath
      ? [
          {
            id: "copy-link",
            label: "Copy link to current view",
            description:
              "Copy a shareable link to this session, workspace, or PR",
            category: "Actions" as const,
            keywords: ["url", "share", "clipboard"],
            shortcut: shortcutPrimaryKeys("session-copy-link") ?? undefined,
            tone: "teal" as const,
            icon: <IconCopy size={20} />,
            run: () =>
              copyToClipboard(absoluteLink(copyLinkPath), () =>
                showToast("Link copied"),
              ),
          },
        ]
      : []),
    ...(prUrl
      ? [
          {
            id: "copy-pr-link",
            label: "Copy pull request link",
            description: "Copy the GitHub link to this session's pull request",
            category: "Actions" as const,
            keywords: ["url", "share", "clipboard", "github", "pr"],
            shortcut: shortcutPrimaryKeys("pr-copy-link") ?? undefined,
            tone: "violet" as const,
            icon: <IconPullRequest size={20} />,
            run: () =>
              copyToClipboard(prUrl, () =>
                showToast("Pull request link copied"),
              ),
          },
        ]
      : []),
    {
      id: "desk",
      label: "Needs you",
      description: "Questions from your sessions and work to check",
      category: "Navigate",
      keywords: ["inbox", "unread", "questions", "hub", "desk", "triage"],
      shortcut: shortcutPrimaryKeys("desk") ?? undefined,
      tone: "orange" as const,
      icon: <IconInbox size={20} />,
      run: openNeedsYou,
    },
    {
      id: "board",
      label: "Board",
      description: "Your sessions as tiles: questions, running work, results",
      category: "Navigate",
      keywords: ["tiles", "board", "agents", "overview", "dashboard"],
      tone: "indigo" as const,
      icon: <IconViewGrid size={20} />,
      run: () => navigate({ view: "board" }),
    },
    {
      id: "tasks",
      label: "Tasks",
      description: "Open your task list",
      category: "Actions",
      keywords: ["todos", "tasks"],
      tone: "green" as const,
      icon: <IconListCircles size={20} />,
      run: () => navigate({ view: "tasks" }),
    },
    ...(sidebarLocked
      ? []
      : [
          {
            id: "toggle-sidebar",
            label: sidebarCollapsed ? "Show sidebar" : "Hide sidebar",
            description: "Toggle the workspace sidebar",
            category: "Actions",
            keywords: ["toggle", "panel", "navigation"],
            shortcut: shortcutPrimaryKeys("sidebar-toggle") ?? undefined,
            tone: "gray" as const,
            icon: <IconSidebarLeft size={20} />,
            run: toggleSidebarCollapsed,
          } satisfies CommandPaletteAction,
        ]),
    {
      id: "toggle-theme",
      label: `Switch to ${currentTheme === "dark" ? "light" : "dark"} mode`,
      description: `Current appearance: ${currentTheme}`,
      category: "Actions",
      keywords: ["toggle", "theme", "appearance", "dark", "light"],
      tone: "indigo" as const,
      icon: <IconMoon size={20} />,
      run: () => setThemePref(currentTheme === "dark" ? "light" : "dark"),
    },
    {
      id: "system-theme",
      label: "Use system appearance",
      description: "Match your device's light or dark mode",
      category: "Actions",
      keywords: ["system", "automatic", "theme", "appearance"],
      tone: "gray" as const,
      icon: <IconMoon size={20} />,
      run: () => setThemePref("system"),
    },
    {
      id: "prs",
      label: "Pull requests",
      description: "Open the pull request list",
      category: "Navigate",
      tone: "violet" as const,
      icon: <IconPullRequest size={20} />,
      run: () => navigate({ view: "prs" }),
    },
    {
      id: "issues",
      label: "Issues",
      description: "Open the GitHub issue list",
      category: "Navigate",
      keywords: ["github", "issue"],
      tone: "green" as const,
      icon: <IconIssue size={20} />,
      run: () => navigate({ view: "issues" }),
    },
    {
      id: "channels",
      label: "Channels",
      description: "Open your Slack channels and direct messages",
      category: "Navigate",
      keywords: ["slack", "dm", "message", "thread"],
      tone: "pink" as const,
      icon: <IconHash size={20} />,
      run: () => navigate(channelsRoute()),
    },
    {
      id: "feed",
      label: "Feed",
      description: "Open what the team has been shipping",
      category: "Navigate",
      tone: "orange" as const,
      icon: <IconFeed size={20} />,
      run: () => navigate({ view: "feed" }),
    },
    // Catch up is offered at phone widths only (lib/sidebar-tools.ts), so
    // the palette doesn't offer it where the sidebar doesn't.
    ...(isPhone
      ? ([
          {
            id: "catch-up",
            label: "Catch up",
            description: "Swipe through unread workspaces",
            category: "Navigate",
            keywords: ["unread", "inbox"],
            tone: "teal" as const,
            icon: <IconStack size={20} />,
            run: () => navigate({ view: "catchup" }),
          },
        ] satisfies CommandPaletteAction[])
      : []),
    ...(isPhone
      ? ([
          {
            id: "support-tinder",
            label: "Support Tinder",
            description: "Triage the Plain todo queue",
            category: "Navigate",
            keywords: ["tickets", "plain", "support"],
            tone: "coral" as const,
            icon: <IconInbox size={20} />,
            run: () => navigate({ view: "supporttinder" }),
          },
        ] satisfies CommandPaletteAction[])
      : []),
    {
      id: "support",
      label: "Support",
      description: "Read and answer Plain tickets",
      category: "Navigate",
      keywords: ["tickets", "plain", "inbox"],
      tone: "coral" as const,
      icon: <IconMail size={20} />,
      run: () => navigate({ view: "plain" }),
    },
    {
      id: "reports",
      label: "Reports",
      description: "Open recurring automation reports",
      category: "Navigate",
      tone: "sky" as const,
      icon: <IconFile size={20} />,
      run: () => navigate({ view: "reports" }),
    },
    {
      id: "databases",
      label: "Databases",
      description: "Browse the databases sessions keep",
      category: "Navigate",
      keywords: ["sqlite", "tables", "sql"],
      tone: "teal" as const,
      icon: <IconDatabase size={20} />,
      run: () => navigate({ view: "databases" }),
    },
    {
      id: "analytics",
      label: "Analytics",
      description: "Sessions, tokens, models, and PRs over time",
      category: "Navigate",
      tone: "indigo" as const,
      icon: <IconChart size={20} />,
      run: () => navigate({ view: "analytics" }),
    },
    {
      id: "reviews",
      label: "Reviews",
      description: "Open the pull request review queue",
      category: "Navigate",
      keywords: ["pull requests", "code review"],
      tone: "violet" as const,
      icon: <IconListCircles size={20} />,
      run: () => navigate({ view: "reviews" }),
    },
    {
      id: "automations",
      label: "Automations",
      description: "Manage scheduled and event-triggered routines",
      category: "Navigate",
      keywords: ["routines", "scheduled"],
      tone: "orange" as const,
      icon: <IconWrench size={20} />,
      run: () => navigate({ view: "automations" }),
    },
    {
      id: "goals",
      label: "Goals",
      description: "Manage long-running missions",
      category: "Navigate",
      tone: "green" as const,
      icon: <IconListCircles size={20} />,
      run: () => navigate({ view: "goals" }),
    },
    {
      id: "security",
      label: "Security",
      description: "Open security scans and findings",
      category: "Navigate",
      tone: "gray" as const,
      icon: <IconBook size={20} />,
      run: () => navigate({ view: "security" }),
    },
    {
      id: "inbox",
      label: "Notifications",
      description: "Your inbox of questions, reviews and mentions",
      category: "Navigate",
      keywords: ["inbox", "notifications", "unread", "alerts"],
      tone: "coral" as const,
      icon: <IconBell size={20} />,
      run: () => navigate({ view: "inbox" }),
    },
    {
      id: "archived",
      label: "Archived",
      description: "Browse closed conversations",
      category: "Navigate",
      keywords: ["history", "closed"],
      tone: "gray" as const,
      icon: <IconArchive size={20} />,
      run: () => navigate({ view: "archived" }),
    },
    {
      id: "settings",
      label: "Settings",
      description: `Configure ${PRODUCT_NAME}`,
      category: "Navigate",
      keywords: ["preferences", "appearance", "connections"],
      tone: "gray" as const,
      icon: <IconGear size={20} />,
      run: () => navigate({ view: "settings" }),
    },
    // Every Settings section, straight from the nav's own table — the palette
    // used to reach three of them, and only because those three happen to have
    // their own top-level routes.
    ...settingsPaletteActions(managesOrganization).map(
      ({ section, ...action }) => ({
        ...action,
        run: () => navigate({ view: "settings", section }),
      }),
    ),
  ];
}
