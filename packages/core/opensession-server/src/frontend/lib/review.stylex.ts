import * as stylex from "@stylexjs/stylex";

/**
 * The review and diff surfaces' own values (docs/design-system.md, "Porting
 * a feature"): colours and lengths only these surfaces use, and the markers
 * their group states hang on. Shared scales stay in ui/tokens.stylex.ts.
 */

/** Diff and code colours, from base-theme.css. `diffAdd`/`diffDel` follow
 *  the colour-blind palette preference; the code well is the surface a
 *  read-only snippet sits on. */
export const reviewColor = stylex.defineConsts({
  diffAdd: "var(--diff-add)",
  diffDel: "var(--diff-del)",
  codeWell: "var(--code-well)",
  /** A file's edge and header fill when its code theme differs from the
   *  app's (lib/commentable-diff-appearance.ts sets them per file). */
  fileBorder: "var(--review-file-border)",
  fileHeader: "var(--review-file-header-bg)",
  fileHeaderHover: "var(--review-file-header-hover)",
  /** The checkerboard behind a changed image, so transparency reads as
   *  transparency rather than white, and its tile. */
  checker:
    "repeating-conic-gradient(rgba(128, 128, 128, 0.18) 0% 25%, transparent 0% 50%)",
  checkerTile: "16px 16px",
  /** A pinned file header's inside edge. */
  stuckRing: "inset 0 0 0 1px var(--border)",
});

/** The app's sans stack, for a part set inside a diff's monospace. */
export const reviewFont = stylex.defineConsts({
  sans: "var(--sans)",
});

/** Lengths the review surfaces measure. */
export const reviewSize = stylex.defineConsts({
  /** The diffstat breakdown popover's narrowest width. */
  breakdownMin: "192px",
  /** A tool step's inline diff scrolls past this height. */
  toolDiffMax: "320px",
  /** The phone review pill's dock: 12px off the bottom edge, or the home
   *  indicator's inset. */
  /** A page comment card: at most this wide, led by a 64x44 crop of the
   *  marked screenshot (THUMB in PageCommentCard.tsx). */
  pageCommentMax: "352px",
  commentThumbWidth: "64px",
  commentThumbHeight: "44px",
  /** A comment draft grows to this, then scrolls. */
  commentDraftMax: "192px",
  /** The message comments pane, floating over the conversation's right edge
   *  with 8px of air. */
  commentsPaneWidth: "min(400px, calc(100% - 16px))",
  /** The phone comments sheet's body clears the home indicator. */
  commentsSheetBottom: "calc(1.5rem + env(safe-area-inset-bottom))",
  /** A comment's header row: the height of its 28px action chips, so a
   *  row without them lines up with one that has them. */
  commentHeadMin: "28px",
  /** Editing a comment opens a box four lines tall. */
  commentEditMin: "64px",
  /** A picture attached to a comment, at most this tall. */
  commentImageMax: "240px",
  /** The comments button over a transcript: on a phone, just under the
   *  floating header. */
  commentsButtonTopPhone: "calc(var(--header-h) + 4px)",
  /** A comment sheet or the comments list, at most this tall. */
  commentsListMax: "80dvh",
  /** Code flow: the column, the empty and loading states' height and their
   *  note's measure, and a node's "open in diff" link, which gives up width
   *  on a phone. */
  codeFlowMax: "1100px",
  codeFlowEmptyMin: "192px",
  codeFlowNoteMax: "28rem",
  flowLocationMax: "208px",
  flowLocationMaxPhone: "128px",
  /** The Changes code settings popover, never wider than the window. */
  codeSettingsWidth: "340px",
  codeSettingsMax: "calc(100vw - 24px)",
  /** A pending comment's accent rule. */
  pendingRule: "3px",
  /** A file header's inline edit error, before it truncates. */
  editErrorMax: "260px",
  /** A changed image: at most this tall, and this wide in its cell. */
  imageMaxHeight: "360px",
  imageCellMax: "min(480px, 100%)",
  /** A pinned file header sits a hairline under its offset, so its top
   *  edge tucks under the toolbar's divider. */
  fileHeaderTop: "calc(var(--review-file-header-top, 0px) - 1px)",
  /** The empty Changes panel holds at least this much height. */
  changesEmptyMin: "280px",
  /** A file's actions menu, wide enough for its longer rows. */
  menuWide: "240px",
  pillDockBottom: "max(12px, env(safe-area-inset-bottom))",
});

/** A message's quoted excerpt brightens with its row (MessageCommentsPane). */
export const commentQuoteMarker = stylex.defineMarker();

/**
 * Sticky offsets in the Changes panel. `--diff-panel-top` is how far down the
 * scrollport the panel starts (a PR band above it). With several repos the
 * repository tabs (36px plus a hairline, 44px on a phone) sit over the
 * toolbar, and the 40px toolbar plus its 10px gutter sit over each file's
 * sticky header.
 */
export const diffPanelOffset = stylex.defineConsts({
  top: "var(--diff-panel-top, 0px)",
  toolbarUnderTabs: "calc(var(--diff-panel-top, 0px) + 37px)",
  toolbarUnderTabsPhone: "calc(var(--diff-panel-top, 0px) + 47px)",
  fileHeader: "calc(var(--diff-panel-top, 0px) + 50px)",
  fileHeaderUnderTabs: "calc(var(--diff-panel-top, 0px) + 87px)",
  fileHeaderUnderTabsPhone: "calc(var(--diff-panel-top, 0px) + 95px)",
});

/** Where a diff's toolbar drops its "organized" note: a panel narrower than
 *  this (the Changes panel is a container). */
export const diffQuery = stylex.defineConsts({
  narrow: "@container (width < 540px)",
});

/**
 * The Reviews table (Reviews.tsx). A seven-column grid that drops Review and
 * Author below 1180px, and wraps into a card on a phone, where the title
 * takes the line beside the state.
 */
export const reviewTable = stylex.defineConsts({
  columns: "92px minmax(0, 1fr) 156px 132px 116px 132px 78px",
  columnsNarrow: "88px minmax(0, 1fr) 150px 118px 78px",
  narrow: "@media (width < 1180px)",
  titlePhone: "1 1 calc(100% - 90px)",
  /** A PR author's avatar, and its rounded-square corner (the avatar
   *  radius every avatar shares). */
  avatar: "22px",
  avatarRadius: "calc(32% * var(--rp))",
});

/** A file's sticky header row in a diff: `useStickyEdges` marks it
 *  `data-stuck` while pinned, and its surface draws an edge then. */
export const diffHeaderMarker = stylex.defineMarker();

/**
 * The phone diff-comment editor fills the screen inside Modal's palette
 * viewport. The viewport pads its popup (16px at the sides and foot, 11vh or
 * 7vh on top); the editor's margins hand that back and keep it clear of the
 * notch and the soft keyboard instead (`--kb-inset`, lib/keyboard-inset.ts).
 */
export const phoneEditor = stylex.defineConsts({
  top: "calc(env(safe-area-inset-top) - 11vh)",
  topNarrow: "calc(env(safe-area-inset-top) - 7vh)",
  bottom: "calc(var(--kb-inset, 0px) - 16px)",
  side: "-16px",
  safeBottom: "env(safe-area-inset-bottom)",
  /** The selected code, at most a quarter of the editor. */
  contextMax: "25%",
  /** The page's own fill, laid over the palette's glass. */
  pageFill: "linear-gradient(var(--bg), var(--bg))",
});
