import { afterAll, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { encodePng } from "./demo/png";
import { imageSizeFromBytes, readImageSize } from "./media-size";
import {
  extractAssistantVideos,
  mediaUrlFor,
  withLocalMediaFor,
} from "./transcript-media";

function bytes(...parts: (number[] | string | Uint8Array)[]): Uint8Array {
  const out: number[] = [];
  for (const part of parts)
    if (typeof part === "string")
      for (const ch of part) out.push(ch.charCodeAt(0));
    else out.push(...part);
  return new Uint8Array(out);
}

describe("imageSizeFromBytes", () => {
  it("reads a PNG's IHDR", () => {
    expect(imageSizeFromBytes(encodePng(37, 21, [0, 0, 0], []))).toEqual({
      width: 37,
      height: 21,
    });
  });

  it("reads a GIF's logical screen", () => {
    expect(
      imageSizeFromBytes(bytes("GIF89a", [0x40, 0x01, 0xf0, 0x00])),
    ).toEqual({ width: 320, height: 240 });
  });

  it("reads a JPEG's frame header past its metadata segments", () => {
    const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
    const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03];
    expect(imageSizeFromBytes(bytes([0xff, 0xd8], app0, sof0))).toEqual({
      width: 1280,
      height: 720,
    });
  });

  it("reads lossy, lossless and extended WebP", () => {
    const head = (chunk: string) => bytes("RIFF", [0, 0, 0, 0], "WEBP", chunk);
    const vp8 = bytes(
      head("VP8 "),
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0x80, 0x02, 0x68, 0x01],
    );
    expect(imageSizeFromBytes(vp8)).toEqual({ width: 640, height: 360 });
    // 100x50: (w-1) in 14 bits, then (h-1) in 14 bits, little-endian.
    const bits = 99 | (49 << 14);
    const vp8l = bytes(
      head("VP8L"),
      [0, 0, 0, 0, 0x2f],
      [
        bits & 0xff,
        (bits >> 8) & 0xff,
        (bits >> 16) & 0xff,
        (bits >> 24) & 0xff,
      ],
    );
    expect(imageSizeFromBytes(vp8l)).toEqual({ width: 100, height: 50 });
    const vp8x = bytes(
      head("VP8X"),
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0xff, 0x03, 0x00, 0x7f, 0x02, 0x00],
    );
    expect(imageSizeFromBytes(vp8x)).toEqual({ width: 1024, height: 640 });
  });

  it("has no size for anything else", () => {
    expect(imageSizeFromBytes(bytes("<svg/>"))).toBeNull();
    expect(imageSizeFromBytes(new Uint8Array(0))).toBeNull();
  });
});

describe("sized media URLs", () => {
  const dir = mkdtempSync(join(tmpdir(), "media-size-"));
  const shot = join(dir, "shot.png");
  const broken = join(dir, "broken.png");
  writeFileSync(shot, encodePng(64, 48, [10, 20, 30], []));
  writeFileSync(broken, "not a png");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads a file's size from disk", async () => {
    expect(await readImageSize(shot)).toEqual({ width: 64, height: 48 });
    expect(await readImageSize(join(dir, "missing.png"))).toBeNull();
  });

  it("writes the size of a local still into its /media URL", async () => {
    const text = `OPENSESSION_IMAGE: ${shot}\n\nAlso ${broken}`;
    const out = await withLocalMediaFor([text], () =>
      extractAssistantVideos(text),
    );
    const sized = `${mediaUrlFor(shot)}&size=64x48`;
    expect(out.content).toContain(`](${sized})`);
    expect(out.images).toContain(sized);
    // A file whose header cannot be read keeps the plain URL.
    expect(out.images).toContain(`/media?path=${encodeURIComponent(broken)}`);
    // Outside a parse there is nothing measured to add.
    expect(mediaUrlFor(shot)).not.toContain("size=");
  });
});
