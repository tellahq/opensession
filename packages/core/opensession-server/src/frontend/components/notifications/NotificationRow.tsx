import { useRef, useState, type CSSProperties, type TouchEvent } from "react";
import type { NotificationKind } from "../../lib/api/notifications";
import {
  INBOX_AVATAR_CUT,
  INBOX_KIND_BADGE,
  INBOX_KIND_TILE,
  INBOX_LEAD,
  INBOX_ROW,
  INBOX_ROW_ACTIONS,
  INBOX_ROW_ACTIONS_HOVER,
  INBOX_ROW_ASIDE,
  INBOX_ROW_ASIDE_HOVER,
  INBOX_ROW_CONTEXT,
  INBOX_ROW_FADE,
  INBOX_ROW_META,
  INBOX_ROW_ITEM,
  INBOX_ROW_OPEN,
  INBOX_ROW_TIME,
  INBOX_ROW_TITLE,
  INBOX_SWIPE_DONE,
  INBOX_SWIPE_READ,
  INBOX_SWIPE_ROW,
} from "../../lib/inbox-classes";
import { inboxLeadPerson } from "../../lib/inbox-lead";
import { inboxTime } from "../../lib/inbox-time";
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
  IconEye,
  IconMail,
  IconMessage,
  IconHeadphones,
  IconPeople,
  IconUndo,
} from "../icons";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { UserAvatar } from "../UserAvatar";
import { useCurrentUser } from "../UserPicker";

type KindIcon = typeof IconEye;

const KIND_ICON: Record<NotificationKind, KindIcon> = {
  review_requested: IconEye,
  team_review_requested: IconPeople,
  review_done: IconCheckCircle,
  mention: IconAtSign,
  comment: IconMessage,
  collaborator: IconPeople,
  reminder: IconClock,
  huddle: IconHeadphones,
};

/** Who it is from, with the kind on a badge; the kind on a tile of the
 *  same size when there is nobody to picture, so no row's lead is blank. */
function RowLead({ thread }: { thread: NotificationThread }) {
  const Kind = KIND_ICON[thread.kind];
  const person = inboxLeadPerson(thread, useCurrentUser());
  return (
    <span className={INBOX_LEAD} aria-hidden="true">
      {person ? (
        <>
          <UserAvatar
            name={person.name}
            login={person.login}
            size={32}
            edge={false}
            className={INBOX_AVATAR_CUT}
          />
          <span className={INBOX_KIND_BADGE}>
            <Kind size={12} dense />
          </span>
        </>
      ) : (
        <span className={INBOX_KIND_TILE}>
          <Kind size={20} />
        </span>
      )}
    </span>
  );
}

const SWIPE_PX = 88;
const SWIPE_THRESHOLD = 40;
const SWIPE_AXIS_LOCK = 8;

/** A hook INBOX_ROW_ITEM (lib/inbox-classes.ts) names for its separator
 *  rules; it carries no styling of its own. */
const INBOX_ROW_HOOK = "inbox-row";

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
  /** The bell's popover: Done is the row's one action, shown over the time
   *  while the row is lit, so the title keeps its width. Opening a row
   *  already reads it, and the page has both. */
  dense?: boolean;
}) {
  const readLabel = thread.unread ? "Mark as read" : "Mark as unread";
  const toggleRead = () =>
    markNotifications([thread.id], { unread: !thread.unread });
  const toggleDone = () =>
    markNotifications([thread.id], { done: !thread.done });
  const reason = [thread.reason, thread.body].filter(Boolean).join(": ");
  const context = thread.subject.context;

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

  const doneLabel = thread.done ? "Move to inbox" : "Done";
  const doneButton = (
    <Tooltip label={doneLabel} side="top">
      <Button
        size="sm"
        variant="quiet"
        aria-label={doneLabel}
        icon={thread.done ? <IconUndo size={20} /> : <IconCheck size={20} />}
        onClick={toggleDone}
      />
    </Tooltip>
  );

  // Under the finger the row follows the touch directly: no easing on the
  // transform, and a layer of its own. Inline rather than a StyleX class
  // because the row's own transition is still a utility in INBOX_ROW
  // (lib/inbox-classes.ts), which a StyleX class cannot outrank.
  const rowStyle: SwipeStyle = {
    "--swipe-x": `${open}px`,
    ...(dragging && { transitionProperty: "none", willChange: "transform" }),
  };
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
          // `inbox-row` is a hook for INBOX_ROW_ITEM's separator rules.
          className={cn(INBOX_ROW, INBOX_ROW_HOOK)}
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
          <RowLead thread={thread} />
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
            <span className={INBOX_ROW_TITLE}>
              {thread.subject.title || "Untitled"}
            </span>
            {(context || reason) && (
              // One line under the title: where it is, then why and what
              // was said.
              <span className={INBOX_ROW_META}>
                {context && (
                  <span className={INBOX_ROW_CONTEXT}>
                    {context}
                    {reason ? " · " : ""}
                  </span>
                )}
                {reason}
              </span>
            )}
          </ListRow>
          <div className={cn(INBOX_ROW_ASIDE, dense && INBOX_ROW_ASIDE_HOVER)}>
            <time
              className={cn(INBOX_ROW_TIME, dense && INBOX_ROW_FADE)}
              dateTime={new Date(thread.updatedAt).toISOString()}
            >
              {inboxTime(thread.updatedAt)}
            </time>
            {thread.unread && (
              <Dot
                tone="accent"
                className={dense ? INBOX_ROW_FADE : undefined}
              />
            )}
            {dense && (
              <div className={INBOX_ROW_ACTIONS_HOVER}>{doneButton}</div>
            )}
          </div>
          {!dense && (
            <div className={INBOX_ROW_ACTIONS}>
              <Tooltip label={readLabel} side="top">
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={readLabel}
                  icon={<IconMail size={20} />}
                  onClick={toggleRead}
                />
              </Tooltip>
              {doneButton}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
