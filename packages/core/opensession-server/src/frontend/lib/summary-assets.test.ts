import { expect, test } from "bun:test";
import { summaryAssets, summaryMediaName } from "./summary-assets";

const file = (path: string, mtime: string) => ({ path, size: 1, mtime });
const shot = (src: string, at: string, kind: "image" | "video" = "image") => ({
  kind,
  src,
  sessionId: "s1",
  at,
});

test("pictures come first, newest first, then the other files", () => {
  const { entries } = summaryAssets(
    [
      file("report.md", "2026-12-03T10:00:00Z"),
      file("proof/after.png", "2026-12-03T09:00:00Z"),
    ],
    [shot("/api/sessions/s1/transcript-image/e1/0", "2026-12-03T09:30:00Z")],
  );
  expect(entries.map((entry) => entry.kind)).toEqual(["media", "file", "file"]);
  expect(entries[2]).toMatchObject({
    kind: "file",
    file: { path: "report.md" },
  });
});

test("a picture shown in chat and saved as an asset shows once", () => {
  const { entries, media } = summaryAssets(
    [file("proof/after.png", "2026-12-03T09:00:00Z")],
    [
      shot("/media?path=%2Ftmp%2Fcapture%2Fafter.png", "2026-12-03T09:10:00Z"),
      shot(
        "/api/sessions/s1/assets/raw/proof/after.png?v=1",
        "2026-12-03T09:20:00Z",
      ),
      shot("/media?path=%2Ftmp%2Fbefore.png", "2026-12-03T09:05:00Z"),
    ],
  );
  expect(entries).toHaveLength(2);
  expect(media.map((item) => item.src)).toEqual([
    "/media?path=%2Ftmp%2Fbefore.png",
  ]);
});

test("unnamed pictures never count as a copy and get a plain name", () => {
  const inline = shot(
    "/api/sessions/s1/transcript-image/e1/0",
    "2026-12-03T09:00:00Z",
  );
  const { media } = summaryAssets(
    [file("a.png", "2026-12-03T08:00:00Z")],
    [inline],
  );
  expect(media).toHaveLength(1);
  expect(summaryMediaName(inline)).toBe("Screenshot");
  expect(summaryMediaName(shot("blob:x", "t", "video"))).toBe("Recording");
  expect(summaryMediaName(shot("/media?path=%2Ftmp%2Fa%2Fb.png", "t"))).toBe(
    "b.png",
  );
});
