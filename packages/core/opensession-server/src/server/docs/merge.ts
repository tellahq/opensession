/**
 * Line-based three-way merge (diff3), for a page changed in two places at
 * once: a live room's unsaved edits and a write from outside it, or an
 * agent's write and the edits made since the agent read the page.
 */

export interface MergeResult {
  text: string;
  /** Lines both sides changed differently. `text` then keeps both. */
  conflicts: number;
}

/** Above this many line pairs the LCS table is too big: report a conflict. */
const MAX_CELLS = 4_000_000;

export function merge3(
  base: string,
  ours: string,
  theirs: string,
): MergeResult {
  if (ours === theirs || theirs === base) return { text: ours, conflicts: 0 };
  if (ours === base) return { text: theirs, conflicts: 0 };
  const b = lines(base);
  const o = lines(ours);
  const t = lines(theirs);
  const toOurs = matches(b, o);
  const toTheirs = matches(b, t);
  if (!toOurs || !toTheirs)
    return {
      text: `${ours}${ours.endsWith("\n") ? "" : "\n"}${theirs}`,
      conflicts: 1,
    };
  const out: string[] = [];
  let conflicts = 0;
  let i = 0;
  let oi = 0;
  let ti = 0;
  while (i < b.length || oi < o.length || ti < t.length) {
    if (i < b.length && toOurs[i] === oi && toTheirs[i] === ti) {
      out.push(b[i]);
      i++;
      oi++;
      ti++;
      continue;
    }
    // The next base line both sides kept ends this changed stretch.
    let k = i;
    while (k < b.length && (toOurs[k] < 0 || toTheirs[k] < 0)) k++;
    const oEnd = k < b.length ? toOurs[k] : o.length;
    const tEnd = k < b.length ? toTheirs[k] : t.length;
    const baseChunk = b.slice(i, k);
    const ourChunk = o.slice(oi, oEnd);
    const theirChunk = t.slice(ti, tEnd);
    if (same(ourChunk, baseChunk)) out.push(...theirChunk);
    else if (same(theirChunk, baseChunk) || same(ourChunk, theirChunk))
      out.push(...ourChunk);
    else {
      // Both changed the same lines: keep both, ours first, so no one's
      // text is lost.
      conflicts++;
      out.push(...ourChunk, ...theirChunk);
    }
    i = k;
    oi = oEnd;
    ti = tEnd;
  }
  return { text: out.join(""), conflicts };
}

/** Lines with their endings, so the result keeps the input's bytes. */
function lines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function same(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((line, i) => line === b[i]);
}

/**
 * For each line of `a`, the index of the line of `b` it matches in a longest
 * common subsequence, or -1. Null when the inputs are too large.
 */
function matches(a: string[], b: string[]): Int32Array | null {
  // Trim the common head and tail: most edits touch a few lines.
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++;
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  const result = new Int32Array(a.length).fill(-1);
  for (let i = 0; i < head; i++) result[i] = i;
  for (let i = 0; i < tail; i++) result[a.length - 1 - i] = b.length - 1 - i;
  if (!n || !m) return result;
  if ((n + 1) * (m + 1) > MAX_CELLS) return null;
  const table = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[at(i, j)] =
        a[head + i] === b[head + j]
          ? table[at(i + 1, j + 1)] + 1
          : Math.max(table[at(i + 1, j)], table[at(i, j + 1)]);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[head + i] === b[head + j]) {
      result[head + i] = head + j;
      i++;
      j++;
    } else if (table[at(i + 1, j)] >= table[at(i, j + 1)]) i++;
    else j++;
  }
  return result;
}
