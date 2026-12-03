/**
 * The expanded box's resting corner, resolved from `--composer-radius` in
 * styles/base-theme.css. Motion writes `borderRadius` inline to morph between the phone's
 * resting pill and the expanded box, so the number has to exist in JS — but it
 * shouldn't be a SECOND copy of the token (the old inline `32` had drifted
 * from the stylesheet's own value, and the phone breakpoint restated a third).
 * Read through a throwaway element rather than `getPropertyValue`: an
 * unregistered custom property computes to its token stream, so we'd get the
 * literal `calc(18px * 1.35)` instead of a length. `--rf` is a `@supports`
 * switch, so it can't change within a page's life; only the phone breakpoint
 * can, so resolve it once per side of that.
 */
const composerRadiusPx = new Map<boolean, number>();

export function composerRadius(): number {
  if (typeof document === "undefined") return 24;
  // Phones take a tighter corner (base-theme.css), so cache per side of the
  // breakpoint: a desktop window can be dragged across it.
  const phone = window.matchMedia?.("(max-width: 720px)").matches ?? false;
  const cached = composerRadiusPx.get(phone);
  if (cached !== undefined) return cached;
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;width:100px;height:100px;border-radius:var(--composer-radius)";
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).borderTopLeftRadius);
  probe.remove();
  const radius = Number.isFinite(px) && px > 0 ? px : 24;
  composerRadiusPx.set(phone, radius);
  return radius;
}
