/**
 * The window row's back / forward / command-menu cluster (TitleBar). Its
 * buttons are ghost icon Buttons; the cluster opts out of the window's drag
 * region so the desktop shell lets clicks through to them.
 */
export const WINDOW_ROW_NAV =
  "[-webkit-app-region:no-drag] [app-region:no-drag]";

/**
 * The notification bell's hand-drawn icon button (lib/inbox-classes): a 30px
 * squircle in ghost colours. TitleBar's neighbours are ghost icon Buttons
 * now; the bell should follow and this can go.
 */
export const WINDOW_ROW_BUTTON =
  "focus-ring inline-flex size-7.5 cursor-pointer items-center justify-center rounded-control " +
  `border-none bg-transparent p-0 text-dim hover:bg-hover hover:text-fg ${WINDOW_ROW_NAV}`;
