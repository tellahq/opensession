/** The index of the `)` that closes the `(` at `open`. */
function closingParen(selector: string, open: number): number {
  let depth = 0;
  for (let i = open; i < selector.length; i++) {
    if (selector[i] === "(") depth++;
    else if (selector[i] === ")" && --depth === 0) return i;
  }
  return selector.length;
}

/** Whether `selector[from, to)` has a combinator at `depth` 0, starting
 *  `depth` parentheses deep. */
function hasTopLevelCombinator(
  selector: string,
  from: number,
  to: number,
  depth: number,
): boolean {
  for (let i = from; i < to; i++) {
    const char = selector[i];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (depth === 0 && /[\s>+~]/.test(char)) return true;
  }
  return false;
}

/**
 * Whether `selector` puts a `:has()` on some element other than its subject
 * from inside a functional pseudo-class: `:is(.app:has(.tabs) *)`, or
 * `:where(.marker:has(…) *)` from `stylex.when.ancestor`. Chrome builds a
 * whole-subtree invalidation set for those, so any DOM change restyles every
 * element under the `:has()`'s possible anchors, the whole page included.
 */
export function nonSubjectHas(selector: string): boolean {
  for (const match of selector.matchAll(/:has\(/g)) {
    const hasStart = match.index;
    const hasEnd = closingParen(selector, hasStart + 4);
    // Every pseudo-class group that encloses this :has().
    for (const group of selector.matchAll(/:(?:is|where|not|matches)\(/g)) {
      const open = group.index + group[0].length - 1;
      const close = closingParen(selector, open);
      if (open > hasStart || close < hasEnd) continue;
      // Where the alternative of the group's selector list holding the
      // :has() ends, and how deep the :has() sits inside the group.
      let depth = 0;
      let end = close;
      for (let i = open + 1; i < close; i++) {
        const char = selector[i];
        if (char === "(") depth++;
        else if (char === ")") depth--;
        else if (char === "," && depth === 0 && i > hasEnd) {
          end = i;
          break;
        }
      }
      let hasDepth = 0;
      for (let i = open + 1; i <= hasEnd; i++)
        if (selector[i] === "(") hasDepth++;
        else if (selector[i] === ")") hasDepth--;
      // Anything after the :has() across a combinator is another element.
      if (hasTopLevelCombinator(selector, hasEnd + 1, end, hasDepth))
        return true;
    }
  }
  return false;
}
