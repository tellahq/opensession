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

/** Title, then settings and Open inbox as icon buttons; the bulk actions
 *  sit in the footer. The title starts on the rows' content edge (the
 *  list's 6px plus a row's 10px). */
export const INBOX_POPUP_HEADER =
  "flex shrink-0 items-center gap-0.5 pt-2.5 pr-2 pl-4";

export const INBOX_POPUP_TITLE = "mr-auto text-dialog-title font-title text-fg";

/** The filter as floating pills under the title, no rule: the first pill's
 *  plate starts on the title's edge. */
export const INBOX_POPUP_FILTERS =
  "flex shrink-0 items-center gap-1 px-4 pt-1.5 pb-1";

/** Unread's count inside its pill: the label's size, a fainter ink. */
export const INBOX_PILL_COUNT = "tabular-nums text-faint";

/** The rows as a menu holds them: 6px in from the glass, each row its own
 *  rounded wash, and no rules between them (the page list keeps its rules).
 *  An empty list fills the body, so its picture sits in the middle. */
export const INBOX_POPUP_LIST =
  "flex min-h-0 flex-1 flex-col overflow-y-auto p-1.5 " +
  "[&_.inbox-row]:rounded-popup-row [&_.inbox-row]:px-2.5 [&_.inbox-row]:py-2 [&_.inbox-row]:after:hidden";

/** Mark all as read and Mark all as done, one click each, under a rule
 *  inset the way a menu separates a group. */
export const INBOX_POPUP_FOOTER =
  "mx-2 flex shrink-0 items-center gap-1 border-t border-line py-1.5";

/** The page's list reaches past the content edge so the hover wash can
 *  breathe, as Archived's does; rows put their text back on the edge. */
export const INBOX_PAGE_LIST = "-mx-3";

/** The page's bulk actions side by side; on a phone they share the row. */
export const INBOX_PAGE_ACTIONS =
  "flex items-center gap-2 phone:w-full phone:[&>*]:flex-1";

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
 * unread dot rides at the other end, under the time.
 */
export const INBOX_ROW =
  "group relative flex items-center gap-3 rounded-control py-2.5 pr-3 pl-3 " +
  "transition-[color,background-color,transform] duration-micro ease-standard " +
  "hover:bg-hover focus-within:bg-hover " +
  "after:pointer-events-none after:absolute after:right-3 after:bottom-0 after:left-inbox-rule " +
  "after:h-px after:bg-line after:transition-opacity after:duration-micro " +
  "hover:after:opacity-0 focus-within:after:opacity-0 " +
  "phone:z-1 phone:touch-pan-y phone:bg-surface phone:py-3.5 phone:pr-3.5 phone:pl-3.5 " +
  "phone:transform-[translateX(var(--swipe-x,0))] phone:after:left-inbox-rule-phone";

/** The last row, and the row above a lit one, drop their separator. */
export const INBOX_ROW_ITEM =
  "last:[&_.inbox-row]:after:opacity-0 [&:has(+li:hover)_.inbox-row]:after:opacity-0 " +
  "[&:has(+li:focus-within)_.inbox-row]:after:opacity-0";

/** Who it is from: their picture, with what kind of news it is on a small
 *  badge at its corner (lib/inbox-lead.ts picks the person). */
export const INBOX_LEAD =
  "relative flex size-8 shrink-0 items-center justify-center";

/** A row with nobody to picture: the kind's glyph on a tile the avatar's
 *  size and shape, so the column never has a hole in it. */
export const INBOX_KIND_TILE =
  "flex size-8 items-center justify-center rounded-avatar bg-active text-dim";

/** The gap around the badge is cut out of the picture, not painted: a ring
 *  in one colour shows as a halo on the hover wash and on glass. The hole is
 *  centred on the badge (4px past the corner, so its centre sits 4px inside
 *  it) and 1.5px wider than it. */
export const INBOX_AVATAR_CUT =
  "[-webkit-mask-image:radial-gradient(circle_at_calc(100%_-_4px)_calc(100%_-_4px),transparent_9.5px,#000_10px)] " +
  "[mask-image:radial-gradient(circle_at_calc(100%_-_4px)_calc(100%_-_4px),transparent_9.5px,#000_10px)]";

/** The kind on a neutral plate: it is a label, not a state, so it carries
 *  no colour of its own. */
export const INBOX_KIND_BADGE =
  "absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-active text-fg";

/** Stretched over the row, so a click anywhere opens the notification. */
export const INBOX_ROW_OPEN =
  "focus-ring flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-sm border-none bg-transparent p-0 " +
  "text-left after:absolute after:inset-0 after:content-['']";

/** The thing's name. Unread rows set it a weight up, like an unread mail. */
export const INBOX_ROW_TITLE =
  "block min-w-0 truncate text-item-title leading-5 text-fg group-data-[unread]:font-semibold";

/** The second line: why and what was said, after where (repo, PR) in a
 *  fainter ink. */
export const INBOX_ROW_META = "block min-w-0 truncate text-label text-dim";

export const INBOX_ROW_CONTEXT = "text-faint";

/** When, over the unread dot, at the row's end. */
export const INBOX_ROW_ASIDE =
  "relative flex shrink-0 flex-col items-end gap-1.5 self-stretch justify-center";

export const INBOX_ROW_TIME = "text-meta leading-none tabular-nums text-faint";

/** In the popover, the time and dot step aside for Done while the row is
 *  lit; without a hover (a touch screen) Done stays and the bold title
 *  marks what is unread. */
export const INBOX_ROW_ASIDE_HOVER = "min-w-7";

export const INBOX_ROW_FADE =
  "transition-opacity duration-micro ease-standard " +
  "group-hover:opacity-0 group-focus-within:opacity-0 [@media(hover:none)]:opacity-0";

/** Desktop actions at the row's end, always shown; a phone swipes instead.
 *  Above the stretched open target so they keep their own clicks. */
export const INBOX_ROW_ACTIONS =
  "relative z-1 -my-0.5 flex shrink-0 items-center gap-0.5 self-center phone:hidden";

/** The popover's Done, over the time, shown while the row is lit. */
// ui-audit-keep: Done takes the time's place in a lit row, so the popover's
// titles keep their width; with no hover (touch) it always shows.
export const INBOX_ROW_ACTIONS_HOVER =
  "absolute inset-y-0 right-0 z-1 flex items-center opacity-0 " +
  "transition-opacity duration-micro ease-standard " +
  "group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

/** The bell with something unread: a dot on its shoulder, the gap around
 *  it cut out of the glyph (as INBOX_AVATAR_CUT) rather than ringed in a
 *  colour, which showed as a pale bubble on the hover wash and on glass. */
export const BELL_GLYPH = "relative inline-flex";

export const BELL_CUT =
  "[-webkit-mask-image:radial-gradient(circle_at_calc(100%_-_4px)_4px,transparent_5.5px,#000_6px)] " +
  "[mask-image:radial-gradient(circle_at_calc(100%_-_4px)_4px,transparent_5.5px,#000_6px)]";

export const BELL_DOT = "pointer-events-none absolute top-0 right-0";
