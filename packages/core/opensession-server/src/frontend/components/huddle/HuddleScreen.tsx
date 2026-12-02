import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import {
  color,
  corner,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { huddleScale } from "../../lib/channels.stylex";
import { useEffect, useRef, useState } from "react";
import type { HuddleMember } from "../../lib/types";
import { Button } from "../../ui/button";
import { Modal } from "../../ui/modal";
import { OVERLAY_ACTION_HOST, OverlayAction } from "../../ui/overlay-action";
import { IconExpand } from "../icons";

/** A live stream in a muted, inline video element. */
function StreamVideo({
  stream,
  className,
  label,
}: {
  stream: MediaStream;
  className?: string;
  label: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.srcObject = stream;
    void video.play().catch(() => {});
    return () => {
      video.srcObject = null;
    };
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      aria-label={label}
      className={`${classString(styles.video)} ${className ?? ""}`}
    />
  );
}

/**
 * Whatever is being shared in the huddle: a preview in the dock that opens
 * large, and a picker when more than one person shares. Your own share shows
 * as a small preview so you know what everyone sees.
 */
export function HuddleScreen({
  sharers,
  screens,
  ownScreen,
}: {
  sharers: HuddleMember[];
  screens: Record<string, MediaStream>;
  ownScreen: MediaStream | null;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const visible = sharers.filter((m) => screens[m.peerId]);
  const shown =
    visible.find((m) => m.peerId === picked) ?? visible.at(-1) ?? null;
  const stream = shown ? screens[shown.peerId] : undefined;

  if (!shown || !stream)
    return ownScreen ? (
      <div {...stylex.props(styles.own)}>
        <StreamVideo
          stream={ownScreen}
          label="Your shared screen"
          className={classString(styles.ownVideo)}
        />
        <p {...stylex.props(styles.ownNote)}>
          You're sharing your screen with everyone in the huddle.
        </p>
      </div>
    ) : null;

  const title = `${shown.user}'s screen`;
  return (
    <div {...stylex.props(styles.screen)}>
      <div className={`${OVERLAY_ACTION_HOST} ${classString(styles.preview)}`}>
        <StreamVideo
          stream={stream}
          label={title}
          className={classString(styles.previewVideo)}
        />
        <OverlayAction
          aria-label={`Open ${title} large`}
          icon={<IconExpand size={20} />}
          className={classString(styles.expand)}
          onClick={() => setExpanded(true)}
        />
      </div>
      <div {...stylex.props(styles.sharers)}>
        {visible.length > 1 ? (
          visible.map((m) => (
            <Button
              key={m.peerId}
              size="sm"
              variant="ghost"
              aria-pressed={m.peerId === shown.peerId}
              onClick={() => setPicked(m.peerId)}
            >
              {m.user}
            </Button>
          ))
        ) : (
          <span {...stylex.props(styles.truncate)}>{title}</span>
        )}
      </div>
      <Modal.Root open={expanded} onOpenChange={setExpanded}>
        <Modal.Content width="media">
          <Modal.Header title={title} />
          <StreamVideo
            stream={stream}
            label={title}
            className={classString(styles.largeVideo)}
          />
        </Modal.Content>
      </Modal.Root>
    </div>
  );
}

const styles = stylex.create({
  video: { backgroundColor: huddleScale.screenBackdrop, objectFit: "contain" },
  own: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s2,
  },
  ownVideo: {
    aspectRatio: "16 / 9",
    width: huddleScale.ownPreviewWidth,
    flexShrink: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
  },
  ownNote: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  screen: { display: "flex", flexDirection: "column", gap: space.s6 },
  preview: { position: "relative" },
  previewVideo: {
    aspectRatio: "16 / 9",
    width: "100%",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
  },
  /** Inside the preview's corner rather than hanging off it: the dock is a
   *  card, and an action past its video would sit on the card's edge. The
   *  `:nth-child(n)` lifts these over OverlayAction's own corner offsets,
   *  which its placement-only `xstyle` cannot reach. */
  expand: {
    top: { default: null, ":nth-child(n)": space.s6 },
    right: { default: null, ":nth-child(n)": space.s6 },
  },
  sharers: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
    paddingInline: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  largeVideo: {
    maxHeight: huddleScale.largeVideoMaxHeight,
    width: "100%",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
  },
});
