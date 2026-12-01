/**
 * The "safe triangle" for a hover card that switches with the row under the
 * pointer. Travelling from a row to its card on a diagonal crosses the rows
 * next to it, and without this every row crossed on the way took the card.
 *
 * The triangle runs from where the pointer left its row to the card's near
 * edge. While the pointer stays inside it, it is still on its way to the card,
 * so the card holds; once it strays out, or rests, the row under it wins.
 */

export interface AimPoint {
  x: number;
  y: number;
}

interface AimRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Slack around the card's near edge, so a path that grazes a corner still
 *  counts as aiming at it. */
const EDGE_SLACK_PX = 4;

/** How long a pointer may rest inside the triangle before the row under it
 *  takes the card. Long enough to outlast a dropped frame or two of pointer
 *  events, short enough that a person who stopped there gets their row. */
export const AIM_REST_MS = 150;

/** True when `point` lies in the triangle from `origin` to the edge of `rect`
 *  that faces it, or is already over `rect`. An origin level with the card
 *  (neither left nor right of it) has no triangle. */
export function aimsAtRect(
  origin: AimPoint,
  point: AimPoint,
  rect: AimRect,
): boolean {
  if (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  )
    return true;
  const edgeX =
    origin.x <= rect.left
      ? rect.left
      : origin.x >= rect.right
        ? rect.right
        : null;
  if (edgeX === null) return false;
  const top = { x: edgeX, y: rect.top - EDGE_SLACK_PX };
  const bottom = { x: edgeX, y: rect.bottom + EDGE_SLACK_PX };
  return inTriangle(point, origin, top, bottom);
}

function cross(a: AimPoint, b: AimPoint, p: AimPoint) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

function inTriangle(p: AimPoint, a: AimPoint, b: AimPoint, c: AimPoint) {
  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}
