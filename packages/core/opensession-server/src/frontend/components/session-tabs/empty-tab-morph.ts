import { duration, ease } from "../../ui/motion";

/**
 * How a new tab opens and an untouched one closes. Both run at the same
 * moment as the heaviest render in the app, a session view mounting or
 * switching, so they animate only transform and opacity: the compositor
 * plays those while the main thread is busy, where an animated width or clip
 * stalls with it and then skips ahead. The tabs take their final layout at
 * once; what moves is the + and every tab after the one opening or closing,
 * each from where it was on screen to where it now is, on one curve, while
 * that tab fades in or out.
 */

const EASING = `cubic-bezier(${ease.join(",")})`;
/** The + travels a whole tab's width, so it takes the spatial duration. */
const SLIDE_MS = duration.large * 1000;
const FADE_MS = duration.base * 1000;
/** How small a tab starts as it opens, and ends as it closes. */
const TAB_SCALE = 0.96;

/** Let go of an animation's last frame once it ends. The last frame is the
 *  element at rest, so nothing changes on screen, but a filled transform,
 *  even the identity, keeps a tab off the pixel grid and its border a
 *  fraction of a pixel from everything drawn around it. */
function release(animations: Animation[], done?: () => void): void {
  void Promise.allSettled(
    animations.map((animation) => animation.finished),
  ).then(() => {
    for (const animation of animations) animation.cancel();
    done?.();
  });
}

// ── The tabs after it, and the + ──────────────────────────────────────────

/**
 * The layout transition the strip's tabs take unless one is being dragged:
 * none. Motion's layout animation is for the drag, where the tabs make room
 * for the one under the pointer. Anywhere else it misreads the strip: a tab
 * that opens or closes is already slid by `settleTabSlide`, and switching
 * tabs scrolls the strip and resizes the open tab, which Motion animated as
 * every tab sliding and the two tabs squashing on a spring.
 */
export const TAB_LAYOUT_INSTANT = { layout: { duration: 0 } } as const;

const MOVERS = "[data-tab-key], [data-tab-new], [data-tab-history]";

/** What moves, keyed so it is found again after React's commit. */
function moverKey(element: HTMLElement): string {
  return (
    element.dataset.tabKey ??
    (element.dataset.tabNew === undefined ? "history" : "+")
  );
}

let pendingSlide: {
  strip: HTMLElement;
  lefts: Map<string, number>;
  at: number;
} | null = null;

/**
 * Remember where the strip's tabs and its + are on screen before a tab opens
 * or closes among them. The next commit that moves them slides them from
 * here (`settleTabSlide`), so they travel with the tab instead of jumping.
 */
function holdTabSlide(strip: HTMLElement | null | undefined): void {
  if (!strip?.isConnected) return;
  const lefts = new Map<string, number>();
  for (const element of strip.querySelectorAll<HTMLElement>(MOVERS))
    lefts.set(moverKey(element), element.getBoundingClientRect().left);
  pendingSlide = { strip, lefts, at: performance.now() };
}

/**
 * Run from the strip's layout effect, after React has moved the tabs and
 * before the browser paints them there: put each back where it was with a
 * transform, then let them all slide home together. Once per open or close,
 * and only soon after one, so nothing else that moves them (a resize, a
 * scroll, a drag) animates here.
 */
export function settleTabSlide(): void {
  const pending = pendingSlide;
  if (!pending) return;
  if (!pending.strip.isConnected || performance.now() - pending.at > 1000) {
    pendingSlide = null;
    return;
  }
  const moves: [HTMLElement, number][] = [];
  // The history control appears with the first close, where the + is
  // sliding past.
  const arrivals: HTMLElement[] = [];
  // How far the last tab moved, if it was there before. The + and history
  // after it keep to its end: a lone tab is wider, so the tab left alone by
  // a close travels further than the +, which would otherwise run over it.
  let lastTab = 0;
  // Tabs first, then the controls after them: document order.
  for (const element of pending.strip.querySelectorAll<HTMLElement>(MOVERS)) {
    const isTab = element.dataset.tabKey !== undefined;
    const left = pending.lefts.get(moverKey(element));
    if (left === undefined) {
      if (isTab) lastTab = 0;
      else if (element.dataset.tabHistory !== undefined) arrivals.push(element);
      continue;
    }
    let delta = left - element.getBoundingClientRect().left;
    if (isTab) lastTab = delta;
    else if (Math.abs(delta) >= 1 && Math.abs(lastTab) >= 1) delta = lastTab;
    if (Math.abs(delta) >= 1) moves.push([element, delta]);
  }
  // Nothing has moved yet: the tab has not reached the strip.
  if (!moves.length) return;
  pendingSlide = null;
  const unclip = unclipTabScroll(pending.strip);
  release(
    [
      ...moves.map(([element, delta]) =>
        element.animate(
          [
            { transform: `translateX(${delta}px)` },
            { transform: "translateX(0px)" },
          ],
          { duration: SLIDE_MS, easing: EASING, fill: "both" },
        ),
      ),
      // In once the + has cleared its spot.
      ...arrivals.map((element) =>
        element.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: FADE_MS,
          delay: SLIDE_MS * 0.3,
          easing: EASING,
          fill: "both",
        }),
      ),
    ],
    unclip,
  );
}

const unclipped = new WeakMap<HTMLElement, number>();

/**
 * The tabs' scroll hugs the tabs, so after a close it already ends where the
 * last tab will, and it would cut off the tabs sliding back from past that
 * edge. While they slide it shows what overflows it, unless it is scrolled
 * or full, where its edge is the strip's and should clip. Its edge fade goes
 * too: the strip turns that on when its tabs overflow, and a sliding tab
 * does. Returns the undo, which waits for every slide that needed it.
 */
function unclipTabScroll(strip: HTMLElement): (() => void) | undefined {
  const scroll =
    strip.querySelector<HTMLElement>("[data-tab-key]")?.parentElement
      ?.parentElement;
  if (!scroll || !strip.contains(scroll)) return undefined;
  const count = unclipped.get(scroll) ?? 0;
  if (
    !count &&
    (scroll.scrollLeft !== 0 || scroll.scrollWidth > scroll.clientWidth)
  )
    return undefined;
  unclipped.set(scroll, count + 1);
  scroll.style.overflow = "visible";
  scroll.style.setProperty("mask-image", "none");
  return () => {
    const left = (unclipped.get(scroll) ?? 1) - 1;
    if (left > 0) {
      unclipped.set(scroll, left);
      return;
    }
    unclipped.delete(scroll);
    scroll.style.removeProperty("overflow");
    scroll.style.removeProperty("mask-image");
    // The strip's own overflow check (SessionTabs) ran mid-slide, and
    // nothing resizes when the slide ends to run it again.
    scroll.toggleAttribute(
      "data-overflow",
      scroll.scrollWidth - scroll.clientWidth > 1,
    );
  };
}

// ── Opening ───────────────────────────────────────────────────────────────

/** Call from the + click, before the new tab is added. */
export function prepareEmptyTabOpen(control: HTMLElement): void {
  holdTabSlide(control.closest<HTMLElement>("[data-tab-strip]"));
}

const opened = new WeakSet<HTMLElement>();

/**
 * The new tab, mounted at its full size where the + was: it fades in and
 * settles from a touch smaller while the + slides out of its way. It waits a
 * moment first, so the + has cleared most of it before it shows.
 *
 * Once per tab: the strip calls this from a ref, which runs again on every
 * render while the tab still counts as opening, and a second fade after the
 * first one ended would blink it.
 */
export function animateEmptyTabOpen(tab: HTMLElement): void {
  if (opened.has(tab)) return;
  opened.add(tab);
  // The tab's slot carries the new layout's flares, which fade with it.
  const slot = tab.closest<HTMLElement>("[data-tab-key]") ?? tab;
  const timing: KeyframeAnimationOptions = {
    duration: FADE_MS,
    delay: SLIDE_MS * 0.2,
    easing: EASING,
    fill: "both",
  };
  release([
    slot.animate([{ opacity: 0 }, { opacity: 1 }], timing),
    tab.animate(
      [{ transform: `scale(${TAB_SCALE})` }, { transform: "scale(1)" }],
      timing,
    ),
  ]);
}

// ── Closing ───────────────────────────────────────────────────────────────

/**
 * Close an untouched tab the way it opened, in reverse. The session leaves
 * the list at once, so a pending create response cannot race the animation
 * and resurrect it, and the tab beside it takes over straight away. What
 * fades is an inert copy of the tab laid over the spot it left, out of
 * flow, while the tabs after it and the + slide back into that spot.
 */
export function animateEmptyTabClose(button: HTMLButtonElement): void {
  const tab = button.closest<HTMLElement>('[role="tab"]');
  const slot = tab?.closest<HTMLElement>("[data-tab-key]");
  const strip = slot?.closest<HTMLElement>("[data-tab-strip]");
  // Slot, then Reorder.Group, then the tabs' scroll.
  const scroll = slot?.parentElement?.parentElement;
  if (!tab || !slot || !strip || !scroll) return;

  holdTabSlide(strip);

  const ghost = slot.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  const ghostTab = ghost.querySelector<HTMLElement>('[role="tab"]');
  if (!ghostTab) return;
  // Nothing may find the copy: not the strip's own lookups by tab key or
  // selection, not assistive tech, not the keyboard. Without its selection
  // it also drops the new layout's flares, which belong to the tab that
  // takes over.
  ghost.removeAttribute("data-tab-key");
  ghost.removeAttribute("data-next-active");
  ghostTab.removeAttribute("role");
  ghostTab.removeAttribute("aria-selected");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  // Over the strip rather than in the tabs' scroll, which hugs the tabs left
  // in it: it no longer reaches the spot and would clip the copy away. The
  // strip is positioned. The copy takes the scroll's layer, which lifts the
  // new layout's tabs over the sheet's outline, and goes just before it, so
  // the tab that takes over or slides into the spot covers it as it fades.
  const at = slot.getBoundingClientRect();
  const origin = strip.getBoundingClientRect();
  Object.assign(ghost.style, {
    position: "absolute",
    left: `${at.left - origin.left - strip.clientLeft}px`,
    top: `${at.top - origin.top - strip.clientTop}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    zIndex: getComputedStyle(scroll).zIndex,
    margin: "0",
    pointerEvents: "none",
    transition: "none",
  });
  ghostTab.style.transition = "none";
  scroll.before(ghost);

  const timing: KeyframeAnimationOptions = {
    duration: FADE_MS * 0.75,
    easing: EASING,
    fill: "both",
  };
  release(
    [
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], timing),
      ghostTab.animate(
        [{ transform: "scale(1)" }, { transform: `scale(${TAB_SCALE})` }],
        timing,
      ),
    ],
    () => ghost.remove(),
  );
}
