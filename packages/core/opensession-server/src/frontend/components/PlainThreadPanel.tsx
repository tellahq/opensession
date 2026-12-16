import * as stylex from "@stylexjs/stylex";
import { markdownStyles, mediaStyles } from "../lib/markdown-classes";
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
import { composerBoxStyles } from "../lib/composer-classes";
import { useIsPhone } from "../hooks/useIsPhone";
import { noAutofill } from "../lib/composer-autofill";
import { noteSurface } from "../lib/tinted-surface";
import { ComposerContextChip } from "./ComposerContextChip";
import { pickFiles } from "../lib/file-picker";
import { Textarea } from "../ui/input";
import { PaletteIconButton } from "../ui/palette-icon-button";
import { Badge } from "../ui/badge";
import { classString, sx } from "../ui/sx";
import {
  color,
  corner,
  leading,
  media,
  opacity,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { plainScale } from "../lib/channels.stylex";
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
    <div {...stylex.props(styles.panel)}>
      <div {...stylex.props(styles.panelHead)}>
        <div {...stylex.props(styles.panelHeadTitle)}>
          <span
            {...stylex.props(styles.panelCustomer)}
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
        <PlainWaitingBanner
          thread={thread}
          className={classString(styles.panelWaiting)}
        />
      )}

      {thread && (
        <PlainThreadActions
          threadId={threadId}
          thread={thread}
          onChanged={load}
          className={classString(styles.panelActions)}
        />
      )}

      {thread?.title && (
        <div {...stylex.props(styles.panelTitle)}>{thread.title}</div>
      )}

      <div {...stylex.props(styles.panelBody)} ref={bodyRef}>
        {loading && !thread ? (
          <div {...stylex.props(styles.panelEmpty)}>Loading conversation…</div>
        ) : error && !thread ? (
          <div {...stylex.props(styles.panelEmpty)}>
            Couldn't load Plain thread: {error}
          </div>
        ) : thread && thread.entries.length === 0 ? (
          <div {...stylex.props(styles.panelEmpty)}>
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
          className={classString(styles.panelReply)}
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
        style={{ borderRadius: radius.pill }}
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
                <span {...stylex.props(styles.capTrim)}>{labels[0].name}</span>
                <Badge className={classString(styles.tabular)}>
                  +{labels.length - 1}
                </Badge>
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
      {...stylex.props(
        styles.errorLine,
        layout === "commands" && styles.errorLineCommands,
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
      <div {...sx(styles.floating, className)}>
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
            <IconRestore
              size={20}
              className={classString(styles.dimGlyph)}
              aria-hidden
            />
          ) : (
            <IconCheck
              size={20}
              className={classString(styles.dimGlyph)}
              aria-hidden
            />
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
        <Menu.Popup align="end" sideOffset={6} xstyle={styles.phoneMenu}>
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
                <Menu.Shortcut xstyle={styles.shortcutValue}>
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
                  <Menu.Shortcut xstyle={styles.shortcutValue}>
                    {labels.length > 1
                      ? `${labels[0].name} +${labels.length - 1}`
                      : labels[0].name}
                  </Menu.Shortcut>
                )}
                <MenuSubmenuArrow />
              </Menu.SubmenuTrigger>
              <Menu.Popup xstyle={styles.labelPopup}>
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
      <div {...sx(styles.properties, className)}>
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
      <div {...sx(styles.commands, className)}>
        {errorLine}
        {children}
        {doneButton}
        {overflowMenu}
      </div>
    );

  return (
    <div {...sx(styles.actions, className)}>
      <div {...stylex.props(styles.actionsRow)}>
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
        "composer",
        minimized && "composer-min",
        stylex.props(
          styles.shrink0,
          composerBoxStyles.box,
          minimized ? composerBoxStyles.minimized : composerBoxStyles.expanded,
          !minimized && styles.replyBoxOpen,
          composerBoxStyles.material,
        ).className,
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
        <div {...stylex.props(styles.flex)}>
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
        className={`composer-textarea ${classString(
          styles.replyField,
          minimized && styles.replyFieldMinimized,
        )}`}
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
        <div {...stylex.props(styles.replyError)} title={error}>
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
            className={classString(
              minimized ? styles.attachButtonMinimized : styles.attachButton,
            )}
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
              xstyle={styles.shrink0}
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
        <span {...stylex.props(styles.replyVia)}>
          {kind === "note"
            ? `Posted as ${currentUser} (via ${PRODUCT_NAME})`
            : `Via Plain, signed “${currentUser.split(/\s+/)[0]}”`}
        </span>
        {sent && !minimized && (
          <span {...stylex.props(styles.replySent)}>Sent ✓</span>
        )}
        <SendButton
          className={classString(
            minimized ? styles.sendMinimized : styles.marginStartAuto,
          )}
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
      {...sx(styles.waiting, className)}
      title={`${who} is waiting for ${what}`}
    >
      <IconClock size={20} className={classString(styles.waitingClock)} />
      <span {...stylex.props(styles.truncate)}>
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
    <div {...stylex.props(styles.attachments)}>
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
              // md-image-link is what opens the lightbox (MediaLightbox.tsx).
              isImage && "md-image-link",
              classString(
                isImage && mediaStyles.imageLink,
                styles.attachment,
                isImage ? styles.attachmentImageLink : styles.attachmentChip,
              ),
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
                className={`md-image ${classString(mediaStyles.image, mediaStyles.zoom, styles.attachmentImage)}`}
              />
            ) : (
              <>
                <IconPaperclip
                  size={20}
                  className={classString(styles.attachmentGlyph)}
                />
                <span {...stylex.props(styles.truncate)}>{a.fileName}</span>
                {a.sizeBytes ? (
                  <span {...stylex.props(styles.attachmentSize)}>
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
  return (
    <MarkdownBody
      className={`markdown ${classString(markdownStyles.root, styles.entryBody)}`}
      html={html}
    />
  );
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
        {...stylex.props(styles.noteFold, folded && styles.noteFolded)}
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
      {subject && <div {...stylex.props(styles.entrySubject)}>{subject}</div>}
      {author.text && <PlainEntryText text={author.text} />}
      {entry.attachments?.length ? (
        <PlainAttachments attachments={entry.attachments} />
      ) : null}
    </>
  );
  return (
    <div {...stylex.props(styles.entryRow)}>
      {/* A phone gives the words the full width: the picture moves into
          the name line, small, instead of holding a column of its own. The
          slots hide it: the avatar's own display would outrank a class. */}
      <span {...stylex.props(styles.entryAvatar)}>
        <UserAvatar
          name={author.name || "?"}
          size={36}
          style={{ borderRadius: radius.sm }}
        />
      </span>
      <div {...stylex.props(styles.entryMain)}>
        <div {...stylex.props(styles.entryHead)}>
          <span {...stylex.props(styles.entryAvatarInline)}>
            <UserAvatar
              name={author.name || "?"}
              size={22}
              style={{ borderRadius: radius.sm }}
            />
          </span>
          <span {...stylex.props(styles.entryName)}>{author.name}</span>
          {isNote && (
            <span
              {...stylex.props(styles.entryNoteTag)}
              title="Only the team sees this note"
            >
              Internal note
            </span>
          )}
          {author.isAgent && (
            <span
              {...stylex.props(styles.entryMeta)}
              title="Written by an agent run, not a teammate"
            >
              agent
            </span>
          )}
          <span {...stylex.props(styles.entryMeta)}>
            {isNote ? "" : `${entry.kind} · `}
            {timeOf(entry.timestamp)}
          </span>
          {author.isAgent && threadId && (
            <a
              {...stylex.props(styles.entrySession)}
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
            {...stylex.props(styles.entryNote)}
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

const styles = stylex.create({
  panel: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.raised,
  },
  panelHead: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  panelHeadTitle: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  panelCustomer: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  panelWaiting: {
    flexShrink: 0,
    marginInline: space.s12,
    marginTop: space.s8,
  },
  panelActions: {
    flexShrink: 0,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
  },
  panelTitle: {
    flexShrink: 0,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  panelBody: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s12,
    overflowY: "auto",
    padding: space.s12,
  },
  panelEmpty: {
    marginTop: space.s20,
    textAlign: "center",
    fontSize: text.label,
    color: color.faint,
  },
  panelReply: {
    marginInline: space.s12,
    marginBottom: space.s12,
  },
  /** A label's words trimmed to their cap band, as a plain string label. */
  capTrim: { textBox: "trim-both cap alphabetic" },
  tabular: { fontVariantNumeric: "tabular-nums" },
  flex: { display: "flex" },
  shrink0: { flexShrink: 0 },
  marginStartAuto: { marginLeft: "auto" },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  errorLine: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.red,
  },
  errorLineCommands: {
    maxWidth: plainScale.errorMaxWidth,
    flexShrink: 0,
  },
  properties: {
    display: "flex",
    minWidth: 0,
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
  },
  commands: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  actions: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  actionsRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
  },
  replyField: {
    color: {
      default: color.fg,
      "::placeholder": color.faint,
    },
  },
  replyError: {
    marginTop: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.red,
  },
  attachButton: { marginLeft: `calc(-1 * ${space.s6})` },
  /** The resting phone capsule: [+] [Reply…] [send], in that order. */
  attachButtonMinimized: { order: 1, marginLeft: 0 },
  replyFieldMinimized: { order: 2, minWidth: 0, flex: "1 1 auto" },
  sendMinimized: { order: 3 },
  /** Open on a phone, the box keeps 8px off the screen's edges. */
  replyBoxOpen: { marginInline: { default: null, [media.phone]: space.s8 } },
  replyVia: {
    display: { default: null, [media.phone]: "none" },
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  replySent: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.green,
  },
  waiting: {
    display: "inline-flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  waitingClock: { flexShrink: 0, color: color.yellow },
  attachments: {
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
    marginTop: space.s8,
  },
  attachment: {
    display: "block",
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    textDecoration: "none",
  },
  attachmentImageLink: { backgroundColor: color.page },
  attachmentChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    backgroundColor: {
      default: color.active,
      ":hover": { default: color.active, [media.hover]: color.hover },
    },
    paddingInline: space.s10,
    paddingBlock: space.s6,
    fontSize: text.label,
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
  },
  attachmentImage: {
    margin: 0,
    display: "block",
    maxHeight: plainScale.attachmentMaxHeight,
    maxWidth: "100%",
    borderWidth: 0,
    backgroundColor: color.page,
    objectFit: "contain",
  },
  attachmentGlyph: { flexShrink: 0, opacity: opacity.glyphMuted },
  attachmentSize: { flexShrink: 0, color: color.faint },
  /** The message itself, at the transcript's reading size: this is the
   *  page's content, not a preview of it. Rendered markdown, the same as a
   *  session message (`.markdown` in base-markdown.css trims its first and
   *  last child's margins). `breaks: true` on the shared renderer
   *  (lib/markdown.ts) keeps an email's hard line breaks, which is why this
   *  does not need `white-space: pre-wrap`: that would double every one. */
  entryBody: {
    overflowWrap: "break-word",
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  noteFold: { position: "relative" },
  noteFolded: {
    overflow: "hidden",
    maskImage: plainScale.noteFoldMask,
  },
  entrySubject: {
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  /** A message: the speaker's avatar beside the head and the message, the
   *  way a Channels message sits (components/channels/ChannelMessageRow). */
  entryRow: { display: "flex", gap: space.s12 },
  /** The speaker's picture, a squircle tile like a Channels message's,
   *  nudged down so its top meets the name's cap height. Its corner goes
   *  inline (UserAvatar's own radius utility would win over a class). */
  entryAvatar: {
    display: { default: "flex", [media.phone]: "none" },
    flexShrink: 0,
    alignSelf: "flex-start",
    marginTop: space.s2,
  },
  entryAvatarInline: {
    display: { default: "none", [media.phone]: "flex" },
    alignSelf: "center",
  },
  /** The ticket's pills, floating over its top. */
  floating: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  dimGlyph: { color: color.dim },
  /** A phone's one ticket menu: wide enough for a field and its value. */
  phoneMenu: {
    minWidth: plainScale.menuWide,
    maxWidth: plainScale.phoneMenuMaxWidth,
  },
  /** A field's value beside it in the menu (MenuShortcut's xstyle). */
  shortcutValue: {
    maxWidth: plainScale.shortcutValue,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  labelPopup: { maxHeight: plainScale.labelSubmenuMaxHeight },
  entryMain: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s4,
  },
  /** The name / channel / time line over a message. */
  entryHead: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s8,
    rowGap: space.s2,
  },
  /** Who spoke, at the reading size, bold: a Channels message's name. */
  entryName: {
    fontSize: text.body,
    fontWeight: weight.bold,
    color: color.fg,
  },
  entryNoteTag: {
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.yellow,
  },
  /** Channel and time, in one faint run: two separate spans read as two
   *  facts when they are one aside. */
  entryMeta: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  entrySession: {
    marginLeft: "auto",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.link,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  /** An internal note's words. Washed rather than plated, so it reads as an
   *  aside on the thread instead of another message in it. The wash itself
   *  is inline (lib/tinted-surface). */
  entryNote: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
});

export default PlainThreadPanel;
