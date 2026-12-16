import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import * as stylex from "@stylexjs/stylex";
import { useCachedSessionAssets } from "../hooks/useApiResources";
import { sessionAssetPreviewUrl, type SessionAssetFile } from "../lib/api";
import { canAnnotateAsset } from "../lib/asset-annotation";
import { useOpenAsset } from "../lib/open-asset";
import { assetFileFor, assetPreviewKind } from "../lib/asset-preview";
import { Button } from "../ui/button";
import { openLightbox } from "../lib/media-lightbox";
import { inlineAssetScale } from "../lib/transcript.stylex";
import { MediaButton } from "../ui/media-button";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { AssetAnnotationLayer } from "./AssetAnnotationLayer";
import { AssetPreview } from "./AssetView";
import { IconExpand, IconMessage } from "./icons";

/**
 * The width an HTML asset lays out at inline: a desktop window, drawn scaled
 * down to the chat column, so a page made for a screen shows whole instead of
 * cropped to a column-wide slice of its layout.
 */
const PAGE_WIDTH = 1440;

/**
 * Pictures' pixel sizes by URL, once one has loaded: the transcript mounts a
 * row again as it scrolls, and the card then takes its final box at once
 * instead of growing a second time.
 */
const pictureSizes = new Map<string, { width: number; height: number }>();

/** A picture's box until it loads: a desktop screenshot's 16:10. */
const PICTURE_GUESS = { width: 16, height: 10 };

/**
 * An asset the answer produced or named, shown in place under it, so the file
 * is looked at where it was talked about instead of behind a chip. The row
 * above names it, Open full size gives it the Assets tab, and Annotate
 * comments on it right here.
 *
 * A picture fills the card's width in its own shape, so a screenshot reads
 * here without opening it. A page keeps its desktop window's 16:10 and a
 * recording 16:9: the transcript measures its rows, and a box that grew as
 * it loaded would move everything under it. A picture's box starts at a
 * screenshot's 16:10 and settles once, on load.
 */
export function InlineAssetCard({
  sessionId,
  path,
}: {
  sessionId: string;
  path: string;
}) {
  const files = useCachedSessionAssets(sessionId);
  const asset = useOpenAsset();
  const [annotating, setAnnotating] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const measure = () =>
      setBox((current) =>
        current?.width === element.clientWidth &&
        current.height === element.clientHeight
          ? current
          : { width: element.clientWidth, height: element.clientHeight },
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // A file deleted since: the chip-less answer should not show a broken box.
  if (files && !files.some((file) => file.path === path)) return null;
  const file = assetFileFor(path, files ?? []);
  const kind = assetPreviewKind(path);
  const name = path.split("/").pop() || path;
  const page = kind === "html";
  const picture = kind === "image";
  const scale =
    page && box && box.width < PAGE_WIDTH ? box.width / PAGE_WIDTH : 1;
  return (
    <figure {...stylex.props(styles.figure)} data-inline-asset={path}>
      {/* Above the file, never over it: a framed page takes the pointer, so
          the chat cannot reveal a control on hover there. */}
      <figcaption {...stylex.props(styles.caption)}>
        <span {...stylex.props(styles.name)} title={path}>
          {name}
        </span>
        {canAnnotateAsset(kind) && (
          <Tooltip label={annotating ? "Stop annotating" : "Annotate"}>
            <Button
              variant="ghost"
              size="sm"
              icon={<IconMessage size={20} />}
              aria-pressed={annotating}
              aria-label={
                annotating ? `Stop annotating ${name}` : `Annotate ${name}`
              }
              onClick={() => setAnnotating(!annotating)}
            />
          </Tooltip>
        )}
        <Tooltip label="Open full size">
          <Button
            variant="ghost"
            size="sm"
            icon={<IconExpand size={20} />}
            aria-label={`Open ${name} full size`}
            onClick={() => asset.open(path)}
          />
        </Tooltip>
      </figcaption>
      {picture ? (
        <InlinePicture sessionId={sessionId} file={file} preview={previewRef}>
          {annotating && (
            <AssetAnnotationLayer
              sessionId={sessionId}
              path={path}
              preview={previewRef}
              onExit={() => setAnnotating(false)}
            />
          )}
        </InlinePicture>
      ) : (
        <div
          ref={boxRef}
          {...stylex.props(styles.box, page ? styles.page : styles.video)}
        >
          {scale < 1 && box ? (
            <div
              // Out of flow: the 1440px page must not size the card, or the
              // card's aspect ratio grows with its own content.
              {...stylex.props(styles.scaledPage)}
              style={{
                width: PAGE_WIDTH,
                height: box.height / scale,
                transform: `scale(${scale})`,
              }}
            >
              <AssetPreview
                ref={previewRef}
                sessionId={sessionId}
                file={file}
              />
            </div>
          ) : (
            <AssetPreview ref={previewRef} sessionId={sessionId} file={file} />
          )}
          {annotating && (
            <AssetAnnotationLayer
              sessionId={sessionId}
              path={path}
              preview={previewRef}
              onExit={() => setAnnotating(false)}
            />
          )}
        </div>
      )}
    </figure>
  );
}

/**
 * A picture at the card's width in its own shape, capped short of a screen:
 * a tall one narrows to the cap instead of running past it, and a small one
 * keeps its own width rather than blowing up. Pressing it opens the
 * lightbox.
 */
function InlinePicture({
  sessionId,
  file,
  preview,
  children,
}: {
  sessionId: string;
  file: SessionAssetFile;
  /** The picture's root, which an annotation layer reads. */
  preview: RefObject<HTMLDivElement | null>;
  /** The annotation layer, over the picture. */
  children?: ReactNode;
}) {
  const src = sessionAssetPreviewUrl(sessionId, file);
  const [size, setSize] = useState(() => pictureSizes.get(src) ?? null);
  const frame = size ?? PICTURE_GUESS;
  return (
    <div
      {...stylex.props(styles.box, styles.picture)}
      style={{
        aspectRatio: `${frame.width} / ${frame.height}`,
        // As wide as the cap lets a picture of this shape be, so a tall one
        // narrows instead of letterboxing, and never past its own pixels.
        maxWidth: `min(${size ? `${size.width}px` : "100%"}, calc(var(--picture-cap) * ${frame.width} / ${frame.height}))`,
      }}
    >
      <div ref={preview} {...stylex.props(styles.pictureStage)}>
        <MediaButton
          xstyle={styles.zoom}
          aria-label={`Zoom ${file.path}`}
          onClick={(event) =>
            openLightbox(
              [
                {
                  kind: "image",
                  src,
                  sessionTitle: file.path,
                  description: file.description,
                },
              ],
              0,
              event.currentTarget,
            )
          }
        >
          <img
            src={src}
            alt={file.path}
            {...stylex.props(styles.pictureImage)}
            onLoad={(event) => {
              const { naturalWidth: width, naturalHeight: height } =
                event.currentTarget;
              if (!width || !height) return;
              pictureSizes.set(src, { width, height });
              setSize((current) =>
                current?.width === width && current.height === height
                  ? current
                  : { width, height },
              );
            }}
          />
        </MediaButton>
      </div>
      {children}
    </div>
  );
}

const styles = stylex.create({
  figure: { margin: 0, width: "100%" },
  caption: {
    display: "flex",
    minHeight: controlHeight.md,
    alignItems: "center",
    gap: space.s2,
    paddingBottom: space.s4,
    paddingLeft: space.s4,
  },
  name: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  box: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.card,
    backgroundColor: color.panel,
    ["cornerShape"]: corner.squircle,
  },
  page: { aspectRatio: inlineAssetScale.pageAspect },
  video: {
    aspectRatio: inlineAssetScale.videoAspect,
    maxHeight: {
      default: inlineAssetScale.mediaCap,
      [media.phone]: inlineAssetScale.mediaCapPhone,
    },
  },
  picture: {
    "--picture-cap": {
      default: inlineAssetScale.mediaCap,
      [media.phone]: inlineAssetScale.mediaCapPhone,
    },
    width: "100%",
    outlineWidth: inlineAssetScale.half,
    outlineStyle: "solid",
    outlineColor: inlineAssetScale.mediaEdge,
    outlineOffset: inlineAssetScale.halfIn,
  },
  /** A size container, so the picture fits the box its own shape set. */
  pictureStage: {
    containerType: "size",
    display: "flex",
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  zoom: { maxHeight: "100%", maxWidth: "100%" },
  pictureImage: {
    display: "block",
    maxHeight: "100cqh",
    maxWidth: "100cqw",
    objectFit: "contain",
  },
  scaledPage: {
    position: "absolute",
    top: 0,
    left: 0,
    display: "flex",
    transformOrigin: "top left",
    flexDirection: "column",
  },
});
