import { parseRoute, type Route } from "./app-route";

/**
 * "Open this review ask in its chat": a review-request notification links to
 * `/pr/<repo>/<branch>`, the same address a PR reference in prose uses, and
 * that route lands on Review. Whoever merges reads an agent's PR through its
 * session (the report, the proof, the Merge button), so a notification click
 * notes the request here, and the `/pr` redirect takes it once and opens the
 * session that made the PR. A PR nobody made in Open Session opens its
 * workspace's session instead, a new one when it has none.
 */

let pending: string | null = null;

function prKey(route: Route): string | null {
  if (route.view !== "pr") return null;
  return `${route.repo}\0${route.branch ?? `#${route.number}`}`;
}

/** Remember that `url`, a notification's link, should open its PR's chat. */
export function noteReviewAskLink(url: string): void {
  try {
    pending = prKey(parseRoute(new URL(url, "http://local").pathname));
  } catch {
    pending = null;
  }
}

/** Whether `route` was opened by a review ask. Clears the request. */
export function takeReviewAskLanding(route: Route): boolean {
  const key = prKey(route);
  if (!key || key !== pending) return false;
  pending = null;
  return true;
}
