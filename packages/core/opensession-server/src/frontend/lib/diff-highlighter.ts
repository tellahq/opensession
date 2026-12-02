import { useEffect, useState } from "react";
import { diffAppearanceOptions } from "./commentable-diff-appearance";

/**
 * The diff renderer's highlighter, loaded ahead of the diff.
 *
 * @pierre/diffs draws nothing for a file until its shared highlighter and the
 * code theme are attached, and it only starts fetching them when the first
 * FileDiff mounts. On a slow connection that left every open file as a bare
 * header for a second or more, then each body arrived at full height and
 * pushed the files under it down the page. With the highlighter ready first,
 * a FileDiff lays out its lines in the commit that mounts it: the language
 * grammar may still be loading, but the plain lines it draws meanwhile are the
 * same lines at the same height, so highlighting changes colour, not layout.
 */

type DiffTheme = "dark" | "light";

const ready = new Set<DiffTheme>();
const loading = new Map<DiffTheme, Promise<void>>();

function currentTheme(): DiffTheme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** Start loading the highlighter and `theme`'s code theme. Idempotent; call
 *  it as soon as a diff is on its way (a review page fetching its patch). */
export function preloadDiffHighlighter(
  theme: DiffTheme = currentTheme(),
): Promise<void> {
  let promise = loading.get(theme);
  if (!promise) {
    const name = diffAppearanceOptions(theme, false).theme;
    promise = import("@pierre/diffs")
      .then(({ preloadHighlighter }) =>
        preloadHighlighter({ themes: [name], langs: [] }),
      )
      .then(() => {
        ready.add(theme);
      })
      // A failed load must not hold the diff back forever: FileDiff loads the
      // highlighter itself as a fallback.
      .catch(() => {
        ready.add(theme);
      });
    loading.set(theme, promise);
  }
  return promise;
}

/** True once a FileDiff in `theme` can draw its lines in its first commit. */
export function useDiffHighlighterReady(theme: DiffTheme): boolean {
  const [readyTheme, setReadyTheme] = useState<DiffTheme | null>(() =>
    ready.has(theme) ? theme : null,
  );
  useEffect(() => {
    if (ready.has(theme)) return;
    let live = true;
    void preloadDiffHighlighter(theme).then(() => {
      if (live) setReadyTheme(theme);
    });
    return () => {
      live = false;
    };
  }, [theme]);
  return readyTheme === theme || ready.has(theme);
}
