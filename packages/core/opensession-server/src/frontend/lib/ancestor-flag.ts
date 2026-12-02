/** The part of an element a flag needs. */
export type FlagTarget = Pick<Element, "setAttribute" | "removeAttribute">;

/** How many holders keep each flag on each element. Two docked strips in a
 *  split both flag the same pane; the flag stays until the last one lets go. */
const holders = new WeakMap<FlagTarget, Map<string, number>>();

/** Sets a bare `attribute` on `target` and returns the release. The attribute
 *  goes when every holder has released it. */
export function holdFlag(target: FlagTarget, attribute: string): () => void {
  const counts = holders.get(target) ?? new Map<string, number>();
  holders.set(target, counts);
  counts.set(attribute, (counts.get(attribute) ?? 0) + 1);
  target.setAttribute(attribute, "");
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (counts.get(attribute) ?? 1) - 1;
    if (left > 0) return void counts.set(attribute, left);
    counts.delete(attribute);
    target.removeAttribute(attribute);
  };
}
