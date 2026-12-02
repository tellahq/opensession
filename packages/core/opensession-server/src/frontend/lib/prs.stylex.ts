import * as stylex from "@stylexjs/stylex";

/**
 * Lengths and colours only the pull request surfaces measure. Shared scales
 * live in ui/tokens.stylex.ts; these are the PR area's own.
 */
export const prScale = stylex.defineConsts({
  /** The status strip's error line, and the header's tighter one. */
  barError: "180px",
  headError: "120px",
  /** A sibling chip inside a series row. */
  chipRow: "22px",
  /** A hover card's PR chip washes in its own ink. */
  current10: "color-mix(in oklab, currentcolor 10%, transparent)",
  current16: "color-mix(in oklab, currentcolor 16%, transparent)",
  /** A preview mark's wash under the pointer. */
  current22: "color-mix(in oklab, currentcolor 22%, transparent)",
  /** The list page's figures: a stat's own line and tracking (Tailwind's
   *  `text-stat`), and the bar standing in for one while it loads. */
  statLine: "var(--type-stat-line)",
  statTracking: "-0.025em",
  statSkeleton: "64px",
  statSkeletonHeight: "28px",
  /** A scope filter's label, before it truncates. */
  scopeLabel: "160px",
  /** The blank a menu row keeps where its siblings show an 18px face. */
  menuMark: "18px",
  /** The PR preview dialog's top bar. */
  previewBar: "52px",
  previewBarPhone: "56px",
  /** The arc around a building preview's globe: the 20px spinner grown to
   *  22px, a little see-through. */
  ringScale: "1.1",
  ringOpacity: "0.9",
  /** One digit's width: the merge undo countdown's rolling slot. */
  digit: "1ch",
  /** The Link PR popover: 380px, or the window less 8px a side. */
  linkPopup: "min(380px, calc(100vw - 16px))",
  /** The review toolbar's right edge beside the standing summary card: the
   *  card's width plus its 12px gutter and an 8px gap (the same sum as
   *  WS_SUMMARY_REVIEW_BAR_CLEARANCE). */
  /** The phone review header's row. */
  phoneReviewHeader: "64px",
  /** A stack's rail: the sidebar's 22px leading column. */
  stackRail: "22px",
  /** The stack popover: at most 460px wide and 560px tall. */
  stackPopupWidth: "min(460px, calc(100vw - 24px))",
  stackPopupHeight: "min(560px, 70vh, var(--available-height))",
  /** The header chip's hover card. */
  headCardWidth: "min(420px, calc(100vw - 24px))",
  /** The state chip on a PR's identity line. */
  stateChip: "28px",
  /** The checks popover beside the summary card. */
  checksPopupWidth: "min(440px, calc(100vw - 24px))",
  /** Finish review's summary field: four lines. */
  summaryField: "80px",
  /** A reviewer row's face, and its hover: half the usual wash. */
  reviewerFace: "28px",
  hoverHalf: "color-mix(in oklab, var(--hover) 50%, transparent)",
  /** A bullet dot lifted a hair onto the text's x-height. */
  liftHairline: "0 -1px",
  /** The merge box: 440px in a popover, and its lead row's 14px of air. */
  mergeBoxPopover: "440px",
  mergeLeadPad: "14px",
  /** The overview's column, and the review canvas's right edge beside the
   *  standing summary card (its width plus its 12px gutter; the same sum as
   *  WS_SUMMARY_REVIEW_CANVAS_CLEARANCE). */
  overviewMax: "1120px",
  canvasClearance: "calc(300px + 12px)",
  /** Where the file tree pins under the compact review toolbar. */
  fileTreeTop: "60px",
  /** The phone overview's title (Tailwind's `text-lg`, off the type roles:
   *  a fold candidate onto `text.dialogTitle`). */
  phoneTitle: "1.125rem",
  /** The branch arrow's drop onto the mono baseline. */
  arrowDrop: "-1px",
  /** An avatar's hairline drawn just inside its edge. */
  insetHairline: "-1px",
  /** A phone's description preview before Show more. */
  descriptionPreview: "320px",
  /** The floating file tree: where it pins, the gap above it, and the most
   *  it may take of the window (less the desktop titlebar). */
  fileTreeTopVar: "var(--review-file-tree-top, 0px)",
  fileTreeGapVar: "var(--review-file-tree-gap, 8px)",
  fileTreeMaxHeight: "calc(100dvh - var(--review-file-tree-top, 0px) - 16px)",
  fileTreeMaxHeightDesktop:
    "calc(100dvh - var(--desktop-header-h) - var(--review-file-tree-top, 0px) - 16px)",
  /** A trailing glyph button pulled 6px into its row's padding. */
  pullEnd: "-6px",
  /** The file tree's resize grip hangs 4px past the edge. */
  resizerHang: "-4px",
  /** The changed-files dialog: a phone sheet at 75% of the screen, a
   *  420px desktop dialog at 70%. */
  filesSheet: "75dvh",
  filesModal: "70dvh",
  filesModalWidth: "420px",
  /** Room under the diff for the phone's floating review pill. */
  pillClearance: "calc(88px + env(safe-area-inset-bottom))",
  /** The review guide: a 54px step column beside its content, the lede's
   *  measure, and a step button's widest. */
  guideColumns: "54px minmax(0, 1fr)",
  guideMeasure: "680px",
  guideStep: "260px",
  /** The strip's "Checking status…" pulse: slower than a dot's. */
  checkingPulse: "1.6s",
  /** Connections' new-feed form: the scrolling body and the sample item. */
  projectFormMax: "60vh",
  projectSampleMax: "112px",
  /** The review panel (PrPanel): the target picker's label and popup, the
   *  phone navigation row, the loader's lift, the
   *  rail beside the conversation, the worktree diff's measure, the code
   *  settings popup and the phone footer's home-bar clearance. */
  targetLabelMax: "144px",
  targetLabelMaxPhone: "80px",
  targetPopupWidth: "280px",
  phoneNavHeight: "64px",
  loadingLift: "0 -20px",
  railWidth: "264px",
  worktreeDiffMax: "1500px",
  popupViewportMax: "calc(100vw - 24px)",
  settingsPopupWidth: "340px",
  settingsPopupMax: "75dvh",
  safeBottomPad: "max(8px, env(safe-area-inset-bottom))",
  /** The PR list's preview dialog on desktop. */
  previewHeight: "min(820px, 85vh)",
  previewWidth: "min(1280px, 92vw)",
  /** The list beside a standing summary card: its 300px, its 12px gutter
   *  and an 8px gap (summaryCard in lib/workspace.stylex.ts). */
  summaryClearance: "calc(300px + 20px)",
});

/**
 * The list pages' row grids (Pull requests, Issues, Feed): fixed glyph,
 * avatar and trailing columns around a flexible title.
 */
export const prListScale = stylex.defineConsts({
  /** The list runs this far past the content edge, so a hovered row's wash
   *  has room and its content still sits on the edge. */
  listOutdent: "-12px",
  /** State glyph, owner, title, size, age. */
  rowColumns: "22px 24px minmax(0, 1fr) 130px 44px",
  /** A phone drops the size column. */
  rowColumnsPhone: "22px 24px minmax(0, 1fr) 44px",
  /** Where a feed row's separator starts: past the 32px picture, at the
   *  text (Tailwind's `inbox-rule`). */
  feedRule: "56px",
});

/** A check row: its outbound arrow brightens with the row's hover. */
export const checkRowMarker = stylex.defineMarker();

/** The PR list's stats row: its tiles darken while the row is hovered. */
export const statsMarker = stylex.defineMarker();
