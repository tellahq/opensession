import { useEffect } from "react";
import type { Route } from "../lib/app-route";
import { docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { SECTIONS, type SettingsSectionKey } from "../lib/settings-sections";
import { Page } from "../ui/page";
import { SettingsAsPage } from "../ui/settings";
import { LibraryPanel } from "./settings/LibraryPanel";
import { MemoryPanel } from "./settings/MemoryPanel";
import { RepoPage } from "./settings/RepoPage";
import { ReposPanel } from "./settings/ReposPanel";

/** The name Library gives each section, where it differs from Settings'. */
const PAGE_NAMES: Partial<Record<SettingsSectionKey, string>> = {
  library: "Skills",
};

/**
 * Repositories, Skills and Memory as pages of the app: Library lists them
 * beside Automations and the rest, so on desktop they open in the panel like
 * those do instead of in the Settings window. The section's own panel is the
 * page's content, and its Settings header becomes the page's header row
 * (`SettingsAsPage`), so every page in Library is headed the same way.
 */
export function LibrarySettingsPage({
  section,
  repo,
  navigate,
}: {
  section: "repos" | "library" | "memory";
  /** On Repositories, the repository whose page is open. */
  repo?: string;
  navigate: (next: Route) => void;
}) {
  const name =
    PAGE_NAMES[section] ??
    SECTIONS.find((entry) => entry.key === section)?.label ??
    "";
  useEffect(() => {
    document.title = docTitle(name);
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, [name]);
  const openRepo = (id?: string) =>
    navigate({ view: "settings", section: "repos", repo: id });
  return (
    <Page>
      <SettingsAsPage.Provider value>
        {section === "repos" &&
          (repo ? (
            <RepoPage
              key={repo}
              repoId={repo}
              onBack={() => openRepo()}
              onRemoved={() => openRepo()}
            />
          ) : (
            <ReposPanel onOpenRepo={openRepo} />
          ))}
        {section === "library" && <LibraryPanel title={name} />}
        {section === "memory" && <MemoryPanel />}
      </SettingsAsPage.Provider>
    </Page>
  );
}
