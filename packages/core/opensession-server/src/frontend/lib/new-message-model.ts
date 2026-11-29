// Who the New message picker offers for what you typed.

export interface Pickable {
  id: string;
  name: string;
  realName?: string;
}

/** People matching `query` by name or real name, not already `picked`,
 *  names that start with it first. */
export function pickCandidates<T extends Pickable>(
  people: readonly T[],
  query: string,
  picked: ReadonlySet<string>,
  limit = 50,
): T[] {
  const q = query.trim().replace(/^@/, "").toLowerCase();
  const score = (person: T): number => {
    const names = [person.name, person.realName ?? ""].map((n) =>
      n.toLowerCase(),
    );
    if (!q) return 1;
    if (names.some((n) => n.startsWith(q) || n.includes(` ${q}`))) return 0;
    if (names.some((n) => n.includes(q))) return 1;
    return -1;
  };
  return people
    .filter((person) => !picked.has(person.id))
    .map((person) => ({ person, rank: score(person) }))
    .filter((entry) => entry.rank >= 0)
    .sort(
      (a, b) => a.rank - b.rank || a.person.name.localeCompare(b.person.name),
    )
    .slice(0, limit)
    .map((entry) => entry.person);
}
