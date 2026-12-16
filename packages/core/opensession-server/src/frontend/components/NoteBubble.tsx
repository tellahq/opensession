import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useRef, useState } from "react";
import { markThreadSeenApi } from "../lib/api";
import {
  needsSeenMark,
  seenByLabel,
  sendThreadToSession,
  taggedReceipts,
} from "../lib/comment-threads";
import { usePeople } from "../lib/people";
import { noteSurface } from "../lib/tinted-surface";
import type { CommentThread } from "../lib/types";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { CommentThreadView, commentTime } from "./comments/CommentThreadView";
import { IconCheck } from "./icons";
import { UserAvatar } from "./UserAvatar";
import { useCurrentUser } from "./UserPicker";
import { transcriptRail } from "../lib/transcript.stylex";
import {
  color,
  corner,
  geometry,
  leading,
  opacity,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  /** A note is a transcript block like any other: the centered reading
   *  column the turns and cards use, and the same 8px / 24px rhythm. */
  note: {
    position: "relative",
    marginInline: "auto",
    marginTop: space.s8,
    marginBottom: space.s24,
    width: "100%",
    maxWidth: geometry.sessionColumn,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s16,
    paddingBlock: space.s14,
  },
  folded: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  foldedCheck: { flexShrink: 0, color: color.faint },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  author: { fontWeight: weight.strong, color: color.fg },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  noShrink: { flexShrink: 0 },
  show: { marginInlineStart: "auto", flexShrink: 0 },
  /** A comment body sits under its author's name, past the avatar. */
  indent: { paddingLeft: transcriptRail.avatarIndent },
  column: { display: "flex", flexDirection: "column" },
  seen: {
    display: "flex",
    width: "fit-content",
    maxWidth: "100%",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  faces: { display: "flex", flexShrink: 0 },
  faceOverlap: { marginInlineEnd: `-${space.s4}` },
  unseen: { opacity: opacity.disabled },
  tag: { flexShrink: 0, fontSize: text.meta, fontWeight: weight.strong },
  comments: { gap: space.s12 },
  comment: { gap: space.s4 },
  commentHead: { display: "flex", alignItems: "center", gap: space.s8 },
  commentAuthor: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  commentText: {
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
});

/**
 * A team note in the session transcript: a comment thread with no passage,
 * sitting in the timeline where it was posted. People talk to each other
 * here; the agent's run never sees it (src/server/comment-threads.ts). The
 * deliberate yellow tint keeps it from being mistaken for a prompt or an
 * answer.
 *
 * It takes replies, @-mentions, an assignee and a resolve state like any
 * thread. A resolved note folds to one line so the timeline stays readable.
 * When the newest comment @-tags people, a read receipt under it says which
 * of them have seen it.
 */
export function NoteBubble({
  thread,
  sessionId,
}: {
  thread: CommentThread;
  /** Absent in read-only hosts (the sub-agent pane): no actions, no replies. */
  sessionId?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const root = thread.comments[0]!;
  const folded = thread.status === "resolved" && !expanded;
  const ref = useRef<HTMLDivElement>(null);
  useMarkSeen(ref, thread, folded ? undefined : sessionId);

  return (
    <div
      ref={ref}
      // A note is a transcript block like any other, so it takes the same
      // centered reading column the turns and cards use (mx-auto +
      // --session-col) and the same mt-2/mb-6 rhythm.
      {...stylex.props(styles.note)}
      style={{ background: noteSurface("transparent") }}
      data-note-thread={thread.id}
    >
      {folded ? (
        <div {...stylex.props(styles.folded)}>
          <IconCheck size={20} {...stylex.props(styles.foldedCheck)} />
          <UserAvatar name={root.user} size={18} />
          <span {...stylex.props(styles.truncate)}>
            <span {...stylex.props(styles.author)}>{root.user}</span>
            {" · "}
            {root.text.replace(/\s+/g, " ")}
          </span>
          <span {...stylex.props(styles.meta, styles.noShrink)}>
            {commentTime(root.ts)}
            {thread.comments.length > 1
              ? ` · ${thread.comments.length - 1} ${thread.comments.length === 2 ? "reply" : "replies"}`
              : ""}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setExpanded(true)}
            xstyle={styles.show}
          >
            Show
          </Button>
        </div>
      ) : sessionId ? (
        <CommentThreadView
          thread={thread}
          sessionId={sessionId}
          rootLabel={<NoteTag />}
          onSendToSession={(t) => sendThreadToSession(sessionId, t)}
          onResolved={() => setExpanded(false)}
          footer={<NoteSeen thread={thread} />}
        />
      ) : (
        <ReadOnlyNote thread={thread} />
      )}
    </div>
  );
}

/** How long a note must stay on screen before it counts as seen. */
const SEEN_DWELL_MS = 1000;

/**
 * Send my read receipt once the note has been on screen for a moment, in a
 * visible tab. Only when the newest comment tags me and my last receipt
 * predates it, so scrolling past any other note costs nothing.
 */
function useMarkSeen(
  ref: React.RefObject<HTMLDivElement | null>,
  thread: CommentThread,
  sessionId: string | undefined,
) {
  const me = useCurrentUser();
  const people = usePeople();
  const owed = !!sessionId && needsSeenMark(thread, me, people);
  // One request per newest comment, even while its echo is in flight.
  const sentFor = useRef<string | null>(null);
  const latestKey = `${thread.comments.at(-1)?.id}:${thread.comments.length}`;

  useEffect(() => {
    const node = ref.current;
    if (!owed || !sessionId || !node || sentFor.current === latestKey) return;
    if (typeof IntersectionObserver === "undefined") return;
    let onScreen = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(timer);
      if (!onScreen || document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        sentFor.current = latestKey;
        markThreadSeenApi(sessionId, thread.id, me).catch(() => {
          sentFor.current = null;
        });
      }, SEEN_DWELL_MS);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const viewport = entry.rootBounds?.height ?? window.innerHeight;
        // Half the note, or half the screen for a note taller than it.
        onScreen =
          entry.isIntersecting &&
          (entry.intersectionRatio >= 0.5 ||
            entry.intersectionRect.height >= viewport / 2);
        settle();
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 1] },
    );
    observer.observe(node);
    document.addEventListener("visibilitychange", settle);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", settle);
    };
  }, [owed, sessionId, thread.id, me, latestKey, ref]);
}

/**
 * The read receipt under a note: which of the people the newest comment tags
 * have seen it. Faded avatars are the ones who have not yet.
 */
function NoteSeen({ thread }: { thread: CommentThread }) {
  const people = usePeople();
  const receipts = taggedReceipts(thread, people);
  if (!receipts.length) return null;
  const seen = receipts
    .filter((r) => r.seenAt !== undefined)
    .map((r) => r.name);
  const waiting = receipts
    .filter((r) => r.seenAt === undefined)
    .map((r) => r.name);
  const parts = [
    seen.length ? `Seen by ${seenByLabel(seen)}` : "",
    waiting.length ? `Not seen by ${seenByLabel(waiting)}` : "",
  ].filter(Boolean);
  return (
    <div {...stylex.props(styles.indent)}>
      <Tooltip
        multiline
        side="bottom"
        align="start"
        label={
          <span {...stylex.props(styles.column)}>
            {receipts.map((r) => (
              <span key={r.name}>
                {r.name} ·{" "}
                {r.seenAt === undefined ? "not seen" : commentTime(r.seenAt)}
              </span>
            ))}
          </span>
        }
      >
        <div
          {...stylex.props(styles.seen)}
          tabIndex={0}
          aria-label={parts.join(". ")}
        >
          <span {...stylex.props(styles.faces)}>
            {receipts.slice(0, 3).map((r, i, shown) => (
              <span
                key={r.name}
                {...stylex.props(
                  i < shown.length - 1 && styles.faceOverlap,
                  r.seenAt === undefined && styles.unseen,
                )}
              >
                <UserAvatar name={r.name} size={14} />
              </span>
            ))}
          </span>
          <span {...stylex.props(styles.truncate)}>{parts.join(" · ")}</span>
        </div>
      </Tooltip>
    </div>
  );
}

function NoteTag() {
  return (
    <span
      {...stylex.props(styles.tag)}
      style={{ color: "var(--yellow)" }}
      title="Only the team sees this note"
    >
      Note
    </span>
  );
}

function ReadOnlyNote({ thread }: { thread: CommentThread }) {
  return (
    <div {...stylex.props(styles.column, styles.comments)}>
      {thread.comments.map((comment, index) => (
        <div key={comment.id} {...stylex.props(styles.column, styles.comment)}>
          <div {...stylex.props(styles.commentHead)}>
            <UserAvatar name={comment.user} size={20} />
            <span {...stylex.props(styles.commentAuthor)}>{comment.user}</span>
            {index === 0 && <NoteTag />}
            <span {...stylex.props(styles.meta)}>
              {commentTime(comment.ts)}
            </span>
          </div>
          <div {...stylex.props(styles.indent, styles.commentText)}>
            {comment.text}
          </div>
        </div>
      ))}
    </div>
  );
}
