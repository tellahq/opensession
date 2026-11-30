/**
 * The window row's back / forward / command-menu cluster (TitleBar). Its
 * buttons are ghost icon Buttons; the cluster opts out of the window's drag
 * region so the desktop shell lets clicks through to them.
 */
export const WINDOW_ROW_NAV =
  "[-webkit-app-region:no-drag] [app-region:no-drag]";
