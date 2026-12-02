// Pull to refresh on a phone list: how far the list follows the finger and
// how far it has to go.

/** How far a pull past the top must go to refresh, in px of travel. */
export const PULL_TRIGGER = 64;

/** Pull to refresh: the list follows the finger at half speed, up to a
 *  limit, so the pull feels like it has weight. */
export function pullOffset(dy: number): number {
  return dy > 0 ? Math.min(96, dy / 2) : 0;
}
