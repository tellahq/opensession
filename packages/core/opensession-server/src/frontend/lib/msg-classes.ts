import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { markdownStyles } from "./markdown-classes";
import { mdMisc, mdSize } from "./markdown.stylex";
import {
  color,
  corner,
  geometry,
  leading,
  radius,
  space,
  text,
  tint,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import {
  msgScale,
  transcriptColor,
  transcriptMotion,
} from "./transcript.stylex";

/**
 * Transcript message styles, what used to be the `msg-*` family in
 * the old global stylesheet. `msgStyles` is the StyleX form the transcript composes; the
 * string constants below it are the same styles as class strings, for the
 * surfaces outside the transcript that still join them with `cn()`.
 *
 * A message row is rendered from four surfaces (MessageBubble, SessionViewer's
 * optimistic and streaming bubbles, TurnBlock's intermediate replies, the Desk
 * pane), so the shared shapes live here instead of being re-typed — and
 * re-drifted — at each call site.
 *
 * A handful of `msg-*` names survive on the markup as bare hooks with no
 * styling of their own, because things OUTSIDE this migration name them:
 *
 *   · base.css's selection policy (`chrome isn't selectable, content is`)
 *     names .msg, .msg-label, .msg-body and .msg-system-text;
 *   · base.css owns the streaming caret animation that hangs off the
 *     `.msg-streaming` ancestor and names it again in reduced-motion rules;
 *   · useSessionScroll queries `.msg` and `.msg-user` to find turn boundaries.
 *
 * Dropping one of those class names breaks copy/paste or scroll-to-turn
 * behaviour silently, so they stay.
 */

/** The streaming caret's ancestor: the live turn's row (`msgStreamingRow`). */
const STREAMING = ":is(.msg-streaming *)";
/** The caret's breath: the same 0.5 dip as ui/status.tsx's pulse. */
const caretPulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

/** Inside a button: copy there stays unselectable chrome. */
const IN_BUTTON = ':is(button *, [role="button"] *)';

export const msgStyles = stylex.create({
  /**
   * The shared reading column every row sits in. Flex, not block, because
   * WebKit paints selection as full-width bands across block gaps; a flex
   * column makes the highlight hug the words (same reason as .viewer-messages).
   */
  row: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    marginInline: "auto",
    display: "flex",
    width: "100%",
    maxWidth: geometry.sessionColumn,
    flexDirection: "column",
  },
  /** A normal turn: assistant answer, user bubble, teammate reply. */
  rowTurn: { marginBottom: space.s16 },
  /** An answer inside an opened work fold, spaced like the fold's narration. */
  rowStep: { marginBlock: space.s8 },
  /**
   * A centered notice pill. Tighter bottom margin than a turn, and no top
   * margin at all: flex margins don't collapse, so the previous row's 16px is
   * the gap.
   */
  rowSystem: { marginBottom: space.s12, textAlign: "center" },
  /**
   * Your own and a teammate's turns start 4px lower. Padding, so this gap
   * cannot collapse through static row wrappers: optimistic messages share the
   * previous indexed range, then move into their own absolute range when
   * saved. A top margin collapsed only in the optimistic shape, shifting the
   * text 4px on confirmation.
   */
  ownTurn: { paddingTop: space.s4 },
  /**
   * Speaker label over a person's right-aligned bubble: name, then picture,
   * so the picture lines up with the bubble's edge whatever the name's
   * length (callers order the children). A teammate's time is not here: it sits in the
   * row under the bubble, where your own messages show theirs. The
   * ::selection mask is for WebKit: it paints a highlight over unselectable
   * label text caught inside a selection range, and a fully transparent
   * background is ignored.
   */
  label: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    marginBottom: space.s4,
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.faint,
    "::selection": { backgroundColor: transcriptColor.selectionMask },
  },
  /**
   * Prose body. Flex column for the same WebKit selection-band reason as the
   * row. Bubbles stay block: they have a surface of their own, so there is no
   * gap to band-paint.
   */
  body: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    fontSize: text.body,
    lineHeight: leading.box24,
    overflowWrap: "break-word",
  },
  /**
   * A bubble: shrink-wrapped to its words and hugging the right edge, capped
   * short of the column so a long message still reads right-aligned. Your own
   * words wear the accent tint, so they are easy to find in a long chat.
   *
   * A one-line message rounds into a pill. `data-single-line` comes from
   * lib/single-line-bubble.ts, which only the person bubbles attach. The
   * corner is a plain round one: a squircled pill reads as a soft rectangle.
   */
  bubble: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    display: "block",
    maxWidth: msgScale.bubbleMax,
    alignSelf: "flex-end",
    borderRadius: {
      default: radius.card,
      ":is([data-single-line])": radius.capsule,
    },
    backgroundColor: color.bubbleUser,
    paddingInline: space.s14,
    paddingBlock: space.s10,
    fontSize: text.body,
    lineHeight: leading.box24,
    overflowWrap: "break-word",
    color: color.fg,
    ["cornerShape"]: {
      default: corner.squircle,
      ":is([data-single-line])": "round",
    },
  },
  /** A teammate's turn or an agent message reuses the bubble's shape and puts
   *  the panel back: only your bubble carries the colour. */
  bubbleOther: { backgroundColor: color.panel },
  /**
   * The row a live turn streams into. `overflow-anchor: none` keeps the
   * browser's scroll anchoring off the growing tail, which would otherwise
   * fight a glued-to-bottom follow as tokens append.
   */
  streamingRow: { overflowAnchor: "none" },
  /** Assistant prose. Block while streaming so the caret ::after stays on
   *  the text's line: as a flex child it would wrap onto its own row. The
   *  caret shows while the row is `.msg-streaming`; base-theme.css's
   *  reduced-motion exception names the pair again to keep it blinking. */
  bodyStreaming: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    display: "block",
    fontSize: text.body,
    lineHeight: leading.box24,
    overflowWrap: "break-word",
    color: color.fg,
    "::after": {
      content: { default: null, [STREAMING]: '""' },
      display: { default: null, [STREAMING]: "inline-block" },
      width: { default: null, [STREAMING]: mdSize.caretWidth },
      height: { default: null, [STREAMING]: mdSize.caretHeight },
      marginLeft: { default: null, [STREAMING]: mdSize.px3 },
      verticalAlign: { default: null, [STREAMING]: mdSize.caretDrop },
      borderRadius: { default: null, [STREAMING]: radius.sm },
      ["cornerShape"]: { default: null, [STREAMING]: corner.squircle },
      backgroundColor: { default: null, [STREAMING]: color.accent },
      animationName: { default: null, [STREAMING]: caretPulse },
      animationDuration: { default: null, [STREAMING]: mdMisc.caretBlink },
      animationTimingFunction: { default: null, [STREAMING]: "ease-in-out" },
      animationIterationCount: { default: null, [STREAMING]: "infinite" },
    },
  },
  /** Provider reasoning summaries are activity, not answer hierarchy. Codex
   * Desktop treats the generated `**title**` as chrome and keeps the body
   * quiet; these do the same while leaving every summary visible. */
  reasoningTitle: {
    whiteSpace: "pre-line",
    fontSize: text.body,
    fontWeight: weight.regular,
    lineHeight: leading.box24,
    overflowWrap: "break-word",
    color: color.dim,
  },
  /** Reasoning is never answer emphasis. Its `strong` stays regular weight
   *  through the `msg-reasoning-body` hook (proseStyles.strong in
   *  lib/markdown-classes.ts). */
  dim: { color: color.dim },
  fg: { color: color.fg },
  /**
   * Active model text doubles as its loading indicator: the text rests at its
   * secondary colour while a short, low-contrast band crosses the glyphs.
   * TextShimmer sizes the sweep to this inline label, and base.css freezes it
   * for reduced motion. Shared by streamed reasoning and the turn-level
   * fallback, so a silent provider still leaves one legible liveness signal.
   */
  activityShimmer: {
    color: color.dim,
    "--text-shimmer-highlight": transcriptColor.reasoningShimmer,
    "--text-shimmer-duration": transcriptMotion.activityShimmer,
    "--text-shimmer-easing": "ease",
    "--text-shimmer-delay": transcriptMotion.activityShimmerDelay,
  },
  /** Type and measure shared by every notice line, pill or not. */
  system: {
    display: "inline-block",
    maxWidth: msgScale.systemMax,
    alignSelf: "center",
    paddingBlock: space.s6,
    textAlign: "center",
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    color: color.faint,
  },
  /** The centered notice pill itself. */
  systemPill: {
    borderRadius: radius.control,
    backgroundColor: color.panel,
    paddingInline: space.s14,
    ["cornerShape"]: corner.squircle,
  },
  /** A status line that reads as an aside in the transcript rather than as a
   *  card: the muted type, with no surface under it, across the column. */
  systemInline: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    display: "block",
    width: "100%",
    paddingBlock: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    color: color.faint,
  },
  /** A toned notice reads as a sentence, not a banner: its glyph leads a
   *  left-aligned line. */
  systemToned: {
    display: "inline-flex",
    alignItems: "flex-start",
    gap: space.s6,
    textAlign: "left",
  },
  toneError: { backgroundColor: color.redSoft, color: color.red },
  toneWarn: { backgroundColor: tint.yellow10, color: color.yellow },
  /** Inline attachments under a turn. Right-aligned inside a bubble's column. */
  media: {
    marginTop: space.s6,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  /** Short relative time in a label row (hover for the real one). */
  time: {
    marginLeft: space.s6,
    cursor: "default",
    fontSize: text.meta,
    fontWeight: weight.medium,
    letterSpacing: "normal",
    color: color.faint,
    "::selection": { backgroundColor: transcriptColor.selectionMask },
  },
});

/** `info` deliberately resolves to nothing: it is the pill's resting look. */
export function msgSystemTone(tone: string) {
  if (tone === "error") return msgStyles.toneError;
  if (tone === "warn") return msgStyles.toneWarn;
  return null;
}

/*
 * Class strings for the surfaces outside the transcript that still compose a
 * row with `cn()`. Each carries its bare hook class first.
 */

export const msgRow = `msg ${classString(msgStyles.row, msgStyles.rowTurn)}`;
/** A step inside work that brings its own spacing, like a thinking row. */
export const msgStepRowBare = `msg ${classString(msgStyles.row)}`;
export const msgSystemRow = `msg ${classString(msgStyles.row, msgStyles.rowSystem)}`;
export const msgOwnTurn = classString(msgStyles.ownTurn);
export const msgBody = `msg-body ${classString(msgStyles.body)}`;
export const msgBubbleUser = `msg-body ${classString(msgStyles.bubble)}`;
export const msgStreamingRow = `msg-streaming ${classString(msgStyles.streamingRow)}`;
export const msgBodyStreaming = `msg-body msg-body-assistant ${classString(msgStyles.bodyStreaming)}`;
/** The same body when it holds rendered markdown. */
export const msgBodyStreamingMarkdown = `msg-body msg-body-assistant markdown ${classString(markdownStyles.root, msgStyles.bodyStreaming)}`;
export const msgReasoningTitle = classString(msgStyles.reasoningTitle);
export const msgActivityShimmer = classString(msgStyles.activityShimmer);
export const msgReasoningShimmer = msgActivityShimmer;
export const msgSystemInline = `msg-system-text ${classString(msgStyles.systemInline)}`;
