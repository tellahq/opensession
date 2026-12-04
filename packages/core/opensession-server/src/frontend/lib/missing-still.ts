/**
 * The tile a message picture becomes when it will not load.
 *
 * Session media is a file on the server (`/media?path=`), and a file can go:
 * a session's scratch dir is swept a week after it goes idle, and a picture
 * an agent wrote there goes with it. The browser's own answer was a broken
 * image glyph beside the alt text, which read as a bug in the page. The tile
 * holds the picture's place, says it is not available, and offers to try again,
 * which is all a reader can do from here: a server that was restarting or a
 * phone that was offline gets the picture back, a deleted file does not.
 *
 * Built as DOM because the pictures it stands in for are: the message body
 * is an innerHTML string (MarkdownBody) and the before/after block builds
 * its own (compare-block.ts).
 */

import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  focus,
  leading,
  motion,
  space,
  weight,
} from "../ui/tokens.stylex";
import { richBlock } from "./blocks.stylex";

/** Set on a picture while its tile stands in for it. The gallery
 *  (media-lightbox-gallery.ts) leaves such a picture out. */
export const MISSING_STILL_ATTR = "data-missing";

const styles = stylex.create({
  tile: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s4,
    boxSizing: "border-box",
    width: "100%",
    maxWidth: richBlock.missingStillMax,
    minHeight: richBlock.missingStillMin,
    paddingBlock: space.s12,
    paddingInline: space.s16,
    borderRadius: richBlock.mediaRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    color: color.faint,
    fontFamily: richBlock.sans,
    fontSize: richBlock.noteText,
    lineHeight: leading.box16,
    textAlign: "center",
  },
  // A picture the server measured keeps its shape, so the message does not
  // jump when the tile goes in or when a retry brings the picture back.
  sized: {
    width: richBlock.sizedStill,
    aspectRatio: "var(--media-w) / var(--media-h)",
  },
  retry: {
    position: "relative",
    minHeight: richBlock.modeHeight,
    paddingBlock: richBlock.hairlinePad,
    paddingInline: space.s6,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: richBlock.caretRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: { default: "transparent", ":hover": color.hover },
    color: { default: color.dim, ":hover": color.fg },
    font: "inherit",
    fontWeight: weight.medium,
    cursor: { default: "pointer", ":disabled": "default" },
    transitionProperty: "background, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
    // A finger gets a 44px target without the button growing to it.
    "::before": {
      content: { default: null, [richBlock.coarse]: '""' },
      position: { default: null, [richBlock.coarse]: "absolute" },
      insetBlock: {
        default: null,
        [richBlock.coarse]: richBlock.missingStillHit,
      },
      insetInline: { default: null, [richBlock.coarse]: 0 },
    },
  },
});

export interface MissingStillOptions {
  /** What disappears while the tile shows: the picture, or the link
   *  around it. */
  hide: HTMLElement;
  /** Extra classes for the tile, e.g. the grid area it takes. */
  className?: string;
  /** The picture loaded after all and its tile is gone. */
  onRecovered?: () => void;
}

/** The same address asked again: a `/media` URL gets a throwaway query so
 *  no cache answers for the server. Any other address is left as written,
 *  since a signed URL breaks under an extra parameter. */
export function retrySrc(src: string, attempt: number): string {
  if (!src.startsWith("/media?")) return src;
  const base = src.replace(/&retry=\d+/, "");
  return `${base}&retry=${attempt}`;
}

/** True once a picture has finished loading without any pixels. */
export function stillFailed(img: HTMLImageElement): boolean {
  return img.complete && img.naturalWidth === 0 && !!img.getAttribute("src");
}

/**
 * Put the tile in `img`'s place. Calling it again for a picture that
 * already has one does nothing.
 */
export function showMissingStill(
  img: HTMLImageElement,
  { hide, className, onRecovered }: MissingStillOptions,
): void {
  if (img.hasAttribute(MISSING_STILL_ATTR)) return;
  img.setAttribute(MISSING_STILL_ATTR, "");
  const sized = hide.style.getPropertyValue("--media-w") !== "";

  const tile = document.createElement("div");
  tile.className = [
    "md-missing-still",
    classString(styles.tile, sized && styles.sized),
    className,
  ]
    .filter(Boolean)
    .join(" ");
  if (sized) {
    tile.style.setProperty(
      "--media-w",
      hide.style.getPropertyValue("--media-w"),
    );
    tile.style.setProperty(
      "--media-h",
      hide.style.getPropertyValue("--media-h"),
    );
  }
  tile.setAttribute("role", "status");
  const label = img.alt.trim();
  const text = document.createElement("span");
  text.textContent =
    label && label !== "Before" && label !== "After"
      ? `${label}: picture not available`
      : "Picture not available";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = classString(styles.retry);
  retry.textContent = "Try again";
  tile.append(text, retry);

  let attempt = 0;
  const original = img.getAttribute("src") ?? "";
  const loaded = () => {
    img.removeEventListener("error", failed);
    img.removeAttribute(MISSING_STILL_ATTR);
    hide.style.removeProperty("display");
    tile.remove();
    onRecovered?.();
  };
  const failed = () => {
    img.removeEventListener("load", loaded);
    retry.disabled = false;
    retry.textContent = "Try again";
    text.textContent = "Still not available";
  };
  retry.addEventListener("click", (event) => {
    // The tile can sit inside the picture's link or a block that opens the
    // gallery on click; a retry is neither.
    event.preventDefault();
    event.stopPropagation();
    retry.disabled = true;
    retry.textContent = "Loading…";
    img.addEventListener("load", loaded, { once: true });
    img.addEventListener("error", failed, { once: true });
    img.loading = "eager";
    img.src = retrySrc(original, ++attempt);
  });

  // Inline, since `hidden` loses to the display a class gives the picture.
  hide.style.display = "none";
  hide.after(tile);
}

/** A message picture: `img.md-image` (lib/markdown.ts). The before/after
 *  block watches its own stills. */
const MESSAGE_IMAGE_SELECTOR = "img.md-image";

function standIn(img: HTMLImageElement): void {
  // The link around a picture is its sized box and its way into a new tab;
  // both go with it.
  const link = img.closest<HTMLElement>("a.md-image-link");
  showMissingStill(img, { hide: link ?? img });
}

/**
 * Give every message picture under `root` the tile when it fails, now or
 * later. An `error` event does not bubble, so one capture listener on the
 * body hears every picture in it, including ones a later render writes.
 * Returns the cleanup.
 */
export function watchMissingImages(root: HTMLElement): () => void {
  const onError = (event: Event) => {
    const target = event.target;
    if (
      target instanceof HTMLImageElement &&
      target.matches(MESSAGE_IMAGE_SELECTOR)
    )
      standIn(target);
  };
  root.addEventListener("error", onError, true);
  for (const img of Array.from(
    root.querySelectorAll<HTMLImageElement>(MESSAGE_IMAGE_SELECTOR),
  ))
    if (stillFailed(img)) standIn(img);
  return () => root.removeEventListener("error", onError, true);
}
