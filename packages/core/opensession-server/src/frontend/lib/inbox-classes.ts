/**
 * The notification inbox: the bell's popover on desktop and the Inbox page at
 * both widths (components/notifications/). Rows follow the Archived list
 * (lib/archived-classes.ts): an open-button stretched over the whole row, a
 * hairline separator, hover actions on desktop and a labelled swipe action on
 * phones.
 */

/** The popover. Wide enough for a title and its second line. It wears the
 *  menus' glass (ui/popover); what is inside follows the menu's row too. */
export const INBOX_POPUP =
  "flex max-h-[min(640px,calc(100vh-96px))] w-popover flex-col overflow-hidden";

/** Title and filter, on the rows' own edge (the list's 6px plus a row's 8px). */
export const INBOX_POPUP_HEADER =
  "flex shrink-0 items-center gap-2 px-3.5 pt-3 pb-1.5";

export const INBOX_POPUP_TITLE =
  "mr-auto text-item-title font-semibold text-fg";

/** The rows as a menu holds them: 6px in from the glass, each row its own
 *  rounded wash, and no rules between them (the page list keeps its rules). */
export const INBOX_POPUP_LIST =
  "min-h-0 flex-1 overflow-y-auto p-1.5 " +
  "[&_.inbox-row]:rounded-popup-row [&_.inbox-row]:px-2 [&_.inbox-row]:py-2 [&_.inbox-row]:after:hidden";

/** Under a rule inset to the rows' edges, the way a menu separates a group. */
export const INBOX_POPUP_FOOTER =
  "mx-2 flex shrink-0 items-center gap-1 border-t border-line py-1.5";

/** The page's list reaches past the content edge so the hover wash can
 *  breathe, as Archived's does; rows put their text back on the edge. */
export const INBOX_PAGE_LIST = "-mx-3";

export const INBOX_LIST = "m-0 list-none p-0";

/** Swipe frame: the actions sit behind the row's opaque surface. */
export const INBOX_SWIPE_ROW = "relative overflow-hidden rounded-control";

const INBOX_SWIPE_ACTION_BASE =
  "absolute inset-y-0 hidden items-center justify-center gap-1.5 border-none px-3 " +
  "text-label font-semibold opacity-0 data-[open]:opacity-100 " +
  "phone:flex phone:min-h-11 phone:touch-manipulation phone:[&_svg]:shrink-0";

/** Revealed by swiping right: read or unread. */
export const INBOX_SWIPE_READ = `${INBOX_SWIPE_ACTION_BASE} left-0 w-[var(--swipe-read-w,0px)] bg-accent text-on-accent`;

/** Revealed by swiping left: done. */
export const INBOX_SWIPE_DONE = `${INBOX_SWIPE_ACTION_BASE} right-0 w-[var(--swipe-done-w,0px)] bg-green text-on-accent`;

/**
 * A row. Its content edge lines up with the heading above the list; the
 * unread dot rides at the other end, beside the time.
 */
export const INBOX_ROW =
  "group relative flex items-start gap-3 rounded-control py-2.5 pr-3 pl-3 " +
  "transition-[color,background-color,transform] duration-micro ease-standard " +
  "hover:bg-hover focus-within:bg-hover " +
  "after:pointer-events-none after:absolute after:right-3 after:bottom-0 after:left-12 " +
  "after:h-px after:bg-line after:transition-opacity after:duration-micro " +
  "hover:after:opacity-0 focus-within:after:opacity-0 " +
  "phone:z-1 phone:touch-pan-y phone:bg-surface phone:py-3.5 phone:pr-3.5 phone:pl-3.5 " +
  "phone:transform-[translateX(var(--swipe-x,0))] phone:after:left-12";

/** The last row, and the row above a lit one, drop their separator. */
export const INBOX_ROW_ITEM =
  "last:[&_.inbox-row]:after:opacity-0 [&:has(+li:hover)_.inbox-row]:after:opacity-0 " +
  "[&:has(+li:focus-within)_.inbox-row]:after:opacity-0";

/** What kind of news it is, in the dim ink a menu row's glyph takes: the
 *  kind is a label, not a state, so it carries no colour of its own. */
export const INBOX_KIND_ICON =
  "flex h-5 w-6 shrink-0 items-center justify-center text-dim [&_svg]:size-5";

/** Stretched over the row, so a click anywhere opens the notification. */
export const INBOX_ROW_OPEN =
  "focus-ring flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-sm border-none bg-transparent p-0 " +
  "text-left after:absolute after:inset-0 after:content-['']";

/** The first line: what it is about, then when. */
export const INBOX_ROW_HEAD = "flex min-w-0 items-center gap-2";

/** The thing's name. Unread rows set it a weight up, like an unread mail. */
export const INBOX_ROW_TITLE =
  "min-w-0 flex-1 truncate text-item-title leading-5 text-fg group-data-[unread]:font-semibold";

/** The second line: where (repo, PR), then why and what was said. */
export const INBOX_ROW_META = "block min-w-0 truncate text-label text-faint";

/** Desktop actions at the row's end, always shown; a phone swipes instead.
 *  Above the stretched open target so they keep their own clicks. */
export const INBOX_ROW_ACTIONS =
  "relative z-1 -my-0.5 flex shrink-0 items-center gap-0.5 self-center phone:hidden";

export const INBOX_ROW_TIME =
  "flex shrink-0 items-center gap-1.5 text-meta tabular-nums text-faint";

/** Where the bell's CountBadge sits on the phone bar's wider glass segment. */
export const INBOX_BADGE_PHONE = "phone:top-0.5 phone:right-1.5";
