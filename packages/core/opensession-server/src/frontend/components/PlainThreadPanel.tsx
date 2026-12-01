import * as stylex from "@stylexjs/stylex";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  PlainEntryAttachment,
  PlainThread,
  PlainTimelineEntry,
} from "../lib/types";
import {
  API_BASE,
  changePlainThreadLabelsApi,
  fetchPlainThreadApi,
  PLAIN_ATTACHMENTS_MAX_COUNT,
  PLAIN_ATTACHMENT_MAX_BYTES,
  PLAIN_NOTE_ATTACHMENTS_MAX_BYTES,
  PLAIN_REPLY_ATTACHMENT_MAX_BYTES,
  sendPlainReplyApi,
  setPlainThreadAssigneeApi,
  setPlainThreadPriorityApi,
  setPlainThreadSpamApi,
  setPlainThreadStatusApi,
  setPlainThreadTitleApi,
  uploadPlainAttachmentApi,
} from "../lib/api";
import { BASE_PATH } from "../lib/base";
import { MENU_ICON, Menu, MenuLabel, MenuSubmenuArrow } from "../ui/menu";
import { FloatingPillButton } from "../ui/floating-pill-button";
import { TopBarAction } from "../ui/top-bar";
import { renderMarkdown } from "../lib/markdown";
import { MarkdownBody } from "./MarkdownBody";
import { loadDraft, saveDraft, clearDraft } from "../lib/drafts";
import { useCurrentUser } from "./UserPicker";
import { cn } from "../ui/cn";
import { SendButton } from "../ui/send-button";
import { composer } from "../ui/composer-styles";
import { PLAIN_WORKSPACE_ID, PRODUCT_NAME } from "../lib/brand";
import { PlainStatusBadge } from "./PlainStatusBadge";
import {
  composerBox,
  composerBoxExpanded,
  composerBoxMinimized,
} from "../lib/composer-classes";
import { useIsPhone } from "../hooks/useIsPhone";
import { noAutofill } from "../lib/composer-autofill";
import { noteSurface } from "../lib/tinted-surface";
import { ComposerContextChip } from "./ComposerContextChip";
import { pickFiles } from "../lib/file-picker";
import { Textarea } from "../ui/input";
import { PaletteIconButton } from "../ui/palette-icon-button";
import { Badge } from "../ui/badge";
import {
  plainEntryAvatar,
  plainEntryBody,
  plainEntryHead,
  plainEntryMeta,
  plainEntryName,
  plainEntryNote,
  plainEntryRow,
} from "../lib/plain-classes";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import {
  IconArrowUp,
  IconArrowUpRight,
  IconCheck,
  IconDotsHorizontal,
  IconClock,
  IconFlag,
  IconForbid,
  IconPaperclip,
  IconNote,
  IconPencil,
  IconPerson,
  IconPlus,
  IconRestore,
  IconTag,
} from "./icons";
import { FileChips } from "./FileChips";
import { UserAvatar } from "./UserAvatar";
import { usePlainDirectory } from "../hooks/usePlainDirectory";
import {
  STATUS_LABEL,
  plainStatusIcon,
  plainStatusInk,
} from "../lib/plain-status";
import {
  priorityLabel,
  priorityTone,
  type PlainStatusChoice,
  type TicketLabel,
} from "../lib/plain-ticket";
import {
  PlainAssigneeItems,
  PlainLabelItems,
  PlainPriorityItems,
  PlainStatusItems,
} from "./PlainTicketMenuItems";
import { errorMessage } from "../lib/error-message";
import { clockOptions } from "../lib/time";

interface Props {
  sessionId: string;
  /** The linked Plain thread id — panel re-fetches when it changes. */
  threadId: string;
  /** Deep link into the thread in the Plain app (the "jump into Plain" action). */
  plainUrl: string;
}

/** Deep link into the Plain app, or "" when the instance has no configured
 *  Plain workspace id (integrations.plain.workspaceId) — links hide. */
export function plainThreadUrl(threadId: string): string {
  return PLAIN_WORKSPACE_ID
    ? `https://app.plain.com/workspace/${PLAIN_WORKSPACE_ID}/thread/${threadId}/`
    : "";
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}

/**
 * Read-only conversation timeline for a session's linked Plain thread: customer
 * emails/chats on the left, support/bot replies on the right, internal notes
 * inline. Polls lightly so new replies show up, and offers a one-click jump into
 * the thread in Plain. Shown as the session viewer's "Plain" workspace tab.
 */
export function PlainThreadPanel({ sessionId, threadId, plainUrl }: Props) {
  const [thread, setThread] = useState<PlainThread | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // Load on mount / thread change, then poll — a customer can reply at any time
  // and there's no live push for Plain, so a gentle refresh keeps it current.
  // `load` is callable on its own so the reply box can refresh the timeline
  // right after a send instead of waiting out the poll.
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const load = useCallback(
    () =>
      fetchPlainThreadApi(sessionId)
        .then((t) => {
          if (!aliveRef.current) return;
          setThread(t);
          setError(null);
        })
        .catch((error) => {
          if (aliveRef.current) {
            // Record every failure so a later successful poll can clear it.
            // The error renders only when no valid thread is available.
            setError(errorMessage(error, "Failed to load Plain thread"));
          }
        })
        .finally(() => {
          if (aliveRef.current) setLoading(false);
        }),
    [sessionId],
  );
  useEffect(() => {
    setLoading(true);
    setError(null);
    load();
    const poll = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      load();
    }, 20000);
    return () => clearInterval(poll);
  }, [threadId, load]);

  // Keep the newest message in view, but only when the reader is already near the
  // bottom — a poll refresh shouldn't yank them out of scrollback.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [thread?.entries.length]);

  const status = thread?.status;

  return (
    <div className="flex h-full min-h-0 flex-col bg-raised">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-divider px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="truncate text-label font-semibold text-fg"
            title={thread?.customer?.email || ""}
          >
            {thread?.customer?.name ||
              thread?.customer?.email ||
              "Plain thread"}
          </span>
          {status && <PlainStatusBadge status={status} />}
        </div>
      </div>

      {thread?.waitingSince && (
        <PlainWaitingBanner thread={thread} className="shrink-0 mx-3 mt-2" />
      )}

      {thread && (
        <PlainThreadActions
          threadId={threadId}
          thread={thread}
          onChanged={load}
          className="shrink-0 px-3 py-2 border-b border-divider"
        />
      )}

      {thread?.title && (
        <div className="shrink-0 border-b border-divider px-3 py-2 text-label font-semibold text-fg">
          {thread.title}
        </div>
      )}

      <div
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
        ref={bodyRef}
      >
        {loading && !thread ? (
          <div className="mt-5 text-center text-label text-faint">
            Loading conversation…
          </div>
        ) : error && !thread ? (
          <div className="mt-5 text-center text-label text-faint">
            Couldn't load Plain thread: {error}
          </div>
        ) : thread && thread.entries.length === 0 ? (
          <div className="mt-5 text-center text-label text-faint">
            No messages in this thread yet.
          </div>
        ) : (
          thread?.entries.map((e) => (
            <PlainEntryRow
              key={e.id}
              entry={e}
              threadId={threadId}
              threadTitle={thread?.title}
            />
          ))
        )}
      </div>

      {thread && (
        <PlainReplyBox
          key={threadId}
          threadId={threadId}
          customerName={thread.customer?.name || thread.customer?.email || null}
          onSent={load}
          className="mx-3 mb-3"
        />
      )}
    </div>
  );
}

/**
 * Quick thread actions mirroring Plain's own inbox: status (Todo / Snoozed /
 * Done), priority, assignee, labels, and mark-as-spam. Spam lives on the
 * customer in Plain, so marking spam also closes the thread. Shared by the
 * session viewer's Plain tab and the Support ticket preview — like the reply
 * box, these are the human gate: agent runs never get Plain writes as tools.
 *
 * The row leads with the ticket's status as a picker that names it: the
 * state's glyph in its colour, the word, and a caret. It used to be a bare
 * badge beside a glyph-only check and clock, which left you to work out that
 * the badge was the state and the two glyphs were the ways to change it. Now
 * the state is the control, and the one change made most often, closing the
 * ticket, is a labelled button beside it.
 *
 * Two layouts. `stack` is the row above a thread: it wraps onto a second line
 * when it runs out of width, and reports a failure underneath. `bar` is the
 * Support inbox's top bar, where there is one line and no room to grow, so the
 * row cannot wrap, a failure reads beside the controls instead of below them,
 * and the two rarely-used actions (rename, spam) fold into an overflow menu.
 */
export function PlainThreadActions({
  threadId,
  thread,
  onChanged,
  layout = "stack",
  className,
  children,
}: {
  threadId: string;
  thread: PlainThread;
  /** Called after any successful action so the owner can refresh. */
  onChanged: () => void;
  /** `stack`: every action, in one wrapping row (the session's Plain tab).
   *  `properties`: the ticket's fields as chips (status, priority, assignee,
   *  labels). `commands`: Mark done and the overflow menu, for a bar. */
  layout?: "stack" | "properties" | "commands" | "floating" | "menu";
  className?: string;
  /** Extra items, placed after the chips or before the commands. In the
   *  `menu` layout, menu items placed at its top. */
  children?: React.ReactNode;
}) {
  // The fields sit in a row of their own, so they are chips: a grey plate
  // each, a step smaller than a standalone control. Elsewhere they share a
  // row with the commands and keep the raised control's edge.
  const chipVariant = layout === "properties" ? "soft" : "default";
  const chipSize = layout === "properties" ? "sm" : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentUser = useCurrentUser();
  const { users, usersError, labelTypes, labelTypesError } =
    usePlainDirectory();

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    await (async () => {
      await fn();
      onChanged();
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Plain update failed"));
      })
      .finally(async () => {
        setBusy(false);
      });
  }

  const status = thread.status;
  const setStatus = (s: PlainStatusChoice, durationSeconds?: number) =>
    run(() =>
      setPlainThreadStatusApi(threadId, s, {
        durationSeconds,
        user: currentUser,
      }),
    );

  const customerLabel =
    thread.customer?.name || thread.customer?.email || "this customer";
  const isSpam = !!thread.customer?.isSpam;

  // Shared by the visible buttons and their overflow-menu twins.
  const renameThread = () => {
    const next = window.prompt(
      "Rename this thread in Plain:",
      thread.title || "",
    );
    const t = next?.trim();
    if (t && t !== thread.title)
      run(() => setPlainThreadTitleApi(threadId, t, currentUser));
  };
  const toggleSpam = () => {
    if (
      isSpam ||
      window.confirm(
        `Mark ${customerLabel} as spam?\n\nPlain filters all their threads and this one is closed right away. Reversible via “Not spam”.`,
      )
    )
      run(() => setPlainThreadSpamApi(threadId, !isSpam, currentUser));
  };
  const spamTitle = isSpam
    ? "This customer is marked as spam in Plain. Click to undo."
    : "Mark this customer as spam in Plain (also closes the thread)";

  const labels: TicketLabel[] = (thread.labels || []).map((l) => ({
    id: l.id,
    typeId: l.labelTypeId,
    name: l.name,
  }));
  const flagTone = priorityTone(thread.priority);
  const StatusIcon = plainStatusIcon(status || "");
  const statusLabel = status ? STATUS_LABEL[status] || status : "Status";
  // The triggers' leading glyphs. The flag takes the priority's queue
  // colour, so the pill and the ticket's dot in the list say the same thing;
  // an assigned ticket leads with the person's picture, the way the Assign
  // menu lists them, round in the pill's round end.
  const statusGlyph = (
    <StatusIcon size={20} className={plainStatusInk(status || "")} />
  );
  const flagGlyph = <IconFlag size={20} className={flagTone} />;
  const assigneeGlyph =
    thread.assignee && !usersError ? (
      <UserAvatar
        name={thread.assignee.name}
        size={18}
        className="rounded-full"
      />
    ) : (
      <IconPerson size={20} />
    );

  // The way out to Plain, for the few things this pane cannot do. It belongs
  // with the ticket's other actions rather than beside them as a link: it
  // used to be a blue anchor at the end of the bar, which made the quietest
  // action in the row the loudest thing in it, and put a second vocabulary
  // next to five bordered controls. An action that NAVIGATES still has to be
  // an anchor, so it is the Button primitive rendered as one — that is what
  // `render` and the `trailing` outbound arrow are for.
  const plainUrl = plainThreadUrl(threadId);

  const statusMenu = (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant={chipVariant}
            size={chipSize}
            icon={statusGlyph}
            iconTone="full"
            caret
            disabled={busy}
            aria-label={`Status: ${statusLabel}. Change status`}
            title="Change status in Plain"
          >
            {statusLabel}
          </Button>
        }
      />
      <Menu.Popup align="start">
        <PlainStatusItems status={status} onPick={setStatus} />
      </Menu.Popup>
    </Menu.Root>
  );
  const doneButton =
    status === "DONE" ? (
      <Button
        variant="default"
        icon={<IconRestore size={20} />}
        disabled={busy}
        onClick={() => setStatus("todo")}
        title="Reopen this thread (back to Todo)"
      >
        Reopen
      </Button>
    ) : (
      <Button
        variant="default"
        icon={<IconCheck size={20} />}
        disabled={busy}
        onClick={() => setStatus("done")}
        title="Mark this thread Done in Plain"
      >
        Mark done
      </Button>
    );
  const priorityMenu = (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant={chipVariant}
            size={chipSize}
            icon={flagGlyph}
            iconTone={flagTone ? "full" : "muted"}
            caret
            disabled={busy}
            title="Change priority in Plain"
          >
            {priorityLabel(thread.priority)}
          </Button>
        }
      />
      <Menu.Popup align="start">
        <PlainPriorityItems
          priority={thread.priority}
          onPick={(p) =>
            run(() => setPlainThreadPriorityApi(threadId, p, currentUser))
          }
        />
      </Menu.Popup>
    </Menu.Root>
  );
  const assigneeMenu = (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant={chipVariant}
            size={chipSize}
            icon={assigneeGlyph}
            iconTone={thread.assignee ? "full" : "muted"}
            caret
            disabled={busy}
            title={
              usersError ??
              (thread.assignee
                ? `Assigned to ${thread.assignee.name} in Plain`
                : "Assign this thread to a teammate in Plain")
            }
          >
            {usersError
              ? "Assign unavailable"
              : thread.assignee
                ? thread.assignee.name
                : "Assign"}
          </Button>
        }
      />
      <Menu.Popup align="start">
        <PlainAssigneeItems
          assigneeId={thread.assignee?.id}
          users={users}
          error={usersError}
          onPick={(userId) =>
            run(() => setPlainThreadAssigneeApi(threadId, userId, currentUser))
          }
        />
      </Menu.Popup>
    </Menu.Root>
  );
  const labelsMenu = (labelTypesError || (labelTypes?.length || 0) > 0) && (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant={chipVariant}
            size={chipSize}
            icon={<IconTag size={20} />}
            iconTone={labels.length > 0 ? "full" : "muted"}
            caret
            disabled={busy}
            title={
              labelTypesError ??
              (labels.length > 0
                ? labels.map((l) => l.name).join(", ")
                : "Labels on this thread in Plain")
            }
          >
            {labelTypesError ? (
              "Labels unavailable"
            ) : labels.length > 1 ? (
              // The first label is the value and the rest a count on a
              // chip of its own, so "question +1" reads as one label and
              // one more rather than as a two-word name. The tooltip names
              // them all. Both are flex items of the button, so each trims
              // to its cap band like a plain string label does.
              <>
                <span className="[text-box:trim-both_cap_alphabetic]">
                  {labels[0].name}
                </span>
                <Badge className="tabular-nums">+{labels.length - 1}</Badge>
              </>
            ) : (
              (labels[0]?.name ?? "Labels")
            )}
          </Button>
        }
      />
      <Menu.Popup align="start">
        <PlainLabelItems
          labels={labels}
          labelTypes={labelTypes}
          error={labelTypesError}
          onToggle={(lt, existing) =>
            run(() =>
              changePlainThreadLabelsApi(
                threadId,
                existing
                  ? { removeLabelIds: [existing.id] }
                  : { addLabelTypeIds: [lt.id] },
                currentUser,
              ),
            )
          }
        />
      </Menu.Popup>
    </Menu.Root>
  );
  const rareItems = (
    <>
      {plainUrl && (
        <Menu.Item
          render={<a href={plainUrl} target="_blank" rel="noreferrer" />}
        >
          <IconArrowUpRight size={20} className={MENU_ICON} />
          <MenuLabel>Open in Plain</MenuLabel>
        </Menu.Item>
      )}
      <Menu.Item onClick={renameThread}>
        <IconPencil size={20} className={MENU_ICON} />
        <MenuLabel>Rename</MenuLabel>
      </Menu.Item>
      <Menu.Item onClick={toggleSpam}>
        <IconForbid size={20} className={MENU_ICON} />
        <MenuLabel>{isSpam ? "Not spam" : "Mark as spam"}</MenuLabel>
      </Menu.Item>
    </>
  );
  // The way out to Plain folds in here with the two rare actions, so the
  // ticket's own commands stay one button and a menu.
  const overflowMenu = (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="default"
            icon={<IconDotsHorizontal size={20} />}
            disabled={busy}
            aria-label="More ticket actions"
            title="More actions"
          />
        }
      />
      <Menu.Popup align="end">{rareItems}</Menu.Popup>
    </Menu.Root>
  );
  const errorLine = error && (
    <span
      className={cn(
        "truncate text-label text-red",
        layout === "commands" && "max-w-40 shrink-0",
      )}
      title={error}
    >
      {error}
    </span>
  );

  // Floating over the top of the ticket, the transcript's own pills: close
  // it, or the rest. The pills' lid is what separates them from the thread
  // scrolling underneath, so they need no bar behind them.
  if (layout === "floating")
    return (
      <div className={cn("flex min-w-0 items-center gap-1.5", className)}>
        {errorLine}
        {children}
        <FloatingPillButton
          disabled={busy}
          onClick={() => setStatus(status === "DONE" ? "todo" : "done")}
          title={
            status === "DONE"
              ? "Reopen this thread (back to Todo)"
              : "Mark this thread Done in Plain"
          }
        >
          {status === "DONE" ? (
            <IconRestore size={20} className="text-dim" aria-hidden />
          ) : (
            <IconCheck size={20} className="text-dim" aria-hidden />
          )}
          {status === "DONE" ? "Reopen" : "Mark done"}
        </FloatingPillButton>
        <Menu.Root>
          <Menu.Trigger
            render={
              <FloatingPillButton
                kind="icon"
                disabled={busy}
                aria-label="More ticket actions"
                title="More actions"
              />
            }
          >
            <IconDotsHorizontal size={20} aria-hidden />
          </Menu.Trigger>
          <Menu.Popup align="end">{rareItems}</Menu.Popup>
        </Menu.Root>
      </div>
    );

  // Everything in one menu, for a phone's top bar: the screen is the
  // conversation, and the ticket's fields are submenus that show their value.
  if (layout === "menu")
    return (
      <Menu.Root>
        <Menu.Trigger
          render={
            // The bar's own floating disc, the one Back sits in.
            <TopBarAction
              floating
              icon={<IconDotsHorizontal size={22} />}
              disabled={busy}
              aria-label="Ticket actions"
              title="Ticket actions"
            />
          }
        />
        <Menu.Popup
          align="end"
          sideOffset={6}
          className="min-w-menu-wide max-w-[min(300px,calc(100vw-24px))]"
        >
          {children}
          {status === "DONE" ? (
            <Menu.Item onClick={() => setStatus("todo")}>
              <IconRestore size={20} className={MENU_ICON} />
              <MenuLabel>Reopen</MenuLabel>
            </Menu.Item>
          ) : (
            <Menu.Item onClick={() => setStatus("done")}>
              <IconCheck size={20} className={MENU_ICON} />
              <MenuLabel>Mark done</MenuLabel>
            </Menu.Item>
          )}
          <Menu.Separator />
          <Menu.SubmenuRoot>
            <Menu.SubmenuTrigger>
              <StatusIcon size={20} className={plainStatusInk(status || "")} />
              <MenuLabel>Status</MenuLabel>
              <Menu.Shortcut>{statusLabel}</Menu.Shortcut>
              <MenuSubmenuArrow />
            </Menu.SubmenuTrigger>
            <Menu.Popup>
              <PlainStatusItems status={status} onPick={setStatus} />
            </Menu.Popup>
          </Menu.SubmenuRoot>
          <Menu.SubmenuRoot>
            <Menu.SubmenuTrigger>
              <IconFlag size={20} className={flagTone ?? MENU_ICON} />
              <MenuLabel>Priority</MenuLabel>
              <Menu.Shortcut>{priorityLabel(thread.priority)}</Menu.Shortcut>
              <MenuSubmenuArrow />
            </Menu.SubmenuTrigger>
            <Menu.Popup>
              <PlainPriorityItems
                priority={thread.priority}
                onPick={(p) =>
                  run(() => setPlainThreadPriorityApi(threadId, p, currentUser))
                }
              />
            </Menu.Popup>
          </Menu.SubmenuRoot>
          <Menu.SubmenuRoot>
            <Menu.SubmenuTrigger>
              <IconPerson size={20} className={MENU_ICON} />
              <MenuLabel>Assign</MenuLabel>
              {thread.assignee && (
                <Menu.Shortcut className="max-w-30 truncate">
                  {thread.assignee.name}
                </Menu.Shortcut>
              )}
              <MenuSubmenuArrow />
            </Menu.SubmenuTrigger>
            <Menu.Popup>
              <PlainAssigneeItems
                assigneeId={thread.assignee?.id}
                users={users}
                error={usersError}
                onPick={(userId) =>
                  run(() =>
                    setPlainThreadAssigneeApi(threadId, userId, currentUser),
                  )
                }
              />
            </Menu.Popup>
          </Menu.SubmenuRoot>
          {(labelTypesError || (labelTypes?.length || 0) > 0) && (
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>
                <IconTag size={20} className={MENU_ICON} />
                <MenuLabel>Labels</MenuLabel>
                {labels.length > 0 && (
                  <Menu.Shortcut className="max-w-30 truncate">
                    {labels.length > 1
                      ? `${labels[0].name} +${labels.length - 1}`
                      : labels[0].name}
                  </Menu.Shortcut>
                )}
                <MenuSubmenuArrow />
              </Menu.SubmenuTrigger>
              <Menu.Popup className="max-h-[min(420px,70vh)]">
                <PlainLabelItems
                  labels={labels}
                  labelTypes={labelTypes}
                  error={labelTypesError}
                  onToggle={(lt, existing) =>
                    run(() =>
                      changePlainThreadLabelsApi(
                        threadId,
                        existing
                          ? { removeLabelIds: [existing.id] }
                          : { addLabelTypeIds: [lt.id] },
                        currentUser,
                      ),
                    )
                  }
                />
              </Menu.Popup>
            </Menu.SubmenuRoot>
          )}
          <Menu.Separator />
          {rareItems}
        </Menu.Popup>
      </Menu.Root>
    );

  // The ticket's fields, as a row of quiet chips under its subject: what
  // the ticket is, each one a menu to change it.
  if (layout === "properties")
    return (
      <div
        className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}
      >
        {statusMenu}
        {priorityMenu}
        {assigneeMenu}
        {labelsMenu}
        {children}
        {errorLine}
      </div>
    );

  // What you do to the ticket, for the bar: close it, or the rest.
  if (layout === "commands")
    return (
      <div className={cn("flex min-w-0 items-center gap-1.5", className)}>
        {errorLine}
        {children}
        {doneButton}
        {overflowMenu}
      </div>
    );

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="flex flex-wrap items-center gap-1">
        {statusMenu}
        {doneButton}
        {priorityMenu}
        {assigneeMenu}
        {labelsMenu}
        {plainUrl && (
          <Button
            variant="default"
            trailing={<IconArrowUpRight size={20} />}
            render={<a href={plainUrl} target="_blank" rel="noreferrer" />}
            title="Open this thread in Plain"
          >
            Open in Plain
          </Button>
        )}
        <Button
          variant="default"
          icon={<IconPencil size={20} />}
          disabled={busy}
          onClick={renameThread}
          title="Rename this thread in Plain"
        >
          Rename
        </Button>
        <Button
          variant="default"
          icon={<IconForbid size={20} />}
          disabled={busy}
          onClick={toggleSpam}
          title={spamTitle}
        >
          {isSpam ? "Not spam" : "Spam"}
        </Button>
      </div>
      {errorLine}
    </div>
  );
}

/**
 * Human reply box for a Plain thread — a customer-facing reply (sent via
 * Plain as the bot machine user) or an internal note for the team.
 * Shared by the session viewer's Plain tab and the Support ticket preview.
 * ⌘/Ctrl+Enter sends; the draft persists per thread.
 */
export function PlainReplyBox({
  threadId,
  customerName,
  onSent,
  className,
}: {
  threadId: string;
  customerName: string | null;
  /** Called after a successful send, so the owner can refresh the timeline. */
  onSent?: () => void;
  className?: string;
}) {
  const draftKey = `plain-reply:${threadId}`;
  const [text, setText] = useState(() => loadDraft(draftKey).text);
  useEffect(() => {
    saveDraft(draftKey, { text });
  }, [draftKey, text]);
  const [kind, setKind] = useState<"reply" | "note">("reply");
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(sentTimer.current), []);
  const currentUser = useCurrentUser();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // On a phone the box rests as the session composer's one-line capsule
  // ([+] [Reply…] [send]) and opens into the full box while you write.
  const isPhone = useIsPhone();
  const [focused, setFocused] = useState(false);
  // A tap on one of the box's own buttons blurs the field before the click
  // lands; without this the box would fold away under the finger.
  const pressingRef = useRef(false);
  const minimized =
    isPhone && !focused && !text && attachments.length === 0 && !sending;
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "";
    if (text) el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  function addPicked(picked: File[]) {
    const accepted = picked.filter(
      (file) => file.size <= PLAIN_ATTACHMENT_MAX_BYTES,
    );
    const rejected = picked.find(
      (file) => file.size > PLAIN_ATTACHMENT_MAX_BYTES,
    );
    if (accepted.length) {
      setAttachments((current) => {
        const available = PLAIN_ATTACHMENTS_MAX_COUNT - current.length;
        if (accepted.length > available) {
          setError(`You can attach up to ${PLAIN_ATTACHMENTS_MAX_COUNT} files`);
        }
        return [...current, ...accepted.slice(0, Math.max(0, available))];
      });
    }
    if (rejected) setError(`${rejected.name} is too large (25 MB max)`);
  }

  async function handleSend() {
    const t = text.trim();
    if ((!t && attachments.length === 0) || sending) return;
    const attachmentBytes = attachments.reduce(
      (total, file) => total + file.size,
      0,
    );
    const attachmentLimit =
      kind === "note"
        ? PLAIN_NOTE_ATTACHMENTS_MAX_BYTES
        : PLAIN_REPLY_ATTACHMENT_MAX_BYTES;
    if (attachmentBytes > attachmentLimit) {
      setError(
        kind === "note"
          ? "Internal note attachments are limited to 50 MB total"
          : "Reply attachments are limited to 6 MB total",
      );
      return;
    }
    setSending(true);
    setError(null);
    await (async () => {
      const attachmentIds: string[] = [];
      for (const file of attachments) {
        attachmentIds.push(
          await uploadPlainAttachmentApi(threadId, file, kind),
        );
      }
      await sendPlainReplyApi(threadId, t, kind, currentUser, attachmentIds);
      setText("");
      setAttachments([]);
      clearDraft(draftKey);
      setSent(true);
      clearTimeout(sentTimer.current);
      sentTimer.current = setTimeout(() => setSent(false), 3000);
      onSent?.();
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Failed to send"));
      })
      .finally(async () => {
        setSending(false);
      });
  }

  // The same wash a team note takes in a session transcript (lib/tinted-surface).
  const noteStyle: React.CSSProperties | undefined =
    kind === "note"
      ? { backgroundColor: noteSurface("var(--composer-surface)") }
      : undefined;

  return (
    <div
      className={cn(
        "composer shrink-0",
        composerBox,
        minimized
          ? cn("composer-min", composerBoxMinimized)
          : cn(composerBoxExpanded, "phone:mx-2"),
        className,
      )}
      style={noteStyle}
      onPointerDownCapture={() => {
        pressingRef.current = true;
      }}
      onClickCapture={() => {
        setTimeout(() => {
          pressingRef.current = false;
        }, 0);
      }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (pressingRef.current) return;
        const next = e.relatedTarget;
        if (!(next instanceof Node) || !e.currentTarget.contains(next))
          setFocused(false);
      }}
    >
      {kind === "note" && !minimized && (
        <div className="flex">
          <ComposerContextChip
            icon={<IconNote size={20} />}
            label="Internal note"
            title="Only your team sees it. The customer won't."
            tone="note"
            onRemove={() => setKind("reply")}
            removeLabel="Switch to a customer reply"
            disabled={sending}
          />
        </div>
      )}
      <FileChips
        files={attachments.map((file) => ({
          name: file.name,
          type: file.type,
        }))}
        onRemove={(index) =>
          setAttachments((current) => current.filter((_, i) => i !== index))
        }
        disabled={sending}
      />
      <Textarea
        appearance="bare"
        ref={textareaRef}
        rows={1}
        {...noAutofill}
        // `composer-textarea` is the class NAME hook the swipe guard and the
        // viewer's global keys look for, as on the session composer.
        xstyle={[composer.field, minimized && composer.fieldMinimized]}
        className={cn(
          "composer-textarea text-fg placeholder:text-faint",
          minimized && "order-2 min-w-0 flex-auto",
        )}
        placeholder={
          kind === "note"
            ? "Internal note for the team (English)…"
            : minimized
              ? // The resting capsule has one short line: who it goes to.
                `Reply to ${customerName?.split(/[\s@]/)[0] || "the customer"}`
              : `Reply to ${customerName || "the customer"}, sent via Plain…`
        }
        value={text}
        disabled={sending}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            handleSend();
          }
        }}
      />
      {error && (
        <div className="mt-1 truncate text-label text-red" title={error}>
          {error}
        </div>
      )}
      <div
        {...stylex.props(
          composer.toolbar,
          minimized && composer.toolbarMinimized,
        )}
      >
        <Tooltip label="Add attachments">
          <PaletteIconButton
            className={minimized ? "order-1 ml-0" : "-ml-1.5"}
            onClick={() => void pickFiles().then(addPicked)}
            disabled={sending}
            aria-label="Add attachments"
          >
            <IconPlus size={20} />
          </PaletteIconButton>
        </Tooltip>
        {/* A labelled control rather than a bare glyph: which of the two
				    things this box sends, a customer-facing reply or an internal
				    note, is the one thing you must never have to guess. Like the
				    session composer's team note: a control here turns it on, and
				    once on it names itself in a chip above the field whose ✕
				    turns it off. */}
        {kind !== "note" && !minimized && (
          <Tooltip label="Write a note only the team sees">
            <Button
              variant="ghost"
              className="shrink-0"
              icon={<IconNote size={20} />}
              onClick={() => {
                setKind("note");
                textareaRef.current?.focus({ preventScroll: true });
              }}
              disabled={sending}
            >
              Internal note
            </Button>
          </Tooltip>
        )}
        <span className="min-w-0 truncate text-meta text-faint phone:hidden">
          {kind === "note"
            ? `Posted as ${currentUser} (via ${PRODUCT_NAME})`
            : `Via Plain, signed “${currentUser.split(/\s+/)[0]}”`}
        </span>
        {sent && !minimized && (
          <span className="shrink-0 text-meta font-semibold text-green">
            Sent ✓
          </span>
        )}
        <SendButton
          className={minimized ? "order-3" : "ml-auto"}
          onClick={handleSend}
          disabled={sending || (!text.trim() && attachments.length === 0)}
          title="Send (⌘↵)"
          aria-label={kind === "note" ? "Add internal note" : "Send reply"}
        >
          <IconArrowUp size={24} />
        </SendButton>
      </div>
    </div>
  );
}

/** "3d 4h" / "2h 15m" / "8m" — coarse enough to read at a glance. */
function waitDuration(since: string): string {
  const ms = Date.now() - new Date(since).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/**
 * "Waiting 2h 15m for a reply": the signal Plain gives a whole banner to,
 * as one quiet line beside the ticket's fields. Uses Plain's own
 * inbound/outbound tracking, so the autoresponder never counts as an answer.
 * The clock carries the urgency in yellow; the words stay in the row's ink.
 */
export function PlainWaitingBanner({
  thread,
  className,
}: {
  thread: PlainThread;
  className?: string;
}) {
  if (!thread.waitingSince || thread.status === "DONE") return null;
  const waited = waitDuration(thread.waitingSince);
  if (!waited) return null;
  const who = thread.customer?.name || thread.customer?.email || "The customer";
  const what = thread.awaitingFirstResponse ? "a first response" : "a reply";
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 text-label text-dim",
        className,
      )}
      title={`${who} is waiting for ${what}`}
    >
      <IconClock size={20} className="shrink-0 text-yellow" />
      <span className="min-w-0 truncate">
        Waiting {waited} for {what}
      </span>
    </span>
  );
}

/** Human-readable file size for an attachment chip. */
function fileSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * A message's attachments. Images render inline — on a visual bug report the
 * screenshot usually *is* the report — and click through to the full-size file.
 * Everything else gets a download chip.
 */
function PlainAttachments({
  attachments,
}: {
  attachments: PlainEntryAttachment[];
}) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {attachments.map((a) => {
        const href = `${API_BASE}/plain/attachments/${encodeURIComponent(a.id)}`;
        const isImage = a.mimeType.startsWith("image/") && !failed[a.id];
        return (
          <a
            key={a.id}
            href={href}
            target="_blank"
            rel="noreferrer"
            title={`${a.fileName}${a.sizeBytes ? ` · ${fileSize(a.sizeBytes)}` : ""}`}
            className={cn(
              "block overflow-hidden rounded-lg no-underline",
              isImage
                ? "md-image-link bg-surface"
                : "inline-flex items-center gap-1.5 bg-active px-2.5 py-1.5 text-label text-dim hover:bg-hover hover:text-fg",
            )}
          >
            {isImage ? (
              <img
                src={href}
                alt={a.fileName}
                loading="lazy"
                onError={() => setFailed((f) => ({ ...f, [a.id]: true }))}
                /* md-image is what opens the lightbox. Its own block
								   treatment is for a full-width transcript image, so the
								   thumbnail keeps its cap and drops the border and margin
								   the wrapper already provides. */
                className="md-image m-0 block max-h-55 max-w-full border-0 bg-surface object-contain"
              />
            ) : (
              <>
                <IconPaperclip size={20} className="shrink-0 opacity-60" />
                <span className="truncate">{a.fileName}</span>
                {a.sizeBytes ? (
                  <span className="shrink-0 text-faint">
                    {fileSize(a.sizeBytes)}
                  </span>
                ) : null}
              </>
            )}
          </a>
        );
      })}
    </div>
  );
}

/**
 * A message body, rendered as markdown. Customer mail and our own replies get
 * the same treatment a session message does: `**test**` is bold, a pasted
 * stack trace in a fence is highlighted, and an inline image opens the shared
 * lightbox (markdown.ts emits the `md-image` class the delegated handler in
 * MediaLightbox.tsx watches for).
 *
 * Deliberately rendered with no context: a bare `#123` in a customer's mail is
 * their order number rather than a PR in our repo, and raw HTML they paste
 * stays literal text, which is the renderer's default.
 */
function PlainEntryText({ text }: { text: string }) {
  const html = renderMarkdown(text);
  return <MarkdownBody className={plainEntryBody} html={html} />;
}

/**
 * Notes posted from here carry an author prefix (see the reply route) because
 * Plain's API can't attribute a write to a workspace user — everything lands
 * as our machine user. Unpick that so a teammate's note shows *their* name,
 * and so anything else from the machine user is honestly labelled as the
 * agent rather than passing for a human.
 */
const NOTE_VIA_PREFIX = /^\*\*(.+?) \(via [^)]+\):\*\*\s*/;

function noteAuthor(entry: PlainTimelineEntry) {
  const viaUs = entry.text.match(NOTE_VIA_PREFIX);
  if (viaUs)
    return {
      name: viaUs[1],
      isAgent: false,
      text: entry.text.slice(viaUs[0].length),
    };
  if (entry.actorType === "bot") {
    // Agents open their notes with their own name; the badge says it now.
    const selfSigned = new RegExp(
      `^${entry.actorName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*`,
    );
    return {
      name: entry.actorName,
      isAgent: true,
      text: entry.text.replace(selfSigned, ""),
    };
  }
  return { name: entry.actorName, isAgent: false, text: entry.text };
}

/**
 * A message repeats the thread's own subject on almost every line ("Re: …"),
 * which is the loudest thing in the timeline and the one fact the reader
 * already has. Show it only where it says something new.
 */
function subjectWorthShowing(
  subject: string | null | undefined,
  threadTitle?: string | null,
): string | null {
  const s = subject?.trim();
  if (!s) return null;
  if (!threadTitle) return s;
  const bare = (t: string) =>
    t
      .replace(/^((re|fwd|fw)\s*:\s*)+/i, "")
      .trim()
      .toLowerCase();
  return bare(s) === bare(threadTitle) ? null : s;
}

/** How tall a note may stand before it folds behind "Show more". An agent's
 *  note can carry a whole chat transcript, which would otherwise push the
 *  conversation it annotates off the page. */
const NOTE_FOLD_PX = 280;

/**
 * A note's body, folded to `NOTE_FOLD_PX` with a fade when it runs past it,
 * and a toggle to read the rest. Short notes show whole, with no toggle.
 */
function FoldedNoteBody({ children }: { children: React.ReactNode }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [tall, setTall] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!box) return;
    const measure = () => setTall(box.scrollHeight > NOTE_FOLD_PX + 40);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  const folded = tall && !open;
  return (
    <>
      <div
        ref={setBox}
        className={cn(
          "relative",
          folded &&
            "overflow-hidden [mask-image:linear-gradient(to_bottom,#000_60%,transparent)]",
        )}
        style={folded ? { maxHeight: NOTE_FOLD_PX } : undefined}
      >
        {children}
      </div>
      {tall && (
        <Button
          variant="ghost"
          size="inline"
          xstyle={noteToggle.self}
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {open ? "Show less" : "Show more"}
        </Button>
      )}
    </>
  );
}

const noteToggle = stylex.create({ self: { alignSelf: "flex-start" } });

/**
 * One message in a ticket: the speaker's avatar, then their name, the channel
 * and the time, with the message under it. The grammar of a Channels message
 * (ChannelMessageRow), so a ticket reads like the rest of the app's
 * conversations rather than like an email client.
 *
 * Both sides share it. Who spoke is the avatar and the name; our side is not
 * moved to the other edge, because a support thread is read top to bottom
 * like a channel, not as a chat between two people. An internal note keeps
 * the same row with its words on the team note's yellow wash, labelled, and
 * folds when it runs long.
 */
export function PlainEntryRow({
  entry,
  threadId,
  threadTitle,
}: {
  entry: PlainTimelineEntry;
  /** Enables the "open the triage session" link on agent notes. */
  threadId?: string;
  /** The thread's own subject, so a message that only echoes it stays quiet. */
  threadTitle?: string | null;
}) {
  const isNote = entry.kind === "note";
  const author = isNote
    ? noteAuthor(entry)
    : { name: entry.actorName, isAgent: false, text: entry.text };
  const subject = isNote
    ? null
    : subjectWorthShowing(entry.subject, threadTitle);
  const words = (
    <>
      {subject && (
        <div className="text-body font-semibold text-fg">{subject}</div>
      )}
      {author.text && <PlainEntryText text={author.text} />}
      {entry.attachments?.length ? (
        <PlainAttachments attachments={entry.attachments} />
      ) : null}
    </>
  );
  return (
    <div className={plainEntryRow}>
      {/* A phone gives the words the full width: the picture moves into
          the name line, small, instead of holding a column of its own. */}
      <UserAvatar
        name={author.name || "?"}
        size={36}
        className={cn(plainEntryAvatar, "phone:hidden")}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className={plainEntryHead}>
          <UserAvatar
            name={author.name || "?"}
            size={22}
            className="self-center rounded-sm desktop:hidden"
          />
          <span className={plainEntryName}>{author.name}</span>
          {isNote && (
            <span
              className="text-meta font-semibold text-yellow"
              title="Only the team sees this note"
            >
              Internal note
            </span>
          )}
          {author.isAgent && (
            <span
              className={plainEntryMeta}
              title="Written by an agent run, not a teammate"
            >
              agent
            </span>
          )}
          <span className={plainEntryMeta}>
            {isNote ? "" : `${entry.kind} · `}
            {timeOf(entry.timestamp)}
          </span>
          {author.isAgent && threadId && (
            <a
              className="ml-auto inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-meta font-semibold text-link no-underline hover:underline"
              href={`${BASE_PATH}/plain-triage/${encodeURIComponent(threadId)}`}
              target="_blank"
              rel="noreferrer"
              title="Open the triage session for this ticket"
            >
              Session
              <IconArrowUpRight size={20} />
            </a>
          )}
        </div>
        {isNote ? (
          <div
            className={plainEntryNote}
            style={{ background: noteSurface("transparent") }}
          >
            <FoldedNoteBody>{words}</FoldedNoteBody>
          </div>
        ) : (
          words
        )}
      </div>
    </div>
  );
}

export default PlainThreadPanel;
