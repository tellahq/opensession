import { applyMediaSize, mediaSizeFromSrc } from "../lib/media-size";
import { markdownStyles, mediaStyles } from "../lib/markdown-classes";
import * as stylex from "@stylexjs/stylex";
import { sx, type Styles } from "../ui/sx";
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
import { TranscriptVideo } from "./media/TranscriptVideo";
import { CopyCheck, useCopy } from "../ui/copy";
import { BASE_PATH } from "../lib/base";
import { resolveEntryImageSrc } from "../lib/osBlob";
import { extBadge, isPlayableVideo } from "../lib/images";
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
import { msgStyles, msgSystemTone } from "../lib/msg-classes";
import { stepRow } from "../lib/transcript-rows";
import {
  msgScale,
  reasoningRowMarker,
  transcriptColor,
  transcriptRail,
} from "../lib/transcript.stylex";
import { focusStyles } from "../ui/focus-styles";
import { answerMarker, messageMarker } from "../ui/markers.stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  motion,
  opacity,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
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

const styles = stylex.create({
  /** A message too big to parse as markdown, and an opened paste: the
   *  preserved whitespace of a <pre>, in the body face. */
  plainPre: {
    overflow: "auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
    padding: space.s12,
    fontFamily: "var(--sans)",
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  plainPreBlob: { marginBlock: space.s4, maxHeight: msgScale.plainPreMax },
  plainPrePaste: { marginTop: space.s6, maxHeight: msgScale.pastePreMax },
  rotated: { rotate: "90deg" },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  expandButton: { marginTop: space.s4, alignSelf: "flex-start" },
  /** A compaction: its pill between two rules across the column. */
  compactionRow: { marginTop: space.s12 },
  compactionLine: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: space.s12,
  },
  rule: {
    height: stroke.hairline,
    flex: 1,
    backgroundColor: color.divider,
  },
  noShrink: { flexShrink: 0 },
  /** The card a notice opens into: a thread recap, a collapsed body. */
  noticeCard: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.card,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s16,
    paddingBlock: space.s12,
    textAlign: "left",
  },
  recapCard: {
    marginTop: space.s10,
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.double,
    borderLeftColor: color.accent,
  },
  recapTitle: {
    marginBottom: space.s6,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  noticeBody: { marginTop: space.s8 },
  /** A notice that is not an error drops the pill's surface. */
  noticeBare: {
    borderRadius: 0,
    backgroundColor: color.transparent,
    paddingInline: space.s4,
    paddingBlock: 0,
  },
  noticeWarn: { color: color.yellow },
  /** A collapsible notice's title, set inline so a long one wraps with the
   *  words around it. */
  noticeToggle: {
    display: "inline",
    width: "auto",
    color: {
      default: "inherit",
      ":hover": { default: "inherit", [media.hover]: color.dim },
    },
  },
  noticeLink: {
    marginTop: space.s10,
    display: "block",
    fontSize: text.label,
    lineHeight: leading.small,
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
    textDecorationLine: "none",
  },
  continueButton: { marginTop: space.s8, alignSelf: "center" },
  noticeIcon: {
    marginRight: space.s6,
    display: "inline-block",
    verticalAlign: msgScale.noticeIconAlign,
  },
  /** Optical: line-height 1.45 on 11px text leaves the cap ~2px below the
   *  box top, so the glyph steps down onto the first line. */
  noticeGlyph: { marginTop: space.s2, flex: "none" },
  inlineFlex: { display: "inline-flex" },
  faint: { color: color.faint },
  /** The quiet actions under a person's bubble. Absolute: nothing here may
   *  change a block's height, or the virtual transcript's measured rows would
   *  resize and jump the scroll. */
  metaRow: {
    position: "absolute",
    top: msgScale.metaTop,
    right: 0,
    display: "flex",
    alignItems: "center",
    gap: space.s4,
  },
  /** A settled message's row waits for the message's hover, as ChatGPT's
   *  does: the transcript reads as the conversation, not a toolbar under
   *  every turn. Keyboard focus and an open menu keep it up; touch screens,
   *  which cannot hover, always show it. */
  metaReveal: {
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    // Shown on a resting pointer only, so a sweep across the transcript
    // does not flash every row it crosses; it leaves a step slower.
    transitionDuration: {
      default: motion.standard,
      [stylex.when.ancestor(":hover", messageMarker)]: {
        default: motion.standard,
        [media.hover]: motion.micro,
      },
    },
    transitionDelay: {
      default: "0s",
      [stylex.when.ancestor(":hover", messageMarker)]: {
        default: "0s",
        [media.hover]: motion.hoverIntent,
      },
    },
    // ui-audit-keep: a message's actions show with the message's hover, as in ChatGPT; touch always shows them.
    opacity: {
      default: 0,
      [media.touch]: 1,
      // On the row itself: a `:has()` in an ancestor's condition restyles
      // the whole page on every DOM change (styles/has-selectors.test.ts).
      ":has(:focus-visible)": 1,
      ":has([data-popup-open])": 1,
      [stylex.when.ancestor(":hover", messageMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
  },
  /** The real time, on hover-capable pointers only. */
  metaTime: {
    marginRight: space.s4,
    display: { default: "none", [media.hover]: "block" },
    fontSize: text.meta,
    fontWeight: weight.medium,
    lineHeight: leading.none,
    whiteSpace: "nowrap",
    color: tint.faint75,
    userSelect: "none",
    "::selection": { backgroundColor: transcriptColor.selectionMask },
  },
  mediaAbove: { marginTop: 0, marginBottom: space.s6 },
  mediaTiles: { gap: space.s6 },
  mediaEnd: { justifyContent: "flex-end" },
  mediaColumn: { flexDirection: "column" },
  mediaColumnEnd: { alignItems: "flex-end" },
  imageAbove: { margin: 0, maxHeight: msgScale.imageAboveMax },
  imageTile: {
    width: msgScale.imageTile,
    height: msgScale.imageTile,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
  },
  paste: {
    display: "flex",
    minWidth: 0,
    maxWidth: "100%",
    flexDirection: "column",
    alignItems: "flex-end",
  },
  pasteTrigger: { cursor: "pointer", textAlign: "left" },
  fullWidth: { width: "100%" },
  agentArrowIn: { rotate: "180deg" },
  pending: { opacity: opacity.quiet },
  personTurn: { marginBottom: space.s32 },
  bubbleStack: {
    position: "relative",
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
  },
  threadSummary: { marginTop: space.s4 },
  /** A thinking step: "Thinking" and the glyph slot it leads with. */
  thinkingLabel: {
    flexShrink: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    lineHeight: leading.box20,
  },
  thinkingRest: {
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", reasoningRowMarker)]: {
        default: color.dim,
        [media.hover]: color.fg,
      },
    },
    transitionProperty: "color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  thinkingGlyph: {
    position: "relative",
    display: "flex",
    width: transcriptRail.stepGlyph,
    height: transcriptRail.stepGlyph,
    flexShrink: 0,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  thinkingGlyphSwap: {
    opacity: {
      default: null,
      [stylex.when.ancestor(":hover", reasoningRowMarker)]: {
        default: null,
        [media.hover]: 0,
      },
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  thinkingChevron: {
    position: "absolute",
    display: "block",
    color: color.dim,
    // ui-audit-keep: the row's glyph swaps for its disclosure chevron; the row itself is the control.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", reasoningRowMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
    transitionProperty: "opacity, transform",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  /** An agent message's step title: who it went to or came from. It yields
   *  the row to the preview on a desktop, which a phone drops. */
  agentTitle: {
    maxWidth: { default: "60%", [media.phone]: "none" },
    flexShrink: { default: 0, [media.phone]: 1 },
  },
  agentFailed: {
    flexShrink: 0,
    fontSize: text.label,
    lineHeight: leading.box16,
    color: color.red,
  },
  agentPreview: { display: { default: null, [media.phone]: "none" } },
  agentFoot: {
    marginTop: space.s4,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  red: { color: color.red },
  agentLink: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.fg },
    },
    textDecorationLine: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": stroke.double },
    outlineColor: { default: null, ":focus-visible": color.accent },
  },
  excerpt: {
    fontSize: text.label,
    lineHeight: leading.box16,
    color: color.dim,
  },
  reasoning: { marginLeft: `-${space.s8}`, marginRight: `-${space.s4}` },
  reasoningRow: {
    alignItems: { default: "baseline", [media.phone]: "center" },
    minHeight: { default: null, [media.phone]: controlHeight.xl },
  },
  reasoningRest: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
    paddingInline: space.s4,
    paddingBlock: space.s2,
  },
  reasoningTrace: {
    marginBottom: space.s4,
    marginLeft: transcriptRail.stepIndent,
    marginRight: space.s4,
  },
});

/** A prose body's classes: the `msg-body` and `markdown` hooks base CSS
 *  reads (selection policy, the container's child trim), then its StyleX:
 *  the markdown container's, then the body's own. */
function bodyClass(...extra: Styles[]): string {
  return cn(
    "msg-body markdown",
    stylex.props([markdownStyles.root, msgStyles.body, extra]).className,
  );
}

/** A person's bubble, as `bodyClass` is a prose body. */
function bubbleClass(...extra: Styles[]): string {
  return cn(
    "msg-body markdown",
    stylex.props([markdownStyles.root, msgStyles.bubble, extra]).className,
  );
}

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
    <pre {...stylex.props(styles.plainPre, styles.plainPreBlob)}>{shown}</pre>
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
          xstyle={styles.expandButton}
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
      {...sx(
        [msgStyles.row, !step && msgStyles.rowTurn],
        cn("msg", enterClass),
      )}
      data-eid={e.id}
      data-agent-message={outgoing ? "outgoing" : "incoming"}
      role="group"
      aria-label={
        outgoing ? "Outgoing agent message" : "Incoming agent message"
      }
    >
      <div {...stylex.props(styles.reasoning)}>
        <ListRow
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${open ? "Collapse" : "Expand"} message: ${title}`}
          title={`${summary.label}\n${summary.text}`}
          onClick={() => setOpen(!open)}
          variant="bare"
          {...stepRow(styles.reasoningRow, reasoningRowMarker)}
        >
          <span {...stylex.props(styles.thinkingGlyph)}>
            <span {...stylex.props(styles.thinkingGlyphSwap)}>
              <IconArrowUpRight
                size={20}
                {...stylex.props(!outgoing && styles.agentArrowIn)}
              />
            </span>
            <IconChevronRight
              size={20}
              // The row's glyph swaps for its disclosure chevron under the
              // pointer; the row itself is the control.
              {...stylex.props(styles.thinkingChevron, open && styles.rotated)}
            />
          </span>
          <span
            {...stylex.props(
              styles.thinkingLabel,
              styles.thinkingRest,
              styles.truncate,
              styles.agentTitle,
            )}
          >
            {title}
          </span>
          {failed ? (
            <span {...stylex.props(styles.agentFailed)}>Not sent</span>
          ) : (
            !open && (
              // Phones have room for who, not what: the preview would cut
              // both down to a few letters each.
              <span
                {...stylex.props(
                  styles.truncate,
                  styles.excerpt,
                  styles.agentPreview,
                )}
              >
                {summary.text}
              </span>
            )
          )}
        </ListRow>
      </div>
      <div
        id={bodyId}
        hidden={!open}
        {...stylex.props(open && styles.reasoningTrace)}
      >
        {open && (
          <>
            <ClampedBody
              className={bodyClass(msgStyles.fg)}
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
            <div {...stylex.props(styles.agentFoot)}>
              {delivery && (
                <span {...stylex.props(failed && styles.red)}>{delivery}</span>
              )}
              {delivery && <span aria-hidden="true">·</span>}
              <span>{shortTime(e.timestamp)}</span>
              {peerId && peerId !== sessionId && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`${BASE_PATH}/session/${encodeURIComponent(peerId)}`}
                    data-session-id={peerId}
                    {...stylex.props(styles.agentLink)}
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
      <div
        {...sx(
          [msgStyles.row, msgStyles.rowSystem, styles.compactionRow],
          "msg",
        )}
        data-eid={entry.id}
      >
        <div {...stylex.props(styles.compactionLine)}>
          <span aria-hidden="true" {...stylex.props(styles.rule)} />
          <span
            {...sx(
              [msgStyles.system, msgStyles.systemPill, styles.noShrink],
              "msg-system-text",
            )}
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
          <span aria-hidden="true" {...stylex.props(styles.rule)} />
        </div>
        {hasRecap && open && (
          <section
            aria-label="Thread recap"
            {...stylex.props(styles.noticeCard, styles.recapCard)}
          >
            <div {...stylex.props(styles.recapTitle)}>Thread recap</div>
            <ClampedBody
              className={bodyClass()}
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
    <div
      {...sx([msgStyles.row, msgStyles.rowSystem], "msg")}
      data-eid={entry.id}
    >
      <span
        // Only an error keeps the pill: every other notice is a line of text
        // in the column, its glyph leading.
        {...sx(
          [
            msgStyles.system,
            msgStyles.systemPill,
            toned && msgStyles.systemToned,
            isError ? msgSystemTone(notice.tone) : styles.noticeBare,
            notice.tone === "warn" && styles.noticeWarn,
          ],
          "msg-system-text",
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
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            variant="bare"
            {...stepRow(styles.noticeToggle)}
          >
            {notice.title}
          </ListRow>
        ) : (
          <span>{notice.title}</span>
        )}
      </span>
      {collapsible && open && (
        <div {...stylex.props(styles.noticeCard, styles.noticeBody)}>
          <ClampedBody
            className={bodyClass()}
            content={entry.content}
            entry={entry}
            sessionId={sessionId}
          />
          {notice.link && (
            // The delegated click handler on the transcript navigates on
            // data-session-id, so this opens in place; the href is there
            // for cmd-click and copy-link.
            <a
              {...stylex.props(styles.noticeLink)}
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
          xstyle={styles.continueButton}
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
      {...stylex.props(styles.noticeIcon)}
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
      {...stylex.props(styles.noticeGlyph)}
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
      <span {...stylex.props(msgStyles.time)}>{label}</span>
    </Tooltip>
  );
}

/** A label already says the teammate's name, so the picture is decorative. */
function TeammateAvatar({ name }: { name: string }) {
  return (
    <span {...stylex.props(styles.inlineFlex)} aria-hidden="true">
      <UserAvatar name={name} size={12} />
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
            <IconLink size={20} {...stylex.props(styles.faint)} />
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
 * The row shows with the message's hover, the same as the one under an
 * assistant reply; touch screens always show it. An unsent message's edit and
 * delete stay up: they are its state, not quiet actions. The row is
 * absolutely positioned:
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
  if (pending)
    return (
      <div {...stylex.props(styles.metaRow)}>
        <PendingMessageActions {...pending} />
      </div>
    );
  const label = ts ? fullTime(ts) : "";
  if (!onEdit && !copy && !linkEntryId && !label && !message) return null;
  return (
    <div {...stylex.props(styles.metaRow, styles.metaReveal)}>
      {/* First, so the icons stay one unbroken group after it. */}
      {label && (
        <span {...stylex.props(msgStyles.time, styles.metaTime)}>{label}</span>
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
  // A picture whose file is gone drops out of the row rather than showing
  // the browser's broken glyph (the message itself says so in place,
  // lib/missing-still.ts).
  const [gone, setGone] = useState<readonly string[]>([]);
  const shown = images?.filter((raw) => !gone.includes(raw)) ?? [];
  if (shown.length === 0) return null;
  const tiles = above && shown.length > 1;
  return (
    <div
      {...stylex.props(
        msgStyles.media,
        above && styles.mediaAbove,
        tiles && styles.mediaTiles,
        right && styles.mediaEnd,
      )}
    >
      {shown.map((raw) => {
        const src = resolveEntryImageSrc(raw, sessionId);
        // A still the server measured holds its box before it loads
        // (lib/media-size.ts, `.md-sized` in base-markdown.css). Pictures a
        // person sent keep their own preview height and tiles.
        const size = above ? null : mediaSizeFromSrc(raw);
        return (
          <a
            key={raw}
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            // `md-image-link` is the lightbox's hook (MediaLightbox.tsx).
            {...sx(
              [mediaStyles.imageLink, size && mediaStyles.imageLinkSized],
              "md-image-link",
            )}
            ref={(el) => {
              if (el && size) applyMediaSize(el, size);
            }}
          >
            {/* md-image is what opens the lightbox (MediaLightbox.tsx). */}
            <img
              {...sx(
                [
                  mediaStyles.image,
                  mediaStyles.zoom,
                  above && styles.imageAbove,
                  tiles && styles.imageTile,
                  size && mediaStyles.imageSized,
                ],
                "md-image",
              )}
              src={src}
              alt=""
              loading="lazy"
              onError={() => setGone((prev) => [...prev, raw])}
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
 * to be drawn: without its expand control an OPENSESSION_VIDEO marker gives
 * you a video you can watch and nothing you can do with the file. A recording the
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
    <div {...stylex.props(msgStyles.media, right && styles.mediaEnd)}>
      {videos.map((src, i) => {
        const assetPath = assetPathForMediaSrc(src, assetPaths);
        const opensAsset = Boolean(assetPath) && asset.available;
        return (
          <TranscriptVideo
            key={i}
            src={src}
            expandLabel={opensAsset ? "Open asset" : "Expand"}
            onExpand={
              opensAsset ? () => asset.open(assetPath!) : openGalleryFrom
            }
          />
        );
      })}
    </div>
  );
}

/** Files on a user turn: videos as players, the rest as download chips
 *  (served via <base>/media). */
function EntryFiles({
  files,
  right,
}: {
  files?: TranscriptEntry["files"];
  right?: boolean;
}) {
  if (!files || files.length === 0) return null;
  // A video plays in the chat's own player, like one the agent shows; every
  // other file is a download chip.
  const videos = files.filter((f) => isPlayableVideo(f.name));
  const rest = files.filter((f) => !isPlayableVideo(f.name));
  return (
    <>
      <EntryVideos
        videos={videos.map((f) => `/media?path=${encodeURIComponent(f.path)}`)}
        right={right}
      />
      {rest.length > 0 && (
        <div {...stylex.props(msgStyles.media, right && styles.mediaEnd)}>
          {rest.map((f, i) => (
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
      )}
    </>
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
    <div
      {...stylex.props(
        msgStyles.media,
        styles.mediaColumn,
        right && styles.mediaColumnEnd,
      )}
    >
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
      {...stylex.props(styles.paste)}
    >
      <Collapsible.Trigger
        {...stylex.props(
          fileChip.card,
          fileChip.link,
          focusStyles.ring,
          styles.pasteTrigger,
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
      <Collapsible.Panel
        className={cn(
          collapsiblePanelClasses,
          stylex.props(styles.fullWidth).className,
        )}
      >
        {/* A <pre> for the preserved whitespace: a paste is usually a log or
            a diff, so it keeps its columns. `font-sans` because the app ships
            no Preflight and the UA would set monospace. */}
        <pre {...stylex.props(styles.plainPre, styles.plainPrePaste)}>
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
        {...sx(
          [
            msgStyles.row,
            msgStyles.rowTurn,
            msgStyles.ownTurn,
            pendingDelivery && styles.pending,
          ],
          cn("msg", enterClass),
        )}
        data-delivery-pending={pendingDelivery || undefined}
        data-eid={e.id}
      >
        <div {...sx(msgStyles.label, "msg-label")}>
          {e.sender} · via Slack
          <MsgTime ts={e.timestamp} />
          <TeammateAvatar name={e.sender} />
        </div>
        <EntryImages images={e.images} sessionId={sessionId} right above />
        <ClampedBody
          className={bubbleClass(msgStyles.bubbleOther)}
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
        {...sx(
          [
            msgStyles.row,
            msgStyles.rowTurn,
            msgStyles.ownTurn,
            // Person turns hang their quiet actions below the bubble. Reserve
            // that clearance from the optimistic mount: when Edit appears on
            // the durable row, the phone timeline must not grow underneath it.
            styles.personTurn,
            pendingDelivery && styles.pending,
            messageMarker,
          ],
          cn("msg msg-user", enterClass),
        )}
        data-delivery-pending={pendingDelivery || undefined}
        data-eid={e.id}
      >
        {fromOther && (
          <div {...sx(msgStyles.label, "msg-label")}>
            {fromOther}
            <TeammateAvatar name={fromOther} />
          </div>
        )}
        {/* One stack anchors the quiet actions below both the bubble and attachments. */}
        <div {...stylex.props(styles.bubbleStack)}>
          {/* Every turn's time sits under it. A teammate's offers Comment
              out front: copy and edit stay with your own words. */}
          <BubbleMeta
            ts={e.timestamp}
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
              className={bubbleClass(!!fromOther && msgStyles.bubbleOther)}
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
              className={stylex.props(styles.threadSummary).className}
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
      <div {...sx(msgStyles.row, cn("msg", enterClass))}>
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
    <div
      {...sx(
        // answerMarker: inside a fold the answer's TurnFooter is the next
        // sibling and shows with this hover.
        [
          msgStyles.row,
          step ? msgStyles.rowStep : msgStyles.rowTurn,
          answerMarker,
        ],
        cn("msg", enterClass),
      )}
      data-eid={e.id}
    >
      <ClampedBody
        className={bodyClass(msgStyles.fg)}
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
      className={
        stylex.props(styles.thinkingLabel, msgStyles.activityShimmer).className
      }
    >
      Thinking
    </TextShimmer>
  ) : (
    <span {...stylex.props(styles.thinkingLabel, styles.thinkingRest)}>
      Thinking
    </span>
  );
  const row = (
    <>
      <span {...stylex.props(styles.thinkingGlyph)}>
        <span {...stylex.props(hasBody && styles.thinkingGlyphSwap)}>
          <IconLightbulb size={20} />
        </span>
        {hasBody && (
          <IconChevronRight
            size={20}
            // The row's glyph swaps for its disclosure chevron under the
            // pointer; the row itself is the control.
            {...stylex.props(styles.thinkingChevron, open && styles.rotated)}
          />
        )}
      </span>
      {label}
      {excerpt && !(open && hasBody) && (
        <span {...stylex.props(styles.truncate, styles.excerpt)}>
          {excerpt}
        </span>
      )}
    </>
  );
  return (
    <div
      {...stylex.props(styles.reasoning)}
      data-eid={last.id}
      data-reasoning=""
    >
      {hasBody ? (
        <ListRow
          variant="bare"
          {...stepRow(styles.reasoningRow, reasoningRowMarker)}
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
        >
          {row}
        </ListRow>
      ) : (
        // The same line, at rest: nothing to open.
        <div {...stylex.props(styles.reasoningRest)}>{row}</div>
      )}
      {open && hasBody && (
        <div {...stylex.props(styles.reasoningTrace)}>
          {entries.map((entry, index) => {
            const body = displays[index].body;
            return body ? (
              <ClampedBody
                key={entry.id}
                className={cn("msg-reasoning-body", bodyClass(msgStyles.dim))}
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
