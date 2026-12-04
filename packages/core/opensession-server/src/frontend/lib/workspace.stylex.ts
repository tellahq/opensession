import * as stylex from "@stylexjs/stylex";

/**
 * Lengths only the workspace area measures: the workspace summary card, the
 * Workspace panel and the side panels beside a session. The shared scales
 * live in ui/tokens.stylex.ts; a value here is one nothing else lines up
 * against.
 */

/** Colours the shared palette does not name yet. */
export const workspaceColor = stylex.defineConsts({
  /** The well a diff sits in (`--code-well`, base-theme.css). */
  codeWell: "var(--code-well)",
  /** The phone asset viewer's full-screen stage: black in both themes, as
   *  media is shown. */
  mediaStage: "#000",
});

/** The workspace summary card (lib/workspace-summary-classes.ts). */
export const summaryCard = stylex.defineConsts({
  /** The card's width. Narrower only when the conversation column is: the
   *  positioner reports `--available-width` and the rows truncate. */
  width: "300px",
  maxWidth: "var(--available-width, 300px)",
  /** It grows to the room under the header, then scrolls. */
  maxHeight: "var(--available-height, min(72vh, 640px))",
  /** Wide Review reserves the card's column plus its 12px gutter, with an
   *  8px gap before the toolbar and none before the canvas (which carries
   *  its own 8px gutter). */
  reviewBarClearance: "calc(300px + 20px)",
  reviewCanvasClearance: "calc(300px + 12px)",
  /** The glass: the popup surface thinned, blurred and lifted, and the soft
   *  ring drawn from the popup's own ring colour. */
  glass: "color-mix(in srgb, var(--popup-surface) 58%, transparent)",
  glassBlur: "blur(32px) saturate(1.6) brightness(1.12)",
  ring: "color-mix(in srgb, var(--popup-ring) 65%, var(--popup-surface))",
  /** Two screenshot frames side by side in the strip: half the strip after
   *  its 8px gap and the 22px peek of the next pair. */
  pairFrame: "calc((100% - 30px) / 2)",
  /** The expanded Assets grid's columns: as many as fit at 120px or more,
   *  so the card holds two, the side panel two to four as it widens, and
   *  never one so narrow a capture stops reading. */
  gridColumns: "repeat(auto-fill, minmax(min(120px, 100%), 1fr))",
  /** The grid's own height before it scrolls: about four rows of two, so
   *  the Browser and the diff under it stay a short scroll away however
   *  many assets there are. */
  gridMaxHeight: "min(440px, 50vh)",
  /** The PR band's corner: the card's own, less 2px of its 8px gutter. */
  bandRadius: "calc(16px * var(--rf))",
  /** A row's hover inside the tinted band: its own ink at 6%, so the band
   *  darkens rather than taking a second colour. */
  bandHover: "color-mix(in oklab, currentcolor 6%, transparent)",
  /** A file's or a commit's diff, opened beside the card: as tall as the
   *  room allows, and as wide as the window less its gutters. */
  diffMaxHeight: "min(720px, 82vh, var(--available-height))",
  fileDiffWidth: "min(720px, calc(100vw - 24px))",
  commitDiffWidth: "min(760px, calc(100vw - 24px))",
  /** The play disc over a recording's poster frame. */
  playDisc: "28px",
  /** A team's glyph in the reviewer picker, on the avatars' 22px slot. */
  teamGlyph: "22px",
  /** The review row's pulse while a review runs. */
  pulseDuration: "2s",
  /** A file under Changes: a step shorter than a row, so the files read as
   *  that row's children. */
  fileRowHeight: "28px",
});

/** The workspace settings dialog (WorkspaceSettingsDialog): the goal
 *  field's resting height, and the phone sheet's bottom padding above the
 *  home indicator. */
export const settingsDialog = stylex.defineConsts({
  goalHeight: "80px",
  sheetBottom: "calc(1.5rem + env(safe-area-inset-bottom))",
});

/** The builds flap over the composer (BuildsFlap): how tall a group's runs
 *  grow before they scroll. */
export const buildsFlap = stylex.defineConsts({
  runsHeight: "240px",
});

/** The runtime popover under a session's Sandbox or Runner badge
 *  (SandboxBadge): its width, and the height its lifecycle logs scroll at. */
export const runtimePopover = stylex.defineConsts({
  width: "300px",
  logsHeight: "192px",
});

/** A chip's hover card (ChipHoverCard): a commit's short SHA, a hair under
 *  the footer's type so the mono face sits level with it. */
export const chipCard = stylex.defineConsts({
  sha: "0.95em",
});

/** A comment being written on a page (BrowserAnnotationLayer): a note's
 *  width, inside the page's 12px margins on a narrow one. */
export const annotationNote = stylex.defineConsts({
  width: "min(340px, calc(100% - 24px))",
});

/** The voice call dock (SessionVoiceHost): a desktop card's width, and how
 *  far above the window's bottom edge it rides, clear of the composer. */
export const voiceDock = stylex.defineConsts({
  width: "384px",
  clearance: "96px",
  phoneBottom: "calc(env(safe-area-inset-bottom) + 96px)",
});

/** Widths only the workspace panes break at. */
export const workspaceMedia = stylex.defineConsts({
  /** Under this the side panel floats over the session instead of sitting
   *  beside it (the panel's own breakpoint). */
  paneNarrow: "@media (width < 920px)",
  /** Wide enough for the side panel to sit beside the session. */
  paneWide: "@media (width >= 921px)",
  /** Past the phone's small width (the inverse of `media.small`). */
  smUp: "@media (width >= 40rem)",
  /** A side panel this narrow drops its tabs' labels (a container query on
   *  the panel shell). */
  panelNarrow: "@container (width < 380px)",
});

/** The workspace's own pane (WorkspacePane). */
export const workspacePane = stylex.defineConsts({
  /** The repo crumb in the header truncates past this, and sits 1px up so
   *  its tile lines up with the name beside it. */
  repoMaxWidth: "180px",
  repoNudge: "0 -1px",
  /** The Review branch picker's widest. */
  branchSelectMaxWidth: "240px",
});

/** The workspace Info panel (WorkspaceInfo). */
export const workspaceInfo = stylex.defineConsts({
  /** Hover cards beside the panel: a PR comment, a file's diff, the agent's
   *  review. Each stays inside the window and the room Base UI measured. */
  commentPopupMaxHeight: "min(560px, 70vh, var(--available-height))",
  commentPopupWidth: "min(440px, calc(100vw - 24px))",
  filePopupMaxHeight: "min(720px, 82vh, var(--available-height))",
  filePopupWidth: "min(720px, calc(100vw - 24px))",
  reviewPopupMaxHeight:
    "min(680px, calc(100vh - 24px), var(--available-height))",
  reviewPopupWidth: "min(680px, calc(100vw - 24px), var(--available-width))",
  /** A menu whose rows carry a second line. */
  menuWideMinWidth: "240px",
  /** A review in flight breathes at this pace. */
  pulseDuration: "2s",
  /** A media frame's corner, concentric with its card: the card's 14px
   *  (following --rf) less its 12px padding. */
  stripFrameRadius: "calc(14px * var(--rf) - 12px)",
  /** Two frames share the card across one 8px gap; from three on, two full
   *  frames leave a 22px sliver of the next. */
  stripHalf: "calc((100% - 8px) / 2)",
  stripHalfWithSliver: "calc((100% - 30px) / 2)",
});

/** The workflow panel (WorkflowPanel). */
export const workflowPanel = stylex.defineConsts({
  /** A prompt or result block scrolls past this. */
  detailMaxHeight: "224px",
  /** A chip on an agent row truncates past this. */
  chipMaxWidth: "120px",
  /** A running run breathes at this pace. */
  pulseDuration: "2s",
});

/** An asset's viewer and its tools (AssetView). */
export const assetView = stylex.defineConsts({
  /** The folder's file switcher: a menu with long paths in it. */
  switcherMaxHeight: "min(420px, 70vh)",
  switcherMaxWidth: "min(420px, 90vw)",
  switcherMinWidth: "240px",
  /** The desktop viewer's stage. */
  stageHeight: "min(820px, 78vh)",
  stageWidth: "min(1120px, 84vw)",
  /** The viewer's caption under the asset. */
  descriptionMaxWidth: "min(720px, 90vw)",
  /** An image fits the stage inside its 12px padding (a size container). */
  imageMaxHeight: "calc(100cqh - 24px)",
  imageMaxWidth: "calc(100cqw - 24px)",
  /** Close, on a phone's full-screen viewer: 12px in from the safe area. */
  closeRightPhone: "calc(12px + env(safe-area-inset-right, 0px))",
  closeTopPhone: "calc(12px + env(safe-area-inset-top, 0px))",
});

/** The session's side panel (lib/session-panel-classes.ts). */
export const sidePanel = stylex.defineConsts({
  /** Its column: the stored drag width (`--panel-w`), else a third of the
   *  window, never under 320px nor so wide the session drops under 620px. */
  width: "var(--panel-w, 32%)",
  minWidth: "320px",
  maxWidth: "max(480px, calc(100vw - 620px))",
  /** From 920px down it floats over the session at this width, under the
   *  top bar. */
  overlayWidth: "min(480px, 94vw)",
  overlayInset: "var(--header-h) 0 0 0",
  /** A tab's label truncates past this. */
  tabMaxWidth: "160px",
  /** The panel's fill from the window row's bottom line down, clear above
   *  it (over the desktop shell's see-through material). */
  fillBelowStrip:
    "linear-gradient(transparent calc(var(--desktop-header-h) - 1px), var(--panel-surface) 0)",
  /** The same over the workspace panel's own fill, which the panel paints
   *  itself while the sidebar is dragged and the workspace panel's cut is
   *  off (app-shell-classes `SIDEBAR_DRAG_BACKDROP`). */
  dragFill:
    "linear-gradient(transparent calc(var(--desktop-header-h) - 1px), var(--panel-surface) 0), linear-gradient(transparent calc(var(--desktop-header-h) - 1px), var(--bg) 0)",
  /** The edge's drag handle and a dragged tab's landing preview, over the
   *  panel's own floats. */
  resizeLayer: "6",
  dropPreviewLayer: "7",
});

/**
 * Markers for `stylex.when.ancestor(...)` in the workspace area. Each names
 * the element whose state its children read.
 */
/** A workspace summary row (`group/ws`): its trailing action word takes the
 *  accent under the row's hover. */
export const wsRowMarker = stylex.defineMarker();
/** A screenshot frame in the summary strip (`group/frame`): its picture
 *  lights under the frame's hover. */
export const wsFrameMarker = stylex.defineMarker();
/** The summary's PR band: the rows inside give up their own gutter. */
export const wsBandMarker = stylex.defineMarker();
/** The summary's content root, which says whether it is the phone's
 *  embedded card (`data-embedded`): its rows take the touch height and its
 *  PR band fills the card's first plate. */
export const wsCardMarker = stylex.defineMarker();
/** A group of the summary's rows (the PR group, Review, the rest), which
 *  read their siblings: a section right under the PR band keeps a
 *  section's gap. */
/** A pager dot in the asset viewer, whose hover lifts the dot's ink. */
export const assetDotMarker = stylex.defineMarker();
export const wsGroupMarker = stylex.defineMarker();
