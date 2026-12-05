import React from "react";
import type { NavigationActions } from "../../lib/navigation";
import type { Place } from "../../lib/new-layout-place";
import { SECTIONS, type SettingsSectionKey } from "../../lib/settings-sections";
import type { SidebarToolId } from "../../lib/sidebar-tools";
import type { SidebarToolsNavItem } from "../sidebar/SidebarToolsNav";
import type { PlaceNavItem } from "./PlaceNav";
import { IconFileText2, IconHome } from "../icons";

// Which of today's pages each place lists, in runs. A tool is a page of the
// app. A settings section is one Settings defines, and it opens as a page of
// the app too: it must be in LIBRARY_PAGE_SECTIONS (lib/settings-sections),
// or the row would open the Settings window instead of a page
// (place-nav-model.test.ts holds that).
// Docs is Library's own page, whose trees follow under the list (Sidebar).
type Entry =
  | { home: true }
  | { tool: SidebarToolId }
  | { settings: SettingsSectionKey; label?: string }
  | { docs: true };

const PLACE_PAGES: Partial<Record<Place, Entry[][]>> = {
  // What the team is doing; their sessions follow under it (Sidebar).
  team: [[{ tool: "feed" }]],
  library: [
    [
      // Library's home (components/LibraryHome.tsx), which Library opens on.
      { home: true },
      { docs: true },
      { tool: "roadmap" },
      { tool: "prs" },
      { tool: "issues" },
      { tool: "meetings" },
    ],
    [
      { settings: "automations" },
      { settings: "goals" },
      { settings: "security" },
    ],
    [
      { tool: "reports" },
      { tool: "databases" },
      { tool: "analytics" },
      { tool: "chartmogul" },
      { tool: "mcpanalytics" },
    ],
    [
      { settings: "repos" },
      { settings: "library", label: "Skills" },
      { settings: "memory", label: "Memory" },
    ],
  ],
};

/** The rows a place lists above its own content, or null for a place that
 *  lists none (Sessions, Channels and Support list their own content). */
export function placeNavGroups(
  place: Place,
  tools: SidebarToolsNavItem[],
  navigation: Pick<
    NavigationActions,
    "openSettings" | "openLibrary" | "openDocs"
  >,
  openPage?: SettingsSectionKey,
  homeActive = false,
  docsOpen = false,
): PlaceNavItem[][] | null {
  const pages = PLACE_PAGES[place];
  if (!pages) return null;
  return pages.map((run) =>
    run.flatMap((entry): PlaceNavItem[] => {
      if ("docs" in entry)
        return [
          {
            id: "docs",
            label: "Docs",
            icon: <IconFileText2 size={22} />,
            active: docsOpen,
            onClick: () => navigation.openDocs(),
          },
        ];
      if ("home" in entry)
        return [
          {
            id: "library:home",
            label: "Home",
            icon: <IconHome size={22} />,
            active: homeActive,
            onClick: () => navigation.openLibrary(),
          },
        ];
      if ("tool" in entry) {
        const tool = tools.find((candidate) => candidate.id === entry.tool);
        return tool ? [tool] : [];
      }
      const section = SECTIONS.find(
        (candidate) => candidate.key === entry.settings,
      );
      if (!section) return [];
      return [
        {
          id: `settings:${section.key}`,
          label: entry.label ?? section.label,
          icon: React.cloneElement(section.icon, { size: 22 }),
          active: section.key === openPage,
          onClick: () => navigation.openSettings(section.key),
        },
      ];
    }),
  );
}
