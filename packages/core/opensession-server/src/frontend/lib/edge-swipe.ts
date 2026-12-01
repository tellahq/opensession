// A swipe in from the left edge goes back, as on iOS: started near the
// edge, mostly sideways, and far enough.

/** Where a swipe has to start, in px from the left edge. */
export const EDGE_START = 32;
const DISTANCE = 80;

export function startsAtEdge(x: number): boolean {
  return x <= EDGE_START;
}

/** How far the page follows the finger: only rightwards, and only while
 *  the swipe is more sideways than up or down. */
export function edgeOffset(dx: number, dy: number): number {
  return dx > 0 && Math.abs(dy) < dx ? dx : 0;
}

/** Whether letting go here goes back. */
export function edgeSwipeDone(dx: number, dy: number): boolean {
  return edgeOffset(dx, dy) >= DISTANCE;
}
