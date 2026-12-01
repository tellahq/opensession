/**
 * The pull request list's geometry.
 *
 * Deliberately the archived list's idiom (lib/archived-classes.ts): one
 * page-wide list rather than a bordered card, inset hairlines carrying the
 * structure, and a rounded hover wash that the separators clear out of the way
 * for. This page lists the same kind of thing those pages do — a session's
 * work, one row at a time — so it should not invent a second row look.
 */

/** The shared page column. The pull-request top bar uses the same width so its
 *  title and trailing controls align with the list below. */
export const PR_PAGE_COLUMN = "mx-auto w-full max-w-page-wide px-6";

/** The list pages' scroller (Feed, Pull requests, Issues). The top bar centres
 *  its title and controls in `PR_PAGE_COLUMN` across the full pane, while this
 *  scroller loses a scrollbar's width wherever the platform draws one that
 *  takes space, which pulled the list's centred column half a scrollbar left
 *  of the bar above it. Reserving the same gutter on both edges keeps the two
 *  columns on one axis; overlay scrollbars reserve nothing either way. */
export const LIST_PAGE_SCROLL =
  "min-h-0 w-full flex-1 overflow-y-auto bg-surface [scrollbar-gutter:stable_both-edges]";

/** The list pages' own padding (Pull requests, Issues): one value, so the
 *  two pages open at the same height. Narrow windows tighten the sides and
 *  the top. */
export const PR_PAGE_PADDING = "pt-8 pb-12 max-[560px]:px-4 max-[560px]:pt-5";

/** Labels and row contents share the page's content edge; the list itself runs
 *  12px past it so a hovered row's wash has room to breathe. */
export const PR_LIST = "-mx-3";

/** The state a block of rows is in: Open, Merged, Closed. Sized as the heading
 *  it is. A state owns hundreds of rows across several date groups, and at the
 *  13px interface step it read as one more label in a stack of labels rather
 *  than as the thing they all hang under.
 *
 *  Weight is the page title's, not a step above it. This label and `PageTitle`
 *  sit at the same 19px, so a heavier state heading reads as the page's real
 *  title and pushes "Pull requests" into looking like a caption over it. */
export const PR_SECTION_LABEL =
  "m-0 mb-3.5 flex items-baseline gap-2 px-3 text-section-title font-title tracking-tight text-fg";

/** A date group: the same quiet label the archived list gives its own. The
 *  `px-3` pays back the list's outdent, so every label on the page and the row
 *  content under it share one x. */
const GROUP_LABEL =
  "m-0 flex items-baseline gap-2 px-3 font-semibold text-faint";

/** A date belongs to the rows under it rather than to the state above it, so it
 *  stays on the content edge with them and sits tight to them: the air goes
 *  above it, under the state heading. Size is what separates the two, not an
 *  indent. */
export const PR_GROUP_LABEL = `${GROUP_LABEL} pb-1.5 text-meta`;

/** The feed's day: the same quiet label the archived list and the inbox
 *  give their groups, so the rows carry the page rather than the headings. It
 *  sticks to the top of the page while its rows scroll under it, so a long day
 *  still says which day it is. The phone page scrolls under a floating header
 *  instead, so it stays put there. Its fill is the page's, so rows pass under
 *  it rather than through it. */
export const FEED_DAY_LABEL =
  "sticky top-0 z-sticky m-0 flex items-baseline gap-2 bg-surface px-3 pb-1.5 pt-3 " +
  "text-body font-semibold text-faint phone:static";

/**
 * A row in the feed, in the inbox's idiom (lib/inbox-classes.ts): who shipped
 * it as a 32px picture, the title over one quiet line saying where it landed,
 * and when at the row's end with its size under it.
 *
 * The separator is the row's own `::after`, inset to the text so the pictures
 * stand in an unbroken column, and it clears out around the highlight: the
 * hovered row hides its own and `:has(+ button:hover)` hides the one above, so
 * a lit row is a clean slab.
 */
export const FEED_ROW =
  "group focus-ring relative flex w-full cursor-pointer items-center gap-3 " +
  "rounded-control border-0 bg-transparent px-3 py-2.5 text-left " +
  "transition-colors duration-micro ease-standard hover:bg-hover " +
  "after:pointer-events-none after:absolute after:right-3 after:bottom-0 after:left-inbox-rule " +
  "after:h-px after:bg-line after:transition-opacity after:duration-micro " +
  "last:after:opacity-0 hover:after:opacity-0 focus-visible:after:opacity-0 " +
  "[&:has(+button:hover)]:after:opacity-0 [&:has(+button:focus-visible)]:after:opacity-0 " +
  "phone:items-start phone:py-3";

/** Who shipped it: a face, or an automation's glyph in the same box. */
export const FEED_ROW_LEAD =
  "flex size-8 shrink-0 items-center justify-center text-faint";

export const FEED_ROW_BODY = "flex min-w-0 flex-1 flex-col gap-0.5";

/** The change's name. A phone gives it two lines rather than truncating. */
export const FEED_ROW_TITLE =
  "block min-w-0 truncate text-item-title leading-5 font-medium text-fg " +
  "phone:line-clamp-2 phone:whitespace-normal";

/** Where it landed, who shipped it and its reference, in one quiet line. */
export const FEED_ROW_META =
  "flex min-w-0 items-center gap-1.5 text-label text-dim";

/** When, over how much it moved. */
export const FEED_ROW_ASIDE =
  "flex shrink-0 flex-col items-end justify-center gap-1.5 self-stretch " +
  "text-meta leading-none tabular-nums text-faint phone:justify-start phone:pt-1";

/**
 * A pull request row.
 *
 * `relative` is for the separator: the row's own `::after`, placed on the
 * grid from the title's column to the last one, so it starts at the title
 * and ends at the content edge without restating the column widths. It is
 * gone on the last row.
 * It also clears out around the highlight — the hovered row hides its own and
 * `:has(+ button:hover)` hides the one above it — so a lit row reads as a clean
 * slab instead of a strip with a line cutting its corner.
 */
export const PR_ROW =
  "group focus-ring relative grid w-full grid-cols-[22px_24px_minmax(0,1fr)_130px_44px] " +
  "cursor-pointer items-center gap-2.5 rounded-control border-0 bg-transparent px-3 py-3 " +
  "text-left transition-colors duration-micro ease-standard hover:bg-hover " +
  "after:pointer-events-none after:absolute after:col-[3/-1] after:inset-x-0 after:bottom-0 " +
  "after:h-px after:bg-line after:transition-opacity after:duration-micro " +
  "last:after:opacity-0 hover:after:opacity-0 " +
  "[&:has(+button:hover)]:after:opacity-0 " +
  "phone:grid-cols-[22px_24px_minmax(0,1fr)_44px]";
