// Where you were reading in each conversation, so switching back opens
// there instead of at the latest message, as Slack does. Kept for the tab's
// life only; a conversation left at its bottom forgets its place.

/** The message at the top of the view, and how far below the top it sat. */
export interface ScrollMark {
  ts: string;
  offset: number;
}

const MAX_KEPT = 50;
const marks = new Map<string, ScrollMark>();

export function rememberScroll(key: string, mark: ScrollMark | null): void {
  marks.delete(key);
  if (!mark) return;
  if (marks.size >= MAX_KEPT) marks.delete(marks.keys().next().value!);
  marks.set(key, mark);
}

export function recallScroll(key: string): ScrollMark | undefined {
  return marks.get(key);
}

/** The first row still showing below `viewTop`: rows as their message ts
 *  and their top and bottom edges, in the order they lay out. */
export function topMark(
  rows: readonly { ts: string; top: number; bottom: number }[],
  viewTop: number,
): ScrollMark | null {
  const row = rows.find((r) => r.bottom > viewTop);
  return row ? { ts: row.ts, offset: row.top - viewTop } : null;
}

/** Where the list scrolls when its frame gets shorter from below (the phone
 *  keyboard opening, the composer growing a line): the bottom edge holds, so
 *  what you were reading there stays in view, as in Slack. A taller frame
 *  leaves the place alone. */
export function heldBottom(
  scrollTop: number,
  heightBefore: number,
  heightAfter: number,
): number {
  return heightAfter < heightBefore
    ? scrollTop + heightBefore - heightAfter
    : scrollTop;
}
