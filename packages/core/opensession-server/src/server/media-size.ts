/**
 * The pixel size of a still, read from its header.
 *
 * A transcript image is a `/media` URL the browser only learns the size of
 * once the file has downloaded, so the row it sits in grew from nothing to
 * the picture's height under the reader and pushed everything below it down.
 * The parser reads each local image's header while it resolves the
 * transcript's media (transcript-media.ts resolveLocalMedia) and writes the
 * size into the URL, so the page reserves the picture's box before any pixel
 * of it arrives.
 *
 * PNG, GIF, JPEG and WebP: the formats an agent's screenshots and the web
 * hand us. Anything else, or a header this cannot read, has no size, and the
 * image renders as it always did.
 */

export interface MediaSize {
  width: number;
  height: number;
}

/** Enough of the file for every header below. A JPEG's frame header follows
 *  its metadata segments, and a camera's EXIF block can be tens of KB. */
const HEADER_BYTES = 128 * 1024;
/** Larger than any real still; a size past it is a corrupt header. */
const MAX_SIDE = 100_000;

function size(width: number, height: number): MediaSize | null {
  if (!(width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE))
    return null;
  return { width, height };
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + length));
}

function png(view: DataView, bytes: Uint8Array): MediaSize | null {
  if (bytes.length < 24 || ascii(bytes, 12, 4) !== "IHDR") return null;
  return size(view.getUint32(16), view.getUint32(20));
}

function gif(view: DataView): MediaSize | null {
  if (view.byteLength < 10) return null;
  return size(view.getUint16(6, true), view.getUint16(8, true));
}

/** A JPEG's size is in its first start-of-frame segment (SOF0 to SOF15,
 *  less the DHT, JPG and DAC markers that share the range). */
function jpeg(view: DataView): MediaSize | null {
  let at = 2;
  while (at + 9 < view.byteLength) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const length = view.getUint16(at + 2);
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return size(view.getUint16(at + 7), view.getUint16(at + 5));
    }
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}

function webp(view: DataView, bytes: Uint8Array): MediaSize | null {
  const chunk = ascii(bytes, 12, 4);
  if (bytes.length < (chunk === "VP8L" ? 25 : 30)) return null;
  if (chunk === "VP8 ") {
    return size(
      view.getUint16(26, true) & 0x3fff,
      view.getUint16(28, true) & 0x3fff,
    );
  }
  if (chunk === "VP8L") {
    const bits = view.getUint32(21, true);
    return size((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
  }
  if (chunk === "VP8X") {
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return size(width, height);
  }
  return null;
}

/** The size in an image file's leading bytes, or null. */
export function imageSizeFromBytes(bytes: Uint8Array): MediaSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 8 && ascii(bytes, 1, 3) === "PNG" && bytes[0] === 0x89)
    return png(view, bytes);
  if (bytes.length >= 6 && ascii(bytes, 0, 4) === "GIF8") return gif(view);
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8)
    return jpeg(view);
  if (
    bytes.length >= 16 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 4) === "WEBP"
  )
    return webp(view, bytes);
  return null;
}

/** The size of the image at `path`, or null when it is not one we can read. */
export async function readImageSize(path: string): Promise<MediaSize | null> {
  try {
    const bytes = await Bun.file(path).slice(0, HEADER_BYTES).bytes();
    return imageSizeFromBytes(bytes);
  } catch {
    return null;
  }
}

/** The `size` query value the `/media` URL of a still carries: `1280x720`. */
export function mediaSizeParam(size: MediaSize): string {
  return `${size.width}x${size.height}`;
}
