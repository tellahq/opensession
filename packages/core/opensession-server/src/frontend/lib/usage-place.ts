import { isLibraryPageRoute, settingsSectionOf, type Route } from "./app-route";

/** Views that are one place under another name. */
const PLACE_OF_VIEW: Partial<Record<Route["view"], string>> = {
  session: "sessions",
  workspace: "sessions",
  new: "sessions",
  archived: "sessions",
  inbox: "sessions",
  catchup: "sessions",
  pr: "prs",
  tasks: "desk",
  feed: "team",
  plain: "support",
  supporttinder: "support",
  mcpanalytics: "posthog",
};

/**
 * The place a route opens, as Analytics → Weekly counts it: a Library page
 * by its own name (analytics, roadmap, meetings, repositories), Channels,
 * the Desk, Sessions, Settings. One key per place, so moving between two
 * sessions is not a second open of Sessions.
 */
export function usagePlaceOf(route: Route): string {
  if (route.view === "settings")
    return isLibraryPageRoute(route)
      ? String(settingsSectionOf(route))
      : "settings";
  return PLACE_OF_VIEW[route.view] ?? route.view;
}
