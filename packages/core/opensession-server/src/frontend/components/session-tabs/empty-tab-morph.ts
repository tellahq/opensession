import { duration, ease } from "../../ui/motion";

/**
 * How a new tab opens and an untouched one closes. Both run at the same
 * moment as the heaviest render in the app, a session view mounting or
 * switching, so they animate only transform and opacity: the compositor
 * plays those while the main thread is busy, where an animated width or clip
 * stalls with it and then skips ahead. The tabs take their final layout at
 * once; what moves is the + (and the tab fading in or out), each from where
 * it was on screen to where it now is.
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

// ── The + ─────────────────────────────────────────────────────────────────

let pendingSlide: { control: HTMLElement; left: number; at: number } | null =
  null;

/**
 * Remember where the strip's + is on screen before a tab opens or closes in
 * front of it. The next commit that moves it slides it from here
 * (`settleNewTabControl`), so it travels with the tab instead of jumping.
 */
function holdNewTabControl(control: HTMLElement | null | undefined): void {
  if (!control?.isConnected) return;
  pendingSlide = {
    control,
    left: control.getBoundingClientRect().left,
    at: performance.now(),
  };
}

/**
 * Run from the strip's layout effect, after React has moved the + and
 * before the browser paints it there: put it back where it was with a
 * transform, then let it slide home. Once per open or close, and only soon
 * after one, so nothing else that moves the + (a resize, a scroll) animates.
 */
export function settleNewTabControl(): void {
  const pending = pendingSlide;
  if (!pending) return;
  if (!pending.control.isConnected || performance.now() - pending.at > 1000) {
    pendingSlide = null;
    return;
  }
  const delta = pending.left - pending.control.getBoundingClientRect().left;
  if (Math.abs(delta) < 1) return;
  pendingSlide = null;
  release([
    pending.control.animate(
      [
        { transform: `translateX(${delta}px)` },
        { transform: "translateX(0px)" },
      ],
      { duration: SLIDE_MS, easing: EASING, fill: "both" },
    ),
  ]);
}

// ── Opening ───────────────────────────────────────────────────────────────

/** Call from the + click, before the new tab is added. */
export function prepareEmptyTabOpen(control: HTMLElement): void {
  holdNewTabControl(control);
}

/**
 * The new tab, mounted at its full size where the + was: it fades in and
 * settles from a touch smaller while the + slides out of its way. It waits a
 * moment first, so the + has cleared most of it before it shows.
 */
export function animateEmptyTabOpen(tab: HTMLElement): void {
  if (tab.dataset.emptyTabMorph === "opening") return;
  tab.dataset.emptyTabMorph = "opening";
  // The tab's slot carries the new layout's flares, which fade with it.
  const slot = tab.closest<HTMLElement>("[data-tab-key]") ?? tab;
  const timing: KeyframeAnimationOptions = {
    duration: FADE_MS,
    delay: SLIDE_MS * 0.2,
    easing: EASING,
    fill: "both",
  };
  release(
    [
      slot.animate([{ opacity: 0 }, { opacity: 1 }], timing),
      tab.animate(
        [{ transform: `scale(${TAB_SCALE})` }, { transform: "scale(1)" }],
        timing,
      ),
    ],
    () => delete tab.dataset.emptyTabMorph,
  );
}

// ── Closing ───────────────────────────────────────────────────────────────

/**
 * Close an untouched tab the way it opened, in reverse. The session leaves
 * the list at once, so a pending create response cannot race the animation
 * and resurrect it, and the tab beside it takes over straight away. What
 * fades is an inert copy of the tab laid over the spot it left, out of
 * flow, while the + slides back into that spot.
 */
export function animateEmptyTabClose(button: HTMLButtonElement): void {
  const tab = button.closest<HTMLElement>('[role="tab"]');
  const slot = tab?.closest<HTMLElement>("[data-tab-key]");
  const strip = slot?.closest<HTMLElement>("[data-tab-strip]");
  // Slot, then Reorder.Group, then the tabs' scroll.
  const scroll = slot?.parentElement?.parentElement;
  if (!tab || !slot || !strip || !scroll) return;

  holdNewTabControl(strip.querySelector<HTMLElement>("[data-tab-new]"));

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
  // new layout's tabs over the sheet's outline.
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
  strip.append(ghost);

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
