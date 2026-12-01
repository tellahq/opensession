import { useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { relativeTime } from "../../lib/api/request";
import type { NotificationKind } from "../../lib/api/notifications";
import {
  INBOX_KIND_RING,
  INBOX_ROW,
  INBOX_ROW_ACTIONS,
  INBOX_ROW_BODY,
  INBOX_ROW_HEAD,
  INBOX_ROW_ITEM,
  INBOX_ROW_LEAD,
  INBOX_ROW_OPEN,
  INBOX_ROW_REASON,
  INBOX_ROW_SUBJECT,
  INBOX_ROW_SUBJECT_GLYPH,
  INBOX_ROW_SUBJECT_TEXT,
  INBOX_ROW_TIME,
  INBOX_SWIPE_DONE,
  INBOX_SWIPE_READ,
  INBOX_SWIPE_ROW,
} from "../../lib/inbox-classes";
import {
  markNotifications,
  openNotification,
  type NotificationThread,
} from "../../lib/notifications";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Tooltip } from "../../ui/tooltip";
import {
  IconAtSign,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconFolder,
  IconEye,
  IconMail,
  IconMessage,
  IconHeadphones,
  IconPeople,
  IconPullRequest,
  IconUndo,
} from "../icons";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { UserAvatar } from "../UserAvatar";

const KIND_ICON: Record<NotificationKind, React.ReactNode> = {
  review_requested: <IconEye dense size={14} />,
  team_review_requested: <IconPeople dense size={14} />,
  review_done: <IconCheckCircle dense size={14} />,
  mention: <IconAtSign dense size={14} />,
  comment: <IconMessage dense size={14} />,
  collaborator: <IconPeople dense size={14} />,
  reminder: <IconClock dense size={14} />,
  huddle: <IconHeadphones dense size={14} />,
};

/** The glyph before the subject's name: what kind of thing it is. */
const SUBJECT_ICON: Record<
  NotificationThread["subject"]["type"],
  React.ReactNode
> = {
  pr: <IconPullRequest dense size={16} />,
  session: <IconMessage dense size={16} />,
  workspace: <IconFolder dense size={16} />,
  reminder: <IconClock dense size={16} />,
};

const SWIPE_PX = 88;
const SWIPE_THRESHOLD = 40;
const SWIPE_AXIS_LOCK = 8;

interface SwipeStyle extends CSSProperties {
  "--swipe-read-w"?: string;
  "--swipe-done-w"?: string;
  "--swipe-x"?: string;
}

/** Follow the finger, with light resistance past the revealed action. */
function swipeOffset(dx: number): number {
  const sign = Math.sign(dx);
  const abs = Math.abs(dx);
  if (abs <= SWIPE_PX) return dx;
  return sign * Math.min(SWIPE_PX + 24, SWIPE_PX + (abs - SWIPE_PX) * 0.18);
}

export function NotificationRow({
  thread,
  onOpen,
  dense = false,
}: {
  thread: NotificationThread;
  /** Runs before the row routes, e.g. to close the popover it sits in. */
  onOpen?: () => void;
  /** The bell's popover: Done is the row's one action, so the title keeps
   *  its width. Opening a row already reads it, and the page has both. */
  dense?: boolean;
}) {
  const icon = KIND_ICON[thread.kind];
  const readLabel = thread.unread ? "Mark as read" : "Mark as unread";
  const toggleRead = () =>
    markNotifications([thread.id], { unread: !thread.unread });
  const toggleDone = () =>
    markNotifications([thread.id], { done: !thread.done });
  const reason = [thread.reason, thread.body].filter(Boolean).join(": ");
  // A pull request is named by where it lives (repo #number); a session's
  // repo adds nothing its title does not, so only what was said shows.
  const body =
    thread.subject.type === "pr"
      ? [thread.subject.context, thread.body].filter(Boolean).join(" · ")
      : thread.body;

  // Phone swipe: right reveals read/unread, left reveals done. A full swipe
  // does it; a partial one leaves the action standing, to tap.
  const [open, setOpen] = useState(0);
  const [dragging, setDragging] = useState(false);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const swiping = useRef(false);
  const offsetRef = useRef(0);
  const rowRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  function paint(offset: number) {
    rowRef.current?.style.setProperty("--swipe-x", `${offset}px`);
    frameRef.current?.style.setProperty(
      "--swipe-read-w",
      `${Math.max(0, offset)}px`,
    );
    frameRef.current?.style.setProperty(
      "--swipe-done-w",
      `${Math.max(0, -offset)}px`,
    );
  }
  function settle(offset: number) {
    offsetRef.current = offset;
    setOpen(offset);
    paint(offset);
  }
  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    swiping.current = false;
    origin.current = { x: touch.clientX - open, y: touch.clientY };
  }
  function onTouchMove(e: TouchEvent) {
    const start = origin.current;
    if (!start || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!swiping.current) {
      if (Math.abs(dx) <= SWIPE_AXIS_LOCK || Math.abs(dx) <= Math.abs(dy))
        return;
      swiping.current = true;
      setDragging(true);
    }
    const offset = swipeOffset(dx);
    offsetRef.current = offset;
    paint(offset);
  }
  function onTouchEnd(e: TouchEvent) {
    const wasSwiping = swiping.current;
    origin.current = null;
    swiping.current = false;
    setDragging(false);
    if (!wasSwiping) return;
    e.preventDefault();
    const offset = offsetRef.current;
    const width = rowRef.current?.clientWidth ?? 390;
    if (Math.abs(offset) > Math.min(width * 0.45, SWIPE_PX + 16)) {
      settle(0);
      if (offset > 0) toggleRead();
      else toggleDone();
      return;
    }
    settle(
      Math.abs(offset) > SWIPE_THRESHOLD ? Math.sign(offset) * SWIPE_PX : 0,
    );
  }

  const rowStyle: SwipeStyle = { "--swipe-x": `${open}px` };
  const frameStyle: SwipeStyle = {
    "--swipe-read-w": `${Math.max(0, open)}px`,
    "--swipe-done-w": `${Math.max(0, -open)}px`,
  };

  return (
    <li className={INBOX_ROW_ITEM}>
      <div ref={frameRef} className={INBOX_SWIPE_ROW} style={frameStyle}>
        <ListRow
          variant="bare"
          type="button"
          className={INBOX_SWIPE_READ}
          data-open={dragging || open > 0 ? "" : undefined}
          tabIndex={-1}
          onClick={() => {
            settle(0);
            toggleRead();
          }}
        >
          <IconMail size={20} />
          <span>{thread.unread ? "Read" : "Unread"}</span>
        </ListRow>
        <ListRow
          variant="bare"
          type="button"
          className={INBOX_SWIPE_DONE}
          data-open={dragging || open < 0 ? "" : undefined}
          tabIndex={-1}
          onClick={() => {
            settle(0);
            toggleDone();
          }}
        >
          {thread.done ? <IconUndo size={20} /> : <IconCheck size={20} />}
          <span>{thread.done ? "Inbox" : "Done"}</span>
        </ListRow>
        <div
          ref={rowRef}
          className={cn(
            INBOX_ROW,
            // A hook for INBOX_ROW_ITEM's separator rules.
            "inbox-row",
            dragging && "phone:transition-none phone:will-change-transform",
          )}
          data-unread={thread.unread || undefined}
          style={rowStyle}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={() => {
            origin.current = null;
            swiping.current = false;
            setDragging(false);
            settle(0);
          }}
        >
          <span className={INBOX_ROW_LEAD} aria-hidden="true">
            {thread.actor ? (
              <UserAvatar name={thread.actor} size={24} />
            ) : (
              <span className={INBOX_KIND_RING}>{icon}</span>
            )}
          </span>
          <ListRow
            variant="bare"
            type="button"
            className={INBOX_ROW_OPEN}
            onClick={() => {
              if (open) {
                settle(0);
                return;
              }
              onOpen?.();
              openNotification(thread);
            }}
            aria-label={`${thread.unread ? "Unread. " : ""}${thread.subject.title}. ${reason}`}
          >
            <span className={INBOX_ROW_HEAD}>
              <span className={INBOX_ROW_REASON}>{thread.reason}</span>
              <span className={INBOX_ROW_TIME}>
                {relativeTime(new Date(thread.updatedAt).toISOString())}
                {/* Beside the time, as GitHub's inbox has it, so the
                    content edge is free. */}
                {thread.unread && <Dot tone="accent" />}
              </span>
            </span>
            <span className={INBOX_ROW_SUBJECT}>
              <span className={INBOX_ROW_SUBJECT_GLYPH}>
                {SUBJECT_ICON[thread.subject.type]}
              </span>
              <span className={INBOX_ROW_SUBJECT_TEXT}>
                {thread.subject.title || "Untitled"}
              </span>
            </span>
            {body && <span className={INBOX_ROW_BODY}>{body}</span>}
          </ListRow>
          <div className={INBOX_ROW_ACTIONS}>
            {!dense && (
              <Tooltip label={readLabel} side="top">
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={readLabel}
                  icon={<IconMail size={20} />}
                  onClick={toggleRead}
                />
              </Tooltip>
            )}
            <Tooltip label={thread.done ? "Move to inbox" : "Done"} side="top">
              <Button
                size="sm"
                variant="quiet"
                aria-label={thread.done ? "Move to inbox" : "Done"}
                icon={
                  thread.done ? <IconUndo size={20} /> : <IconCheck size={20} />
                }
                onClick={toggleDone}
              />
            </Tooltip>
          </div>
        </div>
      </div>
    </li>
  );
}
