import { useEffect, useRef, useState } from "react";
import { reminderPresets } from "../../../shared/slack-message-actions";
import { decodeSlackMentions } from "../../../shared/slack-mentions";
import type {
  ChannelMessage,
  MessageReaction,
} from "../../lib/api/slack-channels";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import { fetchPermalink, fileSrc } from "../../lib/api/slack-channels";
import { openLightbox } from "../../lib/media-lightbox";
import {
  fullDate,
  messageTime,
  replySummary,
  timeAgo,
} from "../../lib/channel-messages";
import { errorMessage } from "../../lib/error-message";
import { copyToClipboard } from "../../lib/share-link";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { ReactionChip } from "../../ui/reaction-chip";
import { ContextMenu, MENU_ICON, Menu } from "../../ui/menu";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import {
  IconCopy,
  IconDotsVertical,
  IconArrowRight,
  IconLink,
  IconMail,
  IconForward,
  IconClock,
  IconPin,
  IconMessage,
  IconPencil,
  IconReactionAdd,
  IconShare,
  IconTrash,
} from "../icons";
import { UserAvatar } from "../UserAvatar";
import { ChannelComposer } from "./ChannelComposer";
import { VideoPlayer } from "../media/VideoPlayer";
import { AudioClip, FileCard } from "./MessageFileCards";
import { EmojiPicker } from "./EmojiPicker";
import { emojiByChar } from "../../lib/emoji";
import { noteEmojiUse } from "../../lib/emoji-frequent-pref";
import { PersonPopover } from "./PersonCard";
import { RichAttachments, RichBlocks } from "./RichContent";
import { SlackText } from "./SlackText";

const JUMP_GLYPH = <IconArrowRight size={22} />;
const PINNED_GLYPH = <IconPin size={14} dense className="text-yellow" />;
/** Slack's quick reactions, first in a message's long-press menu. */
const QUICK_REACTIONS: ReadonlyArray<readonly [name: string, char: string]> = [
  ["+1", "\u{1F44D}"],
  ["heart", "\u2764\uFE0F"],
  ["joy", "\u{1F602}"],
  ["eyes", "\u{1F440}"],
  ["tada", "\u{1F389}"],
  ["white_check_mark", "\u2705"],
];

function Reactions({
  reactions,
  onToggle,
  onAdd,
}: {
  reactions: MessageReaction[];
  onToggle?: (reaction: MessageReaction) => void;
  onAdd?: (name: string, emoji?: string) => void;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      {reactions.map((r) => (
        <ReactionChip
          key={r.name}
          title={`:${r.name}:`}
          aria-label={`:${r.name}: ${r.count}`}
          mine={!!r.mine}
          disabled={!onToggle}
          onClick={() => onToggle?.(r)}
          count={r.count}
          glyph={
            r.url ? (
              <img src={r.url} alt="" className="size-4" />
            ) : (
              r.emoji || `:${r.name}:`
            )
          }
        />
      ))}
      {onAdd && (
        // Slack's trailing pill: one more reaction without the hover bar,
        // as tall as the ReactionChips beside it.
        <EmojiPicker
          side="bottom"
          align="start"
          onPick={(entry) => onAdd(entry.name, entry.char)}
          trigger={
            <ListRow
              aria-label="Add reaction"
              // ui-audit-keep: Slack's add-reaction pill; always shown on touch.
              className="inline-flex h-6 min-h-0 w-auto items-center rounded-full border border-transparent bg-hover px-2 py-0 text-dim phone:h-8 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:border-line-strong [@media(hover:none)]:opacity-100"
            >
              <IconReactionAdd size={20} />
            </ListRow>
          }
        />
      )}
    </div>
  );
}

/**
 * A video in a message, played here whole (components/media/VideoPlayer).
 * The box takes the video's own shape, at most 560 wide and 420 tall, so a
 * phone-shot video stands upright.
 */
function MessageVideo({
  file,
  video,
}: {
  file: NonNullable<ChannelMessage["files"]>[number];
  video: string;
}) {
  const [ratio, setRatio] = useState(
    file.width && file.height ? file.width / file.height : 16 / 9,
  );
  return (
    <div className="flex flex-col gap-1">
      <span className="truncate text-meta text-faint">{file.name}</span>
      <VideoPlayer
        src={fileSrc(video)}
        poster={file.thumb ? fileSrc(file.thumb) : undefined}
        name={file.name}
        durationMs={file.durationMs}
        onAspect={setRatio}
        style={{
          aspectRatio: String(ratio),
          width: `min(100%, 560px, ${Math.round(420 * ratio)}px)`,
        }}
      />
    </div>
  );
}

function Files({
  files,
  onOpenImage,
}: {
  files: NonNullable<ChannelMessage["files"]>;
  /** Opens the image viewer at the nth image; else the app's lightbox. */
  onOpenImage?: (index: number) => void;
}) {
  // The message's images, browsed together in the app's lightbox.
  const images = files.flatMap((file) =>
    !file.video && file.thumb
      ? [
          {
            kind: "image" as const,
            src: fileSrc(file.full ?? file.thumb),
            description: file.name,
          },
        ]
      : [],
  );
  const openImage = (event: React.MouseEvent, file: (typeof files)[number]) => {
    // A modified click still opens the file in Slack, in a new tab.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    event.preventDefault();
    const src = fileSrc(file.full ?? file.thumb ?? "");
    const index = Math.max(
      0,
      images.findIndex((image) => image.src === src),
    );
    if (onOpenImage) onOpenImage(index);
    else openLightbox(images, index, event.currentTarget.querySelector("img"));
  };
  return (
    <div className="mt-1 flex flex-col gap-1">
      {files.map((file, index) =>
        file.video ? (
          <MessageVideo key={index} file={file} video={file.video} />
        ) : file.thumb ? (
          <div key={index} className="flex flex-col gap-1">
            <span className="truncate text-meta text-faint">{file.name}</span>
            <a
              href={file.permalink}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${file.name}`}
              onClick={(event) => openImage(event, file)}
              className="block w-fit max-w-[min(100%,480px)] cursor-zoom-in overflow-hidden rounded-lg border border-line"
            >
              <img
                src={fileSrc(file.thumb)}
                alt={file.name}
                loading="lazy"
                width={file.width}
                height={file.height}
                className="block h-auto max-h-90 w-auto max-w-full object-contain"
              />
            </a>
          </div>
        ) : file.audio ? (
          <AudioClip key={index} file={file} audio={file.audio} />
        ) : (
          <FileCard key={index} file={file} />
        ),
      )}
    </div>
  );
}

/**
 * Slack's in-place edit: the composer over the message's own text, with
 * Cancel and Save. Picked people read as "@name" again, so the roster loads
 * first (it is cached after the first composer focus).
 */
function MessageEditor({
  source,
  onSave,
  onCancel,
}: {
  source: string;
  onSave: (text: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [initial, setInitial] = useState<ReturnType<
    typeof decodeSlackMentions
  > | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initial) box.current?.scrollIntoView({ block: "nearest" });
  }, [initial]);
  useEffect(() => {
    let alive = true;
    void fetchSlackUsers().then(
      (users) => alive && setInitial(decodeSlackMentions(source, users)),
    );
    return () => {
      alive = false;
    };
  }, [source]);
  if (!initial) return null;
  return (
    <div ref={box} className="mt-1 mb-1">
      <ChannelComposer
        placeholder="Edit message"
        disabled={false}
        initial={initial}
        onSend={(text) => onSave(text)}
        onCancel={onCancel}
      />
    </div>
  );
}

async function withPermalink(
  channelId: string,
  ts: string,
  use: (url: string) => void,
) {
  await fetchPermalink(channelId, ts)
    .then(({ url }) => use(url))
    .catch((e) =>
      toast(errorMessage(e, "Couldn't get the message link"), {
        variant: "error",
      }),
    );
}

/**
 * One Slack message, laid out as Slack lays it out. The first of a run shows
 * its author's photo and name; a follow-up shows only its time, on hover,
 * where the photo would be. Hovering raises Slack's action bar at the top
 * right (react, reply in thread, copy link, more); on a touch screen, which
 * has no hover, tapping the message raises it.
 */
export function ChannelMessageRow({
  message,
  channelId,
  head,
  onReact,
  onOpenThread,
  threadOpen = false,
  editing = false,
  onEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onMarkUnread,
  onForward,
  onPin,
  onRemind,
  onJump,
  onOpenImage,
  inThread = false,
  highlight = false,
  className,
}: {
  message: ChannelMessage;
  channelId: string;
  head: boolean;
  /** Absent without a Slack grant: reading only. */
  onReact?: (name: string, emoji?: string) => void;
  /** Absent inside a thread. */
  onOpenThread?: () => void;
  /** Opens one of its images in the image viewer. */
  onOpenImage?: (index: number) => void;
  threadOpen?: boolean;
  /** The person's own message is open in the editor. */
  editing?: boolean;
  /** Present for the person's own message: open it in the editor. */
  onEdit?: () => void;
  onSaveEdit?: (text: string) => Promise<boolean>;
  onCancelEdit?: () => void;
  /** Present for the person's own message: delete it, after a confirm. */
  onDelete?: () => void;
  /** In a conversation: leave this message and later ones unread. */
  onMarkUnread?: () => void;
  /** Send it on to another conversation. */
  onForward?: () => void;
  /** Pin it to the conversation, or take the pin off. */
  onPin?: () => void;
  /** Have Slack remind you of it at a time (Unix seconds). */
  onRemind?: (at: number) => void;
  /** A search result: open its conversation at it. */
  onJump?: () => void;
  /** A search result that is a thread reply. */
  inThread?: boolean;
  /** Just opened at: marked for a moment, as Slack does. */
  highlight?: boolean;
  /** Placement, and a corner for a row inside a rounded card. */
  className?: string;
}) {
  const replies = message.replyCount ?? 0;
  // A person (not an app) opens their profile card from their name or face.
  const person =
    !message.isBot && message.userId && /^[UW][A-Z0-9]+$/.test(message.userId)
      ? message.userId
      : undefined;
  const copyLink = () =>
    void withPermalink(channelId, message.ts, (url) =>
      copyToClipboard(url, () => toast("Link copied")),
    );
  // The same actions in More actions and in the menu a right-click or a
  // long press opens, as Slack's phone app does.
  const moreItems = (
    <>
      <Menu.Item
        onClick={() =>
          copyToClipboard(message.text, () => toast("Text copied"))
        }
      >
        <IconCopy size={20} className={MENU_ICON} />
        <Menu.Label>Copy text</Menu.Label>
      </Menu.Item>
      <Menu.Item onClick={copyLink}>
        <IconLink size={20} className={MENU_ICON} />
        <Menu.Label>Copy link</Menu.Label>
      </Menu.Item>
      <Menu.Item
        onClick={() =>
          void withPermalink(channelId, message.ts, (url) =>
            window.open(url, "_blank", "noopener"),
          )
        }
      >
        <IconShare size={20} className={MENU_ICON} />
        <Menu.Label>Open in Slack</Menu.Label>
      </Menu.Item>
      {onForward && (
        <Menu.Item onClick={onForward}>
          <IconForward size={20} className={MENU_ICON} />
          <Menu.Label>Forward message</Menu.Label>
        </Menu.Item>
      )}
      {onPin && (
        <Menu.Item onClick={onPin}>
          <IconPin size={20} className={MENU_ICON} />
          <Menu.Label>
            {message.pinned ? "Unpin from channel" : "Pin to channel"}
          </Menu.Label>
        </Menu.Item>
      )}
      {onRemind && (
        <Menu.SubmenuRoot>
          <Menu.SubmenuTrigger>
            <IconClock size={20} className={MENU_ICON} />
            <Menu.Label>Remind me about this</Menu.Label>
            <Menu.SubmenuArrow />
          </Menu.SubmenuTrigger>
          <Menu.Popup>
            {reminderPresets().map((preset) => (
              <Menu.Item key={preset.label} onClick={() => onRemind(preset.at)}>
                <Menu.Label>{preset.label}</Menu.Label>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.SubmenuRoot>
      )}
      {onMarkUnread && (
        <Menu.Item onClick={onMarkUnread}>
          <IconMail size={20} className={MENU_ICON} />
          <Menu.Label>Mark unread</Menu.Label>
        </Menu.Item>
      )}
      {(onEdit || onDelete) && <Menu.Separator />}
      {onEdit && (
        <Menu.Item onClick={onEdit}>
          <IconPencil size={20} className={MENU_ICON} />
          <Menu.Label>Edit message</Menu.Label>
        </Menu.Item>
      )}
      {onDelete && (
        <Menu.Item onClick={onDelete} tone="danger">
          <IconTrash size={20} />
          <Menu.Label>Delete message</Menu.Label>
        </Menu.Item>
      )}
    </>
  );
  // Focusable without being a tab stop, so a tap on a touch screen selects
  // the message and shows its actions. A long press there opens the menu, so
  // it does not also select text.
  return (
    // A message on its way has no actions yet: Slack has no copy of it.
    <ContextMenu.Root disabled={editing || message.pending}>
      {/* A context menu's trigger is the content it is opened on, so it
          renders the message row itself rather than a control. Not a
          ListRow: that is a button, and a message holds controls of its
          own (the author, reactions, links), so the row is a <div>. */}
      <ContextMenu.Trigger
        render={
          <div
            tabIndex={-1}
            data-ts={message.ts}
            aria-busy={message.pending || undefined}
            className={cn(
              "group relative flex gap-2 px-5 outline-none transition-colors duration-long [-webkit-touch-callout:none] hover:bg-hover focus-within:bg-hover [@media(hover:none)]:select-none",
              head ? "mt-1 pt-2 pb-1" : "py-0.5",
              (threadOpen || editing || highlight) &&
                "bg-yellow-soft hover:bg-yellow-soft",
              message.pending && "opacity-60",
              className,
            )}
          />
        }
      >
        <div className="w-9 shrink-0">
          {head && person ? (
            <PersonPopover
              userId={person}
              name={message.userName}
              avatarUrl={message.avatarUrl}
              trigger={
                <ListRow className="mt-0.5 min-h-0 w-auto rounded-md p-0 hover:opacity-90" />
              }
            >
              <UserAvatar
                name={message.userName}
                image={message.avatarUrl}
                size={36}
                className="rounded-md"
              />
            </PersonPopover>
          ) : head ? (
            <UserAvatar
              name={message.userName}
              image={message.avatarUrl}
              size={36}
              className="mt-0.5 rounded-md"
            />
          ) : (
            <Tooltip label={fullDate(message.ts)}>
              <span
                // ui-audit-keep: Slack's gutter time, shown beside the hovered message.
                className="invisible block text-right text-meta leading-5.5 text-faint tabular-nums group-hover:visible"
              >
                {messageTime(message.ts).replace(/\s?[AP]M$/i, "")}
              </span>
            </Tooltip>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {head && (
            <div className="flex items-baseline gap-2">
              {person ? (
                <PersonPopover
                  userId={person}
                  name={message.userName}
                  avatarUrl={message.avatarUrl}
                  trigger={
                    <ListRow className="min-h-0 w-auto p-0 text-body leading-body font-semibold text-fg hover:underline" />
                  }
                >
                  {message.userName}
                </PersonPopover>
              ) : (
                <span className="select-text text-body leading-body font-semibold text-fg">
                  {message.userName}
                </span>
              )}
              {message.isBot && (
                <span className="rounded-sm bg-hover px-1 text-meta font-medium text-dim">
                  App
                </span>
              )}
              {onJump ? (
                // Slack opens a result from its time, as a link to it.
                <ListRow
                  onClick={onJump}
                  className="min-h-0 w-auto p-0 text-meta text-faint tabular-nums hover:text-link hover:underline"
                >
                  {messageTime(message.ts)}
                </ListRow>
              ) : (
                <Tooltip label={fullDate(message.ts)}>
                  <span className="text-meta text-faint tabular-nums">
                    {messageTime(message.ts)}
                  </span>
                </Tooltip>
              )}
            </div>
          )}
          {message.pinned && (
            <div className="flex items-center gap-1 text-meta text-faint">
              {PINNED_GLYPH}
              Pinned
            </div>
          )}
          {inThread && (
            <div className="text-meta text-faint">Replied in a thread</div>
          )}
          {message.broadcast && (
            <div className="text-meta text-faint">Replied to a thread</div>
          )}
          {editing && onSaveEdit && onCancelEdit ? (
            <MessageEditor
              source={message.source ?? ""}
              onSave={onSaveEdit}
              onCancel={onCancelEdit}
            />
          ) : (
            <>
              {(message.text || !!message.rich?.length) && (
                <SlackText text={message.text} rich={message.rich} />
              )}
              {message.edited && (
                <span className="text-meta text-faint">(edited)</span>
              )}
            </>
          )}
          {!!message.blocks?.length && <RichBlocks blocks={message.blocks} />}
          {!!message.files?.length && (
            <Files files={message.files} onOpenImage={onOpenImage} />
          )}
          {!!message.attachments?.length && (
            <RichAttachments attachments={message.attachments} />
          )}
          {!!message.reactions?.length && (
            <Reactions
              reactions={message.reactions}
              onToggle={onReact && ((r) => onReact(r.name, r.emoji))}
              onAdd={onReact}
            />
          )}
          {onOpenThread && replies > 0 && (
            <ListRow
              onClick={onOpenThread}
              className="group/replies mt-1 -ml-1 w-full max-w-150 items-center gap-2 border border-transparent px-1 py-1 text-label hover:border-line"
            >
              {!!message.replyUsers?.length && (
                <span className="flex gap-1" aria-hidden>
                  {message.replyUsers.map((user, index) => (
                    <UserAvatar
                      key={index}
                      name={user.name}
                      image={user.avatarUrl}
                      size={24}
                      className="rounded-md"
                    />
                  ))}
                </span>
              )}
              <span className="font-bold text-link">
                {replySummary(message)}
              </span>
              {message.latestReply && (
                <span className="truncate text-faint group-hover/replies:hidden">
                  Last reply {timeAgo(message.latestReply)}
                </span>
              )}
              <span className="hidden truncate text-faint group-hover/replies:inline">
                View thread
              </span>
            </ListRow>
          )}
        </div>
        {!editing && !message.pending && (
          <div
            className={cn(
              // The floating popup's paper and ring, so a tinted theme tints
              // it the way it tints menus.
              "absolute -top-5 right-5 z-sticky flex items-center gap-0.5 rounded-lg bg-popup-glass p-1 [backdrop-filter:var(--popup-blur)] [--smooth-ring-color:var(--floating-ring)] smooth-shadow-ring-sm",
              // Hidden bars take no taps, or they would cover the text above.
              // ui-audit-keep: Slack's message hover bar; touch opens the same actions with a long press.
              "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 has-[[data-popup-open]]:pointer-events-auto has-[[data-popup-open]]:opacity-100",
            )}
          >
            {onJump && (
              <Tooltip
                label={inThread ? "Open in thread" : "Open in conversation"}
              >
                <Button
                  variant="ghost"
                  size="md"
                  icon={JUMP_GLYPH}
                  aria-label={
                    inThread ? "Open in thread" : "Open in conversation"
                  }
                  onClick={onJump}
                />
              </Tooltip>
            )}
            {onReact && (
              <EmojiPicker
                side="bottom"
                tooltip="Add reaction…"
                onPick={(entry) => onReact(entry.name, entry.char)}
                trigger={
                  <Button
                    variant="ghost"
                    size="md"
                    icon={<IconReactionAdd size={22} />}
                    aria-label="Add reaction"
                  />
                }
              />
            )}
            {onOpenThread && (
              <Tooltip label="Reply in thread">
                <Button
                  variant="ghost"
                  size="md"
                  icon={<IconMessage size={22} />}
                  aria-label="Reply in thread"
                  onClick={onOpenThread}
                />
              </Tooltip>
            )}
            <Tooltip label="Copy link">
              <Button
                variant="ghost"
                size="md"
                icon={<IconLink size={22} />}
                aria-label="Copy link"
                onClick={copyLink}
              />
            </Tooltip>
            <Menu.Root>
              <Tooltip label="More actions">
                <Menu.Trigger
                  render={
                    <Button
                      variant="ghost"
                      size="md"
                      icon={<IconDotsVertical size={22} />}
                      aria-label="More actions"
                    />
                  }
                />
              </Tooltip>
              <Menu.Popup align="end">{moreItems}</Menu.Popup>
            </Menu.Root>
          </div>
        )}
      </ContextMenu.Trigger>
      <ContextMenu.Popup>
        {onReact && (
          <ContextMenu.Group className="flex justify-between">
            {QUICK_REACTIONS.map(([name, char]) => (
              <ContextMenu.Item
                key={name}
                aria-label={`React with :${name}:`}
                onClick={() => {
                  onReact(name, char);
                  const entry = emojiByChar(char);
                  if (entry) noteEmojiUse(entry);
                }}
                className="size-8 justify-center p-0 text-item-title phone:size-11 phone:text-section-title"
              >
                {char}
              </ContextMenu.Item>
            ))}
          </ContextMenu.Group>
        )}
        {onReact && <ContextMenu.Separator />}
        {onOpenThread && (
          <ContextMenu.Item onClick={onOpenThread}>
            <IconMessage size={20} className={MENU_ICON} />
            <Menu.Label>Reply in thread</Menu.Label>
          </ContextMenu.Item>
        )}
        {moreItems}
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );
}
