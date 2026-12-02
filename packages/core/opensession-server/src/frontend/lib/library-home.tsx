import type * as React from "react";
import {
  IconChart,
  IconDatabase,
  IconDollarCircle,
  IconFile,
  IconFlag,
  IconHub,
  IconIssue,
  IconNote,
  IconPullRequest,
} from "../components/icons";
import { settingsRoute, type Route } from "./app-route";
import type { MarkTone } from "./mark-tile";
import { SECTIONS, type SettingsSectionKey } from "./settings-sections";

/** One way from Library's home to a page Library lists. */
export interface LibraryShortcut {
  /** `tool:<id>` or `settings:<section>`, as `libraryPageKeys()` names it
   *  (components/shell/place-nav-model.tsx). */
  key: string;
  label: string;
  glyph: React.ReactElement<{ size?: number }>;
  tone: MarkTone;
  route: Route;
}

const TOOLS: LibraryShortcut[] = [
  {
    key: "tool:roadmap",
    label: "Roadmap",
    glyph: <IconFlag />,
    tone: "violet",
    route: { view: "roadmap" },
  },
  {
    key: "tool:prs",
    label: "Pull requests",
    glyph: <IconPullRequest />,
    tone: "green",
    route: { view: "prs" },
  },
  {
    key: "tool:issues",
    label: "Issues",
    glyph: <IconIssue />,
    tone: "teal",
    route: { view: "issues" },
  },
  {
    key: "tool:meetings",
    label: "Meetings",
    glyph: <IconNote />,
    tone: "coral",
    route: { view: "meetings" },
  },
  {
    key: "tool:reports",
    label: "Reports",
    glyph: <IconFile />,
    tone: "sky",
    route: { view: "reports" },
  },
  {
    key: "tool:databases",
    label: "Databases",
    glyph: <IconDatabase />,
    tone: "indigo",
    route: { view: "databases" },
  },
  {
    key: "tool:analytics",
    label: "Analytics",
    glyph: <IconChart />,
    tone: "pink",
    route: { view: "analytics" },
  },
  {
    key: "tool:chartmogul",
    label: "ChartMogul",
    glyph: <IconDollarCircle />,
    tone: "green",
    route: { view: "chartmogul" },
  },
  {
    key: "tool:mcpanalytics",
    label: "MCP analytics",
    glyph: <IconHub />,
    tone: "orange",
    route: { view: "mcpanalytics" },
  },
];

/** The Settings sections Library lists, with the names it gives them. */
const SECTION_PAGES: Array<{ key: SettingsSectionKey; label?: string }> = [
  { key: "automations" },
  { key: "goals" },
  { key: "security" },
  { key: "repos" },
  { key: "library", label: "Skills" },
  { key: "memory" },
];

/** Every page Library lists, in the order its sidebar lists them. */
export function libraryShortcuts(order: string[]): LibraryShortcut[] {
  const all = [
    ...TOOLS,
    ...SECTION_PAGES.flatMap(({ key, label }): LibraryShortcut[] => {
      const section = SECTIONS.find((entry) => entry.key === key);
      return section
        ? [
            {
              key: `settings:${key}`,
              label: label ?? section.label,
              glyph: section.icon,
              tone: section.tone,
              route: settingsRoute(key),
            },
          ]
        : [];
    }),
  ];
  return order.flatMap((key) => all.filter((entry) => entry.key === key));
}
