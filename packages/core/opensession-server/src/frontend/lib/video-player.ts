// What the video player (components/media/VideoPlayer.tsx) needs to know
// without a video element: how a time reads, which speeds it offers, and
// what a key does. Kept apart so a test can read it.

/** The speeds the player offers, slowest first. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/** "0:07", "1:08", "1:02:03": a time the way a player shows it. */
export function formatVideoTime(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}`
    : `${minutes}:${secs}`;
}

/** "1×", "1.5×", "0.75×". */
export function rateLabel(rate: number): string {
  return `${rate}×`;
}

/** What a key does to a focused player. */
export type PlayerKeyAction =
  | { kind: "toggle" }
  | { kind: "seekBy"; seconds: number }
  | { kind: "seekTo"; fraction: number }
  | { kind: "mute" }
  | { kind: "fullscreen" };

/**
 * The keys a player answers, as video players have them: space and K play
 * and pause, the arrows step 5 seconds, J and L 10, Home and End jump to the
 * ends, 0 to 9 to a tenth of the way, M mutes and F goes full screen.
 * Anything with a modifier, or any other key, is left alone.
 */
export function playerKeyAction(event: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): PlayerKeyAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  switch (key) {
    case " ":
    case "k":
      return { kind: "toggle" };
    case "ArrowLeft":
      return { kind: "seekBy", seconds: -5 };
    case "ArrowRight":
      return { kind: "seekBy", seconds: 5 };
    case "j":
      return { kind: "seekBy", seconds: -10 };
    case "l":
      return { kind: "seekBy", seconds: 10 };
    case "Home":
      return { kind: "seekTo", fraction: 0 };
    case "End":
      return { kind: "seekTo", fraction: 1 };
    case "m":
      return { kind: "mute" };
    case "f":
      return { kind: "fullscreen" };
  }
  if (/^[0-9]$/.test(key))
    return { kind: "seekTo", fraction: Number(key) / 10 };
  return null;
}

/** Where along a bar a pointer is, from 0 to 1. */
export function fractionAt(
  clientX: number,
  left: number,
  width: number,
): number {
  if (width <= 0) return 0;
  return Math.min(1, Math.max(0, (clientX - left) / width));
}

/** "clip.mp4" for `/media?path=/…/clip.mp4`, else the URL's last segment. */
export function videoNameFromSrc(src: string): string {
  try {
    const url = new URL(src, "http://localhost");
    const path = url.searchParams.get("path") ?? url.pathname;
    const name = decodeURIComponent(path.split("/").pop() ?? "").trim();
    return name || "Video";
  } catch {
    return "Video";
  }
}
