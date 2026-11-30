// The light that follows the pointer under Glass (material.controlLight and
// plateLight in ui/tokens.stylex.ts, the selected row and quick replies in
// styles/base-material.css). Each lit control paints a soft spot at its own
// `--glass-x`/`--glass-y`; this keeps those two on the one control under
// the pointer and clears them when it leaves. Only with Glass on, and only
// for a mouse or trackpad: a touch has no pointer to follow.

/** What catches the light: buttons (which covers the primitives, quick
 *  replies and sidebar rows) and links drawn as buttons. */
const LIT = "button, [role='button']";

let started = false;

/** Starts following the pointer. Idempotent. */
export function startGlassLight(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  const html = document.documentElement;
  let lit: HTMLElement | null = null;
  let frame = 0;
  let last: PointerEvent | null = null;

  const clear = () => {
    lit?.style.removeProperty("--glass-x");
    lit?.style.removeProperty("--glass-y");
    lit = null;
  };

  const paint = () => {
    frame = 0;
    const e = last;
    if (!e) return;
    const target = e.target instanceof Element ? e.target : null;
    const next =
      html.dataset.material === "glass" && fine.matches
        ? target?.closest<HTMLElement>(LIT)
        : null;
    if (next !== lit) clear();
    if (!next || next.matches(":disabled")) return;
    lit = next;
    const box = next.getBoundingClientRect();
    next.style.setProperty("--glass-x", `${e.clientX - box.left}px`);
    next.style.setProperty("--glass-y", `${e.clientY - box.top}px`);
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      last = e;
      if (!frame) frame = requestAnimationFrame(paint);
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", clear);
  window.addEventListener("blur", clear);
}
