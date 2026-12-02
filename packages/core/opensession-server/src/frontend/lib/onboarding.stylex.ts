import * as stylex from "@stylexjs/stylex";

/**
 * Values only the onboarding, setup, media viewer, design-system gallery and
 * simulator area measures. Shared scales live in ui/tokens.stylex.ts.
 */

/** The pixel spinner (components/PixelSpinner): one pixel of its 3×3 grid,
 *  the wave's two cadences, and the delay between anti-diagonals. */
export const pixelSpinner = stylex.defineConsts({
  pixel: "3px",
  wave: "1.4s",
  waveSlow: "2.4s",
  step0: "0ms",
  step1: "210ms",
  step2: "420ms",
  step3: "630ms",
  step4: "840ms",
});

/** Setup guides (components/setup-shared): an inline mono token set a touch
 *  under the prose around it, a numbered step's 18px disc and the hairline
 *  that seats it on the first line, the 4px a small button bleeds into its
 *  label row, and the sans stack a mono field's placeholder returns to. */
export const onboardingText = stylex.defineConsts({
  code: "0.92em",
  number: "18px",
  numberNudge: "1px",
  bleed: "-4px",
  sans: "var(--sans)",
  /** An integration row's text column wraps under its tile below this. */
  integrationText: "224px",
});

/** The restart veil (components/SetupRestart): its status line holds a
 *  little under a third of the way down the page while the server is down. */
export const restartVeil = stylex.defineConsts({
  statusTop: "30vh",
});

/** The shortcut list (components/ShortcutCheatSheet): how far its close
 *  button bleeds into the header's padding, and the list's height cap. */
export const cheatSheet = stylex.defineConsts({
  closeBleed: "-6px",
  listMaxHeight: "68dvh",
});

/** Download apps (components/DownloadAppsDialog): an app card's height,
 *  an install step's least height, the phone shot overflowing its preview,
 *  and the hairline drawn just inside the Mac shot's edge. */
export const downloadApps = stylex.defineConsts({
  cardHeight: "320px",
  cardHeightDesktop: "352px",
  stepMinHeight: "192px",
  stepMinHeightDesktop: "240px",
  phoneShotHeight: "130%",
  outlineInset: "-1px",
  /** A preview's foot fading into the card (the page surface). */
  fade: "linear-gradient(to bottom in oklab, transparent 0%, var(--bg) 100%)",
});

/** The media lightbox (components/MediaLightbox*): the well a diagram is
 *  drawn on, the spread shadow that dims everything around a selected
 *  region, the halo that keeps white marks legible on any picture, and an
 *  annotation pin's layer, growth and note width. */
export const lightbox = stylex.defineConsts({
  diagramCanvas: "var(--diagram-canvas)",
  surround: "0 0 0 9999px rgb(0 0 0 / 0.5)",
  onMedia: "0 1px 4px rgb(0 0 0 / 0.28), 0 0 0 1px rgb(255 255 255 / 0.18)",
  dropOnMedia: "drop-shadow(0 0 2px rgb(0 0 0 / 0.5))",
  regionRing: "0 0 0 1px color-mix(in oklab, #000 20%, transparent)",
  handleStroke: "3px",
  pinLayer: "3",
  pinGrow: "1.2",
  noteWidth: "min(260px, 56vw)",
  /** The gallery's frost, and the comment card's denser one. */
  scrimBlur: "blur(12px) saturate(150%)",
  commentBlur: "blur(40px) saturate(150%)",
  /** The top bar and the page arrows keep clear of the safe areas. */
  barTop: "calc(12px + env(safe-area-inset-top))",
  barRight: "calc(12px + env(safe-area-inset-right))",
  edgeLeft: "calc(16px + env(safe-area-inset-left))",
  edgeRight: "calc(16px + env(safe-area-inset-right))",
  barHide: "0 -8px",
  /** The stage starts under the top bar. */
  stageTop: "calc(64px + env(safe-area-inset-top))",
  /** The phone's bottom chrome fades up from the page colour. */
  phoneFoot:
    "linear-gradient(to bottom, transparent 0%, color-mix(in oklab, var(--bg) 85%, transparent) 50%, var(--bg) 100%)",
  phoneFootBottom: "max(14px, env(safe-area-inset-bottom))",
  footHide: "0 12px",
  hintBottom: "calc(16px + env(safe-area-inset-bottom))",
  /** The filmstrip: centred on the current 44px thumbnail, and its width
   *  under the desktop picture. */
  filmstripInset: "calc(50% - 22px)",
  filmstripWidth: "min(480px, 60vw)",
});

/** An annotation on a picture: its note opens and its dot grows with the
 *  pin's hover or focus. */
export const annotationMarker = stylex.defineMarker();

/** The inline video player (components/media/VideoPlayer). */
export const video = stylex.defineConsts({
  /** Its focus ring, drawn inside the clip, and the seek bar's. */
  focusRing: "inset 0 0 0 2px var(--accent)",
  seekFocusRing: "0 0 0 2px var(--accent)",
  /** The box's corner as a clip: the radius the squircle draws. */
  inlineClip: "inset(0 round calc(calc(14px * var(--rf)) / var(--rf)))",
  /** Before play: a soft shade over the poster that lifts under the
   *  pointer, and the play button, a 64px disc of dark glass (48px in a
   *  narrow player) with its glyph drawn at 30px, growing a little under
   *  the pointer. The glass's rim: a lit top edge, a faint white ring and
   *  the soft shadow it floats on. */
  startWash:
    "radial-gradient(120% 120% at 50% 0%, transparent 0%, rgb(0 0 0 / 0.32) 100%)",
  washLifted: "0.55",
  startDisc: "64px",
  startGlyph: "30px",
  glassRim:
    "inset 0 1px 0 rgb(255 255 255 / 0.35), inset 0 0 0 1px rgb(255 255 255 / 0.16), 0 8px 24px rgb(0 0 0 / 0.22)",
  grow: "1.06",
  /** The controls' eased scrim (styles/scrim.css `scrim-to-b`), in black,
   *  and the shorter one under the top edge's expand control. */
  scrimHeight: "120px",
  scrimInk: "rgb(0 0 0 / 0.7)",
  scrim:
    "linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--bg) 0.2%, transparent) 1.8%, color-mix(in srgb, var(--bg) 0.8%, transparent) 4.8%, color-mix(in srgb, var(--bg) 2.1%, transparent) 9%, color-mix(in srgb, var(--bg) 4.2%, transparent) 13.9%, color-mix(in srgb, var(--bg) 7.5%, transparent) 19.8%, color-mix(in srgb, var(--bg) 12.6%, transparent) 27%, color-mix(in srgb, var(--bg) 19.4%, transparent) 35%, color-mix(in srgb, var(--bg) 27.8%, transparent) 43.5%, color-mix(in srgb, var(--bg) 38.2%, transparent) 53%, color-mix(in srgb, var(--bg) 54.1%, transparent) 66%, color-mix(in srgb, var(--bg) 73.8%, transparent) 81%, var(--bg) 100%)",
  topScrimHeight: "72px",
  topScrim: "linear-gradient(to bottom, rgb(0 0 0 / 0.42), transparent)",
  /** The progress line: 3px, 5px under the pointer. */
  track: "3px",
  trackThick: "5px",
  /** The seek bar's hit height on a phone. */
  seekPhone: "28px",
  /** White text over a picture: a soft shadow keeps it on light frames. */
  inkShadow: "0 1px 2px rgb(0 0 0 / 0.5)",
  /** The preview frame's white edge and the shadow it floats on. */
  previewEdge: "0 0 0 2px #fff, 0 8px 24px rgb(0 0 0 / 0.35)",
  /** The frame preview over the seek bar. The player halves it in code to
   *  keep the preview inside the bar's ends. */
  previewWidth: "168px",
  /** The corner clips of the transcript's 12px media corner and the media
   *  viewer's 22px one, as `inlineClip` is of the 14px one. */
  mediaClip: "inset(0 round calc(calc(12px * var(--rf)) / var(--rf)))",
  viewerClip: "inset(0 round calc(calc(22px * var(--rf)) / var(--rf)))",
  /** A box in the video's own shape (`--video-ratio`), no taller than the
   *  transcript's 480px media cap (400px on a phone), or than the media
   *  viewer's stage (a size container). */
  transcriptWidth: "min(100%, calc(var(--video-ratio) * 480px))",
  transcriptWidthPhone: "min(100%, calc(var(--video-ratio) * 400px))",
  viewerWidth: "min(100cqw, calc(100cqh * var(--video-ratio)))",
  /** The large centre disc (play, replay); the skips take 48px. */
  discLarge: "64px",
  /** Player widths that drop parts of the controls: under 400px picture
   *  in picture, under 340px the speed, under 260px the large discs shrink,
   *  under 200px the length. */
  compact: "@container (width < 400px)",
  slim: "@container (width < 340px)",
  narrow: "@container (width < 260px)",
  tiny: "@container (width < 200px)",
});

/** The player's start button: its disc grows with the button's hover. */
export const startMarker = stylex.defineMarker();

/** First run (components/FirstMile): the progress row and the panel under
 *  it, the summary tiles, and the facepiles on them. */
export const firstMile = stylex.defineConsts({
  rows: "44px minmax(0, 1fr)",
  phoneTop: "max(12px, env(safe-area-inset-top))",
  phoneBottom: "max(12px, env(safe-area-inset-bottom))",
  loadingMinHeight: "160px",
  popupBlur: "var(--popup-blur)",
  iconShadow: "drop-shadow(0 18px 28px rgba(0, 0, 0, 0.16))",
  /** The step's body fades out over its last 36px. */
  scrollFade:
    "linear-gradient(to bottom, #000 0, #000 calc(100% - 36px), transparent 100%)",
  /** A 200px square summary tile, as many to a row as fit. */
  tile: "200px",
  tileColumns: "repeat(auto-fit, 200px)",
  hoverDim: "brightness(0.98)",
  overlap: "-8px",
  /** The GitHub mark tucked into the organization avatar's corner. */
  badgeOffset: "-2px",
  badgeRing: "0 0 0 1px var(--bg)",
  repoRing: "inset 0 0 0 1px var(--border)",
  /** The personal GitHub card's loading stand-in (SettingCardSkeleton on a
   *  control plate): the height of the one account row it becomes. */
  skeletonCard: "72px",
});

/** A progress step: its dot brightens with the step button's hover. */
export const firstMileStepMarker = stylex.defineMarker();

/** Repositories (components/SetupRepos): the branch shown in a repo's menu,
 *  the icon picker and its swatches, the add-repo lists and the pending note. */
export const setupRepos = stylex.defineConsts({
  branchMaxWidth: "112px",
  tileRing: "inset 0 0 0 1px var(--border)",
  iconPopupWidth: "248px",
  choiceGrow: "1.2",
  choiceRing: "0 0 0 2px var(--bg-panel), 0 0 0 4px var(--text)",
  pendingMinHeight: "240px",
  noteMeasure: "38ch",
  listMaxHeight: "320px",
  csListMaxHeight: "240px",
});

/** The design-system gallery (components/DesignSystemGallery): its specimen
 *  boxes and demos, and the code-well colours and stat type the shared
 *  tokens do not name yet. */
export const gallery = stylex.defineConsts({
  swatchHeight: "80px",
  shadowMinHeight: "96px",
  popoverWidth: "256px",
  /** The sample responsive dialog's width on desktop, inside a 16px margin. */
  dialogWidth: "440px",
  dialogMaxWidth: "calc(100vw - 32px)",
  overlayHeight: "96px",
  overlayWidth: "144px",
  deckHeight: "224px",
  popupBlur: "var(--popup-blur)",
  codeWell: "var(--code-well)",
  codeWellLine: "var(--code-well-line)",
  codeWellInk: "var(--code-well-ink)",
  statLine: "var(--type-stat-line)",
  statTracking: "-0.025em",
});

/** The iOS simulator viewer (simulator/SimulatorViewer): the touch cursor's
 *  outer ring and how far it shrinks while pressed. */
export const simulator = stylex.defineConsts({
  cursorRing: "0 0 0 1px color-mix(in oklab, var(--bg-panel) 70%, transparent)",
  pressedScale: "0.75",
});

/** The simulator's touch cursor: its dot reads the cursor's data-pressed. */
export const touchCursorMarker = stylex.defineMarker();
