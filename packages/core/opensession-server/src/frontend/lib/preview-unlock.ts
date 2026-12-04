import { useEffect, useSyncExternalStore } from "react";
import { BASE } from "./api/request";

/**
 * PR previews behind Vercel Deployment Protection. The server marks such a
 * preview `unlock` (server/preview-protection.ts); before a frame loads it,
 * this browser fetches `/api/preview-unlock`, which redirects into the
 * preview with the bypass secret so Vercel sets its bypass cookie on the
 * preview host. The frame then loads the plain preview URL with that cookie.
 *
 * The request is `no-cors`: the page never reads the redirect or the
 * secret, it only needs the cookie the redirect chain sets.
 */

const protectedOrigins = new Set<string>();
/** Per origin, whether its unlock request has finished. Once per page load:
 *  Vercel's bypass cookie outlives a working session. */
const unlocks = new Map<string, boolean>();
const listeners = new Set<() => void>();

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Note a PR preview the server says must be unlocked before framing. */
export function notePreviewProtection(
  staging: { url: string; unlock?: boolean } | null | undefined,
) {
  if (!staging?.unlock) return;
  const origin = originOf(staging.url);
  if (!origin || protectedOrigins.has(origin)) return;
  protectedOrigins.add(origin);
  emit();
}

/** Whether `url` can load: any unprotected page, or an unlocked preview. */
function frameReady(url: string): boolean {
  const origin = originOf(url);
  return (
    !origin || !protectedOrigins.has(origin) || unlocks.get(origin) === true
  );
}

function unlock(url: string) {
  const origin = originOf(url);
  if (!origin || !protectedOrigins.has(origin) || unlocks.has(origin)) return;
  unlocks.set(origin, false);
  const finish = () => {
    unlocks.set(origin, true);
    emit();
  };
  fetch(`${BASE}/preview-unlock?origin=${encodeURIComponent(origin)}`, {
    mode: "no-cors",
    credentials: "include",
    cache: "no-store",
  }).then(finish, finish);
}

/**
 * The frame's src once the page at `url` can load: right away for any
 * unprotected page, after its unlock for a protected preview. A failed
 * unlock still loads the page, which then shows Vercel's own answer.
 */
export function useFrameSrc(url: string): string | null {
  const read = () => (frameReady(url) ? url : null);
  const src = useSyncExternalStore(subscribe, read, read);
  useEffect(() => {
    if (!src) unlock(url);
  }, [src, url]);
  return src;
}

export function __resetPreviewUnlockForTest() {
  protectedOrigins.clear();
  unlocks.clear();
}
