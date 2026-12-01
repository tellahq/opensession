import { type RefObject, useLayoutEffect } from "react";

/**
 * Publishes a gap's box in the workspace panel (`[data-workspace-shell]`) as
 * `<name>-x/-y/-w/-h` on the panel, so its mask can cut the gap out of
 * itself where the window chrome is see-through (WORKSPACE_SHELL,
 * lib/pane-gap-classes.ts). The gap moves whenever a page beside it
 * resizes (a drag, the window, the side panel gliding open), so it watches
 * the panel, the gap and its neighbours. A gap with no box (hidden) clears
 * the values, and the mask's fallbacks then cut nothing.
 */
export function useShellHole(
  name: "--split-hole" | "--panel-hole",
  gapRef: RefObject<HTMLElement | null>,
  active = true,
): void {
  useLayoutEffect(() => {
    const gap = gapRef.current;
    const shell = gap?.closest<HTMLElement>("[data-workspace-shell]");
    if (!gap || !shell || !active) return;
    const keys = ["x", "y", "w", "h"].map((key) => `${name}-${key}`);
    const clear = () => keys.forEach((key) => shell.style.removeProperty(key));
    const measure = () => {
      const box = gap.getBoundingClientRect();
      if (!box.width || !box.height) return clear();
      const outer = shell.getBoundingClientRect();
      const values = [
        box.left - outer.left,
        box.top - outer.top,
        box.width,
        box.height,
      ];
      keys.forEach((key, i) => shell.style.setProperty(key, `${values[i]}px`));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [
      shell,
      gap,
      gap.previousElementSibling,
      gap.nextElementSibling,
    ]) {
      if (el) observer.observe(el);
    }
    return () => {
      observer.disconnect();
      clear();
    };
  }, [name, gapRef, active]);
}
