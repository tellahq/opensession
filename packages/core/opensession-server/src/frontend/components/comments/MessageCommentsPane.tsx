import { useEffect } from "react";
import * as stylex from "@stylexjs/stylex";
import { createThreadApi } from "../../lib/api";
import { fetchReactionsApi } from "../../lib/api/threads";
import { sendThreadToSession } from "../../lib/comment-threads";
import { errorMessage } from "../../lib/error-message";
import {
  closeMessageComments,
  messageExcerpt,
  openMessageComments,
  publishMessageReactions,
  publishMessageThreads,
  useMessageThreads,
  useOpenMessageComments,
  type OpenMessageComments,
} from "../../lib/message-comments";
import type { CommentThread } from "../../lib/types";
import { useSessionSocket } from "../../hooks/useSessionSocket";
import { Button } from "../../ui/button";
import { ListRow } from "../../ui/list-row";
import { cn } from "../../ui/cn";
import { SELECTABLE } from "../../ui/dialog-styles";
import { focusStyles } from "../../ui/focus-styles";
import { ResponsiveDialog, SheetIconButton } from "../../ui/sheet";
import { reviewRow } from "../../lib/review-row";
import { commentQuoteMarker, reviewSize } from "../../lib/review.stylex";
import {
  color,
  corner,
  layer,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { IconChevronDown, IconChevronLeft, IconX } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { getCurrentUser } from "../UserPicker";
import { CommentComposer } from "./CommentComposer";
import { CommentThreadView } from "./CommentThreadView";

/**
 * The comments on one message, beside the conversation: the message quoted at
 * the top, the thread under it, and arrows to step through every message that
 * has comments. A side conversation among people; the agent reads it only
 * when someone mentions it.
 *
 * Mounted once per session viewer. It also keeps the session's message
 * comments and reactions in lib/message-comments.ts, which the rows read.
 */
export function MessageCommentsPane({
  sessionId,
  threads,
  containerRef,
  isPhone,
}: {
  sessionId: string;
  threads: CommentThread[];
  /** The transcript scroller, to bring a message into view. */
  containerRef: React.RefObject<HTMLElement | null>;
  isPhone: boolean;
}) {
  useEffect(() => {
    publishMessageThreads(sessionId, threads);
  }, [sessionId, threads]);
  useSessionReactions(sessionId);
  const open = useOpenMessageComments();
  const commented = useMessageThreads(sessionId);
  const target = open?.sessionId === sessionId ? open : null;

  // Leaving the session closes its pane.
  useEffect(() => () => closeMessageComments(), [sessionId]);

  if (!target) return null;
  const thread =
    commented.find((t) => t.anchor?.entryId === target.entryId) ?? null;
  const index = commented.findIndex(
    (t) => t.anchor?.entryId === target.entryId,
  );
  const step = (delta: number) => {
    const next =
      commented[
        index < 0 ? (delta > 0 ? 0 : commented.length - 1) : index + delta
      ];
    if (!next?.anchor) return;
    revealMessage(containerRef.current, next.anchor.entryId);
    openMessageComments({
      sessionId,
      entryId: next.anchor.entryId,
      excerpt: next.anchor.exact,
      author: next.anchor.by ?? "Message",
    });
  };

  const body = (
    <PaneBody
      sessionId={sessionId}
      target={target}
      thread={thread}
      onReveal={() => revealMessage(containerRef.current, target.entryId)}
    />
  );
  const nav = (
    <div {...stylex.props(styles.nav)}>
      <Tooltip label="Previous commented message">
        <Button
          variant="ghost"
          size="sm"
          aria-label="Previous commented message"
          icon={<IconChevronDown size={20} {...stylex.props(styles.up)} />}
          disabled={commented.length === 0 || index === 0}
          onClick={() => step(-1)}
        />
      </Tooltip>
      <Tooltip label="Next commented message">
        <Button
          variant="ghost"
          size="sm"
          aria-label="Next commented message"
          icon={<IconChevronDown size={20} />}
          disabled={
            commented.length === 0 ||
            (index >= 0 && index === commented.length - 1)
          }
          onClick={() => step(1)}
        />
      </Tooltip>
    </div>
  );

  if (isPhone)
    return (
      <ResponsiveDialog
        open
        onClose={closeMessageComments}
        phone
        label="Comments"
        sheetXstyle={styles.sheet}
      >
        <div {...stylex.props(styles.sheetHead)}>
          <h2 {...stylex.props(styles.title, styles.sheetTitle)}>Comments</h2>
          {nav}
          <SheetIconButton aria-label="Close" onClick={closeMessageComments}>
            <IconX />
          </SheetIconButton>
        </div>
        <div {...stylex.props(styles.sheetBody)}>{body}</div>
      </ResponsiveDialog>
    );

  return (
    <aside
      aria-label="Comments"
      data-comment-card
      {...stylex.props(styles.pane)}
    >
      <div {...stylex.props(styles.paneHead)}>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Close comments"
          icon={<IconChevronLeft size={20} />}
          onClick={closeMessageComments}
        />
        <h2 {...stylex.props(styles.title, styles.paneTitle)}>Comments</h2>
        {nav}
      </div>
      <div {...stylex.props(styles.paneBody)}>{body}</div>
    </aside>
  );
}

function PaneBody({
  sessionId,
  target,
  thread,
  onReveal,
}: {
  sessionId: string;
  target: OpenMessageComments;
  thread: CommentThread | null;
  onReveal: () => void;
}) {
  return (
    <>
      {/* The message, quoted rather than boxed: a rule down its side, its
          author, and its opening lines as plain text. Pressing it brings the
          message into view. */}
      <ListRow
        variant="bare"
        onClick={onReveal}
        {...stylex.props(
          reviewRow.row,
          styles.quote,
          focusStyles.ringInset,
          commentQuoteMarker,
        )}
      >
        <span
          className={cn(SELECTABLE, stylex.props(styles.quoteAuthor).className)}
        >
          <UserAvatar name={target.author} size={18} />
          {target.author}
        </span>
        <span {...stylex.props(styles.quoteText)}>
          {messageExcerpt(target.excerpt) || "Message"}
        </span>
      </ListRow>
      {thread ? (
        <CommentThreadView
          key={thread.id}
          thread={thread}
          sessionId={sessionId}
          autoFocusReply
          onSendToSession={(t) => {
            sendThreadToSession(sessionId, t);
            closeMessageComments();
          }}
        />
      ) : (
        <CommentComposer
          autoFocus
          placeholder="Comment on this message"
          submitLabel="Comment"
          onCancel={closeMessageComments}
          onSubmit={async (text) => {
            try {
              await createThreadApi(sessionId, {
                text,
                user: getCurrentUser(),
                anchor: {
                  entryId: target.entryId,
                  exact: target.excerpt || "Message",
                  prefix: "",
                  suffix: "",
                  whole: true,
                  by: target.author,
                },
              });
              return true;
            } catch (error) {
              toast(errorMessage(error, "Couldn't add the comment"), {
                variant: "error",
              });
              return false;
            }
          }}
        />
      )}
      <p {...stylex.props(styles.note)}>
        Comments are between people. The agent reads them only when someone
        mentions @agent.
      </p>
    </>
  );
}

/** Scroll the conversation to a message and flash it. */
function revealMessage(container: HTMLElement | null, entryId: string) {
  const row = container?.querySelector<HTMLElement>(
    `[data-eid="${CSS.escape(entryId)}"]`,
  );
  if (!row) return;
  row.scrollIntoView({
    block: "center",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
}

/** Load the session's reactions and keep them current from the socket. */
function useSessionReactions(sessionId: string) {
  const { addHandler } = useSessionSocket();
  useEffect(() => {
    let live = true;
    publishMessageReactions(sessionId, {});
    void fetchReactionsApi(sessionId)
      .then((reactions) => {
        if (live) publishMessageReactions(sessionId, reactions);
      })
      .catch(() => {});
    const off = addHandler((msg) => {
      if (msg.type === "message_reactions" && msg.sessionId === sessionId)
        publishMessageReactions(sessionId, msg.reactions);
    });
    return () => {
      live = false;
      off();
    };
  }, [sessionId, addHandler]);
}

const styles = stylex.create({
  sheet: { maxHeight: reviewSize.commentsSheetMax },
  nav: { display: "flex", alignItems: "center", gap: space.s2 },
  up: { rotate: "180deg" },
  sheetHead: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s16,
    paddingBottom: space.s8,
    paddingTop: space.s2,
  },
  title: {
    margin: 0,
    flex: 1,
    fontWeight: weight.strong,
    color: color.fg,
  },
  sheetTitle: { fontSize: text.dialogTitle },
  paneTitle: { fontSize: text.itemTitle },
  // SheetBody's scroller, with the pane's own padding.
  sheetBody: {
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    display: "flex",
    flex: 1,
    flexDirection: "column",
    gap: space.s12,
    paddingInline: space.s16,
    paddingBottom: reviewSize.commentsSheetBottom,
  },
  pane: {
    position: "absolute",
    insetBlock: space.s8,
    right: space.s8,
    zIndex: layer.shellOverlay,
    display: "flex",
    width: reviewSize.commentsPaneWidth,
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
    boxShadow: shadow.ringMd,
  },
  paneHead: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    paddingInline: space.s12,
    paddingTop: space.s12,
    paddingBottom: space.s8,
  },
  paneBody: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s12,
    overflowY: "auto",
    paddingInline: space.s16,
    paddingBottom: space.s16,
  },
  // The message, quoted: a rule down its side, no wash of its own.
  quote: {
    flexDirection: "column",
    gap: space.s4,
    borderRadius: 0,
    borderStyle: "solid",
    borderWidth: 0,
    borderLeftWidth: stroke.double,
    borderColor: {
      default: color.line,
      ":hover": { default: color.line, [media.hover]: color.lineStrong },
    },
    paddingBlock: space.s2,
    paddingRight: 0,
    paddingLeft: space.s12,
    backgroundColor: {
      default: null,
      ":is([aria-current])": color.selected,
    },
    minHeight: 0,
  },
  quoteAuthor: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  quoteText: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", commentQuoteMarker)]: {
        default: color.dim,
        [media.hover]: color.fg,
      },
    },
    transitionProperty: "color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  note: {
    margin: 0,
    fontSize: text.meta,
    color: color.faint,
    fontWeight: weight.regular,
  },
});
