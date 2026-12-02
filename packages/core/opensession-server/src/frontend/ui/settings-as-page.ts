import * as React from "react";

/**
 * True where a Settings section is a page of the app rather than a pane of
 * the Settings window (Repositories, Skills and Memory in the new layout's
 * Library, components/LibrarySettingsPage.tsx). The panel then fills the
 * page's column, and its header is the page's header row (ui/page.tsx
 * `PageHeaderRow`): the same title size as every other page, its actions at
 * the right, no sentence under it. Its plates go flat, so its rows sit on the
 * page the way every other Library list's do, and an empty list is the
 * page's empty state (ui/state.tsx).
 */
export const SettingsAsPage = React.createContext(false);
