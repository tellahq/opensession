import { toggleReactionApi } from "../../lib/api/threads";
import { errorMessage } from "../../lib/error-message";
import {
  messageExcerpt,
  openMessageComments,
  publishMessageReactions,
  REACTION_EMOJI,
  threadPeople,
  useMessageCommentsSession,
  useMessageReactions,
  useMessageThread,
} from "../../lib/message-comments";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { sx } from "../../ui/sx";
import { Menu } from "../../ui/menu";
import { ReactionChip } from "../../ui/reaction-chip";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { IconMessage, IconReactionAdd } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { getCurrentUser } from "../UserPicker";
import {
  color,
  controlHeight,
  media,
  space,
  text,
} from "../../ui/tokens.stylex";

/**
 * Comment on a whole message, and react to it: the two actions every message
 * in a conversation offers (a person's turn, the agent's answer, a thread
 * card). A comment opens a side conversation among people that the agent
 * only joins when someone mentions it; see MessageCommentsPane.
 */

/** What the pane quotes for a message: its author and opening text. */
export interface MessageRef {
  entryId: string;
  author: string;
  text: string;
}

export function openCommentsFor(sessionId: string, message: MessageRef): void {
  openMessageComments({
    sessionId,
    entryId: message.entryId,
    excerpt: messageExcerpt(message.text),
    author: message.author,
  });
}

function toggle(sessionId: string, entryId: string, emoji: string) {
  void toggleReactionApi(sessionId, {
    entryId,
    emoji,
    user: getCurrentUser(),
  })
    .then((reactions) => publishMessageReactions(sessionId, reactions))
    .catch((error) =>
      toast(errorMessage(error, "Couldn't add the reaction"), {
        variant: "error",
      }),
    );
}

/** The emoji row inside a menu: one tap reacts, a second takes it back. */
function ReactionItems({
  sessionId,
  entryId,
}: {
  sessionId: string;
  entryId: string;
}) {
  return (
    <div {...stylex.props(styles.reactions)} role="group" aria-label="React">
      {REACTION_EMOJI.map((emoji) => (
        <Menu.Item
          key={emoji}
          aria-label={`React ${emoji}`}
          xstyle={styles.reaction}
          onClick={() => toggle(sessionId, entryId, emoji)}
        >
          {emoji}
        </Menu.Item>
      ))}
    </div>
  );
}

/** The pair in a message's action row: add a reaction, comment. Like every
 *  action in that row they are quiet icon Buttons, always shown. */
export function MessageActionButtons({ message }: { message: MessageRef }) {
  const sessionId = useMessageCommentsSession();
  if (!sessionId) return null;
  return (
    <>
      <Menu.Root>
        <Tooltip label="Add reaction">
          <Menu.Trigger
            aria-label="Add reaction"
            render={
              <Button
                variant="quiet"
                size="sm"
                icon={<IconReactionAdd size={20} />}
              />
            }
          />
        </Tooltip>
        <Menu.Popup side="top" align="start" xstyle={styles.reactionMenu}>
          <ReactionItems sessionId={sessionId} entryId={message.entryId} />
        </Menu.Popup>
      </Menu.Root>
      <CommentButton message={message} />
    </>
  );
}

/** Open the comments on a message, as a quiet icon in its action row. */
export function CommentButton({ message }: { message: MessageRef }) {
  const sessionId = useMessageCommentsSession();
  if (!sessionId) return null;
  return (
    <Tooltip label="Comment">
      <Button
        variant="quiet"
        size="sm"
        aria-label="Comment"
        icon={<IconMessage size={20} />}
        onClick={() => openCommentsFor(sessionId, message)}
      />
    </Tooltip>
  );
}

/** React and comment as items in a message's ⋯ menu, for a row that keeps
 *  only its most used actions as icons: the emoji row first, then Comment
 *  unless the row already shows it. Renders nothing outside a session. */
export function MessageMenuItems({
  message,
  comment = true,
}: {
  message: MessageRef;
  comment?: boolean;
}) {
  const sessionId = useMessageCommentsSession();
  if (!sessionId) return null;
  return (
    <>
      <ReactionItems sessionId={sessionId} entryId={message.entryId} />
      <Menu.Separator />
      {comment && (
        <Menu.Item onClick={() => openCommentsFor(sessionId, message)}>
          <IconMessage size={20} {...stylex.props(styles.faint)} />
          Comment
        </Menu.Item>
      )}
    </>
  );
}

/**
 * What a message has gathered, under it: reactions you can add to or take
 * back, and the comment thread as "N replies" with who took part. Renders
 * nothing for a message nobody has reacted to or commented on.
 */
export function MessageThreadSummary({
  message,
  align = "start",
  className,
}: {
  message: MessageRef;
  align?: "start" | "end";
  /** Placement in the row it sits under (a margin, a flex basis). */
  className?: string;
}) {
  const sessionId = useMessageCommentsSession() ?? undefined;
  const thread = useMessageThread(sessionId, message.entryId);
  const reactions = useMessageReactions(sessionId, message.entryId);
  const me = getCurrentUser().trim().toLowerCase();
  const emoji = Object.entries(reactions);
  if (!sessionId || (!thread && emoji.length === 0)) return null;
  const replies = thread ? thread.comments.length : 0;
  const people = thread ? threadPeople(thread) : [];
  return (
    <div {...sx([styles.summary, align === "end" && styles.end], className)}>
      {emoji.map(([glyph, who]) => {
        const mine = who.some((name) => name.trim().toLowerCase() === me);
        return (
          <Tooltip key={glyph} label={who.join(", ")}>
            <ReactionChip
              glyph={glyph}
              count={who.length}
              mine={mine}
              aria-label={`${glyph} ${who.length}, ${who.join(", ")}`}
              onClick={() => toggle(sessionId, message.entryId, glyph)}
            />
          </Tooltip>
        );
      })}
      {thread && (
        <Button
          size="sm"
          variant="quiet"
          onClick={() => openCommentsFor(sessionId, message)}
        >
          <span {...stylex.props(styles.faces)} aria-hidden="true">
            {people.slice(0, 3).map((name, i) => (
              <UserAvatar
                key={name}
                name={name}
                size={16}
                className={
                  i > 0 ? stylex.props(styles.overlap).className : undefined
                }
              />
            ))}
          </span>
          {replies} {replies === 1 ? "comment" : "comments"}
          {thread.status === "resolved" && (
            <span {...stylex.props(styles.faint)}>· Resolved</span>
          )}
        </Button>
      )}
    </div>
  );
}

const styles = stylex.create({
  reactions: { display: "flex", gap: space.s2, padding: space.s2 },
  // One emoji, a square target: 36px, the 44px touch target on a phone.
  reaction: {
    width: { default: controlHeight.lg, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.lg, [media.phone]: controlHeight.touch },
    minHeight: 0,
    justifyContent: "center",
    padding: 0,
    fontSize: text.dialogTitle,
  },
  reactionMenu: { minWidth: 0 },
  faint: { color: color.faint },
  summary: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
  },
  end: { justifyContent: "flex-end" },
  faces: { display: "flex", alignItems: "center" },
  overlap: { marginLeft: `calc(-1 * ${space.s4})` },
});
