import { useRef } from "react";
import { edgeOffset, edgeSwipeDone, startsAtEdge } from "../lib/edge-swipe";

/**
 * Touch handlers for a full-screen phone panel: dragging in from the left
 * edge slides the panel with the finger, and letting go far enough calls
 * `onBack`. The panel moves through its own style, not React state, so the
 * drag costs no renders.
 */
export function useEdgeSwipeBack(onBack: (() => void) | undefined) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const reset = (el: HTMLElement) => {
    el.style.transition = "transform 160ms ease-out";
    el.style.transform = "";
    start.current = null;
  };
  return {
    onTouchStart: (event: React.TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      start.current =
        onBack && touch && startsAtEdge(touch.clientX)
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    },
    onTouchMove: (event: React.TouchEvent<HTMLElement>) => {
      const from = start.current;
      const touch = event.touches[0];
      if (!from || !touch) return;
      const dx = edgeOffset(touch.clientX - from.x, touch.clientY - from.y);
      event.currentTarget.style.transition = "none";
      event.currentTarget.style.transform = dx ? `translateX(${dx}px)` : "";
    },
    onTouchEnd: (event: React.TouchEvent<HTMLElement>) => {
      const from = start.current;
      const touch = event.changedTouches[0];
      const el = event.currentTarget;
      if (!from || !touch) return;
      const done = edgeSwipeDone(
        touch.clientX - from.x,
        touch.clientY - from.y,
      );
      reset(el);
      if (done) onBack?.();
    },
    onTouchCancel: (event: React.TouchEvent<HTMLElement>) => {
      if (start.current) reset(event.currentTarget);
    },
  };
}
