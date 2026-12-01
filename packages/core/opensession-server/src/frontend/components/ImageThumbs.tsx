import React from "react";
import type { ImageAttachmentComment } from "../lib/image-attachment-comment";
import type { ImageRegion } from "../lib/image-region-comment";
import {
  openLightbox,
  type ImageRegionAnnotation,
  type LightboxItem,
} from "../lib/media-lightbox";
import { IconX } from "./icons";
import * as stylex from "@stylexjs/stylex";
import { thumb } from "../lib/composer.stylex";
import {
  color,
  corner,
  motion,
  radius,
  space,
  stroke,
  tint,
} from "../ui/tokens.stylex";
import { MediaButton } from "../ui/media-button";
import { OVERLAY_ACTION_HOST, OverlayAction } from "../ui/overlay-action";

const breathe = stylex.keyframes({ "50%": { opacity: 0.5 } });

const styles = stylex.create({
  mediaCorner: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  row: {
    marginBottom: space.s8,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  item: { position: "relative", lineHeight: 0 },
  pending: { position: "relative" },
  image: {
    height: thumb.height,
    width: "auto",
    maxWidth: thumb.maxWidth,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: tint.line60,
    objectFit: "cover",
  },
  /** The shape the picture will take, in the place it will take it. */
  placeholder: {
    height: thumb.height,
    width: thumb.placeholderWidth,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.lineStrong,
    backgroundColor: color.hover,
    animationName: breathe,
    animationDuration: motion.breath,
    animationTimingFunction: motion.breathEase,
    animationIterationCount: "infinite",
  },
});

/** The preview spreads the overlay action's marker beside its own style. */
const host = (style: stylex.StyleXStyles) =>
  `${OVERLAY_ACTION_HOST} ${stylex.props(style).className ?? ""}`;

interface Props {
  /** Attached images as `data:` URLs. */
  images: string[];
  onRemove: (index: number) => void;
  comments?: ImageAttachmentComment[];
  /** Add or edit a region comment in the draft that owns these attachments. */
  onComment?: (
    index: number,
    region: ImageRegion,
    text: string,
    keepOpen: boolean,
    existing?: ImageRegionAnnotation,
  ) => void | Promise<void>;
  onDeleteComment?: (
    index: number,
    annotation: ImageRegionAnnotation,
  ) => void | Promise<void>;
  disabled?: boolean;
  /**
   * Images still on their way to disk. A paste is not attached until its
   * upload lands, which during a slow load is seconds of a composer that looks
   * like it ignored you — so each one stands here as a ghost tile until its
   * picture replaces it.
   */
  pending?: number;
  onRemovePending?: (index: number) => void;
}

/** Removable thumbnail row for pasted/dropped image attachments. */
export function ImageThumbs({
  images,
  onRemove,
  comments = [],
  onComment,
  onDeleteComment,
  disabled,
  pending = 0,
  onRemovePending,
}: Props) {
  if (images.length === 0 && pending < 1) return null;
  return (
    <div {...stylex.props(styles.row)}>
      {images.map((src, i) => (
        <div key={i} className={host(styles.item)}>
          <MediaButton
            // The radius is only visible through the focus ring, which has to
            // follow the thumbnail's corner rather than cut across it.
            xstyle={styles.mediaCorner}
            onClick={(event) =>
              openLightbox(
                images.map((image, imageIndex) => {
                  const item: LightboxItem = {
                    kind: "image",
                    src: image,
                    regionAnnotations: comments
                      .filter((comment) => comment.imageIndex === imageIndex)
                      .map(({ id, region, text }) => ({ id, region, text })),
                  };
                  if (onComment) {
                    item.onRegionComment = ({
                      region,
                      text,
                      keepOpen,
                      existing,
                    }) =>
                      onComment(imageIndex, region, text, keepOpen, existing);
                  }
                  if (onDeleteComment) {
                    item.onDeleteRegionComment = (annotation) =>
                      onDeleteComment(imageIndex, annotation);
                  }
                  return item;
                }),
                i,
                event.currentTarget,
              )
            }
            aria-label="Open image preview"
          >
            <img src={src} alt="" {...stylex.props(styles.image)} />
          </MediaButton>
          <OverlayAction
            icon={<IconX size={20} />}
            onClick={() => onRemove(i)}
            disabled={disabled}
            aria-label="Remove image"
            title="Remove image"
          />
        </div>
      ))}
      {/* The shape the picture will take, in the place it will take it: the
          app's skeleton language (a bordered block that breathes) rather than
          a spinner, which in this product means an agent is working. 100px is
          a 16:9 screenshot at this height, so the common paste barely moves
          when the real thumbnail lands. */}
      {Array.from({ length: pending }, (_, i) => (
        <div key={`staging-${i}`} className={host(styles.pending)}>
          <div {...stylex.props(styles.placeholder)} />
          {onRemovePending && (
            <OverlayAction
              icon={<IconX size={20} />}
              onClick={() => onRemovePending(i)}
              disabled={disabled}
              aria-label="Cancel image upload"
              title="Cancel image upload"
            />
          )}
        </div>
      ))}
    </div>
  );
}
