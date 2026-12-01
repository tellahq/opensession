import { useLayoutEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useCachedSessionAssets } from "../hooks/useApiResources";
import { canAnnotateAsset } from "../lib/asset-annotation";
import { useOpenAsset } from "../lib/open-asset";
import { assetFileFor, assetPreviewKind } from "../lib/asset-preview";
import { Button } from "../ui/button";
import { inlineAssetScale } from "../lib/transcript.stylex";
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
 * An asset the answer produced or named, shown in place under it, so the file
 * is looked at where it was talked about instead of behind a chip. The row
 * above names it, Open full size gives it the Assets tab, and Annotate
 * comments on it right here.
 *
 * The box has a fixed height per kind (a page keeps its desktop window's
 * 16:10): the transcript measures its rows, and a page that grew as it loaded
 * would move everything under it.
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
  const isMedia = kind === "image" || kind === "video";
  const page = kind === "html";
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
      <div
        ref={boxRef}
        {...stylex.props(
          styles.box,
          page
            ? styles.page
            : isMedia
              ? // A picture or a recording: tall enough to read a
                // screenshot, short enough to scroll past.
                styles.media
              : // A document or data file: a page's worth of it.
                styles.document,
        )}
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
            <AssetPreview ref={previewRef} sessionId={sessionId} file={file} />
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
    </figure>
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
    borderRadius: radius.xl,
    backgroundColor: color.panel,
    ["cornerShape"]: corner.squircle,
  },
  page: { aspectRatio: inlineAssetScale.pageAspect },
  media: {
    height: {
      default: inlineAssetScale.mediaHeight,
      [media.phone]: inlineAssetScale.mediaHeightPhone,
    },
  },
  document: {
    height: {
      default: inlineAssetScale.documentHeight,
      [media.phone]: inlineAssetScale.documentHeightPhone,
    },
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
