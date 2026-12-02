import type { PanelBrowserTarget } from "./portal-pin";
import {
  SIDE_PANEL_BROWSERS_KEY,
  SIDE_PANEL_PAGE_KEY,
  SIDE_PANEL_TABS_KEY,
  SIDE_PANEL_VIEWS_KEY,
  sidePanelBrowserTab,
  sidePanelBrowsers,
  sidePanelPage,
  sidePanelTabs,
  sidePanelViewFor,
  sidePanelViews,
  storeSidePanelBrowsers,
  storeSidePanelPage,
  storeSidePanelTabs,
  storeSidePanelViews,
  withSidePanelTab,
  withoutSidePanelTab,
  type SidePanelPage,
  type SidePanelTab,
  type SidePanelView,
} from "./side-panel-open";

/**
 * The right side panel's state, one copy for the whole window.
 *
 * The panel is one for the window, not one per session: switching tabs
 * leaves it as it is (open or closed, its page, its Browser page), and only
 * its content follows the session on screen. Callers still name the session
 * (by its id; a session-less workspace by `workspace:<id>`), and sidePanelKey
 * maps every one to the window's state. Every write goes to localStorage, and
 * another browser tab's write arrives as a storage event.
 *
 * It is a module store rather than component state because opening a tab is
 * something the app shell does too (a Review or Browser request routed to the
 * panel), not only the session viewer that renders it.
 */
export interface SidePanelState {
  views: Record<string, SidePanelView>;
  browsers: Record<string, PanelBrowserTarget>;
  /** The page a session nobody has chosen one for opens on. */
  lastPage: SidePanelPage;
  tabs: SidePanelTab[];
  /** A main-strip tab is being dragged over the open panel. Never stored. */
  dropHover: boolean;
  /** A panel tab is being dragged over the main pane. Never stored. */
  mainDropHover: boolean;
  /** The session whose panel an action just opened, so it can slide in
   *  rather than appear. A panel shown by switching sessions does not. */
  opening: string | null;
}

let state: SidePanelState | null = null;
const listeners = new Set<() => void>();

/** The key one window-wide panel is stored under. */
const WINDOW_KEY = "window";

/** The key `key`'s panel state lives under: the window's, for every key. */
export function sidePanelKey(_key: string): string {
  return WINDOW_KEY;
}

function load(): SidePanelState {
  try {
    return {
      views: sidePanelViews(),
      browsers: sidePanelBrowsers(),
      lastPage: sidePanelPage(),
      tabs: sidePanelTabs(),
      dropHover: false,
      mainDropHover: false,
      opening: null,
    };
  } catch {
    return {
      views: {},
      browsers: {},
      lastPage: "changes",
      tabs: ["changes"],
      dropHover: false,
      mainDropHover: false,
      opening: null,
    };
  }
}

export function getSidePanelState(): SidePanelState {
  state ??= load();
  return state;
}

const STORED_KEYS = new Set([
  SIDE_PANEL_VIEWS_KEY,
  SIDE_PANEL_BROWSERS_KEY,
  SIDE_PANEL_PAGE_KEY,
  SIDE_PANEL_TABS_KEY,
]);

function onStorage(event: StorageEvent) {
  if (!event.key || !STORED_KEYS.has(event.key)) return;
  // Another browser tab's browsers map has no Portals in it; keep ours.
  const portals = Object.entries(getSidePanelState().browsers).filter(
    ([, target]) => target.kind === "portal",
  );
  const next = load();
  state = {
    ...next,
    browsers: { ...next.browsers, ...Object.fromEntries(portals) },
  };
  for (const listener of listeners) listener();
}

export function subscribeSidePanel(listener: () => void): () => void {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

function update(patch: Partial<SidePanelState>) {
  const prev = getSidePanelState();
  const next = { ...prev, ...patch };
  state = next;
  try {
    if (next.views !== prev.views) storeSidePanelViews(next.views);
    if (next.browsers !== prev.browsers) storeSidePanelBrowsers(next.browsers);
    if (next.lastPage !== prev.lastPage) storeSidePanelPage(next.lastPage);
    if (next.tabs !== prev.tabs) storeSidePanelTabs(next.tabs);
  } catch {
    /* private mode / quota: the in-memory state still works */
  }
  for (const listener of listeners) listener();
}

/** `key`'s panel as it shows now (see sidePanelViewFor). */
export function sidePanelViewOf(
  current: SidePanelState,
  key: string,
): Required<SidePanelView> {
  const own = sidePanelKey(key);
  const attached = current.browsers[own];
  return sidePanelViewFor(
    current.views[own],
    attached ? sidePanelBrowserTab(attached) : null,
    current.lastPage,
  );
}

/** The page attached to `key`'s Browser tab, if any. */
export function sidePanelBrowserOf(
  current: SidePanelState,
  key: string,
): PanelBrowserTarget | null {
  return current.browsers[sidePanelKey(key)] ?? null;
}

/** Whether anyone has opened or closed `key`'s panel yet. */
export function sidePanelTouched(current: SidePanelState, key: string) {
  return !!current.views[sidePanelKey(key)];
}

/** An action just opened `key`'s panel (see SidePanelState.opening). */
export function sidePanelOpening(current: SidePanelState, key: string) {
  return current.opening === sidePanelKey(key);
}

/** Write `key`'s view, moving it to the newest end of the stored map. */
function withView(
  key: string,
  view: SidePanelView,
): Pick<SidePanelState, "views" | "opening"> {
  const current = getSidePanelState();
  const was = sidePanelViewOf(current, key);
  const own = sidePanelKey(key);
  const views = { ...current.views };
  delete views[own];
  views[own] = view;
  return {
    views,
    opening: view.open && !was.open ? own : current.opening,
  };
}

export function setSidePanelOpen(key: string, open: boolean): void {
  const current = getSidePanelState();
  const view = sidePanelViewOf(current, key);
  if (view.open === open && sidePanelTouched(current, key)) return;
  update(withView(key, { ...view, open }));
}

/** Select a page, adding its tab to the strip first if it is not there. */
export function selectSidePanelPage(key: string, page: SidePanelPage): void {
  const current = getSidePanelState();
  const view = sidePanelViewOf(current, key);
  if (view.page === page && (page === "new" || current.tabs.includes(page)))
    return;
  update({
    ...withView(key, { ...view, page }),
    lastPage: page,
    tabs: page === "new" ? current.tabs : withSidePanelTab(current.tabs, page),
  });
}

/** The panel the app shell's requests land in: the focused viewer's. */
let hosts: string[] = [];

/**
 * Open `key`'s panel on `tab`, adding the tab when it is not open yet. Without
 * a key it is the panel on screen, if any.
 */
export function openSidePanelTab(tab: SidePanelTab, key = hosts.at(-1)): void {
  if (!key) return;
  const current = getSidePanelState();
  const view = sidePanelViewOf(current, key);
  if (view.open && view.page === tab && current.tabs.includes(tab)) return;
  update({
    ...withView(key, { open: true, page: tab }),
    lastPage: tab,
    tabs: withSidePanelTab(current.tabs, tab),
  });
}

/**
 * Open `key`'s panel on its overview: Changes, the workspace summary with the
 * diff under it. A coordinating session's overview is its Threads tab when
 * that is where it was left. The side panel toggle opens this, whatever page
 * was showing when the panel closed, so it never opens onto a tool page or
 * the new-tab list.
 */
export function openSidePanelOverview(key: string): void {
  const view = sidePanelViewOf(getSidePanelState(), key);
  openSidePanelTab(view.page === "threads" ? "threads" : "changes", key);
}

/** Add `tab` to the strip without selecting it or opening any panel. */
export function addSidePanelTab(tab: SidePanelTab): void {
  const current = getSidePanelState();
  if (current.tabs.includes(tab)) return;
  update({ tabs: withSidePanelTab(current.tabs, tab) });
}

/**
 * Close `tab` in the strip; `key`'s page moves to a neighbour. Changes, the
 * overview, stays (see withOverviewTab).
 */
export function closeSidePanelTab(key: string, tab: SidePanelTab): void {
  const current = getSidePanelState();
  if (tab === "changes" || !current.tabs.includes(tab)) return;
  const view = sidePanelViewOf(current, key);
  const next = withoutSidePanelTab(current.tabs, view.page, tab);
  const open = view.open && next.tabs.length > 0;
  update({ ...withView(key, { open, page: next.page }), tabs: next.tabs });
}

/**
 * Attach a page to the panel and open it on that page's tab (a Portal shows
 * in Portals, a link or the PR preview in Browser), or detach it. An
 * attached page is what makes a session open with its panel up.
 */
export function setSidePanelBrowser(
  key: string,
  target: PanelBrowserTarget | null,
): void {
  const current = getSidePanelState();
  const own = sidePanelKey(key);
  const browsers = { ...current.browsers };
  delete browsers[own];
  if (!target) {
    if (!current.browsers[own]) return;
    update({ browsers });
    return;
  }
  browsers[own] = target;
  const tab = sidePanelBrowserTab(target);
  update({
    ...withView(key, { open: true, page: tab }),
    browsers,
    lastPage: tab,
    tabs: withSidePanelTab(current.tabs, tab),
  });
}

/** The panel finished sliding in. */
export function finishSidePanelOpening(key: string): void {
  if (sidePanelOpening(getSidePanelState(), key)) update({ opening: null });
}

/**
 * Register `key`'s viewer as one that can show a panel right now: a focused
 * desktop session whose panel is available. A tab only moves to the panel
 * while one is, so a drop from a phone, or beside a session with no panel,
 * stays in the main strip instead of disappearing into a panel nobody sees.
 */
export function registerSidePanelHost(key: string): () => void {
  hosts = [...hosts, key];
  let registered = true;
  return () => {
    if (!registered) return;
    registered = false;
    const index = hosts.lastIndexOf(key);
    if (index >= 0) hosts = hosts.filter((_, i) => i !== index);
  };
}

/** Whether a viewer can show the panel right now (see registerSidePanelHost). */
export function sidePanelHostOnScreen(): boolean {
  return hosts.length > 0;
}

/** Light the open panel up as a drop target while a tab is dragged over it. */
export function setSidePanelDropHover(dropHover: boolean): void {
  if (getSidePanelState().dropHover !== dropHover) update({ dropHover });
}

/** Light the main pane up while a panel tab is dragged over it. */
export function setSidePanelMainDropHover(mainDropHover: boolean): void {
  if (getSidePanelState().mainDropHover !== mainDropHover)
    update({ mainDropHover });
}

/** Test seam: forget the loaded state so the next read reloads storage. */
export function resetSidePanelStateForTest(): void {
  state = null;
  hosts = [];
}
