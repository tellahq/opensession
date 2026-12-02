import { useLayoutEffect, useState } from "react";
import { useIsPhone } from "./useIsPhone";

const PREFIX = "opensession-remembered-height:";

function read(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(PREFIX + key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function write(key: string, height: number): void {
  try {
    localStorage.setItem(PREFIX + key, String(Math.round(height)));
  } catch {
    // Storage full or blocked: the next load falls back to the default
    // placeholder, which is what it did before this was remembered.
  }
}

/**
 * The height a region had the last time it showed real content, so its
 * loading placeholder can take the same room.
 *
 * A placeholder of a fixed number of rows is the right size only for a list
 * of that length: a shorter list snapped everything under it up when the
 * data arrived, a longer one pushed it down. Remembering what the region
 * measured last time makes the loading state the size of the content that
 * will replace it, which on a reload is almost always the same content.
 *
 * `measuring` is true while the region shows real content; only then is its
 * height recorded. The height is capped at the viewport: past that, what is
 * below the region is off screen and cannot be seen to move. Phones and
 * desktops keep separate heights: the same rows wrap differently.
 */
export function useRememberedHeight(name: string, measuring: boolean) {
  const key = `${name}:${useIsPhone() ? "phone" : "desktop"}`;
  // State, not a ref object: the region can mount after `measuring` turns
  // true (a list that only renders once its data is in), and the effect has
  // to run again for the element that arrived.
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [reserved] = useState(() => read(key));
  useLayoutEffect(() => {
    if (!measuring || !el || typeof ResizeObserver === "undefined") return;
    let last = 0;
    const observer = new ResizeObserver(() => {
      const height = Math.min(el.offsetHeight, window.innerHeight);
      if (height > 0 && Math.abs(height - last) >= 1) {
        last = height;
        write(key, height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el, key, measuring]);
  return { ref, reserved };
}
