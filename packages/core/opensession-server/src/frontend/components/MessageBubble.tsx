import * as stylex from "@stylexjs/stylex";
import { sx } from "../ui/sx";
import { useAgentMessageSummary } from "../hooks/useAgentMessageSummary";
import React, { useId, useState } from "react";
import { z } from "zod";
import type { TranscriptEntry } from "../lib/types";
import { markdownAffordable, renderMarkdown } from "../lib/markdown";
import {
  MarkdownBody,
  useMarkdownOwnPrs,
  useMarkdownRepo,
} from "./MarkdownBody";
import { classifyEntry } from "@tellahq/opensession-protocol/notices";
import type { NoticeIcon as NoticeIconName } from "@tellahq/opensession-protocol/notices";
import { useCurrentUser } from "./UserPicker";
import {
  CommentButton,
  MessageMenuItems,
  MessageThreadSummary,
  type MessageRef,
} from "./comments/MessageActions";
import { Menu } from "../ui/menu";
import { copyToClipboard } from "../lib/share-link";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { MediaExpandButton } from "../ui/media-expand";
import { CopyCheck, useCopy } from "../ui/copy";
import { BASE_PATH } from "../lib/base";
import { resolveEntryImageSrc } from "../lib/osBlob";
import { extBadge } from "../lib/images";
import { useOpenAsset, useOpenAssetPaths } from "../lib/open-asset";
import { assetPathForMediaSrc } from "../lib/asset-preview";
import { fullTime, shortTime } from "../lib/time";
import { UserAvatar } from "./UserAvatar";
import { openGalleryFrom } from "../lib/media-lightbox-gallery";
import { unplacedMedia } from "../lib/placed-media";
import {
  IconArrowUpRight,
  IconChevronRight,
  IconCopy,
  IconDotsHorizontal,
  IconFileText2,
  IconLightbulb,
  IconLink,
  IconPencil,
  IconTrash,
} from "./icons";
import { TextShimmer } from "../ui/text-shimmer";
import { plainStatusText } from "../lib/progress-updates";
import { transcriptDisclosureLedger } from "../lib/transcript-disclosures";
import { useLiveReasoningStatus } from "./session-viewer/live-run-status";
import { useMessageLink } from "../lib/message-link";
import { Collapsible, collapsiblePanelClasses } from "../ui/collapsible";
import { pastedTextLineLabel } from "@tellahq/opensession-protocol/pasted-text";
import { personKey } from "../lib/review-queue";
import { AnsweredAskCard } from "./AnsweredAskCard";
import { YouShouldKnowNotice } from "./YouShouldKnowNotice";
import { useAgentName } from "../hooks/useAgentName";
import { PageCommentCard } from "./PageCommentCard";
import { parseBrowserComment } from "../lib/browser-annotation";
import {
  parseSlackThreadPrompt,
  placeThreadVideos,
  stripSlackDeliveryNotes,
} from "../lib/slack-thread-prompt";
import { SlackThreadCard } from "./SlackThreadCard";
import {
  agentDeliveryStatus,
  outgoingAgentMessage,
} from "../lib/agent-message";

import { fileChip } from "../ui/file-chip";
import {
  msgActivityShimmer,
  msgBody,
  msgBubbleUser,
  msgLabel,
  msgMedia,
  msgOwnTurn,
  msgReasoningBody,
  msgRow,
  msgStepRow,
  msgStepRowBare,
  msgSystemRow,
  msgSystemText,
  msgSystemTone,
  msgSystemToned,
  msgTime,
} from "../lib/msg-classes";
import { cn } from "../ui/cn";
import { reasoningBody, reasoningDisplay } from "../lib/reasoning-display";
import { transcriptEnterClass } from "../lib/transcript-motion";
import {
  MESSAGE_COLLAPSE_CHARS,
  MESSAGE_PREVIEW_CHARS,
} from "../../shared/message-preview";

// Only this much of a message is markdown-parsed eagerly. marked is
// superlinear on input size (~25ms at 10KB, ~400ms at 80KB, seconds past
// 200KB), and a transcript can hold dozens of giant machine-written entries
// (automation prompts embedding a full PR diff) — parsing them all on open is
// what made "Loading transcript…" hang for minutes on such sessions. Longer
// contents render their head plus a "Show full message" expander. The
// budget lives in shared/message-preview.ts so the wire clamp matches it.
// Near-limit messages render in full using the shared collapse threshold.
// Expanded content still renders as markdown when marked can afford it: the
// cost is in a single giant block, not the total size, so a 100 KB table or
// report stays markdown while a message that is one huge blob shows in a
// plain <pre> instantly.
const sessionEntryResponseSchema = z.object({ content: z.string() });

function sizeLabel(chars: number): string {
  return chars >= 1024 ? `${Math.round(chars / 1024)} KB` : `${chars} chars`;
}

/**
 * Message body that clamps how much markdown is parsed eagerly. Contents the
 * server clamped for the wire (entry.contentClamped) fetch the full entry on
 * expand; locally-long contents just reveal in place.
 */
export function ClampedBody({
  content,
  className,
  entry,
  sessionId,
  transformContent,
  pillWhenSingleLine,
}: {
  content: string;
  className: string;
  entry?: TranscriptEntry;
  sessionId?: string;
  /** Display-only repair applied again after a clamped entry hydrates. */
  transformContent?: (content: string) => string;
  /** See MarkdownBody: a person's one-line bubble rounds into a pill. */
  pillWhenSingleLine?: boolean;
}) {
  const wireClamped = !!entry?.contentClamped;
  const fullLength = entry?.contentLength ?? content.length;
  const isLong = wireClamped || content.length >= MESSAGE_COLLAPSE_CHARS;
  const [showAll, setShowAll] = useState(false);
  const [fetched, setFetched] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  // Cut the eager head at a line boundary so we don't render half a line of
  // a diff/log as its own paragraph.
  const head = (() => {
    if (!isLong || showAll) return content;
    const slice = content.slice(0, MESSAGE_PREVIEW_CHARS);
    const nl = slice.lastIndexOf("\n");
    return nl > MESSAGE_PREVIEW_CHARS / 2 ? slice.slice(0, nl) : slice;
  })();

  const rawShown = showAll ? (fetched ?? content) : head;
  const shown = transformContent ? transformContent(rawShown) : rawShown;
  // The head is always within budget; only an expanded body can be too big.
  const asMarkdown = !showAll || markdownAffordable(shown);
  const repo = useMarkdownRepo();
  const ownPrs = useMarkdownOwnPrs();
  const assetPaths = useOpenAssetPaths();
  const markdown = { repo, sessionId, assetPaths, ownPrs };
  const html = asMarkdown ? renderMarkdown(shown, markdown) : "";

  const expand = async () => {
    if (wireClamped && !fetched && entry && sessionId) {
      setFetching(true);
      await (async () => {
        const res = await fetch(
          `${BASE_PATH}/api/sessions/${encodeURIComponent(sessionId)}/entry/${encodeURIComponent(entry.id)}`,
        );
        if (res.ok) {
          const payload: unknown = await res.json();
          const result = sessionEntryResponseSchema.safeParse(payload);
          if (result.success) setFetched(result.data.content);
        }
      })()
        .catch(async () => {
          // keep the wire-clamped text — the tail just stays truncated
        })
        .finally(async () => {
          setFetching(false);
        });
    }
    setShowAll(true);
  };

  const body = asMarkdown ? (
    <MarkdownBody
      className={className}
      html={html || ""}
      markdown={markdown}
      pillWhenSingleLine={pillWhenSingleLine}
    />
  ) : (
    // Huge expanded blobs retain the existing affordable plain-text fallback.
    <pre className="my-1 max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface p-3 font-sans text-label leading-relaxed text-fg">
      {shown}
    </pre>
  );

  return (
    <>
      {body}
      {isLong && (
        <Button
          variant="quiet"
          size="sm"
          disabled={fetching}
          aria-expanded={showAll}
          onClick={showAll ? () => setShowAll(false) : expand}
          className="mt-1 self-start"
        >
          {fetching
            ? "Loading…"
            : showAll
              ? "Collapse"
              : `Show full message · ${sizeLabel(fullLength)}`}
        </Button>
      )}
    </>
  );
}

/**
 * Correspondence with another agent, drawn as one step row like a tool call
 * or a thought: a direction glyph, who it went to or came from, and a one-line
 * preview. Opening it shows the message itself, then who, when and whether it
 * arrived. A chat bubble here split the work fold around it and read as if a
 * person had spoken.
 */
function AgentMessageStep({
  entry,
  toolResult,
  sessionId,
  step,
  enterClass,
}: {
  entry: TranscriptEntry;
  toolResult?: TranscriptEntry;
  sessionId?: string;
  step: boolean;
  enterClass?: string;
}) {
  const e = classifyEntry(entry);
  const outgoing = outgoingAgentMessage(e);
  const peerId = outgoing ? outgoing.to : e.notice?.link?.sessionId;
  const name = useAgentName(peerId);
  const content = outgoing?.content ?? e.content;
  const summary = useAgentMessageSummary(sessionId, entry.id, content);
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const delivery = outgoing ? agentDeliveryStatus(toolResult) : null;
  const failed = delivery === "Not sent";
  const title = outgoing
    ? `To ${name}`
    : e.notice?.kind === "worker-report"
      ? `Report from ${name}`
      : `From ${name}`;
  return (
    <div
      className={cn(step ? msgStepRowBare : msgRow, enterClass)}
      data-eid={e.id}
      data-agent-message={outgoing ? "outgoing" : "incoming"}
      role="group"
      aria-label={
        outgoing ? "Outgoing agent message" : "Incoming agent message"
      }
    >
      <div className="-ml-2 -mr-1">
        <ListRow
          variant="step"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${open ? "Collapse" : "Expand"} message: ${title}`}
          title={`${summary.label}\n${summary.text}`}
          onClick={() => setOpen(!open)}
          className="group items-baseline phone:min-h-10 phone:items-center"
        >
          <span className="relative flex size-step-glyph flex-shrink-0 self-center items-center justify-center text-faint">
            <span className="transition-opacity duration-micro group-hover:opacity-0">
              <IconArrowUpRight
                size={20}
                className={cn(!outgoing && "rotate-180")}
              />
            </span>
            <IconChevronRight
              size={20}
              className={cn(
                // ui-audit-keep: the row's glyph swaps for its disclosure chevron; the row itself is the control.
                "absolute block text-dim opacity-0 transition-[opacity,transform] duration-micro group-hover:opacity-100",
                open && "rotate-90",
              )}
            />
          </span>
          <span className="min-w-0 max-w-[60%] flex-shrink-0 truncate phone:max-w-none phone:flex-shrink text-item-title leading-5 font-medium text-dim transition-colors group-hover:text-fg">
            {title}
          </span>
          {failed ? (
            <span className="flex-shrink-0 text-label leading-4 text-red">
              Not sent
            </span>
          ) : (
            !open && (
              // Phones have room for who, not what: the preview would cut
              // both down to a few letters each.
              <span className="min-w-0 truncate text-label leading-4 text-dim phone:hidden">
                {summary.text}
              </span>
            )
          )}
        </ListRow>
      </div>
      <div
        id={bodyId}
        hidden={!open}
        className={open ? "mb-1 ml-step-indent mr-1" : undefined}
      >
        {open && (
          <>
            <ClampedBody
              className={cn(msgBody, "markdown text-fg")}
              content={content}
              entry={outgoing ? undefined : entry}
              sessionId={sessionId}
              transformContent={
                outgoing
                  ? undefined
                  : (full) =>
                      classifyEntry({
                        ...entry,
                        notice: undefined,
                        content: full,
                      }).content
              }
            />
            <EntryImages
              images={unplacedMedia(e.images, e.content)}
              sessionId={sessionId}
            />
            <EntryVideos videos={unplacedMedia(e.videos, e.content)} />
            <EntryFiles files={e.files} />
            <EntryPastedTexts entry={e} sessionId={sessionId} />
            <div className="mt-1 flex items-center gap-1.5 text-meta text-faint">
              {delivery && (
                <span className={cn(failed && "text-red")}>{delivery}</span>
              )}
              {delivery && <span aria-hidden="true">·</span>}
              <span>{shortTime(e.timestamp)}</span>
              {peerId && peerId !== sessionId && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`${BASE_PATH}/session/${encodeURIComponent(peerId)}`}
                    data-session-id={peerId}
                    className="rounded-control text-faint no-underline hover:text-fg hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring"
                  >
                    Open session
                  </a>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The one way a transcript renders something that isn't a message.
 *
 * Operational lines go through here: runner notices, compactions,
 * review findings, and restart resumes. Agent correspondence renders as chat.
 * The server decides which of those an entry is (classifyEntry in the protocol's notices.ts) and hands back a
 * title, a tone, and at most one body and one action; this component is the
 * only place that decides what any of them LOOK like. Adding a tenth kind of
 * notice must not add a tenth rendering.
 */
function NoticeRow({
  entry,
  sessionId,
  onContinue,
}: {
  entry: TranscriptEntry;
  sessionId?: string;
  onContinue?: () => void;
}) {
  const notice = entry.notice!;
  const [open, setOpen] = useState(false);
  const [continued, setContinued] = useState(false);
  const isCompaction = notice.kind === "compaction";
  const hasRecap = isCompaction && entry.content.trim().length > 0;
  const collapsible = notice.body === "collapsed" || hasRecap;
  const toned = notice.tone !== "info";
  const isError = notice.tone === "error";

  if (isCompaction) {
    return (
      <div className={cn(msgSystemRow, "my-3 w-full")} data-eid={entry.id}>
        <div className="flex w-full items-center gap-3">
          <span aria-hidden="true" className="h-px flex-1 bg-divider" />
          <span
            className={cn(msgSystemText, "shrink-0 gap-1.5")}
            data-tone="info"
          >
            <span>{notice.title}</span>
            {hasRecap && (
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
              >
                {open ? "Hide recap" : "Thread recap"}
              </Button>
            )}
          </span>
          <span aria-hidden="true" className="h-px flex-1 bg-divider" />
        </div>
        {hasRecap && open && (
          <section
            aria-label="Thread recap"
            className="mx-auto mt-2.5 w-full max-w-card rounded-lg border-l-2 border-l-accent bg-panel px-4 py-3 text-left"
          >
            <div className="mb-1.5 text-label font-semibold text-dim">
              Thread recap
            </div>
            <ClampedBody
              className={cn(msgBody, "markdown")}
              content={entry.content}
              entry={entry}
              sessionId={sessionId}
            />
          </section>
        )}
      </div>
    );
  }

  return (
    <div className={msgSystemRow} data-eid={entry.id}>
      <span
        className={cn(
          msgSystemText,
          toned && msgSystemToned,
          isError && msgSystemTone(notice.tone),
          !isError &&
            "data-[tone]:rounded-none data-[tone]:bg-transparent data-[tone]:px-1 data-[tone]:py-0",
          notice.tone === "warn" && "data-[tone=warn]:text-yellow",
        )}
        data-tone={notice.tone}
        role={isError ? "alert" : undefined}
      >
        {toned ? <NoticeGlyph /> : <NoticeIcon icon={notice.icon} />}
        {/* The title is the toggle: a "show" label beside it only added
            noise to a line most people never open. */}
        {collapsible ? (
          // A step row set inline: a long title wraps inside the notice like
          // the words around it, where a Button keeps to one line.
          <ListRow
            variant="step"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline w-auto text-inherit hover:text-dim"
          >
            {notice.title}
          </ListRow>
        ) : (
          <span>{notice.title}</span>
        )}
      </span>
      {collapsible && open && (
        <div className="mx-auto mt-2 w-full max-w-card rounded-lg bg-panel px-4 py-3 text-left">
          <ClampedBody
            className={cn(msgBody, "markdown")}
            content={entry.content}
            entry={entry}
            sessionId={sessionId}
          />
          {notice.link && (
            // The delegated click handler on the transcript navigates on
            // data-session-id, so this opens in place; the href is there
            // for cmd-click and copy-link.
            <a
              className="mt-2.5 block text-xs text-dim no-underline hover:text-fg"
              data-session-id={notice.link.sessionId}
              href={`${BASE_PATH}/session/${notice.link.sessionId}`}
            >
              {notice.link.label}
            </a>
          )}
        </div>
      )}
      {/* A failed run's only next step used to be retyping the prompt. The
			    pill stays the message; this is the one thing to do about it. */}
      {onContinue && (
        <Button
          size="sm"
          disabled={continued}
          onClick={() => {
            setContinued(true);
            onContinue();
          }}
          className="mt-2 self-center"
        >
          {continued ? "Continuing…" : "Continue"}
        </Button>
      )}
    </div>
  );
}

/**
 * What a neutral status line wears in place of the emoji it used to open with:
 * a merged PR, a finished deploy, a completed workflow. The server names the
 * state (`notice.icon`) and this draws it, so the sentence stays plain text.
 *
 * Hand-drawn at the pill's scale rather than taken from `icons.tsx`: that set
 * floors at 20px on purpose, which is nearly twice this 11px line. Same 12px
 * box, 2.2 stroke and inherited colour as NoticeGlyph beside it, so the mark
 * reads as part of the sentence rather than louder than it. Inline rather
 * than a flex child, so a one-line notice stays centered.
 */
function NoticeIcon({ icon }: { icon?: NoticeIconName }) {
  const path = icon ? NOTICE_ICON_PATHS.get(icon) : undefined;
  if (!path) return null;
  return (
    <svg
      className="mr-1.5 inline-block align-[-0.13em]"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}

const NOTICE_ICON_PATHS = new Map<NoticeIconName, React.ReactNode>([
  [
    "merge",
    <>
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M6 21V9a9 9 0 0 0 9 9" />
    </>,
  ],
  [
    "deploy",
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 16.5V8" />
      <path d="m8.2 11.8 3.8-3.8 3.8 3.8" />
    </>,
  ],
  ["done", <path d="M20 6 9 17l-5-5" />],
  [
    "clock",
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v5l3 2" />
    </>,
  ],
]);

/** Triangle-alert glyph for a toned notice; inherits the pill's colour. */
function NoticeGlyph() {
  return (
    // Optical: line-height 1.45 on 11px text leaves the cap ~2px below the
    // box top, so mt-0.5 sets the glyph down on the first line.
    <svg
      className="mt-0.5 flex-none"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

/** Relative time in a message's label row ("5m"), hover for the real one. */
function MsgTime({ ts }: { ts?: string }) {
  if (!ts) return null;
  const label = shortTime(ts);
  if (!label) return null;
  return (
    <Tooltip label={fullTime(ts)}>
      <span className={msgTime}>{label}</span>
    </Tooltip>
  );
}

/** A label already says the teammate's name, so the picture is decorative. */
function TeammateAvatar({ name }: { name: string }) {
  return (
    <span className="inline-flex" aria-hidden="true">
      <UserAvatar name={name} size={16} />
    </span>
  );
}

/** Put a message you already sent back into the composer, so a typo is a fix
 * and a re-send rather than a re-type.
 *
 * It goes out as a NEW message rather than rewriting the old one. The engine
 * keeps the turn it already read, and a session is shared — quietly rewriting
 * a line a teammate read, or that a PR body quotes, is a different promise
 * than editing your own note.
 */
function EditAgainButton({ onClick }: { onClick: () => void }) {
  return (
    <Tooltip label="Edit and send again">
      <Button
        variant="quiet"
        size="sm"
        onClick={onClick}
        aria-label="Edit and send again"
        icon={<IconPencil size={20} />}
      />
    </Tooltip>
  );
}

/** Change or delete a message the conversation accepted but no run has read
 * yet. Edit takes it back into the composer, so it is never sent twice.
 * Unlike the hover actions these stay on the page: a message stuck in this
 * state is the thing the person is looking at. */
function PendingMessageActions({
  onEdit,
  onDelete,
}: {
  onEdit?: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      {onEdit && (
        <Tooltip label="Edit unsent message">
          <Button
            variant="quiet"
            size="sm"
            onClick={onEdit}
            aria-label="Edit unsent message"
            icon={<IconPencil size={20} />}
          />
        </Tooltip>
      )}
      <Tooltip label="Delete unsent message">
        <Button
          variant="quiet"
          size="sm"
          onClick={onDelete}
          aria-label="Delete unsent message"
          icon={<IconTrash size={20} />}
        />
      </Tooltip>
    </>
  );
}

/** Copy the message text as sent. A wire-clamped entry only carries its head,
 * so its full content is fetched first; the pending ClipboardItem keeps the
 * click's user activation while the fetch runs (WebKit drops it otherwise). */
function CopyMessageButton({
  entry,
  sessionId,
}: {
  entry: TranscriptEntry;
  sessionId?: string;
}) {
  const { copied, copy, flash } = useCopy();
  const onClick = () => {
    if (
      !entry.contentClamped ||
      !sessionId ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === "undefined"
    ) {
      copy(entry.content);
      return;
    }
    const full = fetch(
      `${BASE_PATH}/api/sessions/${encodeURIComponent(sessionId)}/entry/${encodeURIComponent(entry.id)}`,
    )
      .then(async (res) => {
        const parsed = sessionEntryResponseSchema.safeParse(
          res.ok ? await res.json() : null,
        );
        return parsed.success ? parsed.data.content : entry.content;
      })
      .then((text) => new Blob([text], { type: "text/plain" }));
    navigator.clipboard.write([new ClipboardItem({ "text/plain": full })]).then(
      () => flash(),
      () => copy(entry.content),
    );
  };
  return (
    <Tooltip label={copied ? "Copied" : "Copy message"}>
      <Button
        variant="quiet"
        size="sm"
        onClick={onClick}
        aria-label={copied ? "Copied" : "Copy message"}
        icon={<CopyCheck copied={copied} idle={<IconCopy size={20} />} />}
      />
    </Tooltip>
  );
}

/** The rarer actions on a person's message, behind ⋯ so the row stays short:
 *  react, comment (unless the row shows it), and a link that opens the
 *  session at this message. */
function BubbleMoreMenu({
  linkEntryId,
  message,
  commentInRow,
}: {
  linkEntryId?: string;
  message?: MessageRef;
  commentInRow?: boolean;
}) {
  const linkTo = useMessageLink();
  const link = linkEntryId && linkTo ? linkTo(linkEntryId) : null;
  if (!link && !message) return null;
  return (
    <Menu.Root>
      <Tooltip label="More">
        <Menu.Trigger
          aria-label="More message actions"
          render={
            <Button
              variant="quiet"
              size="sm"
              icon={<IconDotsHorizontal size={20} />}
            />
          }
        />
      </Tooltip>
      <Menu.Popup side="bottom" align="end" sideOffset={4}>
        {message && (
          <MessageMenuItems message={message} comment={!commentInRow} />
        )}
        {link && (
          <Menu.Item
            onClick={() => copyToClipboard(link, () => toast("Link copied"))}
          >
            <IconLink size={20} className="text-faint" />
            Copy link
          </Menu.Item>
        )}
      </Menu.Popup>
    </Menu.Root>
  );
}

/** The quiet row under a person's bubble: the real time, copy, edit, and ⋯
 *  for react, comment and copy link. A teammate's message has no copy or
 *  edit; it shows Comment instead, the way you answer them without the agent.
 * An unsent message shows only its edit and delete: there is nothing yet to
 * react to, comment on, copy a link to, or send again.
 *
 * The row is always shown, the same as the one under an assistant reply: an
 * action you have to hover to find is one you do not know is there. The time
 * is shown on hover-capable pointers only. The row is absolutely positioned:
 * nothing here may change a block's height, or the virtual transcript's
 * measured rows would resize and jump the scroll. The ::selection
 * mask is the same WebKit fix as the label's: a drag-select sweeping past
 * unselectable text paints a phantom highlight without it, and a fully
 * transparent background is ignored. */
function BubbleMeta({
  ts,
  onEdit,
  pending,
  copy,
  linkEntryId,
  message,
  commentInRow,
}: {
  ts?: string;
  onEdit?: () => void;
  /** Offered while the message waits for a run to pick it up. It replaces
   *  every other action in the row. */
  pending?: { onEdit?: () => void; onDelete: () => void };
  copy?: { entry: TranscriptEntry; sessionId?: string };
  /** The entry a "Copy link" points at; omitted while it is not stored. */
  linkEntryId?: string;
  /** Offers reacting and commenting; omitted while the entry is not stored. */
  message?: MessageRef;
  /** Comment as its own icon rather than inside ⋯ (a teammate's message). */
  commentInRow?: boolean;
}) {
  const row = "absolute top-[calc(100%+2px)] right-0 flex items-center gap-1";
  if (pending)
    return (
      <div className={row}>
        <PendingMessageActions {...pending} />
      </div>
    );
  const label = ts ? fullTime(ts) : "";
  if (!onEdit && !copy && !linkEntryId && !label && !message) return null;
  return (
    <div className={row}>
      {/* First, so the icons stay one unbroken group after it. */}
      {label && (
        <span className="mr-1 hidden text-meta leading-none font-medium whitespace-nowrap text-faint select-none selection:bg-[rgba(0,0,0,0.01)] [@media(hover:hover)]:block">
          {label}
        </span>
      )}
      {copy && <CopyMessageButton {...copy} />}
      {onEdit && <EditAgainButton onClick={onEdit} />}
      {commentInRow && message && <CommentButton message={message} />}
      <BubbleMoreMenu
        linkEntryId={linkEntryId}
        message={message}
        commentInRow={commentInRow && !!message}
      />
    </div>
  );
}

interface Props {
  entry: TranscriptEntry;
  /** Delivery evidence for an outgoing agent message. */
  toolResult?: TranscriptEntry;
  /** This message was inserted at the live edge in the current build. */
  enter?: boolean;
  /** Provider reasoning summary, including legacy rows inferred by the turn
   * grouper before the durable `isReasoning` field existed. */
  reasoning?: boolean;
  /** Sent to the conversation, but the running engine has not read it yet. */
  pendingDelivery?: boolean;
  /**
   * Who owns/drives this session (session.startedBy). An un-attributed user
   * turn is this person's own words, so it's credited to them — "You" only
   * when the current viewer IS the owner. Omitted (e.g. sub-agent panel) means
   * fall back to "You".
   */
  owner?: string;
  /** Lets a wire-clamped entry's "Show full message" fetch the full content. */
  sessionId?: string;
  /** Offered on your own user turns: puts this message back in the composer.
   *  Omitted where there is no composer to put it in (no engine session). */
  onEdit?: (entry: TranscriptEntry) => void;
  /** A just-sent turn the server has not stored yet: its id is the client's
   *  own, so there is nothing a link to it could open. */
  optimistic?: boolean;
  /** Offered with `pendingDelivery` on your own turns: deletes the message
   *  before a run picks it up. */
  onDeletePending?: (entryId: string) => void;
  /** With `onDeletePending`: takes the waiting message back into the composer. */
  onEditPending?: (entryId: string) => void;
  /** Offered on a failed run's notice: starts a turn that picks the work back
   *  up. Passed only for the notice a person can still act on — the last one,
   *  on an idle session (see TranscriptBlocks). */
  onContinue?: () => void;
  /** A step inside an opened fold, between tool rows that sit flush: the
   *  answer takes a narration's even 8px either side instead of a turn's 18px
   *  below and nothing above. */
  step?: boolean;
}

/** Inline images carried on an entry (Read-of-image results, pasted images).
 *  os-blob: markers (transcript-v2 bounded entries) resolve to the
 *  transcript-image route; real srcs pass through untouched.
 *
 *  Exported for the turn fold, which shows a turn's intermediate notes and its
 *  featured media with the same markup a bubble uses. */
export function EntryImages({
  images,
  sessionId,
  right,
  above,
}: {
  images?: string[];
  sessionId?: string;
  /** Attachments under a right-aligned bubble hug its edge. */
  right?: boolean;
  /** The pictures a person sent sit over their bubble, like a phone's
   *  messages app. One keeps its shape at a preview height; several shrink
   *  to a row of square tiles (the native app's size) so a batch of
   *  screenshots does not push the words a viewport down. The lightbox
   *  still opens each one whole. */
  above?: boolean;
}) {
  if (!images || images.length === 0) return null;
  const tiles = above && images.length > 1;
  return (
    <div
      className={cn(
        msgMedia,
        above && "mt-0 mb-1.5",
        tiles && "gap-1.5",
        right && "justify-end",
      )}
    >
      {images.map((raw, i) => {
        const src = resolveEntryImageSrc(raw, sessionId);
        return (
          <a
            key={i}
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="md-image-link"
          >
            {/* md-image is what opens the lightbox (MediaLightbox.tsx). */}
            <img
              className={cn(
                "md-image",
                above && "m-0 max-h-60",
                tiles && "size-24 rounded-control object-cover",
              )}
              src={src}
              alt=""
              loading="lazy"
            />
          </a>
        );
      })}
    </div>
  );
}

/** Inline video players for attached/staged videos (streamed via <base>/media).
 *
 * A player fills its own frame with playback controls, so the way out of it has
 * to be drawn: without this button an OPENSESSION_VIDEO marker gives you a
 * video you can watch and nothing you can do with the file. A recording the
 * agent saved to the session's scratch folder opens as that asset — the same
 * surface a chip opens, with the file's name, Download and Copy link — and
 * anything else opens in the media lightbox, which downloads too. */
export function EntryVideos({
  videos,
  right,
}: {
  videos?: string[];
  right?: boolean;
}) {
  const assetPaths = useOpenAssetPaths();
  const asset = useOpenAsset();
  if (!videos || videos.length === 0) return null;
  return (
    <div className={cn(msgMedia, right && "justify-end")}>
      {videos.map((src, i) => {
        const assetPath = assetPathForMediaSrc(src, assetPaths);
        const opensAsset = Boolean(assetPath) && asset.available;
        return (
          <div key={i} className="md-video-wrap">
            <video
              className="md-video"
              src={src}
              controls
              playsInline
              preload="metadata"
            />
            <MediaExpandButton
              label={opensAsset ? "Open asset" : "Expand"}
              onClick={(e) => {
                if (opensAsset) {
                  asset.open(assetPath!);
                  return;
                }
                const video =
                  e.currentTarget.parentElement?.querySelector("video");
                if (video) openGalleryFrom(video);
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

/** Non-media attachments on a user turn — download chips (served via <base>/media). */
function EntryFiles({
  files,
  right,
}: {
  files?: TranscriptEntry["files"];
  right?: boolean;
}) {
  if (!files || files.length === 0) return null;
  return (
    <div className={cn(msgMedia, right && "justify-end")}>
      {files.map((f, i) => (
        <a
          key={i}
          {...stylex.props(fileChip.card, fileChip.link)}
          href={`/media?path=${encodeURIComponent(f.path)}`}
          download={f.name}
          title={f.name}
        >
          <span {...stylex.props(fileChip.badge)}>{extBadge(f.name)}</span>
          <span {...stylex.props(fileChip.meta)}>
            <span {...stylex.props(fileChip.name)}>{f.name}</span>
            <span {...stylex.props(fileChip.sub)}>Attachment</span>
          </span>
        </a>
      ))}
    </div>
  );
}

/**
 * Large pastes sent beside a message. The model saw each block after the
 * message; a reader gets a card per block that opens in place, so a 6 KB log
 * does not become the bubble. The wire and the store both clamp long content
 * from the tail, which means only the LAST block can be cut short: that card
 * fetches the whole entry when opened.
 */
function EntryPastedTexts({
  entry,
  sessionId,
  right,
}: {
  entry: TranscriptEntry;
  sessionId?: string;
  right?: boolean;
}) {
  const texts = entry.pastedTexts;
  if (!texts?.length) return null;
  return (
    <div className={cn(msgMedia, "flex-col", right && "items-end")}>
      {texts.map((text, i) => (
        <PastedTextCard
          key={i}
          text={text}
          index={i}
          entry={entry}
          sessionId={sessionId}
          truncated={!!entry.contentClamped && i === texts.length - 1}
        />
      ))}
    </div>
  );
}

function PastedTextCard({
  text,
  index,
  entry,
  sessionId,
  truncated,
}: {
  text: string;
  index: number;
  entry: TranscriptEntry;
  sessionId?: string;
  truncated: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const shown = full ?? text;
  const partial = truncated && full === null;

  const hydrate = async () => {
    if (!partial || !sessionId || fetching) return;
    setFetching(true);
    // No `finally`: the React Compiler does not lower it yet.
    try {
      const res = await fetch(
        `${BASE_PATH}/api/sessions/${encodeURIComponent(sessionId)}/entry/${encodeURIComponent(entry.id)}`,
      );
      if (res.ok) {
        const data: { pastedTexts?: string[] } = await res.json();
        const whole = data.pastedTexts?.[index];
        if (whole !== undefined) setFull(whole);
      }
    } catch {
      // The clamped head stays; the card just says it is partial.
    }
    setFetching(false);
  };

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void hydrate();
      }}
      className="flex min-w-0 max-w-full flex-col items-end"
    >
      <Collapsible.Trigger
        {...sx(
          [fileChip.card, fileChip.link],
          "focus-ring cursor-pointer text-left",
        )}
      >
        <span {...stylex.props(fileChip.badge)}>
          <IconFileText2 size={20} />
        </span>
        <span {...stylex.props(fileChip.meta)}>
          <span {...stylex.props(fileChip.name)}>Pasted text</span>
          <span {...stylex.props(fileChip.sub)}>
            {pastedTextLineLabel(shown)}
            {partial ? " · partial" : ""}
            {" · "}
            {fetching ? "Loading…" : open ? "Hide" : "Show"}
          </span>
        </span>
      </Collapsible.Trigger>
      <Collapsible.Panel className={cn(collapsiblePanelClasses, "w-full")}>
        {/* A <pre> for the preserved whitespace: a paste is usually a log or
            a diff, so it keeps its columns. `font-sans` because the app ships
            no Preflight and the UA would set monospace. */}
        <pre className="mt-1.5 max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface p-3 font-sans text-label leading-relaxed text-fg">
          {shown}
        </pre>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

// Memoized: entries keep stable references across stream events (mergeEntries
// reuses objects) and owner is stable upstream, so a tool event appended to
// the transcript re-renders only the affected blocks — not every bubble's
// markdown/highlighting.
export const MessageBubble = function MessageBubble({
  entry,
  toolResult,
  enter = false,
  reasoning = false,
  pendingDelivery = false,
  owner,
  sessionId,
  onEdit,
  optimistic,
  onDeletePending,
  onEditPending,
  onContinue,
  step = false,
}: Props) {
  const me = useCurrentUser();
  // How this entry reads — an operational notice, someone else's words, or an
  // ordinary message — was decided server-side and shipped on the entry
  // (classifyEntry, protocol/notices.ts). Re-running it here is free on an
  // already-classified entry and keeps the UI correct against a server that
  // predates the field, which is what a rolling deploy looks like.
  const e = classifyEntry(entry);
  const displayContent = e.content;
  // Capture the mount decision. A final assistant frame can clear `live` one
  // commit after the message appears; removing the class then would cut its
  // one-shot entrance off mid-fade. Keeping the finished class does not replay
  // the keyframe on ordinary re-renders.
  const [animateArrival] = useState(enter);
  const enterClass = transcriptEnterClass(animateArrival);

  // An answered question is a durable sent receipt. It keeps the question and
  // exact answer visible without making the old choices look actionable.
  if (e.notice?.kind === "ask" && e.notice.ask)
    return <AnsweredAskCard record={e.notice.ask} entryId={e.id} />;

  if (
    outgoingAgentMessage(e) ||
    e.notice?.kind === "session-notice" ||
    e.notice?.kind === "worker-report"
  )
    return (
      <AgentMessageStep
        entry={entry}
        toolResult={toolResult}
        sessionId={sessionId}
        step={step}
        enterClass={enterClass}
      />
    );

  // A side agent's note gets the plugin's answers, not a bare show toggle.
  if (e.notice?.kind === "you-should-know")
    return <YouShouldKnowNotice entry={e} sessionId={sessionId} />;

  // Operational events remain notices; agent correspondence is conversation.
  // A scheduled check-back is one of them: collapsed system line, not a turn.
  if (e.notice)
    return (
      <NoticeRow
        entry={e}
        sessionId={sessionId}
        // Only a failure is something to continue from. Every other
        // notice reports a state, not a stall.
        onContinue={e.notice.tone === "error" ? onContinue : undefined}
      />
    );

  // A teammate's answer routed back into the session (human-in-the-loop):
  // their words, in the bubble any teammate's turn wears (your own bubble
  // with the panel fill back): the "who" lives in the label.
  if (e.type === "user" && e.sender && e.senderVia) {
    return (
      <div
        className={cn(
          msgRow,
          msgOwnTurn,
          enterClass,
          pendingDelivery && "opacity-70",
        )}
        data-delivery-pending={pendingDelivery || undefined}
        data-eid={e.id}
      >
        <div className={msgLabel}>
          <TeammateAvatar name={e.sender} />
          {e.sender} · via Slack
          <MsgTime ts={e.timestamp} />
        </div>
        <EntryImages images={e.images} sessionId={sessionId} right above />
        <ClampedBody
          className={cn(msgBubbleUser, "markdown", "bg-panel")}
          content={
            e.contentClamped
              ? displayContent
              : stripSlackDeliveryNotes(displayContent)
          }
          entry={e}
          sessionId={sessionId}
        />
        <EntryVideos videos={e.videos} right />
        <EntryFiles files={e.files} right />
        <EntryPastedTexts entry={e} sessionId={sessionId} right />
      </div>
    );
  }

  if (e.type === "user") {
    // Who sent this turn: a teammate who steered or sent into the session
    // (e.sender) wins; otherwise it's the session owner's own words. Either
    // way, credit the sender — "You" only when the sender is the current
    // viewer. Falls back to "You" when the owner is unknown.
    const sender = e.sender ?? owner;
    const fromOther =
      sender && personKey(sender) !== personKey(me) ? sender : null;
    // Nothing to show: an entry that strips down to just its "[Name] "
    // delivery attribution is plumbing whose body was fenced context (the
    // auto-continue nudge). Render nothing rather than a label + identity dot
    // hovering above the next message. New turns no longer take an
    // attribution at all (see isContextOnly); this also hides the ones
    // already persisted.
    if (
      !displayContent &&
      !e.images?.length &&
      !e.videos?.length &&
      !e.files?.length &&
      !e.pastedTexts?.length
    ) {
      return null;
    }
    // The clamp cuts content from the tail, and pasted blocks sit at the
    // tail, so once blocks were lifted the message before them is whole: the
    // card takes the "show more", not the bubble.
    const bodyEntry = e.pastedTexts?.length
      ? { ...e, contentClamped: undefined, contentLength: undefined }
      : e;
    // A comment made on a page or an asset shows where as a card over the
    // bubble, with its screenshot (the one picture the layer sends), and the
    // bubble keeps only what the person wrote.
    const pageComment =
      displayContent && !e.contentClamped
        ? parseBrowserComment(displayContent)
        : null;
    const commentShot =
      pageComment && e.images?.length === 1 ? e.images[0] : undefined;
    // A Slack mention arrives as the thread it was asked in plus the ask:
    // the thread shows as a card over the bubble, which keeps only the ask.
    // The attachment note is for the agent; the files show under the bubble.
    const slackThread =
      !pageComment && displayContent && !e.contentClamped
        ? parseSlackThreadPrompt(displayContent)
        : null;
    const threadVideos = slackThread
      ? placeThreadVideos(slackThread, e.videos)
      : null;
    const bubbleText =
      pageComment?.text ??
      slackThread?.request ??
      (displayContent && !e.contentClamped
        ? stripSlackDeliveryNotes(displayContent)
        : displayContent);
    // Your own settled messages skip the label entirely — the right-aligned
    // bubble already says "you". Turns sent by someone else keep the
    // attribution label.
    return (
      <div
        className={cn(
          msgRow,
          "msg-user",
          msgOwnTurn,
          enterClass,
          // Person turns hang their quiet actions below the bubble. Reserve
          // that clearance from the optimistic mount: when Edit appears on the
          // durable row, the phone timeline must not grow underneath it.
          "mb-8",
          pendingDelivery && "opacity-70",
        )}
        data-delivery-pending={pendingDelivery || undefined}
        data-eid={e.id}
      >
        {fromOther && (
          <div className={msgLabel}>
            <TeammateAvatar name={fromOther} />
            {fromOther}
            <MsgTime ts={e.timestamp} />
          </div>
        )}
        {/* One stack anchors the quiet actions below both the bubble and attachments. */}
        <div className="relative flex min-w-0 flex-col">
          {/* A teammate's turn shows its time in the label and offers
              Comment out front: copy and edit stay with your own words. */}
          <BubbleMeta
            ts={fromOther ? undefined : e.timestamp}
            onEdit={!fromOther && onEdit ? () => onEdit(e) : undefined}
            pending={
              !fromOther && pendingDelivery && onDeletePending
                ? {
                    onEdit: onEditPending
                      ? () => onEditPending(e.id)
                      : undefined,
                    onDelete: () => onDeletePending(e.id),
                  }
                : undefined
            }
            copy={
              !fromOther && displayContent ? { entry: e, sessionId } : undefined
            }
            linkEntryId={optimistic ? undefined : e.id}
            commentInRow={!!fromOther}
            message={
              optimistic
                ? undefined
                : {
                    entryId: e.id,
                    author: fromOther || owner || "You",
                    text: displayContent || "",
                  }
            }
          />
          {pageComment ? (
            <PageCommentCard
              comment={pageComment}
              screenshot={
                commentShot
                  ? resolveEntryImageSrc(commentShot, sessionId)
                  : undefined
              }
            />
          ) : null}
          <EntryImages
            images={commentShot ? undefined : e.images}
            sessionId={sessionId}
            right
            above
          />
          {slackThread ? (
            <SlackThreadCard
              thread={slackThread}
              sessionId={sessionId}
              videos={threadVideos?.placed}
            />
          ) : null}
          {bubbleText && (
            <ClampedBody
              // Only your own words wear the accent; a teammate's stay neutral.
              className={cn(msgBubbleUser, "markdown", fromOther && "bg-panel")}
              pillWhenSingleLine
              content={bubbleText}
              entry={bodyEntry}
              sessionId={sessionId}
            />
          )}
          <EntryVideos videos={threadVideos?.rest ?? e.videos} right />
          <EntryFiles files={e.files} right />
          <EntryPastedTexts entry={e} sessionId={sessionId} right />
          {!optimistic && (
            <MessageThreadSummary
              align="end"
              className="mt-1"
              message={{
                entryId: e.id,
                author: fromOther || owner || "You",
                text: displayContent || "",
              }}
            />
          )}
        </div>
      </div>
    );
  }

  if (reasoning || e.isReasoning) {
    return (
      <div className={cn(msgStepRowBare, enterClass)}>
        <ReasoningStep
          entries={[{ ...e, content: displayContent }]}
          active={enter}
          expandAll={false}
          sessionId={sessionId}
        />
      </div>
    );
  }

  // Ordinary replies need no speaker label: the conversation header identifies
  // this agent. Only agent-to-agent messages need the extra routing context.
  return (
    <div className={cn(step ? msgStepRow : msgRow, enterClass)} data-eid={e.id}>
      <ClampedBody
        className={cn(msgBody, "markdown text-fg")}
        content={displayContent}
        entry={e}
        sessionId={sessionId}
      />
      <EntryImages
        images={unplacedMedia(e.images, e.content)}
        sessionId={sessionId}
      />
      <EntryVideos videos={unplacedMedia(e.videos, e.content)} />
    </div>
  );
};

/** The one line a folded thinking step shows: the latest heading, else the
 * first line of its prose, without Markdown syntax. */
function reasoningExcerpt(
  displays: ReadonlyArray<{ title: string; body: string }>,
): string {
  const title = displays.findLast((display) => display.title)?.title;
  if (title) return plainStatusText(title.split("\n").at(-1) ?? "");
  const body = displays.find((display) => display.body)?.body ?? "";
  const line = body
    .split("\n")
    .map((row) => row.replace(/^\s*(?:[#>*-]+|\d+\.)\s+/, "").trim())
    .find(Boolean);
  return line ? plainStatusText(line) : "";
}

/** One thinking step inside the work rail, drawn like a tool row: a glyph,
 * "Thinking", and one line of what it was about. Opening it shows the full
 * trace. Adjacent provider events join one step instead of a ladder of
 * near-identical traces. */
export function ReasoningStep({
  entries,
  active,
  expandAll,
  sessionId,
}: {
  entries: TranscriptEntry[];
  active: boolean;
  /** The work is always open: show the trace in place. */
  expandAll: boolean;
  sessionId?: string;
}) {
  const displays = entries.map((entry) => reasoningDisplay(entry.content));
  const excerpt = reasoningExcerpt(displays);
  const last = entries[entries.length - 1];
  const ids = entries.map((entry) => entry.id);
  const live = useLiveReasoningStatus(active);
  const [remembered] = useState(() =>
    transcriptDisclosureLedger.read("reasoning", sessionId, ids),
  );
  const [open, setOpen] = useState(remembered ?? expandAll);
  const hasBody =
    displays.some((display) => display.body) ||
    entries.some((entry) => entry.images?.length);
  const label = live.thinking ? (
    <TextShimmer
      className={cn(
        "flex-shrink-0 text-item-title leading-5 font-medium",
        msgActivityShimmer,
      )}
    >
      Thinking
    </TextShimmer>
  ) : (
    <span className="flex-shrink-0 text-item-title leading-5 font-medium text-dim transition-colors group-hover:text-fg">
      Thinking
    </span>
  );
  const row = (
    <>
      <span className="relative flex size-step-glyph flex-shrink-0 self-center items-center justify-center text-faint">
        <span
          className={cn(
            hasBody &&
              "transition-opacity duration-micro group-hover:opacity-0",
          )}
        >
          <IconLightbulb size={20} />
        </span>
        {hasBody && (
          <IconChevronRight
            size={20}
            className={cn(
              // ui-audit-keep: the row's glyph swaps for its disclosure chevron; the row itself is the control.
              "absolute block text-dim opacity-0 transition-[opacity,transform] duration-micro group-hover:opacity-100",
              open && "rotate-90",
            )}
          />
        )}
      </span>
      {label}
      {excerpt && !(open && hasBody) && (
        <span className="min-w-0 truncate text-label leading-4 text-dim">
          {excerpt}
        </span>
      )}
    </>
  );
  return (
    <div className="-ml-2 -mr-1" data-eid={last.id} data-reasoning="">
      {hasBody ? (
        <ListRow
          variant="step"
          aria-expanded={open}
          onClick={() => {
            transcriptDisclosureLedger.write(
              "reasoning",
              sessionId,
              ids,
              !open,
            );
            setOpen(!open);
          }}
          className="group items-baseline phone:min-h-10 phone:items-center"
        >
          {row}
        </ListRow>
      ) : (
        // The same line, at rest: nothing to open.
        <div className="flex w-full min-w-0 items-baseline gap-2 px-1 py-0.5">
          {row}
        </div>
      )}
      {open && hasBody && (
        <div className="mb-1 ml-step-indent mr-1">
          {entries.map((entry, index) => {
            const body = displays[index].body;
            return body ? (
              <ClampedBody
                key={entry.id}
                className={cn(msgReasoningBody, "markdown")}
                content={body}
                entry={entry}
                sessionId={sessionId}
                transformContent={reasoningBody}
              />
            ) : null;
          })}
          {entries.map((entry) => (
            <EntryImages
              key={`${entry.id}:images`}
              images={entry.images}
              sessionId={sessionId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
