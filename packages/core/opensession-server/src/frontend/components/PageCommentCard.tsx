import {
  commentThumbCrop,
  type SentBrowserComment,
} from "../lib/browser-annotation";
import { cn } from "../ui/cn";
import { useOpenAsset } from "../lib/open-asset";
import { ListRow, listRowClass } from "../ui/list-row";
import { Tooltip } from "../ui/tooltip";
import { IconGlobe } from "./icons";
import { ExtBadge } from "./lang-marks";

const THUMB = { width: 64, height: 44 };

/** A Browser page's address without its scheme, as an address bar shows it. */
function pageLabel(url: string): string {
  return url.replace(/^[a-z][\w+.-]*:\/\//i, "").replace(/\/$/, "");
}

/** The second line when the page named no element: just the mark. */
function markLabel(comment: SentBrowserComment): string {
  return comment.mark.kind === "point"
    ? "Point"
    : `Area ${Math.round(comment.mark.rect.width)}×${Math.round(comment.mark.rect.height)}`;
}

/**
 * What a page or asset comment was made on, over the bubble with what the
 * person wrote: the screenshot cropped to the marked spot, the file or page,
 * and the words of the element under the mark. The coordinates and selector
 * the agent reads stay in the message, and on the card's tooltip.
 */
export function PageCommentCard({
  comment,
  screenshot,
}: {
  comment: SentBrowserComment;
  /** The marked screenshot sent with the comment, when there was one. */
  screenshot?: string;
}) {
  const asset = useOpenAsset();
  const name = comment.asset
    ? comment.asset.split("/").pop() || comment.asset
    : pageLabel(comment.url ?? "");
  const detail = comment.element?.text
    ? `“${comment.element.text}”`
    : markLabel(comment);
  const crop = screenshot ? commentThumbCrop(comment, THUMB) : null;
  const body = (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5 text-label font-medium text-fg">
        {comment.asset ? (
          <ExtBadge name={name} />
        ) : (
          <IconGlobe dense size={14} className="shrink-0 text-faint" />
        )}
        <span className="truncate">{name}</span>
      </span>
      <span className="truncate text-label text-dim">{detail}</span>
    </span>
  );
  const where = (
    <span className="flex flex-col gap-0.5">
      {comment.where.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
  const rowClass = "min-w-0 flex-1 rounded-control";
  const opens = comment.asset ? asset.available : Boolean(comment.url);
  const row = !opens ? (
    <div className="flex min-w-0 flex-1 items-center px-2 py-1.5">{body}</div>
  ) : comment.asset ? (
    <ListRow
      align="center"
      className={rowClass}
      onClick={() => comment.asset && asset.open(comment.asset)}
      aria-label={`Open ${name}`}
    >
      {body}
    </ListRow>
  ) : (
    <a
      href={comment.url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(listRowClass("plain", "center"), rowClass, "no-underline")}
    >
      {body}
    </a>
  );
  return (
    <div className="mb-1.5 flex min-w-0 max-w-88 items-center gap-1 self-end rounded-xl bg-panel p-1.5">
      {screenshot && crop && (
        <a
          href={screenshot}
          target="_blank"
          rel="noopener noreferrer"
          className="md-image-link relative h-11 w-16 shrink-0 overflow-hidden rounded-control bg-control"
          aria-label="Open screenshot"
        >
          {/* md-image is what opens the lightbox (MediaLightbox.tsx). */}
          <img
            className="md-image absolute m-0 max-h-none max-w-none rounded-none border-0"
            src={screenshot}
            alt=""
            loading="lazy"
            style={{
              width: crop.width,
              height: crop.height,
              left: crop.left,
              top: crop.top,
            }}
          />
        </a>
      )}
      <Tooltip label={where} multiline side="top" align="end">
        {row}
      </Tooltip>
    </div>
  );
}
