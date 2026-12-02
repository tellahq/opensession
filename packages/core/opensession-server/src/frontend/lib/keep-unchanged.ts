/**
 * Polled data that has not changed keeps its old objects, so React sees the
 * same values and skips the work. A fresh JSON answer is all new objects even
 * when nothing in it changed, and every poll then rebuilt whatever showed it.
 */

/**
 * Whether two copies of the same server data hold the same values. Both come
 * from one serializer, so their keys share an order; a copy edited locally
 * may not, which only costs a redraw.
 */
export function sameData<T>(a: T, b: T): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * `next`, with each item that matches its `previous` counterpart (by `key`)
 * replaced by that previous object. When every item matches in the same
 * order, `previous` itself comes back.
 */
export function keepUnchanged<T>(
  previous: T[],
  next: T[],
  key: (item: T) => string,
): T[] {
  const old = new Map(previous.map((item) => [key(item), item]));
  let changed = previous.length !== next.length;
  const merged = next.map((item, i) => {
    const before = old.get(key(item));
    if (before !== undefined && sameData(before, item)) {
      if (before !== previous[i]) changed = true;
      return before;
    }
    changed = true;
    return item;
  });
  return changed ? merged : previous;
}
