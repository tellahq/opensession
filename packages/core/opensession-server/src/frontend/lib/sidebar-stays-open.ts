import type { Route } from "./app-route";

/**
 * Whether the desktop sidebar stays open on this route, whatever the stored
 * hide/show choice says. In the new layout the Channels sidebar is the
 * conversation list, the page's own navigation as in Slack, so it has no
 * hide control there; the stored choice comes back on the next place.
 */
export function sidebarStaysOpen(route: Route, newLayout: boolean): boolean {
  return newLayout && route.view === "channels";
}
