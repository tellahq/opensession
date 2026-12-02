import { z } from "zod";
import type { PanelBrowserTarget } from "./portal-pin";

/**
 * Storage for the side panel's state (lib/side-panel-store.ts): whether it is
 * open and on which page, the page its Browser tab shows, and its tabs.
 */
export const SIDE_PANEL_VIEWS_KEY = "opensession-panel-views";
export const SIDE_PANEL_BROWSERS_KEY = "opensession-panel-browsers";
export const SIDE_PANEL_PAGE_KEY = "opensession-panel-page";
export const SIDE_PANEL_TABS_KEY = "opensession-panel-tabs";

/**
 * What the side panel can hold, one tab each. Review, Browser, Portals and
 * Changes can also show in the main tab strip (SidePanelDockable). Threads shows
 * for a conversation that coordinates or has started threads
 * (components/threads/ThreadsPanel.tsx); Slack, for one a Slack mention
 * started (the thread it was asked in).
 */
export const SIDE_PANEL_TABS = [
  "threads",
  "slack",
  "changes",
  "review",
  "browser",
  "portals",
  "agents",
  "terminal",
] as const;

export type SidePanelTab = (typeof SIDE_PANEL_TABS)[number];

/** A tab, or `new`: the panel's own new-tab page listing what it can open. */
export type SidePanelPage = SidePanelTab | "new";

/**
 * Tabs with a full-width form in the main tabs. Review, Browser and a
 * Portal move there and back. Changes is the panel's overview and stays: it
 * opens Review's Files changed, the same diff at full width.
 */
export type SidePanelDockable = "review" | "browser" | "portals" | "changes";

export function isSidePanelDockable(
  tab: SidePanelPage,
): tab is SidePanelDockable {
  return (
    tab === "review" ||
    tab === "browser" ||
    tab === "portals" ||
    tab === "changes"
  );
}

/** The tab a page attached to the panel shows in: a Portal in Portals, a
 *  link or the PR preview in Browser. */
export function sidePanelBrowserTab(
  target: PanelBrowserTarget,
): "browser" | "portals" {
  return target.kind === "portal" ? "portals" : "browser";
}

type Read = Pick<Storage, "getItem">;
type Write = Pick<Storage, "setItem">;

export function isSidePanelTab(value: string | null): value is SidePanelTab {
  return SIDE_PANEL_TABS.some((tab) => tab === value);
}

export function isSidePanelPage(value: string | null): value is SidePanelPage {
  return value === "new" || isSidePanelTab(value);
}

/** The strip as stored: a list of names, unknown or repeated ones dropped. */
const storedTabsSchema = z.array(z.string());

/** The panel's open tabs and the selected page, as one change. */
export interface SidePanelTabsState {
  tabs: SidePanelTab[];
  page: SidePanelPage;
}

/** Review, Browser and Portals are wide surfaces; the panel opens wider for
 *  them. */
export function isWideSidePanelPage(page: SidePanelPage): boolean {
  return page === "review" || page === "browser" || page === "portals";
}

/** One session's panel, as the person last left it. */
export interface SidePanelView {
  open: boolean;
  page?: SidePanelPage;
}

/** Keep the stored maps to the sessions someone has touched recently. */
const MAX_STORED_SESSIONS = 300;

const storedViewsSchema = z.record(
  z.string(),
  z.object({
    open: z.boolean(),
    page: z.string().optional(),
  }),
);

/** Only links and the PR preview survive a reload; a Portal target is live
 *  state that the session finds again on its own. */
const storedBrowsersSchema = z.record(
  z.string(),
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("url"), url: z.string().min(1) }),
    z.object({ kind: z.literal("staging") }),
  ]),
);

function newest<T>(map: Record<string, T>): Record<string, T> {
  const entries = Object.entries(map);
  return Object.fromEntries(entries.slice(-MAX_STORED_SESSIONS));
}

export function sidePanelViews(storage: Read = localStorage) {
  const views = (stored: z.infer<typeof storedViewsSchema>) =>
    Object.fromEntries(
      Object.entries(stored).map(([key, { open, page }]) => {
        const kept = page ?? null;
        const view: SidePanelView = isSidePanelPage(kept)
          ? { open, page: kept }
          : { open };
        return [key, view];
      }),
    );
  try {
    const parsed = storedViewsSchema.safeParse(
      JSON.parse(storage.getItem(SIDE_PANEL_VIEWS_KEY) ?? "{}"),
    );
    return views(parsed.success ? parsed.data : {});
  } catch {
    return views({});
  }
}

export function storeSidePanelViews(
  views: Record<string, SidePanelView>,
  storage: Write = localStorage,
): void {
  storage.setItem(SIDE_PANEL_VIEWS_KEY, JSON.stringify(newest(views)));
}

export function sidePanelBrowsers(
  storage: Read = localStorage,
): Record<string, PanelBrowserTarget> {
  try {
    const parsed = storedBrowsersSchema.safeParse(
      JSON.parse(storage.getItem(SIDE_PANEL_BROWSERS_KEY) ?? "{}"),
    );
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export function storeSidePanelBrowsers(
  browsers: Record<string, PanelBrowserTarget>,
  storage: Write = localStorage,
): void {
  const kept = Object.entries(browsers).filter(
    ([, target]) => target.kind !== "portal",
  );
  storage.setItem(
    SIDE_PANEL_BROWSERS_KEY,
    JSON.stringify(newest(Object.fromEntries(kept))),
  );
}

/**
 * A session's panel right now. A session nobody has opened or closed the
 * panel in starts closed, on the summary card, unless it has a page
 * attached: then the panel is open on that page's tab (`attached`).
 */
export function sidePanelViewFor(
  view: SidePanelView | undefined,
  attached: "browser" | "portals" | null,
  lastPage: SidePanelPage,
): Required<SidePanelView> {
  return {
    open: view?.open ?? !!attached,
    page: view?.page ?? attached ?? lastPage,
  };
}

/** The selected tab follows the panel while sessions change. */
export function sidePanelPage(storage: Read = localStorage): SidePanelPage {
  const stored = storage.getItem(SIDE_PANEL_PAGE_KEY);
  return isSidePanelPage(stored) ? stored : "changes";
}

export function storeSidePanelPage(
  page: SidePanelPage,
  storage: Write = localStorage,
): void {
  storage.setItem(SIDE_PANEL_PAGE_KEY, page);
}

/**
 * The panel's open tabs, in strip order. Before the panel had tabs of its own
 * it showed a fixed set of tools, so a browser with no list yet starts on
 * Changes plus whichever tool it last had selected.
 */
export function sidePanelTabs(storage: Read = localStorage): SidePanelTab[] {
  try {
    const stored = storage.getItem(SIDE_PANEL_TABS_KEY);
    const parsed = stored
      ? storedTabsSchema.safeParse(JSON.parse(stored))
      : null;
    if (parsed?.success)
      return withOverviewTab([...new Set(parsed.data.filter(isSidePanelTab))]);
  } catch {
    /* fall through to the default */
  }
  const page = sidePanelPage(storage);
  return page !== "new" && page !== "changes" ? ["changes", page] : ["changes"];
}

/**
 * Changes is the panel's overview: the workspace summary with the diff under
 * it, what the panel opens on. It always leads the strip and cannot be closed,
 * so the panel never opens onto an empty strip. A strip stored before that
 * rule gets it back in front.
 */
export function withOverviewTab(tabs: readonly SidePanelTab[]): SidePanelTab[] {
  return tabs.includes("changes") ? [...tabs] : ["changes", ...tabs];
}

export function storeSidePanelTabs(
  tabs: SidePanelTab[],
  storage: Write = localStorage,
): void {
  storage.setItem(SIDE_PANEL_TABS_KEY, JSON.stringify(tabs));
}

/** Add `tab` to the strip (at the end) if it is not there yet. */
export function withSidePanelTab(
  tabs: readonly SidePanelTab[],
  tab: SidePanelTab,
): SidePanelTab[] {
  return tabs.includes(tab) ? [...tabs] : [...tabs, tab];
}

/**
 * Remove `tab`. When it was the selected one, select its right neighbour, else
 * its left one, and the new-tab page once the strip is empty.
 */
export function withoutSidePanelTab(
  tabs: readonly SidePanelTab[],
  page: SidePanelPage,
  tab: SidePanelTab,
): SidePanelTabsState {
  const index = tabs.indexOf(tab);
  const next = tabs.filter((candidate) => candidate !== tab);
  const state: SidePanelTabsState = {
    tabs: next,
    page:
      index < 0 || page !== tab
        ? page
        : (next[index] ?? next[index - 1] ?? "new"),
  };
  return state;
}
