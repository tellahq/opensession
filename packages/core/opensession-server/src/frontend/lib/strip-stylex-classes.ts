/**
 * For tests that pin rendered HTML: drop the StyleX classes an emitter wrote
 * (lib/markdown-classes.ts and friends), keeping the hook names, so an
 * assertion reads the markup's structure rather than its styling. Under
 * `bun test` a StyleX class reads `file__namespace.key`; nothing else in this
 * markup has a `__` in a class name.
 */
export function stripStylexClasses(html: string): string {
  return html.replace(/ class="([^"]*)"/g, (_m, value: string) => {
    const kept = value
      .split(/\s+/)
      .filter((name) => name && !name.includes("__"));
    return kept.length ? ` class="${kept.join(" ")}"` : "";
  });
}
