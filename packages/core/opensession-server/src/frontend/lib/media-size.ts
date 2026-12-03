/**
 * The pixel size the server wrote into a still's `/media` URL
 * (server/transcript-media.ts mediaUrlFor: `/media?path=…&size=1280x720`).
 *
 * An image with no size is a zero-height box until it downloads, then grows
 * to the picture's height and pushes everything under it down. With the size
 * known up front the renderers reserve the box the loaded picture will take
 * (`.md-sized` in base-markdown.css and blocks/compare.css), so the picture
 * fills a space that is already there.
 */
export interface MediaSize {
  width: number;
  height: number;
}

const SIZE_RE = /[?&]size=(\d{1,6})x(\d{1,6})(?=[&#]|$)/;

export function mediaSizeFromSrc(
  src: string | null | undefined,
): MediaSize | null {
  if (!src || !src.includes("size=")) return null;
  const m = SIZE_RE.exec(src);
  if (!m) return null;
  const width = Number(m[1]);
  const height = Number(m[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** The inline custom properties the `.md-sized` rules size the box from. */
export function mediaSizeStyle(size: MediaSize): string {
  return `--media-w:${size.width};--media-h:${size.height}`;
}

/** The same on an element built in the DOM rather than as markup. */
export function applyMediaSize(el: HTMLElement, size: MediaSize): void {
  el.classList.add("md-sized");
  el.style.setProperty("--media-w", String(size.width));
  el.style.setProperty("--media-h", String(size.height));
}
