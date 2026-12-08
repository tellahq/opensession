import { useLayoutEffect, type RefObject } from "react";

/**
 * Measures how far a page's empty state starts below the top of the window,
 * its scrolled-away part included, into `--empty-lead` on the element.
 * `geometry.emptyPageTop` subtracts it, so the picture lands at one height
 * on every page however much the page draws above the state: a phone's
 * large title, a task field, notification filters.
 *
 * Measured before paint, and again when the column around it or the window
 * changes size, so nothing moves once the page has drawn.
 */
export function useEmptyPageLead(
  ref: RefObject<HTMLElement | null>,
  on: boolean,
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const place = () => {
      let top = el.getBoundingClientRect().top;
      for (let up = el.parentElement; up; up = up.parentElement)
        top += up.scrollTop;
      el.style.setProperty("--empty-lead", `${Math.max(0, Math.round(top))}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    if (el.parentElement) observer.observe(el.parentElement);
    observer.observe(document.documentElement);
    return () => observer.disconnect();
  }, [ref, on]);
}
