import React from "react";
import * as IconLibrary from "../components/icons";
import {
  IconArchive,
  IconBandAid,
  IconBell,
  IconBook,
  IconBox,
  IconBranches,
  IconClock,
  IconConnections,
  IconDatabase,
  IconFileText2,
  IconHome,
  IconKey,
  IconGlobe,
  IconKeyboard,
  IconPalette,
  IconPeople,
  IconRocket,
  IconServer,
  IconShieldCheck,
  IconSliders,
  IconTarget,
  IconUser,
} from "../components/icons";
import type { MarkTone } from "./mark-tile";
import { SETTINGS_KEYWORDS } from "./settings-search";

const IconProviders = IconLibrary["IconShapes"];

// The Settings nav table, kept here rather than inside Settings.tsx so that it
// is data anyone can read. It has two consumers now: the Settings surface
// itself, and the command palette, which used to carry its own hand-written
// list of places to go and so could only reach three of these sections. One
// table, two surfaces, no drift.

/** Tool surfaces hosted inside Settings — App renders their panel as children. */
export type ToolSectionKey = "automations" | "goals" | "security";

/** Listed in nav order (SECTIONS below). */
export type SettingsSectionKey =
  | "myAccounts"
  | "accounts"
  | "keychain"
  | "workspaceConnections"
  | "preferences"
  | "appearance"
  | "notifications"
  | "shortcuts"
  | "general"
  | "members"
  | "repos"
  | "providers"
  | "connections"
  | "library"
  | "memory"
  | "machines"
  | "server"
  | "sandboxes"
  | "runners"
  | "ingress"
  | "storage"
  | "deploys"
  | "papercuts"
  | "audit"
  | ToolSectionKey;

export const TOOL_SECTIONS = new Set<SettingsSectionKey>([
  "automations",
  "goals",
  "security",
]);

/** The sections Library lists, which desktop shows as pages of the app
 *  rather than in the Settings window: the tools, and Repositories, Skills
 *  and Memory. Settings leaves them out of its own list there. */
export const LIBRARY_PAGE_SECTIONS = new Set<SettingsSectionKey>([
  ...TOOL_SECTIONS,
  "repos",
  "library",
  "memory",
]);

/** The tabs across the top of Settings: yours alone, what everyone in the
 *  organization shares, and the machines it runs on. */
export type SettingsScope = "personal" | "organization" | "server";

export const SCOPES: { key: SettingsScope; label: string }[] = [
  { key: "personal", label: "Personal" },
  { key: "organization", label: "Organization" },
  { key: "server", label: "Server" },
];

export function scopeLabel(scope: SettingsScope): string {
  return SCOPES.find((entry) => entry.key === scope)?.label ?? "";
}

interface SettingsSection {
  key: SettingsSectionKey;
  label: string;
  scope: SettingsScope;
  /** A caption inside the tab, for a tab with more than one run of rows. */
  group?: string;
  icon: React.ReactElement<{ size?: number }>;
  /** The colour of the section's tile in the nav, from the mark palette.
   *  Neighbours differ so a glance finds a section by its colour. */
  tone: MarkTone;
  /** A section that is a part of another section's page rather than a row
   *  of its own: the nav leaves it out, and a link to it opens that page
   *  scrolled to it. Its key stays a route, a palette entry and a search
   *  hit, so nothing that pointed at it breaks. */
  page?: SettingsSectionKey;
  /** The organization's to change, so only an Owner or Admin sees it
   *  (server/roles.ts; routes/admin-gate.ts refuses a Member's writes). */
  adminOnly?: true;
  /** With `page`: a page of its own, opened from a row on `page` rather
   *  than shown on it. The nav still lights `page` while it is open. */
  subpage?: true;
}

export const SECTIONS: SettingsSection[] = [
  {
    key: "preferences",
    label: "Preferences",
    scope: "personal",
    icon: <IconSliders />,
    tone: "indigo",
  },
  {
    key: "myAccounts",
    label: "Account",
    scope: "personal",
    icon: <IconUser />,
    tone: "sky",
  },
  // Connections: every way a session reaches something outside, in three
  // parts. Yours first (the accounts sessions use as you, then the logins
  // and keys they may borrow from you), then what the whole workspace shares.
  {
    key: "connections",
    label: "Connections",
    scope: "personal",
    icon: <IconConnections />,
    tone: "teal",
  },
  {
    key: "accounts",
    label: "Your accounts",
    scope: "personal",
    page: "connections",
    icon: <IconUser />,
    tone: "sky",
  },
  {
    key: "keychain",
    label: "Keychain",
    scope: "personal",
    page: "connections",
    icon: <IconKey />,
    tone: "orange",
  },
  {
    key: "workspaceConnections",
    label: "Workspace apps and servers",
    scope: "personal",
    page: "connections",
    adminOnly: true,
    icon: <IconHome />,
    tone: "gray",
  },
  {
    key: "appearance",
    label: "Appearance",
    scope: "personal",
    icon: <IconPalette />,
    tone: "violet",
  },
  {
    key: "notifications",
    label: "Notifications",
    scope: "personal",
    icon: <IconBell />,
    tone: "coral",
  },
  {
    key: "shortcuts",
    label: "Shortcuts",
    scope: "personal",
    page: "preferences",
    subpage: true,
    icon: <IconKeyboard />,
    tone: "gray",
  },
  {
    key: "general",
    label: "General",
    scope: "organization",
    icon: <IconHome />,
    tone: "gray",
    adminOnly: true,
  },
  {
    key: "members",
    label: "Members",
    scope: "organization",
    icon: <IconPeople />,
    tone: "green",
  },
  {
    key: "repos",
    label: "Repositories",
    scope: "organization",
    icon: <IconBranches />,
    tone: "orange",
  },
  {
    key: "providers",
    label: "Models",
    scope: "organization",
    icon: <IconProviders />,
    tone: "pink",
  },
  {
    key: "library",
    label: "Library",
    scope: "organization",
    icon: <IconBook />,
    tone: "sky",
  },
  {
    key: "memory",
    label: "Memory",
    scope: "organization",
    icon: <IconDatabase />,
    tone: "violet",
  },
  {
    key: "machines",
    label: "Machines",
    scope: "server",
    icon: <IconBox />,
    tone: "orange",
    adminOnly: true,
  },
  {
    key: "server",
    label: "System",
    scope: "server",
    icon: <IconServer />,
    tone: "teal",
    adminOnly: true,
  },
  {
    key: "sandboxes",
    label: "Sandboxes",
    scope: "server",
    page: "machines",
    icon: <IconBox />,
    tone: "orange",
    adminOnly: true,
  },
  {
    key: "runners",
    label: "Runners",
    scope: "server",
    page: "machines",
    icon: <IconServer />,
    tone: "indigo",
    adminOnly: true,
  },
  {
    key: "ingress",
    label: "Domains",
    scope: "server",
    page: "server",
    icon: <IconGlobe />,
    tone: "sky",
    adminOnly: true,
  },
  {
    key: "storage",
    label: "Storage",
    scope: "server",
    page: "server",
    icon: <IconArchive />,
    tone: "teal",
    adminOnly: true,
  },
  {
    key: "deploys",
    label: "Deploys",
    scope: "server",
    page: "server",
    icon: <IconRocket />,
    tone: "pink",
    adminOnly: true,
  },
  {
    key: "automations",
    label: "Automations",
    scope: "organization",
    group: "Automation",
    icon: <IconClock />,
    tone: "indigo",
  },
  {
    key: "goals",
    label: "Goals",
    scope: "organization",
    group: "Automation",
    icon: <IconTarget />,
    tone: "coral",
  },
  {
    key: "security",
    label: "Security",
    scope: "organization",
    group: "Automation",
    icon: <IconShieldCheck />,
    tone: "green",
  },
  {
    key: "audit",
    label: "Audit log",
    scope: "server",
    page: "server",
    icon: <IconFileText2 />,
    tone: "indigo",
    adminOnly: true,
  },
  {
    key: "papercuts",
    label: "Papercuts",
    scope: "server",
    page: "server",
    icon: <IconBandAid />,
    tone: "orange",
    adminOnly: true,
  },
];

/** Pages that only hold parts, with no panel of their own. */
const PART_ONLY_PAGES = new Set<SettingsSectionKey>([
  "machines",
  "server",
  "connections",
]);

/** The page a section shows on: its own, or the one it is a part of. */
export function pageOf(key: SettingsSectionKey): SettingsSectionKey {
  return SECTIONS.find((entry) => entry.key === key)?.page ?? key;
}

/** What a page shows, top to bottom: its own panel when it has one, then
 *  its parts in table order. */
/** Whether a section, or the page it is part of, is an admin's to change. */
export function isAdminOnlySection(key: SettingsSectionKey): boolean {
  const page = pageOf(key);
  return SECTIONS.some(
    (entry) => (entry.key === key || entry.key === page) && entry.adminOnly,
  );
}

export function pageParts(page: SettingsSectionKey): SettingsSectionKey[] {
  return [
    ...(PART_ONLY_PAGES.has(page) ? [] : [page]),
    ...SECTIONS.filter((entry) => entry.page === page && !entry.subpage).map(
      (entry) => entry.key,
    ),
  ];
}

/** The page that renders for a section: a sub-page is its own, a part
 *  renders as its page. */
export function shownPage(key: SettingsSectionKey): SettingsSectionKey {
  return SECTIONS.find((entry) => entry.key === key)?.subpage
    ? key
    : pageOf(key);
}

/** Palette icons are drawn a size up from the nav's, so the element stored in
 *  the table is re-sized on the way out rather than the table carrying two. */
const PALETTE_ICON_SIZE = 18;

export type SettingsPaletteAction = {
  id: string;
  label: string;
  description: string;
  category: "Navigate";
  keywords: string[];
  icon: React.ReactElement;
  /** The section's own nav colour, so the palette row matches the nav. */
  tone: MarkTone;
  hint: string;
  /** The section to open. The caller owns navigation, so it stays data here. */
  section: SettingsSectionKey;
};

/**
 * Every Settings section the command palette should be able to reach, as
 * actions missing only their `run`.
 *
 * Tool sections are left out: Automations, Goals and Security have their own
 * top-level routes and their own palette entries already, and a second row
 * pointing at the same place is noise.
 */
export function settingsPaletteActions(
  /** The viewer manages the organization; a Member is not offered the
   *  admin-only sections. */
  manages = true,
): SettingsPaletteAction[] {
  return SECTIONS.filter(
    (section) =>
      !TOOL_SECTIONS.has(section.key) && (manages || !section.adminOnly),
  ).map((section) => ({
    // Prefixed so these cannot collide with the palette's own ids (several
    // sections share a name with a tool view or a top-level action).
    id: `settings-${section.key}`,
    label: section.label,
    description: `Settings · ${scopeLabel(section.scope)}`,
    category: "Navigate" as const,
    keywords: SETTINGS_KEYWORDS[section.key] ?? [],
    icon: React.cloneElement(section.icon, { size: PALETTE_ICON_SIZE }),
    tone: section.tone,
    hint: "Settings",
    section: section.key,
  }));
}
