import React, { useState } from "react";
import { markdownStyles } from "../../lib/markdown-classes";
import * as stylex from "@stylexjs/stylex";
import {
  askAgentInThreadApi,
  deleteThreadCommentApi,
  editThreadCommentApi,
  replyToThreadApi,
  updateThreadApi,
} from "../../lib/api";
import { AGENT_NAME } from "../../lib/brand";
import { agentIsAnswering } from "../../lib/comment-threads";
import { errorMessage } from "../../lib/error-message";
import { renderMarkdown } from "../../lib/markdown";
import { openLightbox } from "../../lib/media-lightbox";
import { usePeople } from "../../lib/people";
import type { CommentThread, ThreadComment } from "../../lib/types";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { cn } from "../../ui/cn";
import { SELECTABLE } from "../../ui/dialog-styles";
import type { Styles } from "../../ui/sx";
import { Textarea } from "../../ui/input";
import { MediaButton } from "../../ui/media-button";
import { Menu, MENU_ICON } from "../../ui/menu";
import { TextShimmer } from "../../ui/text-shimmer";
import { toast } from "../../ui/toast";
import {
  IconArrowUpRight,
  IconCheck,
  IconDotsHorizontal,
  IconLink,
  IconPencil,
  IconPerson,
  IconSparkle,
  IconTrash,
  IconUndo,
} from "../icons";
import { MarkdownBody } from "../MarkdownBody";
import { MentionText } from "../MentionText";
import { UserAvatar } from "../UserAvatar";
import { useCurrentUser } from "../UserPicker";
import { CommentComposer } from "./CommentComposer";
import { clockOptions } from "../../lib/time";
import { reviewSize } from "../../lib/review.stylex";
import {
  color,
  corner,
  leading,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";

export function commentTime(ts: number): string {
  const d = new Date(ts);
  const time = d.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}

/** Supporting copy stays selectable in unselectable chrome: `selectable` is
 *  the base-global.css hook that opts it back in. */
function selectable(...parts: Styles[]) {
  return { className: cn(SELECTABLE, stylex.props(parts).className) };
}

function same(a?: string, b?: string): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function CommentBody({
  comment,
  sessionId,
}: {
  comment: ThreadComment;
  sessionId: string;
}) {
  return (
    <>
      {comment.text &&
        (comment.agent ? (
          <MarkdownBody
            html={renderMarkdown(comment.text, { sessionId })}
            className={cn(
              "markdown",
              stylex.props(markdownStyles.root, styles.text).className,
            )}
          />
        ) : (
          <div {...stylex.props(styles.text, styles.plainText)}>
            <MentionText text={comment.text} />
          </div>
        ))}
      {!!comment.images?.length && (
        <div {...stylex.props(styles.images)}>
          {comment.images.map((src, index) => (
            <MediaButton
              key={src}
              onClick={(event) =>
                openLightbox(
                  comment.images!.map((image) => ({
                    kind: "image",
                    src: image,
                  })),
                  index,
                  event.currentTarget,
                )
              }
              aria-label="Open image"
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                {...stylex.props(styles.image)}
              />
            </MediaButton>
          ))}
        </div>
      )}
    </>
  );
}

function CommentItem({
  thread,
  comment,
  sessionId,
  label,
  editing,
  setEditing,
  trailing,
}: {
  thread: CommentThread;
  comment: ThreadComment;
  sessionId: string;
  /** A tag beside the name, like "Note" on a timeline thread's opener. */
  label?: React.ReactNode;
  editing: boolean;
  setEditing: (editing: boolean) => void;
  /** The thread's own actions, on the opening comment's row. They include
   *  that comment's edit and delete, so it has no menu of its own. */
  trailing?: React.ReactNode;
}) {
  const me = useCurrentUser();
  const mine = !comment.agent && same(comment.user, me);
  const canDelete = mine || !!comment.agent;

  async function remove() {
    try {
      await deleteThreadCommentApi(sessionId, thread.id, comment.id, me);
    } catch (error) {
      toast(errorMessage(error, "Failed to delete comment"));
    }
  }

  return (
    <div {...stylex.props(styles.comment)} data-comment-id={comment.id}>
      <div {...stylex.props(styles.head)}>
        {!comment.agent && <UserAvatar name={comment.user} size={20} />}
        <span {...selectable(styles.author)}>{comment.user}</span>
        {label}
        <span {...stylex.props(styles.time)}>
          {commentTime(comment.ts)}
          {comment.editedAt ? " · edited" : ""}
        </span>
        {trailing ? (
          <span {...stylex.props(styles.slot, styles.trailing)}>
            {trailing}
          </span>
        ) : (mine || canDelete) && !editing ? (
          <Menu.Root>
            <span {...stylex.props(styles.slot)}>
              <Menu.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Comment actions"
                    icon={<IconDotsHorizontal size={20} />}
                  />
                }
              />
            </span>
            <Menu.Popup align="end">
              {mine && (
                <Menu.Item onClick={() => setEditing(true)}>
                  <IconPencil size={20} {...stylex.props(styles.faint)} />
                  Edit
                </Menu.Item>
              )}
              {mine && <Menu.Separator />}
              <Menu.Item onClick={() => void remove()} tone="danger">
                <IconTrash size={20} />
                Delete
              </Menu.Item>
            </Menu.Popup>
          </Menu.Root>
        ) : null}
      </div>
      {editing ? (
        <EditComment
          initial={comment.text}
          onCancel={() => setEditing(false)}
          onSave={async (text) => {
            try {
              await editThreadCommentApi(
                sessionId,
                thread.id,
                comment.id,
                text,
                me,
              );
              setEditing(false);
              return true;
            } catch (error) {
              toast(errorMessage(error, "Failed to edit comment"));
              return false;
            }
          }}
        />
      ) : (
        <div {...stylex.props(styles.indent)}>
          <CommentBody comment={comment} sessionId={sessionId} />
        </div>
      )}
    </div>
  );
}

function EditComment({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (text: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function save() {
    const text = value.trim();
    if (!text || busy) return;
    if (text === initial) return onCancel();
    setBusy(true);
    await onSave(text).finally(() => setBusy(false));
  }
  return (
    <div {...stylex.props(styles.edit, styles.indent)}>
      <Textarea
        autoFocus
        value={value}
        disabled={busy}
        aria-label="Edit comment"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save();
          }
        }}
        xstyle={styles.editBox}
      />
      <div {...stylex.props(styles.editActions)}>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="primary"
          onClick={() => void save()}
          disabled={busy || !value.trim()}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

/** Quote of the passage a thread points at, for surfaces away from it. */
export function ThreadPassage({
  thread,
  lines = 3,
}: {
  thread: CommentThread;
  /** How many lines of the passage to show before clipping. */
  lines?: 2 | 3;
}) {
  if (!thread.anchor) return null;
  return (
    <blockquote
      {...selectable(styles.passage, lines === 2 && styles.passageShort)}
    >
      {thread.anchor.exact}
    </blockquote>
  );
}

export interface ThreadViewProps {
  thread: CommentThread;
  sessionId: string;
  /** Show the reply box. Margin cards show it only while focused. */
  showReply?: boolean;
  /** Hands the thread to the main session's composer. */
  onSendToSession?: (thread: CommentThread) => void;
  /** Tag beside the opener's name. */
  rootLabel?: React.ReactNode;
  /** Called after resolve, so a host can close its card or sheet. */
  onResolved?: () => void;
  autoFocusReply?: boolean;
  /** Shown under the comments, above the reply box (a note's read receipt). */
  footer?: React.ReactNode;
}

/**
 * One comment thread: the comments, the agent working, the reply box, and
 * the thread's actions. Shared by the margin card, the phone sheet, the
 * comments list and the team note in the timeline.
 */
export function CommentThreadView({
  thread,
  sessionId,
  showReply = true,
  onSendToSession,
  rootLabel,
  onResolved,
  autoFocusReply,
  footer,
}: ThreadViewProps) {
  const me = useCurrentUser();
  const people = usePeople();
  const [editingId, setEditingId] = useState<string | null>(null);
  const resolved = thread.status === "resolved";
  const answering = agentIsAnswering(thread);
  const root = thread.comments[0]!;
  const rootMine = !root.agent && same(root.user, me);

  async function deleteThread() {
    try {
      await deleteThreadCommentApi(sessionId, thread.id, root.id, me);
    } catch (error) {
      toast(errorMessage(error, "Failed to delete comment"));
    }
  }

  async function setStatus(status: "open" | "resolved") {
    try {
      await updateThreadApi(sessionId, thread.id, { status }, me);
      if (status === "resolved") onResolved?.();
    } catch (error) {
      toast(errorMessage(error, "Failed to update comment"));
    }
  }

  async function assign(assignee: string | null) {
    try {
      await updateThreadApi(sessionId, thread.id, { assignee }, me);
      toast(assignee ? `Assigned to ${assignee}` : "Unassigned");
    } catch (error) {
      toast(errorMessage(error, "Failed to assign"));
    }
  }

  async function askAgent() {
    try {
      await askAgentInThreadApi(sessionId, thread.id, me);
    } catch (error) {
      toast(errorMessage(error, "Failed to ask the agent"));
    }
  }

  function copyLink() {
    const url = new URL(window.location.href);
    url.searchParams.set("thread", thread.id);
    void navigator.clipboard
      .writeText(url.toString())
      .then(() => toast("Link copied"));
  }

  const actions = (
    <>
      <Tooltip label={resolved ? "Reopen" : "Resolve"}>
        <Button
          size="sm"
          variant="ghost"
          icon={resolved ? <IconUndo size={20} /> : <IconCheck size={20} />}
          onClick={() => void setStatus(resolved ? "open" : "resolved")}
          aria-label={resolved ? "Reopen" : "Resolve"}
        />
      </Tooltip>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              aria-label="Thread actions"
              icon={<IconDotsHorizontal size={20} />}
            />
          }
        />
        <Menu.Popup align="end">
          {onSendToSession && (
            <Menu.Item onClick={() => onSendToSession(thread)}>
              <IconArrowUpRight size={20} {...stylex.props(styles.faint)} />
              Send to session
            </Menu.Item>
          )}
          <Menu.Item onClick={() => void askAgent()} disabled={answering}>
            <IconSparkle size={20} {...stylex.props(styles.faint)} />
            Ask {AGENT_NAME}
          </Menu.Item>
          <Menu.Item onClick={copyLink}>
            <IconLink size={20} className={MENU_ICON} />
            Copy link
          </Menu.Item>
          {(people.length > 0 || thread.assignee) && (
            <>
              <Menu.Separator />
              {/* Base UI requires a GroupLabel inside a Group (error #31). */}
              <Menu.Group>
                <Menu.GroupLabel>Assign to</Menu.GroupLabel>
                {thread.assignee && (
                  <Menu.Item onClick={() => void assign(null)}>
                    <IconPerson size={20} {...stylex.props(styles.faint)} />
                    Nobody
                  </Menu.Item>
                )}
                {people
                  .filter((p) => !same(p.name, thread.assignee))
                  .map((person) => (
                    <Menu.Item
                      key={person.name}
                      onClick={() => void assign(person.name)}
                    >
                      <UserAvatar name={person.name} size={18} />
                      {same(person.name, me)
                        ? `${person.name} (you)`
                        : person.name}
                    </Menu.Item>
                  ))}
              </Menu.Group>
            </>
          )}
          {rootMine && (
            <>
              <Menu.Separator />
              <Menu.Item onClick={() => setEditingId(root.id)}>
                <IconPencil size={20} {...stylex.props(styles.faint)} />
                Edit
              </Menu.Item>
              <Menu.Item onClick={() => void deleteThread()} tone="danger">
                <IconTrash size={20} />
                Delete thread
              </Menu.Item>
            </>
          )}
        </Menu.Popup>
      </Menu.Root>
    </>
  );

  return (
    <div {...stylex.props(styles.thread)} data-thread-id={thread.id}>
      {(thread.assignee || resolved) && (
        <div {...stylex.props(styles.facts)}>
          {thread.assignee && (
            <span {...stylex.props(styles.assignee)}>
              <UserAvatar name={thread.assignee} size={14} />
              <span {...stylex.props(styles.truncate)}>
                {same(thread.assignee, me)
                  ? "Assigned to you"
                  : `Assigned to ${thread.assignee}`}
              </span>
            </span>
          )}
          {resolved && (
            <span {...stylex.props(styles.resolved)}>
              <IconCheck size={20} />
              Resolved{thread.resolvedBy ? ` by ${thread.resolvedBy}` : ""}
            </span>
          )}
        </div>
      )}
      {thread.comments.map((comment, index) => (
        <CommentItem
          key={comment.id}
          thread={thread}
          comment={comment}
          sessionId={sessionId}
          label={index === 0 ? rootLabel : undefined}
          editing={editingId === comment.id}
          setEditing={(on) => setEditingId(on ? comment.id : null)}
          trailing={index === 0 ? actions : undefined}
        />
      ))}
      {footer}
      {answering && (
        <div {...selectable(styles.answering)} role="status">
          <TextShimmer>{`${AGENT_NAME} is reading the session`}</TextShimmer>
        </div>
      )}
      {thread.comments.some((c) => c.agent) && onSendToSession && !resolved && (
        <div>
          <Button
            variant="soft"
            icon={<IconArrowUpRight size={20} />}
            onClick={() => onSendToSession(thread)}
          >
            Send to session
          </Button>
        </div>
      )}
      {showReply && (
        <CommentComposer
          compact
          autoFocus={autoFocusReply}
          placeholder={resolved ? "Reply to reopen" : "Reply"}
          submitLabel="Reply"
          onSubmit={async (text) => {
            try {
              await replyToThreadApi(sessionId, thread.id, { text, user: me });
              if (resolved)
                await updateThreadApi(
                  sessionId,
                  thread.id,
                  { status: "open" },
                  me,
                );
              return true;
            } catch (error) {
              toast(errorMessage(error, "Failed to reply"));
              return false;
            }
          }}
        />
      )}
    </div>
  );
}

const styles = stylex.create({
  text: {
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  plainText: { whiteSpace: "pre-wrap", overflowWrap: "break-word" },
  images: {
    marginTop: space.s8,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  image: {
    maxHeight: reviewSize.commentImageMax,
    maxWidth: "100%",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    objectFit: "contain",
  },
  comment: { display: "flex", flexDirection: "column", gap: space.s4 },
  head: {
    display: "flex",
    minHeight: reviewSize.commentHeadMin,
    alignItems: "center",
    gap: space.s12,
  },
  author: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  time: {
    flexShrink: 0,
    fontSize: text.meta,
    color: color.faint,
    fontWeight: weight.regular,
  },
  // Holds a comment's "…" trigger, always shown like every row's own action.
  slot: { marginLeft: "auto", display: "flex", flexShrink: 0 },
  trailing: { alignItems: "center", gap: space.s2 },
  faint: { color: color.faint },
  indent: { paddingLeft: space.s32 },
  edit: { display: "flex", flexDirection: "column", gap: space.s8 },
  editBox: { minHeight: reviewSize.commentEditMin },
  editActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s8,
  },
  passage: {
    margin: 0,
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.double,
    borderLeftColor: color.yellow,
    paddingLeft: space.s10,
    fontSize: text.label,
    color: color.dim,
    fontWeight: weight.regular,
  },
  passageShort: { WebkitLineClamp: 2 },
  thread: { display: "flex", flexDirection: "column", gap: space.s12 },
  facts: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s6,
  },
  assignee: {
    display: "inline-flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.fg8,
    paddingBlock: space.s2,
    paddingLeft: space.s4,
    paddingRight: space.s8,
    fontSize: text.meta,
    color: color.dim,
    fontWeight: weight.regular,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  resolved: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s4,
    fontSize: text.meta,
    color: color.faint,
    fontWeight: weight.regular,
  },
  answering: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
    fontWeight: weight.regular,
  },
});
