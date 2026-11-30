/**
 * Press-and-drag tracking that always ends when the button comes up.
 *
 * A drag listens on the window, but an iframe under the pointer (a browser
 * preview, a rendered HTML card, an asset viewer) takes the moves and the
 * release for itself, so the page never hears the pointerup and the drag keeps
 * following the mouse after it was let go. While any drag runs, every iframe
 * is made inert (see `body.pointer-dragging` in base-platform.css), and a move
 * that arrives with no button held ends the drag in case a release slipped
 * past anyway (released outside the window, or the window lost focus).
 */

export const POINTER_DRAG_CLASS = "pointer-dragging";

let inertHolds = 0;

/** Keeps iframes from taking pointer events until the returned release runs. */
export function holdInertFrames(): () => void {
  inertHolds += 1;
  document.body.classList.add(POINTER_DRAG_CLASS);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    inertHolds = Math.max(0, inertHolds - 1);
    if (inertHolds === 0) document.body.classList.remove(POINTER_DRAG_CLASS);
  };
}

/** True for a move whose press already ended without the page seeing it. */
export function pressEnded(event: PointerEvent | MouseEvent): boolean {
  return event.buttons === 0;
}

type PointerDragHandlers = {
  move: (event: PointerEvent) => void;
  /** The press ended: commit what the last move showed. */
  end: () => void;
  /** The drag was interrupted: put things back. */
  cancel: () => void;
};

/**
 * Follows the press that just went down until it is released, then calls
 * `end` exactly once. Returns a function that cancels the drag early.
 */
export function trackPointerDrag({
  move,
  end,
  cancel,
}: PointerDragHandlers): () => void {
  const releaseFrames = holdInertFrames();
  let done = false;
  const stop = () => {
    if (done) return false;
    done = true;
    releaseFrames();
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
    return true;
  };
  const onMove = (event: PointerEvent) => {
    if (pressEnded(event)) return onUp();
    move(event);
  };
  const onUp = () => {
    if (stop()) end();
  };
  const onCancel = () => {
    if (stop()) cancel();
  };
  // Capture phase, so a handler that stops propagation can't strand the drag.
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onCancel, true);
  return onCancel;
}
