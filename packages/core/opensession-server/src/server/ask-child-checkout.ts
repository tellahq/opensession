import type { UnifiedSession } from "./types";

type CheckoutCarrier = Pick<
  UnifiedSession,
  "mode" | "worktreeDir" | "attachedRepos"
>;

/**
 * True when `parent` is an Ask child reading its own parent's checkout, as a
 * `request_review` reviewer does to see uncommitted work. A session that Ask
 * child starts gets a checkout of its own: the reviewer is read-only, so it
 * must not hand writes to the checkout it was asked to review. Ordinary Ask
 * sessions (standalone tabs, the pinned Ask checkout) are not affected.
 */
export function askChildReadsParentCheckout(
  parent: CheckoutCarrier | null | undefined,
  grandparent: CheckoutCarrier | null | undefined,
): boolean {
  if (parent?.mode !== "ask" || !parent.worktreeDir || !grandparent)
    return false;
  if (grandparent.mode === "ask" || grandparent.mode === "scratch")
    return false;
  const dirs = [
    grandparent.worktreeDir,
    ...(grandparent.attachedRepos || []).map((attached) => attached.dir),
  ];
  return dirs.includes(parent.worktreeDir);
}
