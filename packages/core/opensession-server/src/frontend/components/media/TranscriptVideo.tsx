import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import {
  openGalleryFrom,
  PLAYER_VIDEO_CLASS,
} from "../../lib/media-lightbox-gallery";
import { video } from "../../lib/onboarding.stylex";
import { videoNameFromSrc } from "../../lib/video-player";
import { media, space } from "../../ui/tokens.stylex";
import { VideoPlayer } from "./VideoPlayer";

/**
 * A video in the transcript, wherever the agent put it (a marker in prose, a
 * message's media row, a tool's result): the app's player in the video's
 * own shape, no taller than the transcript's other media. Its expand control
 * opens the media viewer, browsing everything on screen, unless the caller
 * has somewhere better (the asset the recording was saved as).
 */
export function TranscriptVideo({
  src,
  flush = false,
  expandLabel,
  onExpand = openGalleryFrom,
}: {
  src: string;
  /** No space of its own above and below: a figure spaces its contents. */
  flush?: boolean;
  expandLabel?: string;
  onExpand?: (video: HTMLVideoElement) => void;
}) {
  const [ratio, setRatio] = useState(16 / 9);
  return (
    <VideoPlayer
      src={src}
      name={videoNameFromSrc(src)}
      corners="media"
      videoClassName={PLAYER_VIDEO_CLASS}
      onAspect={setRatio}
      onExpand={onExpand}
      expandLabel={expandLabel}
      className={stylex.props(styles.box, !flush && styles.spaced).className}
      style={
        // SAFETY: a custom property is valid inline CSS React passes
        // through; only CSSProperties lacks an index for it.
        {
          aspectRatio: String(ratio),
          "--video-ratio": String(ratio),
        } as React.CSSProperties
      }
    />
  );
}

const styles = stylex.create({
  box: {
    width: {
      default: video.transcriptWidth,
      [media.phone]: video.transcriptWidthPhone,
    },
  },
  spaced: { marginBlock: space.s6 },
});
