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
  alsoJoined,
  fullDate,
  messageTime,
  reactedLabel,
  reactionLook,
  replySummary,
  timeAgo,
  type ReactionLook,
} from "../../lib/channel-messages";
import { errorMessage } from "../../lib/error-message";
import { copyToClipboard } from "../../lib/share-link";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../../ui/focus-styles";
import { classString, sx } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  layer,
  shadow,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import {
  channelMessageMarker,
  channelScale,
  repliesMarker,
} from "../../lib/channels.stylex";
import { ListRow } from "../../ui/list-row";
import { ReactionChip } from "../../ui/reaction-chip";
import { ContextMenu, MENU_ICON, Menu } from "../../ui/menu";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import {
  IconCopy,
  IconDotsVertical,
  IconArrowRight,
  IconHeadphones,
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
import {
  noteEmojiUse,
  useEmojiHistory,
  useSkinTone,
} from "../../lib/emoji-frequent-pref";
import { withSkinTone } from "../../lib/emoji-skin";
import { frequentEmoji, parseHistory } from "../../lib/emoji-frequent";
import { useCustomEmoji } from "../../lib/custom-emoji";
import type { EmojiEntry } from "../../lib/emoji";
import { PersonPopover } from "./PersonCard";
import { RichAttachments, RichBlocks } from "./RichContent";
import { SlackInlineText, SlackText } from "./SlackText";
import { huddleLength } from "../../../shared/slack-huddle";

const JUMP_GLYPH = <IconArrowRight size={22} />;
const HUDDLE_GLYPH = <IconHeadphones size={20} aria-hidden />;
/** Slack's quick reactions, first in a message's long-press menu. */
const QUICK_REACTIONS: ReadonlyArray<readonly [name: string, char: string]> = [
  ["+1", "\u{1F44D}"],
  ["heart", "\u2764\uFE0F"],
  ["joy", "\u{1F602}"],
  ["eyes", "\u{1F440}"],
  ["tada", "\u{1F389}"],
  ["white_check_mark", "\u2705"],
];

/** Slack's hover bar: your three most used emoji, one click each. */
function HoverReactions({
  onReact,
}: {
  onReact: (name: string, look?: ReactionLook) => void;
}) {
  const history = useEmojiHistory();
  const custom = useCustomEmoji();
  const tone = useSkinTone();
  const pick = (entry: EmojiEntry) => {
    noteEmojiUse(entry);
    const toned = withSkinTone(entry, tone);
    onReact(toned.name, reactionLook(toned));
  };
  return frequentEmoji(parseHistory(history), 3, custom).map((entry) => (
    <Tooltip key={entry.name} label={`:${withSkinTone(entry, tone).name}:`}>
      <ListRow
        variant="bare"
        aria-label={`React with :${entry.name}:`}
        xstyle={[styles.hoverReaction, focusStyles.ringInset]}
        onClick={() => pick(entry)}
      >
        {entry.url ? (
          <img src={entry.url} alt="" {...stylex.props(styles.customEmoji)} />
        ) : (
          withSkinTone(entry, tone).char
        )}
      </ListRow>
    </Tooltip>
  ));
}

function Reactions({
  reactions,
  onToggle,
  onAdd,
}: {
  reactions: MessageReaction[];
  onToggle?: (reaction: MessageReaction) => void;
  onAdd?: (name: string, look?: ReactionLook) => void;
}) {
  return (
    <div {...stylex.props(styles.reactions)}>
      {reactions.map((r) => {
        const label = reactedLabel(r);
        return (
          // Slack's hover on a reaction: who reacted with it.
          <Tooltip key={r.name} label={label} multiline={label.length > 32}>
            <ReactionChip
              aria-label={reactedLabel(r, { withEmoji: true })}
              mine={!!r.mine}
              disabled={!onToggle}
              onClick={() => onToggle?.(r)}
              count={r.count}
              glyph={
                r.url ? (
                  <img
                    src={r.url}
                    alt=""
                    {...stylex.props(styles.customEmoji)}
                  />
                ) : (
                  r.emoji || `:${r.name}:`
                )
              }
            />
          </Tooltip>
        );
      })}
      {onAdd && (
        // Slack's trailing pill: one more reaction without the hover bar,
        // as tall as the ReactionChips beside it.
        <EmojiPicker
          side="bottom"
          align="start"
          onPick={(entry) => onAdd(entry.name, reactionLook(entry))}
          trigger={
            <ListRow
              aria-label="Add reaction"
              variant="bare"
              xstyle={[styles.addReaction, focusStyles.ringInset]}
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
    <div {...stylex.props(styles.file)}>
      <span {...stylex.props(styles.fileName)}>{file.name}</span>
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
    <div {...stylex.props(styles.files)}>
      {files.map((file, index) =>
        file.video ? (
          <MessageVideo key={index} file={file} video={file.video} />
        ) : file.thumb ? (
          <div key={index} {...stylex.props(styles.file)}>
            <span {...stylex.props(styles.fileName)}>{file.name}</span>
            <a
              href={file.permalink}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${file.name}`}
              onClick={(event) => openImage(event, file)}
              {...stylex.props(styles.picture)}
            >
              <img
                src={fileSrc(file.thumb)}
                alt={file.name}
                loading="lazy"
                width={file.width}
                height={file.height}
                {...stylex.props(styles.pictureImage)}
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
    <div ref={box} {...stylex.props(styles.editor)}>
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
  onReact?: (name: string, look?: ReactionLook) => void;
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
  const tone = useSkinTone();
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
            // Option+click marks the conversation unread from here, as in
            // Slack; a click on a link or control inside keeps its own job.
            onClickCapture={(event) => {
              if (!event.altKey || !onMarkUnread || message.pending) return;
              if (
                event.target instanceof Element &&
                event.target.closest("a,button,[role=button],input,textarea")
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              onMarkUnread();
            }}
            {...sx(
              [
                styles.row,
                channelMessageMarker,
                head ? styles.rowHead : styles.rowFollow,
                (threadOpen || editing || highlight) && styles.rowLit,
                message.pending && styles.rowPending,
              ],
              className,
            )}
          />
        }
      >
        <div {...stylex.props(styles.gutter)}>
          {head && person ? (
            <PersonPopover
              userId={person}
              name={message.userName}
              avatarUrl={message.avatarUrl}
              trigger={
                <ListRow
                  variant="bare"
                  xstyle={[styles.avatarButton, focusStyles.ringInset]}
                />
              }
            >
              <UserAvatar
                name={message.userName}
                image={message.avatarUrl}
                size={36}
                style={{ borderRadius: radius.sm }}
              />
            </PersonPopover>
          ) : head ? (
            <UserAvatar
              name={message.userName}
              image={message.avatarUrl}
              size={36}
              xstyle={styles.avatar}
              style={{ borderRadius: radius.sm }}
            />
          ) : (
            <Tooltip label={fullDate(message.ts)}>
              <span {...stylex.props(styles.gutterTime)}>
                {messageTime(message.ts).replace(/\s?[AP]M$/i, "")}
              </span>
            </Tooltip>
          )}
        </div>
        <div {...stylex.props(styles.body)}>
          {head && (
            <div {...stylex.props(styles.head)}>
              {person ? (
                <PersonPopover
                  userId={person}
                  name={message.userName}
                  avatarUrl={message.avatarUrl}
                  trigger={
                    <ListRow
                      variant="bare"
                      xstyle={[
                        styles.inlineButton,
                        styles.author,
                        focusStyles.ringInset,
                      ]}
                    />
                  }
                >
                  {message.userName}
                </PersonPopover>
              ) : (
                <span {...stylex.props(styles.authorText)}>
                  {message.userName}
                </span>
              )}
              {message.isBot && <span {...stylex.props(styles.app)}>App</span>}
              {onJump ? (
                // Slack opens a result from its time, as a link to it.
                <ListRow
                  onClick={onJump}
                  variant="bare"
                  xstyle={[
                    styles.inlineButton,
                    styles.time,
                    styles.jumpTime,
                    focusStyles.ringInset,
                  ]}
                >
                  {messageTime(message.ts)}
                </ListRow>
              ) : (
                <Tooltip label={fullDate(message.ts)}>
                  <span {...stylex.props(styles.time)}>
                    {messageTime(message.ts)}
                  </span>
                </Tooltip>
              )}
            </div>
          )}
          {message.pinned && (
            <div {...stylex.props(styles.pinned)}>
              {PINNED_GLYPH}
              Pinned
            </div>
          )}
          {inThread && (
            <div {...stylex.props(styles.note)}>Replied in a thread</div>
          )}
          {message.broadcast && (
            <div {...stylex.props(styles.note)}>Replied to a thread</div>
          )}
          {message.event ? (
            <span {...stylex.props(styles.joined)}>
              <span {...stylex.props(styles.joinedName)}>
                {message.userName}
              </span>{" "}
              <SlackInlineText text={message.event} />
              {/[.!?]$/.test(message.event) ? "" : "."}
            </span>
          ) : message.joined ? (
            <span {...stylex.props(styles.joined)}>
              <span {...stylex.props(styles.joinedName)}>
                {message.userName}
              </span>{" "}
              joined the channel.
              {message.joinedOthers?.length
                ? ` ${alsoJoined(message.joinedOthers)}`
                : ""}
            </span>
          ) : editing && onSaveEdit && onCancelEdit ? (
            <MessageEditor
              source={message.source ?? ""}
              onSave={onSaveEdit}
              onCancel={onCancelEdit}
            />
          ) : (
            <>
              {(message.text || !!message.rich?.length) && (
                <LongText>
                  <SlackText text={message.text} rich={message.rich} />
                </LongText>
              )}
              {message.edited && (
                <span {...stylex.props(styles.note)}>(edited)</span>
              )}
            </>
          )}
          {message.huddle && <HuddleCard huddle={message.huddle} />}
          {!!message.blocks?.length && (
            <LongText>
              <RichBlocks blocks={message.blocks} />
            </LongText>
          )}
          {!!message.files?.length && (
            <Files files={message.files} onOpenImage={onOpenImage} />
          )}
          {!!message.attachments?.length && (
            <LongText>
              <RichAttachments attachments={message.attachments} />
            </LongText>
          )}
          {!!message.reactions?.length && (
            <Reactions
              reactions={message.reactions}
              onToggle={onReact && ((r) => onReact(r.name, r))}
              onAdd={onReact}
            />
          )}
          {onOpenThread && replies > 0 && (
            <ListRow
              onClick={onOpenThread}
              variant="bare"
              xstyle={[styles.replies, repliesMarker, focusStyles.ringInset]}
            >
              {!!message.replyUsers?.length && (
                <span {...stylex.props(styles.replyFaces)} aria-hidden>
                  {message.replyUsers.map((user, index) => (
                    <UserAvatar
                      key={index}
                      name={user.name}
                      image={user.avatarUrl}
                      size={24}
                      style={{ borderRadius: radius.sm }}
                    />
                  ))}
                </span>
              )}
              <span {...stylex.props(styles.replyCount)}>
                {replySummary(message)}
              </span>
              {message.latestReply && (
                <span {...stylex.props(styles.replyLast)}>
                  Last reply {timeAgo(message.latestReply)}
                </span>
              )}
              <span {...stylex.props(styles.replyView)}>View thread</span>
            </ListRow>
          )}
        </div>
        {!editing && !message.pending && (
          <div
            // The floating popup's paper and ring, so a tinted theme tints it
            // the way it tints menus. Hidden bars take no taps, or they would
            // cover the text above.
            {...stylex.props(styles.actionBar)}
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
            {onReact && <HoverReactions onReact={onReact} />}
            {onReact && (
              <EmojiPicker
                side="bottom"
                tooltip="Add reaction…"
                onPick={(entry) => onReact(entry.name, reactionLook(entry))}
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
          <ContextMenu.Group className={classString(styles.quickReactions)}>
            {QUICK_REACTIONS.map(([base, plain]) => {
              const { name, char } = withSkinTone(
                { name: base, char: plain },
                tone,
              );
              return (
                <ContextMenu.Item
                  key={base}
                  aria-label={`React with :${name}:`}
                  onClick={() => {
                    onReact(name, { emoji: char });
                    const entry = emojiByChar(plain);
                    if (entry) noteEmojiUse(entry);
                  }}
                  xstyle={styles.quickReaction}
                >
                  {char}
                </ContextMenu.Item>
              );
            })}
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

// The message row's hover and focus reveal its gutter time, the add-
// reaction pill and the action bar (a touch screen shows the pill and uses a
// long press for the rest), through `channelMessageMarker`.
/** Slack's huddle card: whether it is still going or how long it ran, and
 *  the faces of who joined. Its thread holds what was said and shared. */
function HuddleCard({
  huddle,
}: {
  huddle: NonNullable<ChannelMessage["huddle"]>;
}) {
  const live = huddle.endedAt === undefined;
  const more = huddle.count - huddle.people.length;
  return (
    <div {...stylex.props(styles.huddle)}>
      <span {...stylex.props(styles.huddleGlyph, live && styles.huddleLive)}>
        {HUDDLE_GLYPH}
      </span>
      <span {...stylex.props(styles.huddleText)}>
        <span {...stylex.props(styles.huddleTitle)}>
          {live ? "Huddle happening now" : "Huddle ended"}
        </span>
        <span {...stylex.props(styles.huddleMeta)}>
          {live
            ? `Started ${new Date(huddle.startedAt * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
            : `Lasted ${huddleLength(huddle.startedAt, huddle.endedAt ?? huddle.startedAt).toLowerCase()}`}
          {huddle.count > 0 &&
            ` · ${huddle.count} ${huddle.count === 1 ? "person" : "people"}`}
        </span>
      </span>
      {huddle.people.length > 0 && (
        <span {...stylex.props(styles.huddleFaces)} aria-hidden>
          {huddle.people.map((person, index) => (
            <UserAvatar
              key={index}
              name={person.name}
              image={person.avatarUrl}
              size={24}
              style={{ borderRadius: radius.sm }}
            />
          ))}
          {more > 0 && (
            <span {...stylex.props(styles.huddleMore)}>+{more}</span>
          )}
        </span>
      )}
    </div>
  );
}

/**
 * Slack folds a very long message, or an app's long card, to its first
 * screenful with "Show more".
 * The text keeps its height cap until opened; the toggle shows only when
 * the text runs past it.
 */
function LongText({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || open || typeof ResizeObserver === "undefined") return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);
  return (
    <>
      <div
        ref={box}
        {...stylex.props(
          !open && styles.folded,
          !open && long && styles.fading,
        )}
      >
        {children}
      </div>
      {(long || open) && (
        <ListRow
          variant="bare"
          aria-expanded={open}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(!open);
          }}
          xstyle={[styles.foldToggle, focusStyles.ringInset]}
        >
          {open ? "Show less" : "Show more"}
        </ListRow>
      )}
    </>
  );
}

const styles = stylex.create({
  pinned: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  pinnedGlyph: { color: color.yellow },
  reactions: {
    marginTop: space.s6,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
  },
  customEmoji: { width: space.s16, height: space.s16 },
  /** Slack's trailing pill: one more reaction, as tall as the chips. */
  addReaction: {
    display: "inline-flex",
    height: { default: space.s24, [media.phone]: controlHeight.md },
    width: "auto",
    alignItems: "center",
    borderRadius: radius.pill,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.lineStrong },
    },
    backgroundColor: color.hover,
    paddingInline: space.s8,
    paddingBlock: 0,
    color: color.dim,
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    // ui-audit-keep: Slack's add-reaction pill waits for the message hover; touch always shows it.
    opacity: {
      default: 0,
      [media.touch]: 1,
      [stylex.when.ancestor(":focus-within", channelMessageMarker)]: 1,
      [stylex.when.ancestor(":hover", channelMessageMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
  },
  file: { display: "flex", flexDirection: "column", gap: space.s4 },
  fileName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  files: {
    marginTop: space.s4,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  picture: {
    display: "block",
    cursor: "zoom-in",
    width: "fit-content",
    maxWidth: channelScale.pictureMaxWidth,
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
  },
  pictureImage: {
    display: "block",
    height: "auto",
    maxHeight: channelScale.pictureMaxHeight,
    width: "auto",
    maxWidth: "100%",
    objectFit: "contain",
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  editor: { marginTop: space.s4, marginBottom: space.s4 },
  row: {
    position: "relative",
    display: "flex",
    gap: space.s8,
    paddingInline: space.s20,
    outline: "none",
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.long,
    transitionTimingFunction: motion.ease,
    WebkitTouchCallout: "none",
    userSelect: { default: null, [media.touch]: "none" },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":focus-within": color.hover,
    },
  },
  rowHead: {
    marginTop: space.s4,
    paddingTop: space.s8,
    paddingBottom: space.s4,
  },
  rowFollow: { paddingBlock: space.s2 },
  /** The message a thread, an edit or a jump is about. */
  rowLit: {
    backgroundColor: {
      default: color.yellowSoft,
      ":hover": { default: color.yellowSoft, [media.hover]: color.yellowSoft },
      ":focus-within": color.hover,
    },
  },
  rowPending: { opacity: channelScale.pendingOpacity },
  gutter: { width: controlHeight.lg, flexShrink: 0 },
  avatarButton: {
    marginTop: space.s2,
    display: "flex",
    width: "auto",
    minWidth: 0,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    opacity: {
      default: null,
      ":hover": { default: null, [media.hover]: channelScale.avatarHover },
    },
  },
  avatar: { marginTop: space.s2 },
  /** Slack's gutter time, beside the hovered follow-up message. */
  gutterTime: {
    // ui-audit-keep: Slack's gutter time, shown beside the hovered message.
    visibility: {
      default: "hidden",
      [stylex.when.ancestor(":hover", channelMessageMarker)]: {
        default: "hidden",
        [media.hover]: "visible",
      },
    },
    display: "block",
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.box22,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  body: { minWidth: 0, flex: "1 1 0%" },
  head: { display: "flex", alignItems: "baseline", gap: space.s8 },
  /** A name or a time that is a control: the words alone. */
  inlineButton: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignItems: "flex-start",
    textAlign: "left",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    textDecoration: {
      default: null,
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  author: {
    fontSize: text.body,
    lineHeight: leading.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  authorText: {
    userSelect: "text",
    fontSize: text.body,
    lineHeight: leading.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  app: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    paddingInline: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.dim,
  },
  time: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  jumpTime: {
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.link },
    },
  },
  note: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  /** "3 replies": faces, the count, then when; "View thread" under the
   *  pointer. */
  folded: {
    maxHeight: channelScale.longMessageMaxHeight,
    overflow: "hidden",
  },
  fading: { maskImage: channelScale.longMessageFade },
  foldToggle: {
    marginTop: space.s4,
    alignSelf: "flex-start",
    fontWeight: weight.bold,
    color: color.link,
    borderRadius: radius.sm,
  },
  replies: {
    marginTop: space.s4,
    marginLeft: `calc(-1 * ${space.s4})`,
    display: "flex",
    width: "100%",
    maxWidth: channelScale.repliesMaxWidth,
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.line },
    },
    padding: space.s4,
    fontSize: text.label,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  replyFaces: { display: "flex", alignItems: "center", gap: space.s4 },
  joined: { color: color.dim },
  joinedName: { fontWeight: weight.bold, color: color.fg },
  huddle: {
    marginTop: space.s4,
    display: "flex",
    width: "100%",
    maxWidth: channelScale.repliesMaxWidth,
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
    padding: space.s12,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
  },
  huddleGlyph: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: space.s32,
    height: space.s32,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    color: color.dim,
  },
  huddleLive: { backgroundColor: color.greenSoft, color: color.green },
  huddleText: {
    display: "flex",
    flex: "1 1 0%",
    minWidth: 0,
    flexDirection: "column",
  },
  huddleTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.bold,
    color: color.fg,
  },
  huddleMeta: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  /** Who joined; on a phone the count in the meta line stands in. */
  huddleFaces: {
    display: { default: "flex", [media.phone]: "none" },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  huddleMore: { fontSize: text.label, color: color.dim },
  replyCount: { fontWeight: weight.bold, color: color.link },
  replyLast: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.faint,
    display: {
      default: null,
      [stylex.when.ancestor(":hover", repliesMarker)]: {
        default: null,
        [media.hover]: "none",
      },
    },
  },
  replyView: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.faint,
    display: {
      default: "none",
      [stylex.when.ancestor(":hover", repliesMarker)]: {
        default: "none",
        [media.hover]: "inline",
      },
    },
  },
  /** Slack's action bar over the message's top right corner. */
  actionBar: {
    position: "absolute",
    top: `calc(-1 * ${space.s20})`,
    right: space.s20,
    zIndex: layer.sticky,
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    // Blurred only while it shows. A backdrop filter makes its own GPU
    // layer even at opacity 0, every row carries a bar, and inside the
    // workspace's squircle clip each layer also gets a mask as large as the
    // panel. A long conversation ran past the GPU's tile budget, and in the
    // Mac app whole areas of the window blinked out while hovering.
    backdropFilter: {
      default: "none",
      ":has([data-popup-open])": "var(--popup-blur)",
      [stylex.when.ancestor(":focus-within", channelMessageMarker)]:
        "var(--popup-blur)",
      [stylex.when.ancestor(":hover", channelMessageMarker)]: {
        default: "none",
        [media.hover]: "var(--popup-blur)",
      },
    },
    "--smooth-ring-color": color.floatingRing,
    boxShadow: shadow.ringSm,
    padding: space.s4,
    pointerEvents: {
      default: "none",
      ":has([data-popup-open])": "auto",
      [stylex.when.ancestor(":focus-within", channelMessageMarker)]: "auto",
      [stylex.when.ancestor(":hover", channelMessageMarker)]: {
        default: "none",
        [media.hover]: "auto",
      },
    },
    // ui-audit-keep: Slack's message action bar floats over the row on hover or focus.
    opacity: {
      default: 0,
      ":has([data-popup-open])": 1,
      [stylex.when.ancestor(":focus-within", channelMessageMarker)]: 1,
      [stylex.when.ancestor(":hover", channelMessageMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
  },
  quickReactions: { display: "flex", justifyContent: "space-between" },
  /** An emoji in the hover bar, square like the buttons beside it. */
  hoverReaction: {
    display: "inline-flex",
    width: controlHeight.md,
    height: controlHeight.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    fontSize: text.itemTitle,
  },
  /** A quick reaction: a square glyph, larger on a phone. Passed as the
   *  menu item's xstyle, so it wins over the row's own padding and type. */
  quickReaction: {
    width: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    justifyContent: "center",
    paddingInline: 0,
    paddingBlock: 0,
    fontSize: { default: text.itemTitle, [media.phone]: text.title },
  },
});

const PINNED_GLYPH = (
  <IconPin size={14} dense className={classString(styles.pinnedGlyph)} />
);
