import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { video } from "../../lib/onboarding.stylex";
import { videoNameFromSrc } from "../../lib/video-player";
import { corner, radius, shadow } from "../../ui/tokens.stylex";
import { VideoPlayer, type VideoPlayerCorners } from "./VideoPlayer";

/**
 * A video given a stage of its own (the media viewer, an open asset): the
 * app's player in the video's own shape, as large as the stage allows. The
 * stage must be a size container (`containerType: "size"`), which the
 * player's width reads. `lifted` stands it off a scrim the way a photo is.
 */
export function StageVideo({
  src,
  name = videoNameFromSrc(src),
  corners,
  autoPlay = false,
  startAt,
  lifted = false,
}: {
  src: string;
  name?: string;
  corners: VideoPlayerCorners;
  autoPlay?: boolean;
  /** Where to start, in seconds. */
  startAt?: number;
  lifted?: boolean;
}) {
  const [ratio, setRatio] = useState(16 / 9);
  return (
    <div
      // The shadow sits on this box: the player clips its own corners, and
      // a shadow of its own with them.
      {...stylex.props(styles.box, lifted && styles.lifted)}
      // SAFETY: a custom property is valid inline CSS React passes through;
      // only CSSProperties lacks an index for it.
      style={{ "--video-ratio": String(ratio) } as React.CSSProperties}
    >
      <VideoPlayer
        src={src}
        name={name}
        corners={corners}
        autoPlay={autoPlay}
        startAt={startAt}
        onAspect={setRatio}
        className={stylex.props(styles.player).className}
        style={{ aspectRatio: String(ratio) }}
      />
    </div>
  );
}

const styles = stylex.create({
  box: { flexShrink: 0, width: video.viewerWidth },
  lifted: {
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    boxShadow: shadow.ringMd,
  },
  player: { width: "100%" },
});
