import {
  commentThumbCrop,
  type SentBrowserComment,
} from "../lib/browser-annotation";
import * as stylex from "@stylexjs/stylex";
import { mediaStyles } from "../lib/markdown-classes";
import { cn } from "../ui/cn";
import { focusStyles } from "../ui/focus-styles";
import { useOpenAsset } from "../lib/open-asset";
import { reviewRow } from "../lib/review-row";
import { reviewSize } from "../lib/review.stylex";
import { ListRow } from "../ui/list-row";
import {
  color,
  corner,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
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
    <span {...stylex.props(styles.body)}>
      <span {...stylex.props(styles.name)}>
        {comment.asset ? (
          <ExtBadge name={name} />
        ) : (
          <IconGlobe dense size={14} {...stylex.props(styles.globe)} />
        )}
        <span {...stylex.props(styles.truncate)}>{name}</span>
      </span>
      <span {...stylex.props(styles.truncate, styles.detail)}>{detail}</span>
    </span>
  );
  const where = (
    <span {...stylex.props(styles.where)}>
      {comment.where.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
  const rowStyle = [
    reviewRow.row,
    reviewRow.center,
    styles.row,
    focusStyles.ringInset,
  ];
  const opens = comment.asset ? asset.available : Boolean(comment.url);
  const row = !opens ? (
    <div {...stylex.props(styles.still)}>{body}</div>
  ) : comment.asset ? (
    <ListRow
      variant="bare"
      xstyle={rowStyle}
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
      {...stylex.props(
        reviewRow.row,
        reviewRow.center,
        styles.row,
        styles.link,
        focusStyles.ringInset,
      )}
    >
      {body}
    </a>
  );
  return (
    <div {...stylex.props(styles.card)}>
      {screenshot && crop && (
        <a
          href={screenshot}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "md-image-link",
            stylex.props(mediaStyles.imageLink, styles.thumb).className,
          )}
          aria-label="Open screenshot"
        >
          {/* md-image is what opens the lightbox (MediaLightbox.tsx). */}
          <img
            className={cn(
              "md-image",
              stylex.props(mediaStyles.image, mediaStyles.zoom, styles.shot)
                .className,
            )}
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

const styles = stylex.create({
  body: { display: "flex", minWidth: 0, flexDirection: "column" },
  name: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  globe: { flexShrink: 0, color: color.faint },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  detail: { fontSize: text.label, color: color.dim },
  where: { display: "flex", flexDirection: "column", gap: space.s2 },
  row: { flex: 1, borderRadius: radius.control },
  link: { textDecorationLine: "none" },
  still: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  card: {
    marginBottom: space.s6,
    display: "flex",
    maxWidth: reviewSize.pageCommentMax,
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    alignSelf: "flex-end",
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s6,
  },
  // md-image-link and md-image are MediaLightbox's hooks; mediaStyles gives
  // them the markdown picture's look, and the crop undoes it.
  thumb: {
    position: "relative",
    height: reviewSize.commentThumbHeight,
    width: reviewSize.commentThumbWidth,
    flexShrink: 0,
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.control,
  },
  shot: {
    position: "absolute",
    margin: 0,
    maxHeight: "none",
    maxWidth: "none",
    borderRadius: 0,
    borderWidth: 0,
  },
});
