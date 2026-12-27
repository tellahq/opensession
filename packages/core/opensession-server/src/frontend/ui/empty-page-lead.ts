/**
 * A callback ref for a page's empty state: it writes how far the state
 * starts below the top of the window into `--empty-lead` on the element,
 * and `geometry.emptyPageTop` subtracts it, so the picture lands at one
 * height on every page however much the page draws above the state (a
 * phone's large title, a task field, notification filters).
 *
 * The offset is the layout position, summed up the `offsetParent` chain, so
 * it ignores transforms and scrolling: a state mounted inside a phone sheet
 * still sliding in reads where the sheet will rest, not where it is
 * mid-slide. It is measured on attach, before paint, and again when the
 * column around it or the window changes size. Module-scoped so React sees
 * one identity and never detaches it between renders.
 */
export function measureEmptyPageLead(el: HTMLElement | null) {
  if (!el) return;
  const place = () => {
    let top = 0;
    for (let at: Element | null = el; at instanceof HTMLElement;) {
      top += at.offsetTop + at.clientTop;
      at = at.offsetParent;
    }
    el.style.setProperty("--empty-lead", `${Math.max(0, Math.round(top))}px`);
  };
  place();
  const observer = new ResizeObserver(place);
  if (el.parentElement) observer.observe(el.parentElement);
  observer.observe(document.documentElement);
  return () => observer.disconnect();
}
