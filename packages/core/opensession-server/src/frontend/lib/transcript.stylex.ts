import * as stylex from "@stylexjs/stylex";

/**
 * Values only the transcript measures: message rows, bubbles, notices, tool
 * call blocks and the cards an agent posts into a session. The shared scales
 * live in ui/tokens.stylex.ts; a value lands here when nothing outside the
 * transcript lines up against it.
 */

/**
 * The transcript's own rail: the glyph slot a step row (tool, thinking,
 * notice) leads with, the indent that lines a step's detail up under its
 * title, and the indent a comment body takes under its author's avatar.
 * These were `--spacing-step-glyph`, `--spacing-step-indent` and
 * `--spacing-avatar-indent` in tailwind.css.
 */
export const transcriptRail = stylex.defineConsts({
  stepGlyph: "22px",
  stepIndent: "34px",
  avatarIndent: "28px",
});

/** Message rows and bubbles (lib/msg-classes.ts). */
export const msgScale = stylex.defineConsts({
  /** A bubble stops short of the column, so a long one still reads as
   *  right-aligned. */
  bubbleMax: "min(600px, 90%)",
  /** A centered notice pill never runs the full column. */
  systemMax: "min(560px, 100%)",
  /** A person's quiet action row hangs 2px under their bubble. */
  metaTop: "calc(100% + 2px)",
  /** A notice's 12px glyph sits on the 11px line's baseline. */
  noticeIconAlign: "-0.13em",
  /** A huge message shown as plain text, and an opened paste, before they
   *  scroll. */
  plainPreMax: "70vh",
  pastePreMax: "50vh",
  /** One picture a person sent over their bubble, and the square tiles a
   *  batch of them shrinks to. */
  imageAboveMax: "240px",
  imageTile: "96px",
});

/** A thinking step's row: its label firms and its glyph swaps for the
 *  disclosure chevron with the row's hover. */
export const reasoningRowMarker = stylex.defineMarker();

/**
 * Colours the transcript paints that the shared palette has no step for yet.
 * Each is a theme variable from base-theme.css, so it re-resolves per theme.
 */
export const transcriptColor = stylex.defineConsts({
  /** WebKit paints a highlight over unselectable label text caught inside a
   *  selection; a fully transparent background is ignored, 1% sticks. */
  selectionMask: "rgba(0, 0, 0, 0.01)",
  /** The sunk surface code sits on, its edge, its ink and its gutter. */
  codeWell: "var(--code-well)",
  codeWellLine: "var(--code-well-line)",
  codeWellInk: "var(--code-well-ink)",
  codeWellGutter: "var(--code-well-gutter)",
  /** A walkthrough label's tone, laid over its panel as one flat layer. */
  redWash: "linear-gradient(var(--red-soft), var(--red-soft))",
  greenWash: "linear-gradient(var(--green-soft), var(--green-soft))",
  blueWash: "linear-gradient(var(--blue-soft), var(--blue-soft))",
  /** The crest of the reasoning shimmer. */
  reasoningShimmer: "var(--reasoning-shimmer-contrast)",
});

/** The quieter shimmer an active model line wears (msgActivityShimmer). */
export const transcriptMotion = stylex.defineConsts({
  activityShimmer: "3s",
  activityShimmerDelay: "0.5s",
});

/** Tool call blocks and the work headings over them (lib/tool-classes.ts). */
export const toolScale = stylex.defineConsts({
  /** Code output is full of tab indentation; at 8 columns a deep line runs
   *  past a phone-width pane. */
  tabSize: "2",
  /** A work heading hangs its hover wash 4px past the text on each side. */
  headingBleed: "-4px",
  headingMax: "calc(100% + 8px)",
  /** The tallest a code snippet grows before it scrolls. */
  preMax: "320px",
});

/**
 * Inks the tool call code surfaces hand down through custom properties: the
 * code well sets `--tool-pre-ink`, and every monospace body under it (or on
 * the same element) reads it.
 */
export const toolInk = stylex.defineConsts({
  pre: "var(--tool-pre-ink, var(--text-dim))",
});

/** A tool call's summary row: its media hint firms with the row's hover. */
export const toolRowMarker = stylex.defineMarker();

/** The review-request badge on an asker's face (ReviewAskerFace). */
export const askerBadge = stylex.defineConsts({
  size: "12px",
  offset: "-4px",
  /** The 2px cutout that lifts the badge off the panel behind the face. */
  ring: "0 0 0 2px var(--bg-panel)",
  ink: "#fff",
});

/** The workspace title card (WorkspaceTitlePopover): 340px wide, never past
 *  the window's 12px margins. */
export const titleCardScale = stylex.defineConsts({
  width: "min(340px, calc(100vw - 24px))",
});

/** The side panel (SidePanelHost): under 380px of panel its tabs drop their
 *  names and counts and keep their glyphs. Reads the panel shell's container. */
export const sidePanelQuery = stylex.defineConsts({
  narrow: "@container (width < 380px)",
});

/** A side panel tab: its close button shows with the tab's hover. */
export const sidePanelTabMarker = stylex.defineMarker();

/** The send-a-selection popover (SelectionToSession): at most 340px wide,
 *  and the quoted text it shows scrolls past 64px. */
export const selectionPopScale = stylex.defineConsts({
  maxWidth: "min(340px, 90vw)",
  quoteMax: "64px",
});

/** A markdown block opened large (BlockExpandDialog): a filling block takes
 *  the dialog's 85dvh less its header and padding, at most 820px. */
export const blockExpandScale = stylex.defineConsts({
  fillHeight: "min(820px, calc(85dvh - 104px))",
});

/** The transcript motion lab page (TranscriptMotionLab): its 56px header row
 *  and the 64px band its synthetic composer sits in. */
export const motionLabScale = stylex.defineConsts({
  header: "56px",
  composerBand: "64px",
});

/** A tool call row (ToolCallBlock): a path's directory sits back at 55% so
 *  the filename leads, and the glyph slot and the opened detail lift one
 *  step over the row's hover wash. */
export const toolCallScale = stylex.defineConsts({
  pathDirOpacity: "0.55",
  overWash: "1",
});

/** A run of tool calls folded into one row (TurnBlock's ToolRunBlock): its
 *  stack glyph swaps for the disclosure chevron with the row's hover or
 *  keyboard focus. */
export const toolRunMarker = stylex.defineMarker();

/** The answer footer under a turn (TurnFooter): its file chip names stop at
 *  180px; the ⋯ menu runs to 360px so a tidied path keeps its folders; the
 *  diff card is 620px wide (12px clear of each viewport edge) and its file
 *  list scrolls past 420px or 60% of the screen; an inline asset runs 160px
 *  past the chat column, but only within the column while the summary card
 *  stands beside it (its step is -160px), and never past twice the step. */
export const turnFooterScale = stylex.defineConsts({
  chipNameMax: "180px",
  menuMax: "360px",
  diffCardWidth: "min(620px, calc(100vw - 24px))",
  diffCardListMax: "min(60vh, 420px)",
  inlineAssetMax:
    "min(calc(var(--session-col) + 160px + var(--ws-summary-step, 0px)), calc(100% + 2 * var(--ws-summary-step, 0px)))",
});

/** The live ask card (AskCard): its free-text field fades to this once the
 *  card is sent and the field is disabled. */
export const askCardScale = stylex.defineConsts({
  inputDisabled: "0.6",
});

/** The walkthrough card (WalkthroughCard): its demo video's 1px ring in the
 *  border colour, drawn outside the frame so it adds no height, and the
 *  summary's measure. */
export const walkthroughScale = stylex.defineConsts({
  videoRing: "0 0 0 1px var(--border)",
  /** The summary's measure. */
  summaryMax: "68ch",
});

/** An asset shown inline in the transcript (InlineAssetCard): a picture
 *  fills the card's width in its own shape, so a screenshot reads without
 *  opening it, but no taller than what shows at once between the header and
 *  the composer (a phone screenshot would run a screen and more); a
 *  recording takes the 16:9 a screen recording has under the same cap.
 *  Desktop and phone. */
export const inlineAssetScale = stylex.defineConsts({
  mediaCap: "min(720px, calc(100dvh - 260px))",
  mediaCapPhone: "min(560px, calc(100dvh - 240px))",
  /** A framed HTML page keeps a 16:10 window. */
  pageAspect: "16 / 10",
  videoAspect: "16 / 9",
  /** The hairline a picture keeps against a page of the same colour. */
  mediaEdge: "var(--media-edge)",
  half: "0.5px",
  halfIn: "-0.5px",
});

/** A review loop or check-back fold's heading (ReviewLoopBlock): its hover
 *  area hangs 8px past the text on each side. */
export const loopFoldScale = stylex.defineConsts({
  headingMax: "calc(100% + 16px)",
});
