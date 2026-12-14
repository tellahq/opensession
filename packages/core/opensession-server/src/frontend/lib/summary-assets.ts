import type { SessionAssetFile, WorkspaceMediaItem } from "./api";
import { isVisualAsset } from "./asset-preview";

/**
 * One entry in the summary card's Assets section: a file the session saved,
 * or a picture or recording that only appeared in the conversation.
 */
export type SummaryAsset =
  | { kind: "file"; key: string; file: SessionAssetFile }
  | {
      kind: "media";
      key: string;
      item: WorkspaceMediaItem;
      /** Its place in `media`, the set the lightbox pages through. */
      index: number;
    };

export interface SummaryAssets {
  /** Saved assets, visual files first. */
  entries: SummaryAsset[];
  captures: SummaryAsset[];
  /** Unmatched chat captures in the same order as the lightbox. */
  media: WorkspaceMediaItem[];
}

function baseName(path: string): string {
  return path.split("/").pop() || path;
}

/** The file a conversation picture names, as far as its URL says. */
interface MediaFile {
  /** A saved asset's path, when the URL is the assets route. */
  asset?: string;
  /** The file's name, for matching a copy saved under another path. */
  name?: string;
}

/**
 * The file a conversation picture points at, when its URL names one: a saved
 * asset (`/assets/raw/<path>`) or a file on disk (`/media?path=<abs>`). Inline
 * bytes and transcript images carry no name, so they never count as a copy.
 */
function mediaFile(src: string): MediaFile {
  const [path, query = ""] = src.split("?");
  const raw = path.match(/\/assets\/raw\/(.+)$/);
  if (raw) {
    try {
      const asset = raw[1].split("/").map(decodeURIComponent).join("/");
      return { asset, name: baseName(asset) };
    } catch {
      return {};
    }
  }
  if (!/\/media$/.test(path)) return {};
  const local = new URLSearchParams(query).get("path");
  return local ? { name: baseName(local) } : {};
}

/**
 * Keep chat captures separate. A picture shown in chat and saved as an asset
 * (the same path, or a file of the same name) appears once, as the asset.
 */
export function summaryAssets(
  files: SessionAssetFile[],
  media: WorkspaceMediaItem[],
): SummaryAssets {
  const paths = new Set(files.map((file) => file.path));
  const names = new Set(files.map((file) => baseName(file.path)));
  const kept = media
    .filter((item) => {
      const { asset, name } = mediaFile(item.src);
      if (asset && paths.has(asset)) return false;
      return !(name && names.has(name));
    })
    .sort((a, b) => (b.at || "").localeCompare(a.at || ""));

  const visual: { at: string; entry: SummaryAsset }[] = [];
  const other: SummaryAsset[] = [];
  for (const file of files) {
    const entry: SummaryAsset = {
      kind: "file",
      key: `file:${file.path}`,
      file,
    };
    if (isVisualAsset(file.path)) visual.push({ at: file.mtime, entry });
    else other.push(entry);
  }
  visual.sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  return {
    entries: [...visual.map(({ entry }) => entry), ...other],
    captures: kept.map((item, index) => ({
      kind: "media",
      key: `media:${item.sessionId}:${item.at}:${index}`,
      item,
      index,
    })),
    media: kept,
  };
}

export function captureHeading(media: WorkspaceMediaItem[]): string {
  if (!media.some((item) => item.kind === "video")) return "Screenshots";
  return media.some((item) => item.kind === "image")
    ? "Screenshots and recordings"
    : "Recordings";
}

/** What a conversation picture is called on the card: its file's name when
 *  the URL carries one, else what it is. */
export function summaryMediaName(item: WorkspaceMediaItem): string {
  return (
    mediaFile(item.src).name ||
    (item.kind === "video" ? "Recording" : "Screenshot")
  );
}
