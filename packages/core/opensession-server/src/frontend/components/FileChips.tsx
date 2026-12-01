import React from "react";
import { extBadge, formatBytes, type FileAttachment } from "../lib/images";
import type { PendingFileProgress } from "../lib/attachments";
import * as stylex from "@stylexjs/stylex";
import { media } from "../ui/tokens.stylex";
import { fileChip, FileChipRemove } from "../ui/file-chip";
import { SkeletonBar } from "../ui/state";
import {
  color,
  motion,
  opacity,
  space,
  stroke,
  tint,
} from "../ui/tokens.stylex";

const breathe = stylex.keyframes({ "50%": { opacity: 0.5 } });

const styles = stylex.create({
  /** A card still being read: it breathes like every skeleton. */
  pulse: {
    animationName: breathe,
    animationDuration: motion.breath,
    animationTimingFunction: motion.breathEase,
    animationIterationCount: "infinite",
  },
  clip: { overflow: "hidden" },
  badgeLoading: { backgroundColor: color.hover },
  badgeUploading: { opacity: opacity.glyphMuted },
  numeric: { fontVariantNumeric: "tabular-nums" },
  /** The bar along the card's foot, so the chip keeps its resting height. */
  track: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    height: stroke.bar,
    backgroundColor: tint.fg8,
  },
  fill: {
    display: "block",
    height: "100%",
    backgroundColor: color.accent,
    transitionProperty: { default: "width", [media.reducedMotion]: "none" },
    transitionDuration: motion.long,
    transitionTimingFunction: motion.ease,
  },
  /** Before the first byte lands: a fifth of the bar, breathing. */
  fillWaiting: { width: "20%" },
});

interface Props {
  files: FileAttachment[];
  onRemove: (index: number) => void;
  disabled?: boolean;
  /** Files still on their way to disk: a ghost card each, in the row where
   *  they will land. See ImageThumbs for why they are shown at all. */
  pending?: number;
  /** Name and progress for each pending card, when the caller tracks them. */
  progress?: PendingFileProgress[];
  onRemovePending?: (index: number) => void;
}

/** Removable preview cards for non-image file attachments (staged to disk server-side). */
export function FileChips({
  files,
  onRemove,
  disabled,
  pending = 0,
  progress,
  onRemovePending,
}: Props) {
  if (files.length === 0 && pending < 1) return null;
  const cancelButton = (i: number) => {
    return (
      onRemovePending && (
        <FileChipRemove
          label="Cancel file upload"
          onClick={() => onRemovePending(i)}
          disabled={disabled}
        />
      )
    );
  };
  return (
    <div {...stylex.props(fileChip.row)}>
      {files.map((f, i) => (
        <div
          key={i}
          {...stylex.props(fileChip.card, fileChip.removable)}
          title={f.name}
        >
          <span {...stylex.props(fileChip.badge)}>{extBadge(f.name)}</span>
          <span {...stylex.props(fileChip.meta)}>
            <span {...stylex.props(fileChip.name)}>{f.name}</span>
            <span {...stylex.props(fileChip.sub)}>Attachment</span>
          </span>
          <FileChipRemove
            label="Remove file"
            onClick={() => onRemove(i)}
            disabled={disabled}
          />
        </div>
      ))}
      {/* The card it will become, named from the start: the badge and name
          are known the moment you pick the file, and a multi-gigabyte upload
          is minutes of waiting that should say how far along it is. The bar
          runs along the card's foot so the chip keeps its resting height. */}
      {Array.from({ length: pending }, (_, i) => {
        const upload = progress?.[i];
        if (!upload)
          return (
            <div
              key={`staging-${i}`}
              {...stylex.props(fileChip.card, fileChip.removable, styles.pulse)}
            >
              <span {...stylex.props(fileChip.badge, styles.badgeLoading)} />
              <span {...stylex.props(fileChip.meta)}>
                <SkeletonBar width="6rem" />
                <SkeletonBar line="supporting" width="3rem" />
              </span>
              {cancelButton(i)}
            </div>
          );
        const percent = Math.round(upload.fraction * 100);
        return (
          <div
            key={`staging-${i}`}
            {...stylex.props(fileChip.card, fileChip.removable, styles.clip)}
            title={upload.name}
          >
            <span {...stylex.props(fileChip.badge, styles.badgeUploading)}>
              {extBadge(upload.name)}
            </span>
            <span {...stylex.props(fileChip.meta)}>
              <span {...stylex.props(fileChip.name)}>{upload.name}</span>
              <span {...stylex.props(fileChip.sub, styles.numeric)}>
                {percent > 0
                  ? `${percent}% of ${formatBytes(upload.size)}`
                  : `Uploading ${formatBytes(upload.size)}…`}
              </span>
            </span>
            <span
              role="progressbar"
              aria-label={`Uploading ${upload.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              {...stylex.props(styles.track)}
            >
              <span
                {...stylex.props(
                  styles.fill,
                  percent === 0 && [styles.fillWaiting, styles.pulse],
                )}
                style={percent > 0 ? { width: `${percent}%` } : undefined}
              />
            </span>
            {cancelButton(i)}
          </div>
        );
      })}
    </div>
  );
}
