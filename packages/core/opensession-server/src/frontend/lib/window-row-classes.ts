/**
 * The window row's icon buttons: Back, Forward, the command menu and the
 * notifications bell. A 30px squircle, the window row's control size, with
 * ghost colours and no drag region so the desktop shell lets clicks through.
 */
export const WINDOW_ROW_BUTTON =
  "focus-ring inline-flex size-[30px] cursor-pointer items-center justify-center rounded-control " +
  "border-none bg-transparent p-0 text-dim hover:bg-hover hover:text-fg " +
  "[-webkit-app-region:no-drag] [app-region:no-drag]";
