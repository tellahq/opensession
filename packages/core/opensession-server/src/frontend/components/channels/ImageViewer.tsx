import { useEffect, useEffectEvent, useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { fileSrc, type ChannelMessage } from "../../lib/api/slack-channels";
import { messageImages, stepImage } from "../../lib/channel-images";
import { messageTime, timeAgo } from "../../lib/channel-messages";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import {
  color,
  layer,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowUpRight,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconExpand,
  IconMessage,
  IconX,
} from "../icons";
import { UserAvatar } from "../UserAvatar";

const CLOSE_GLYPH = <IconX size={22} />;
const PREV_GLYPH = <IconChevronLeft size={22} />;
const NEXT_GLYPH = <IconChevronRight size={22} />;
const DOWNLOAD_GLYPH = <IconDownload size={22} />;
const SLACK_GLYPH = <IconArrowUpRight size={22} />;
const ZOOM_GLYPH = <IconExpand size={22} />;
const THREAD_GLYPH = <IconMessage size={22} />;

/**
 * Slack's image view: the picture as large as the conversation column
 * allows, who shared it and where above it, with its thread open in the
 * column on the right. Arrow keys page through the message's images, Esc
 * closes. On a phone it takes the screen, with a way into the thread.
 */
export function ImageViewer({
  message,
  index,
  channelLabel,
  onIndex,
  onClose,
  onOpenThread,
}: {
  message: ChannelMessage;
  index: number;
  channelLabel: string;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** Phone only: leave the picture for its thread. */
  onOpenThread?: () => void;
}) {
  const phone = useIsPhone();
  const [zoomed, setZoomed] = useState(false);
  const images = messageImages(message);
  const file = images[Math.min(index, images.length - 1)];
  const step = (by: number) => {
    setZoomed(false);
    onIndex(stepImage(index, by, images.length));
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(target.tagName))
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    } else if (images.length > 1 && event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (images.length > 1 && event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);
  if (!file?.thumb) return null;
  const src = fileSrc(file.full ?? file.thumb);
  const replies = message.replyCount ?? 0;
  return (
    <div role="dialog" aria-label={file.name} {...stylex.props(styles.root)}>
      <header {...stylex.props(styles.header)}>
        <UserAvatar
          name={message.userName}
          image={message.avatarUrl}
          size={32}
          className={classString(styles.shrink0)}
          style={{ borderRadius: radius.md }}
        />
        <div {...stylex.props(styles.who)}>
          <span {...stylex.props(styles.truncate, styles.name)}>
            {message.userName}
          </span>
          <span {...stylex.props(styles.truncate, styles.where)}>
            {phone
              ? file.name
              : `${timeAgo(message.ts)} at ${messageTime(message.ts)} in ${channelLabel}, ${file.name}`}
          </span>
        </div>
        {onOpenThread && (
          <Button variant="ghost" icon={THREAD_GLYPH} onClick={onOpenThread}>
            {replies
              ? `${replies} ${replies === 1 ? "reply" : "replies"}`
              : "Reply"}
          </Button>
        )}
        {!phone && (
          <Tooltip label={zoomed ? "Fit to window" : "Actual size"}>
            <Button
              variant="ghost"
              size="md"
              icon={ZOOM_GLYPH}
              aria-label={zoomed ? "Fit to window" : "Actual size"}
              aria-pressed={zoomed}
              onClick={() => setZoomed(!zoomed)}
            />
          </Tooltip>
        )}
        {file.download && (
          <Tooltip label="Download">
            <Button
              variant="ghost"
              size="md"
              icon={DOWNLOAD_GLYPH}
              aria-label={`Download ${file.name}`}
              render={<a href={fileSrc(file.download)} download={file.name} />}
            />
          </Tooltip>
        )}
        {!phone && file.permalink && (
          <Tooltip label="Open in Slack">
            <Button
              variant="ghost"
              size="md"
              icon={SLACK_GLYPH}
              aria-label="Open in Slack"
              render={
                <a href={file.permalink} target="_blank" rel="noreferrer" />
              }
            />
          </Tooltip>
        )}
        <Tooltip label="Close">
          <Button
            variant="ghost"
            size="md"
            icon={CLOSE_GLYPH}
            aria-label="Close"
            onClick={onClose}
          />
        </Tooltip>
      </header>
      <div
        {...stylex.props(
          styles.stage,
          zoomed ? styles.stageZoomed : styles.stageFit,
        )}
      >
        <img
          key={src}
          src={src}
          alt={file.name}
          {...stylex.props(
            styles.picture,
            zoomed ? styles.pictureZoomed : styles.pictureFit,
          )}
        />
      </div>
      {images.length > 1 && (
        <div {...stylex.props(styles.pager)}>
          <Button
            variant="ghost"
            size="md"
            icon={PREV_GLYPH}
            aria-label="Previous image"
            onClick={() => step(-1)}
          />
          <span {...stylex.props(styles.count)}>
            {index + 1} of {images.length}
          </span>
          <Button
            variant="ghost"
            size="md"
            icon={NEXT_GLYPH}
            aria-label="Next image"
            onClick={() => step(1)}
          />
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  /** Over the conversation column, edge to edge. */
  root: {
    position: "absolute",
    inset: 0,
    zIndex: layer.float,
    display: "flex",
    flexDirection: "column",
    backgroundColor: color.page,
  },
  header: {
    display: "flex",
    minHeight: channelScale.viewerHeaderMin,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s12,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
    paddingBlock: space.s8,
    paddingRight: space.s8,
    paddingLeft: { default: space.s20, [media.phone]: space.s12 },
  },
  shrink0: { flexShrink: 0 },
  who: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: { fontSize: text.label, fontWeight: weight.strong, color: color.fg },
  where: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
  stage: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    backgroundColor: color.panel,
  },
  stageZoomed: { overflow: "auto" },
  stageFit: {
    alignItems: "center",
    justifyContent: "center",
    padding: { default: space.s24, [media.phone]: space.s8 },
  },
  picture: { display: "block" },
  pictureZoomed: { margin: "auto", maxWidth: "none" },
  pictureFit: { maxHeight: "100%", maxWidth: "100%", objectFit: "contain" },
  /** Previous, which one of how many, next. */
  pager: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.dividerSoft,
    paddingTop: space.s6,
    paddingBottom: channelScale.viewerPagerBottom,
  },
  count: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
});
