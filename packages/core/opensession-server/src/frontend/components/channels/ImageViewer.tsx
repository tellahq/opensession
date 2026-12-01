import { useEffect, useEffectEvent, useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { fileSrc, type ChannelMessage } from "../../lib/api/slack-channels";
import { messageImages, stepImage } from "../../lib/channel-images";
import { messageTime, timeAgo } from "../../lib/channel-messages";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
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
    <div
      role="dialog"
      aria-label={file.name}
      className="absolute inset-0 z-float flex flex-col bg-surface"
    >
      <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-divider-soft py-2 pr-2 pl-5 phone:pl-3">
        <UserAvatar
          name={message.userName}
          image={message.avatarUrl}
          size={32}
          className="shrink-0 rounded-md"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-label font-semibold text-fg">
            {message.userName}
          </span>
          <span className="truncate text-meta text-dim">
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
        className={cn(
          "flex min-h-0 flex-1 bg-panel",
          zoomed
            ? "overflow-auto"
            : "items-center justify-center p-6 phone:p-2",
        )}
      >
        <img
          key={src}
          src={src}
          alt={file.name}
          className={cn(
            "block",
            zoomed
              ? "m-auto max-w-none"
              : "max-h-full max-w-full object-contain",
          )}
        />
      </div>
      {images.length > 1 && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-t border-divider-soft py-1.5 pb-[max(6px,env(safe-area-inset-bottom))]">
          <Button
            variant="ghost"
            size="md"
            icon={PREV_GLYPH}
            aria-label="Previous image"
            onClick={() => step(-1)}
          />
          <span className="text-meta text-dim tabular-nums">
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
