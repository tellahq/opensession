import type { Route } from "../lib/app-route";
import { SettingsAsPage } from "../ui/settings";
import {
  Automations,
  Goals,
  LibrarySettingsPage,
  Security,
} from "./DeferredPanes";

/**
 * Automations, Goals and Security: the pages with a route of their own. As
 * panes, also Repositories, Skills and Memory, which Library lists with them.
 * Settings hosts them in its content column. The new layout shows them as
 * pages of the app instead (Library lists them), where `pane` gives them the
 * centred, scrolling box Settings' column otherwise is, and each heads itself
 * with a `Page` (ui/page.tsx) as every page of the app does.
 */
export function ToolPage({
  route,
  navigate,
  pane = false,
}: {
  route: Route;
  navigate: (next: Route) => void;
  pane?: boolean;
}) {
  const openSession = (id: string) => navigate({ view: "session", id });
  const page =
    route.view === "automations" ? (
      <Automations
        onOpenSession={openSession}
        selectedId={route.id}
        onSelect={(id) =>
          navigate({ view: "automations", id: id || undefined })
        }
        asPage={pane}
      />
    ) : route.view === "security" ? (
      <Security onOpenSession={openSession} asPage={pane} />
    ) : route.view === "goals" ? (
      <Goals
        onOpenSession={openSession}
        selectedId={route.id}
        onSelect={(id) => navigate({ view: "goals", id: id || undefined })}
        asPage={pane}
      />
    ) : pane &&
      route.view === "settings" &&
      (route.section === "repos" ||
        route.section === "library" ||
        route.section === "memory") ? (
      <LibrarySettingsPage
        section={route.section}
        repo={route.repo}
        navigate={navigate}
      />
    ) : null;
  // As pages, their settings plates go flat like every Library list.
  return pane ? (
    <SettingsAsPage.Provider value>{page}</SettingsAsPage.Provider>
  ) : (
    page
  );
}
