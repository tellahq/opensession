// The videos in a rendered markdown body (components/MarkdownBody.tsx) play
// in the app's player, not the browser's. marked writes a plain <video>
// (lib/markdown.ts), wrapped with an expand button where it is session media;
// the body swaps each for an empty host and portals the player into it. The
// host remembers its source, so a later pass finds the hosts it made.

/** A host the body renders a player into. */
export interface VideoSlot {
  host: HTMLElement;
  src: string;
  /** Inside a figure, which spaces its own contents. */
  flush: boolean;
}

const HOST_CLASS = "md-video-host";

/** Swap every native video under `root` for a host, and list every host. */
export function claimVideoSlots(root: HTMLElement): VideoSlot[] {
  for (const video of Array.from(
    root.querySelectorAll<HTMLVideoElement>("video.md-video"),
  )) {
    const src = video.getAttribute("src");
    if (!src) continue;
    const wrap = video.parentElement?.classList.contains("md-video-wrap")
      ? video.parentElement
      : video;
    const host = document.createElement("div");
    host.className = HOST_CLASS;
    host.dataset.src = src;
    wrap.replaceWith(host);
  }
  return Array.from(root.querySelectorAll<HTMLElement>(`.${HOST_CLASS}`)).map(
    (host) => ({
      host,
      src: host.dataset.src ?? "",
      flush: host.closest(".md-figure") !== null,
    }),
  );
}

/** True when two lists name the same hosts in the same order. */
export function sameVideoSlots(a: VideoSlot[], b: VideoSlot[]): boolean {
  return (
    a.length === b.length && a.every((slot, i) => slot.host === b[i]?.host)
  );
}
