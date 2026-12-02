import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import {
  fileSrc,
  searchFiles,
  type FileResultsPage,
  type FoundFile,
} from "../../lib/api/slack-channels";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { color, space, text, weight } from "../../ui/tokens.stylex";
import { IconFile } from "../icons";
import { FileCard } from "./MessageFileCards";
import { openLightbox } from "../../lib/media-lightbox";

const FILE_GLYPH = <IconFile size={22} />;

/** "Ada Lovelace, Dec 1" under a file: who shared it, and when. */
function sharedLine(found: FoundFile): string {
  const day = found.at
    ? new Date(found.at * 1000).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year:
          new Date(found.at * 1000).getFullYear() === new Date().getFullYear()
            ? undefined
            : "numeric",
      })
    : "";
  return [found.userName, day].filter(Boolean).join(", ");
}

/**
 * Search's Files tab: Slack's file search as the person, newest or best
 * first, each file as a channel shows it (its first page or picture, name,
 * kind and size), opening in Slack, with who shared it and when.
 */
export function FileSearchResults({
  query,
  sort,
  emptyText = "Try other words, or fewer of them.",
}: {
  query: string;
  sort: "score" | "timestamp";
  /** What an empty list says. */
  emptyText?: string;
}) {
  const [pages, setPages] = useState<FileResultsPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setPages([]);
    setError(null);
    let alive = true;
    setLoading(true);
    void searchFiles(query, { sort })
      .then((page) => alive && setPages([page]))
      .catch((e) => alive && setError(errorMessage(e, "Couldn't search files")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [query, sort, reloadKey]);

  const last = pages.at(-1);
  const files = pages.flatMap((page) => page.files);

  function loadMore() {
    if (!last || loading) return;
    setLoading(true);
    void searchFiles(query, { sort, page: last.page + 1 })
      .then((page) => setPages((all) => [...all, page]))
      .catch((e) => setError(errorMessage(e, "Couldn't search files")))
      .finally(() => setLoading(false));
  }

  // The pictures in the list, browsed together in the app's lightbox.
  const pictures = files.flatMap(({ file }) =>
    file.full && !file.video ? [file] : [],
  );
  const images = pictures.map((file) => ({
    kind: "image" as const,
    src: fileSrc(file.full ?? ""),
    description: file.name,
  }));
  function openPicture(
    event: React.MouseEvent<HTMLAnchorElement>,
    found: FoundFile,
  ) {
    // A modified click still opens the file in Slack, in a new tab.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    event.preventDefault();
    const index = Math.max(0, pictures.indexOf(found.file));
    openLightbox(
      images,
      index,
      event.currentTarget.parentElement?.querySelector("img") ?? null,
    );
  }

  if (loading && !files.length)
    return <ListSkeleton rows={4} variant="cards" label="Searching files" />;
  if (error && !files.length)
    return (
      <InlineAlert
        appearance="plain"
        onRetry={() => setReloadKey((key) => key + 1)}
      >
        {error}
      </InlineAlert>
    );
  if (!files.length)
    return (
      <EmptyState icon={FILE_GLYPH} title="No files">
        {emptyText}
      </EmptyState>
    );
  return (
    <div {...stylex.props(styles.list)}>
      <p {...stylex.props(styles.count)}>
        {last && last.total > files.length
          ? `${files.length} of ${last.total} files`
          : `${files.length} ${files.length === 1 ? "file" : "files"}`}
      </p>
      {files.map((found, index) => (
        <div
          key={`${found.file.permalink ?? found.file.name}-${index}`}
          {...stylex.props(styles.item)}
        >
          {/* A list to scan: each file as one row, its preview left to
              the conversation it was shared in. */}
          <FileCard
            file={{ ...found.file, preview: undefined }}
            onOpen={
              found.file.full && !found.file.video
                ? (event) => openPicture(event, found)
                : undefined
            }
          />
          <span {...stylex.props(styles.shared)}>{sharedLine(found)}</span>
        </div>
      ))}
      {last && last.page < last.pages && (
        <Button variant="ghost" disabled={loading} onClick={loadMore}>
          {loading ? "Loading…" : "Show more"}
        </Button>
      )}
    </div>
  );
}

const styles = stylex.create({
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    paddingTop: space.s8,
  },
  item: { display: "flex", flexDirection: "column", gap: space.s6 },
  count: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
  shared: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
});
