import { duration, ease } from "../../ui/motion";

const MORPH_DURATION_MS = duration.base * 1000;
const MORPH_EASING = `cubic-bezier(${ease.join(",")})`;

function morphTiming(
  options: KeyframeAnimationOptions = {},
): KeyframeAnimationOptions {
  return {
    duration: MORPH_DURATION_MS,
    easing: MORPH_EASING,
    fill: "both",
    ...options,
  };
}

/** The opening tab's width grows over the spatial duration: it pushes the +
 *  a whole tab's width along the strip. */
const OPEN_DURATION_MS = duration.large * 1000;

/**
 * Open the new tab where it will stay: it grows from nothing at the strip's
 * end to its full width, and the + after it rides its right edge to its new
 * place. Nothing stands in for the +, so there is only ever one, and the tab's
 * real box is what grows, so the new layout's flares and the sheet's outline
 * follow its edges on every frame. Its contents wait until there is room for
 * them, then fade in at rest rather than sliding past a moving clip.
 *
 * This animates layout on purpose. It is one tab for a fraction of a second;
 * a clip over a box already at full size breaks the attached tab's outline,
 * and a + that jumps ahead while a copy of it opens is the effect this
 * replaces.
 */
export function animateEmptyTabOpen(tab: HTMLElement): void {
  if (tab.dataset.emptyTabMorph === "opening") return;
  tab.dataset.emptyTabMorph = "opening";

  const style = getComputedStyle(tab);
  const width = tab.getBoundingClientRect().width;
  const timing = morphTiming({ duration: OPEN_DURATION_MS });

  const animations: Animation[] = [
    tab.animate(
      [
        {
          width: "0px",
          minWidth: "0px",
          paddingLeft: "0px",
          paddingRight: "0px",
        },
        {
          width: `${width}px`,
          minWidth: "0px",
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
        },
      ],
      timing,
    ),
  ];

  // Title, ⋯ and close: hidden while the tab is too narrow to hold them, so
  // a label never shows cut mid-word, then in over the rest of the growth.
  for (const child of tab.children)
    animations.push(
      child.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: OPEN_DURATION_MS * 0.5,
        delay: OPEN_DURATION_MS * 0.45,
        easing: "ease-out",
        fill: "both",
      }),
    );

  void Promise.allSettled(
    animations.map((animation) => animation.finished),
  ).then(() => {
    // The last frame is the tab at rest, so letting go of it changes nothing
    // on screen. Holding it would: a filled transform, even the identity,
    // keeps the tab off the pixel grid, and its border then sits a fraction
    // of a pixel from everything drawn around it.
    for (const animation of animations) animation.cancel();
    delete tab.dataset.emptyTabMorph;
  });
}

/**
 * Close an empty tab the way it opened, in reverse: it shrinks away where it
 * stood and the + after it slides back along the strip. The session leaves
 * the list at once, so a pending create response cannot race the animation
 * and resurrect it. What shrinks is an inert copy of the tab's slot, put in
 * the strip beside the real one, which React then removes; the copy holds the
 * space and gives it back over the animation.
 */
export function animateEmptyTabClose(button: HTMLButtonElement): void {
  const tab = button.closest<HTMLElement>('[role="tab"]');
  const slot = tab?.closest<HTMLElement>("[data-tab-key]");
  if (!tab || !slot?.parentElement) return;

  const style = getComputedStyle(tab);
  const width = tab.getBoundingClientRect().width;
  const gap = getComputedStyle(slot.parentElement).columnGap;
  const ghost = slot.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  const ghostTab = ghost.querySelector<HTMLElement>('[role="tab"]');
  if (!ghostTab) return;
  // Nothing may find the copy: not the strip's own lookups by tab key or
  // selection, not assistive tech, not the keyboard.
  ghost.removeAttribute("data-tab-key");
  ghost.removeAttribute("data-next-active");
  ghostTab.removeAttribute("role");
  ghostTab.removeAttribute("aria-selected");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, { pointerEvents: "none", transition: "none" });
  slot.after(ghost);

  // Contents go first, so the narrowing tab never cuts a label mid-word.
  const fade = MORPH_DURATION_MS * 0.25;
  const timing = morphTiming({ delay: fade * 0.6 });
  const animations: Animation[] = [
    ghostTab.animate(
      [
        {
          width: `${width}px`,
          minWidth: "0px",
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
        },
        {
          width: "0px",
          minWidth: "0px",
          paddingLeft: "0px",
          paddingRight: "0px",
        },
      ],
      timing,
    ),
    // The strip's gap after the slot closes with it, so the + lands flush.
    ghost.animate(
      [{ marginRight: "0px" }, { marginRight: gap ? `-${gap}` : "0px" }],
      timing,
    ),
  ];
  for (const child of ghostTab.children)
    animations.push(
      child.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: fade,
        easing: "linear",
        fill: "both",
      }),
    );
  void Promise.allSettled(
    animations.map((animation) => animation.finished),
  ).then(() => {
    ghost.remove();
  });
}
