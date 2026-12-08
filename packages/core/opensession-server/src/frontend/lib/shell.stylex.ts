import * as stylex from "@stylexjs/stylex";

/**
 * The app shell's own geometry and markers: the window row, the workspace
 * panel, the session tab strip, the minibar and the phone top bar. Values
 * here are measured by the shell alone; anything another area lines up
 * against belongs in ui/tokens.stylex.ts.
 */

/** A tab's corner: the browser panel's corner (`--pane-r`, base-theme.css),
 *  so the panel under the first tab keeps one radius down its left edge. */
const TAB_RADIUS = "calc(12px * var(--rf))";

/** Session tab strip (lib/session-tab-classes.ts). */
export const tabScale = stylex.defineConsts({
  /** A tab's corner, and the flare at an attached tab's foot. */
  radius: TAB_RADIUS,
  /** The flare's box: the corner rounded up to whole pixels, so a fractional
   *  edge cannot let the clipped shadow under it bleed a line. */
  flare: `round(up, ${TAB_RADIUS}, 1px)`,
  /** The flare's fill: a spread shadow the size of the box, in the tab's. */
  flareFill: `0 0 0 ${TAB_RADIUS} var(--tab-fill)`,
  /** The tabs' width cap, and in a split strip never past the column. */
  width: "200px",
  maxWidth: "min(200px, 100cqw)",
  /** A workspace's only tab, wider so more of its title shows. */
  widthSolo: "280px",
  /** An attached tab's fill: the page, or the page tinted by its swatch. */
  fill: "var(--bg)",
  fillColored: "color-mix(in srgb, var(--tab-color) 14%, var(--bg))",
  /** The opaque outline shared with the panel (WORKSPACE_SHELL). */
  edge: "var(--tab-edge, var(--divider))",
  /** A swatch-tinted tab under the pointer: one tint step up from rest. */
  colorHover: "color-mix(in oklab, var(--tab-color) 16%, transparent)",
  colorActiveHover: "color-mix(in oklab, var(--tab-color) 34%, transparent)",
  /** The phone's glass capsules: the open tab's brighter plate. */
  phoneSurface: "var(--mobile-tab-surface)",
  phoneSurfaceSelected: "var(--mobile-tab-surface-selected)",
  /** Where an attached tab starts under the window's top edge, and how far
   *  the controls after the tabs lift off the row's foot. */
  top: "calc(3px + var(--row-drop, 0px) / 2)",
  lift: "calc(var(--tab-top) - var(--row-drop, 0px))",
  /** The open tab's lift, plus its top hairline: without it the label sat
   *  half a pixel under the row's line. */
  liftActive: "calc(var(--tab-top) - var(--row-drop, 0px) + 1px)",
  /** An inactive attached tab: 28px, centred on the active tab's label. */
  inactiveTop: "calc(var(--desktop-header-h) / 2 - 17px)",
  inactiveBottom:
    "calc(var(--desktop-header-h) / 2 - var(--row-drop, 0px) / 2 - 14px)",
  /** Close sits as far in from an attached tab's edge as the label. */
  closeInsetAttached: "8px",
  closeInset: "var(--tab-close-inset, 4px)",
  /** The short rule between two quiet desktop tabs. */
  rule: "12px",
  /** How far the + softens the scroll's trailing edge while pointed at. */
  controlFadeEnd: "64px",
  /** The scroll's edge fades, driven by a scroll timeline. */
  fadeRange: "0 24px, calc(100% - 24px) 100%",
  fadeMask:
    "linear-gradient(to right, transparent 0, #000 var(--tabs-fade-start), #000 calc(100% - max(var(--tabs-fade-end), var(--tabs-control-fade-end, 0px))), transparent 100%)",
  /** A clipped title's soft end, and the wider one close rides over. */
  titleFade:
    "linear-gradient(to right, #000 0, #000 calc(100% - 10px), transparent 100%)",
  titleFadeWide:
    "linear-gradient(to right, #000 0, #000 calc(100% - 36px), transparent 100%)",
  /** The tab-colour chips' highlight edge. */
  swatchEdge: "rgba(255, 255, 255, 0.15)",
  /** A desktop strip outside a split climbs 12px into the header's slack. */
  climb: "-12px",
  /** Close and the inline controls bleed into the tab's padding. */
  bleedBlock: "-2px",
  bleedEnd: "-4px",
  /** The unsent-draft pencil steps aside for close. */
  draftShift: "-14px 0",
  /** The tab colour menu's wider popup (Tailwind `min-w-menu-wide`). */
  menuWide: "240px",
});

/** Only a precise pointer that can hover reveals on hover. */
export const shellMedia = stylex.defineConsts({
  finePointer: "@media (hover: hover) and (pointer: fine)",
});

/** A session tab: its title, close and draft pencil read its hover. */
export const sessionTabMarker = stylex.defineMarker();
/** A tab strip: its history control shows with the strip's hover. */
export const tabStripMarker = stylex.defineMarker();

/** The phone top bar (lib/app-header-classes.ts). */
export const headerScale = stylex.defineConsts({
  /** The floating bar's scroll edge runs 30px past its foot, where it fades
   *  out by its mask rather than ending on a line. */
  scrollEdgeReach: "calc(100% + 30px)",
  scrollEdgeFade:
    "linear-gradient(to bottom, var(--scroll-edge, var(--bg)) 0%, color-mix(in srgb, var(--scroll-edge, var(--bg)) 55%, transparent) 52%, color-mix(in srgb, var(--scroll-edge, var(--bg)) 18%, transparent) 78%, transparent 100%)",
  scrollEdgeBlur: "blur(20px) saturate(1.4)",
  scrollEdgeMask:
    "linear-gradient(to bottom, #000 0%, #000 62%, transparent 100%)",
  /** Archived's bar: 16px above and below its controls without a safe
   *  area, and the 8px it recedes upward while search has the keyboard. */
  archivedHeight: "calc(max(env(safe-area-inset-top, 0px), 16px) + 60px)",
  archivedPadTop: "max(env(safe-area-inset-top, 0px), 16px)",
  archivedRecede: "translateY(-8px)",
  /** A floating control's glyph, and Back's larger chevron with its
   *  optical nudge left. */
  controlGlyph: "26px",
  /** The session header's glyphs in the installed phone app: a step up
   *  from a floating control's, on the same 44px targets. */
  standaloneGlyph: "25px",
  backGlyph: "34px",
  backNudge: "-1px",
});

/** The window row and the workspace panel (lib/app-shell-classes.ts). */
export const paneScale = stylex.defineConsts({
  /** The new layout's window row: 38px in a browser, 48px in a desktop
   *  shell that cannot move its traffic lights, 44px in one that can. The
   *  pane's share of it in the desktop shell is 4px shorter (44 / 40), its
   *  labels kept on the lights' line by sitting `--row-drop` lower. */
  rowBrowser: "38px",
  rowShell: "48px",
  rowShellFollows: "44px",
  paneRowShell: "44px",
  paneRowShellFollows: "40px",
  rowDrop: "4px",
  /** The panel's corner: the window's less the gap to it. */
  radius: "var(--pane-r)",
  /** The panel's outline: the divider as it reads on the chrome, opaque,
   *  so the active tab's border and its flares can overlap it. */
  edge: "color-mix(in srgb, var(--border) 55%, var(--sidebar-bg))",
  /** The window row's bottom edge, where the panel's outline starts. */
  rowLine: "calc(var(--desktop-header-h) - 1px)",
  /** The chrome painted back over the panel outside its two top corners. */
  cornerPaint:
    "var(--pane-corner-tl) left top / var(--panel-tl) var(--panel-tl) no-repeat, var(--pane-corner-tr) right top / var(--pane-r) var(--pane-r) no-repeat",
  /** Over a translucent window the panel's fill starts at the row's edge
   *  and its top corners (and a split's gap) are cut out instead. */
  backdropFill:
    "linear-gradient(transparent calc(var(--desktop-header-h) - 1px), var(--bg) 0)",
  /** The panel's top-left corner: 0 under an open first tab. */
  panelCorner: "var(--panel-tl)",
  /** While the sidebar is dragged over the macOS material the cut goes
   *  (app-shell-classes `SIDEBAR_DRAG_BACKDROP`) and the page is a rounded
   *  box of its own, ending where the side panel's gap starts. */
  dragPageRight: "calc(100% - var(--panel-hole-x, 100%))",
  backdropCut:
    "linear-gradient(#000 0 0) subtract, var(--pane-corner-tl) left 0 top calc(var(--desktop-header-h) - 1px) / var(--panel-tl) var(--panel-tl) no-repeat, var(--pane-corner-tr) right 0 top calc(var(--desktop-header-h) - 1px) / var(--pane-r) var(--pane-r) no-repeat, var(--split-hole, none), var(--panel-hole, none)",
  /** A split's gap and the two pages' inner corners at either end of it,
   *  measured by useShellHole into --split-hole-x/y/w/h. */
  splitHole:
    "linear-gradient(#000 0 0) left var(--split-hole-x, -999px) top var(--split-hole-y, 0px) / var(--split-hole-w, 0px) var(--split-hole-h, 0px) no-repeat, var(--pane-corner-tr) left calc(var(--split-hole-x, -999px) - var(--pane-r)) top var(--split-hole-y, 0px) / var(--pane-r) var(--pane-r) no-repeat, var(--pane-corner-tl) left calc(var(--split-hole-x, -999px) + var(--split-hole-w, 0px)) top var(--split-hole-y, 0px) / var(--split-tl) var(--split-tl) no-repeat, var(--pane-corner-br) left calc(var(--split-hole-x, -999px) - var(--pane-r)) top calc(var(--split-hole-y, 0px) + var(--split-hole-h, 0px) - var(--pane-r)) / var(--pane-r) var(--pane-r) no-repeat, var(--pane-corner-bl) left calc(var(--split-hole-x, -999px) + var(--split-hole-w, 0px)) top calc(var(--split-hole-y, 0px) + var(--split-hole-h, 0px) - var(--pane-r)) / var(--pane-r) var(--pane-r) no-repeat",
  /** The side panel's gap (PanelGap): it runs up through the window row,
   *  and its corners start on the row's bottom line. The panel's top-left
   *  is `--panel-side-tl`: 0 while its first tab is the open one. The gap
   *  is cut as two halves either side of `--panel-hole-line` (0 unless its
   *  drag handle is lit), which stays painted from the row's bottom line
   *  down: the handle's line. */
  panelHole:
    "linear-gradient(#000 0 0) left var(--panel-hole-x, -999px) top 0 / calc((var(--panel-hole-w, 0px) - var(--panel-hole-line, 0px)) / 2) var(--panel-hole-h, 0px) no-repeat, linear-gradient(#000 0 0) left calc(var(--panel-hole-x, -999px) + (var(--panel-hole-w, 0px) + var(--panel-hole-line, 0px)) / 2) top 0 / calc((var(--panel-hole-w, 0px) - var(--panel-hole-line, 0px)) / 2) var(--panel-hole-h, 0px) no-repeat, linear-gradient(#000 0 0) left calc(var(--panel-hole-x, -999px) + (var(--panel-hole-w, 0px) - var(--panel-hole-line, 0px)) / 2) top 0 / var(--panel-hole-line, 0px) calc(var(--desktop-header-h) - 1px) no-repeat, var(--pane-corner-tr) left calc(var(--panel-hole-x, -999px) - var(--pane-r)) top calc(var(--desktop-header-h) - 1px) / var(--pane-r) var(--pane-r) no-repeat, var(--pane-corner-tl) left calc(var(--panel-hole-x, -999px) + var(--panel-hole-w, 0px)) top calc(var(--desktop-header-h) - 1px) / var(--panel-side-tl, var(--pane-r)) var(--panel-side-tl, var(--pane-r)) no-repeat, var(--pane-corner-br) left calc(var(--panel-hole-x, -999px) - var(--pane-r)) top calc(var(--panel-hole-h, 0px) - var(--pane-r)) / var(--pane-r) var(--pane-r) no-repeat, var(--pane-corner-bl) left calc(var(--panel-hole-x, -999px) + var(--panel-hole-w, 0px)) top calc(var(--panel-hole-h, 0px) - var(--pane-r)) / var(--pane-r) var(--pane-r) no-repeat",
  /** The phone's docked tab strip: its 44px + and 2px of padding each way. */
  stripClearance: "48px",
  /** The collapsed desktop sidebar's floating controls the title clears. */
  collapsedNav: "148px",
  /** The re-open control: centred on the open row (its 1px divider
   *  included), and in the new layout a 30px box on the lights' line. */
  reopenTop: "calc((var(--desktop-header-h) - 33px) / 2)",
  reopenTopNew:
    "calc((var(--desktop-header-h) - 30px + var(--row-drop, 0px)) / 2)",
  chromeControl: "30px",
  chromeGlyph: "22px",
  /** The split drop preview: below the desktop strip (a 40px band pulled
   *  8px up, plus the 4px gutter), its share less the 12px of gutters, and
   *  a white hairline inside the accent edge so it reads on a pale page. */
  dropTop: "calc(var(--desktop-header-h) + 36px)",
  dropWidth: "calc(var(--split-preview-share, 50%) - 12px)",
  dropInnerRing: "inset 0 0 0 1px color-mix(in oklab, #fff 16%, transparent)",
  /** The new-session card set in place of an empty workspace. */
  inlinePaletteWidth: "680px",
  /** The phone's new-session button: 18px over the home indicator. */
  fabBottom: "calc(18px + env(safe-area-inset-bottom, 0px))",
});

/** A split's two pages (components/SessionSplit.tsx, SplitTabRow.tsx). */
export const splitScale = stylex.defineConsts({
  /** The new layout's gap between the pages: window chrome, 4px. */
  gap: "4px",
  /** The left strip in the window row: the left column's share of the
   *  pane, less the row's own leading inset. */
  leftStrip:
    "calc(var(--split-ratio, var(--split-ratio-fallback)) * 100cqw - var(--tabs-inset, 0px))",
  /** The divider: the right page's edge, in the tab outline's colour. */
  edge: "var(--tab-edge, var(--border))",
  /** The gap reaches 1px up onto the window row's bottom line. */
  lift: "-1px",
  /** Each page's inner edge either side of the gap, and lit while the
   *  divider is pointed at or dragged where the gap is cut out. */
  edges: "-1px 0 0 var(--tab-edge), 1px 0 0 var(--tab-edge)",
  edgesLit: "-1px 0 0 var(--accent), 1px 0 0 var(--accent)",
  /** The pages' inner corners at the ends of the gap: the outline drawn
   *  1px inside the chrome's curve. */
  cornerInner: "calc(var(--pane-r) - 1px)",
  cornerInnerTl: "max(0px, var(--split-tl) - 1px)",
  cornerTopOutline:
    "var(--pane-corner-tr) left 0 top 1px / var(--pane-r-in) var(--pane-r-in) no-repeat, var(--pane-corner-tl) right 0 top 1px / var(--split-tl-in) var(--split-tl-in) no-repeat",
  cornerTopChrome:
    "var(--pane-corner-tr) left top / var(--pane-r) var(--pane-r) no-repeat, var(--pane-corner-tl) right top / var(--split-tl) var(--split-tl) no-repeat",
  cornerBottomOutline:
    "var(--pane-corner-br) left 0 bottom 1px / var(--pane-r-in) var(--pane-r-in) no-repeat, var(--pane-corner-bl) right 0 bottom 1px / var(--pane-r-in) var(--pane-r-in) no-repeat",
  cornerBottomChrome:
    "var(--pane-corner-br) left bottom / var(--pane-r) var(--pane-r) no-repeat, var(--pane-corner-bl) right bottom / var(--pane-r) var(--pane-r) no-repeat",
});

/** The new layout's minibar (components/shell/Minibar.tsx). */
export const minibarScale = stylex.defineConsts({
  /** The rail: a 40px tile and 8px either side. */
  width: "56px",
  /** The rail's top in a shell on the 48px window row: 4px under the 40px
   *  the 44px row takes, so the first place stays on the place title. */
  shellTopFixedRow: "44px",
  /** A place's unread dot rides 2px past its glyph's top-right corner. */
  dotBleed: "-2px",
});

/**
 * The Bubbly minibar icons (components/shell/BubbleGlyph.tsx). Each place is
 * a glossy jelly bubble in its own colour: the hues are the artwork's own,
 * not the app's accent, so they sit outside the token set the way the app
 * icon does. `1` is the light that pools at the bottom, `2` the body, `3` the
 * deep edge.
 */
export const bubbleTone = stylex.defineConsts({
  lime1: "#dcff8a",
  lime2: "#86d81f",
  lime3: "#4e9e0c",
  cyan1: "#b5f7ff",
  cyan2: "#3fd1ec",
  cyan3: "#1597c0",
  pink1: "#ffd0e0",
  pink2: "#f679a8",
  pink3: "#d64d80",
  coral1: "#ffd6c8",
  coral2: "#ff7d5c",
  coral3: "#d9482a",
  magenta1: "#ff9fe0",
  magenta2: "#ff1ead",
  magenta3: "#c8008a",
  amber1: "#ffeaa6",
  amber2: "#ffbe2e",
  amber3: "#d98600",
});

/** The bubble's material, read through its tone's `--bubble-1..3`. */
export const bubbleScale = stylex.defineConsts({
  size: "32px",
  body: "radial-gradient(62% 40% at 50% 100%, color-mix(in srgb, var(--bubble-1) 80%, white) 0%, transparent 100%), radial-gradient(110% 110% at 50% 28%, var(--bubble-2) 38%, var(--bubble-3) 100%)",
  edge: "inset 0 0 0 0.5px color-mix(in srgb, var(--bubble-3) 80%, transparent), inset 0 -2px 4px color-mix(in srgb, var(--bubble-1) 70%, transparent), 0 1.5px 3px rgb(0 0 0 / 0.22), var(--bubble-ring)",
  noRing: "0 0 #0000",
  /** The open place: a halo of the bubble's own colour. */
  openRing: "0 0 0 3px color-mix(in srgb, var(--bubble-2) 38%, transparent)",
  transitionProperty: "box-shadow, scale, filter, opacity",
  transitionDuration: "200ms, 250ms, 200ms, 200ms",
  transitionEase: "ease, cubic-bezier(0.3, 1.6, 0.5, 1), ease, ease",
  hoverScale: "1.08",
  pressScale: "0.94",
  /** A place you are not in steps back a little. */
  restFilter: "saturate(0.75)",
  /** "When open": grey glass until the tile is open or hovered. */
  quietFilter: "saturate(0) brightness(var(--bubble-off))",
  restOpacity: "0.8",
  /** The gloss: a bright cap over the top half, over the glyph too. */
  glossInset: "4% 14% auto",
  glossHeight: "47%",
  glossRadius: "50% 50% 44% 44% / 64% 64% 36% 36%",
  gloss:
    "linear-gradient(180deg, rgb(255 255 255 / 0.92), rgb(255 255 255 / 0.18) 78%, rgb(255 255 255 / 0))",
  glyph: "66%",
  glyphShadow:
    "drop-shadow(0 0.6px 0.8px color-mix(in srgb, var(--bubble-3) 85%, transparent))",
  lightBottom: "color-mix(in srgb, white 62%, var(--bubble-1))",
  backTop: "color-mix(in srgb, white 45%, var(--bubble-1))",
  backBottom: "color-mix(in srgb, var(--bubble-1) 70%, var(--bubble-2))",
  shade: "color-mix(in srgb, var(--bubble-3) 80%, black)",
  shadeOpacity: "0.55",
  shineOpacity: "0.9",
  gapWidth: "2.2",
  detail: "color-mix(in srgb, var(--bubble-3) 70%, black)",
  detailOpacity: "0.75",
  /** Something new: a glossy red badge riding the rim. */
  badge: "12px",
  badgeBleed: "-2px",
  badgeFill:
    "radial-gradient(70% 50% at 50% 22%, rgb(255 255 255 / 0.75), rgb(255 255 255 / 0) 100%), radial-gradient(100% 100% at 50% 30%, color-mix(in srgb, var(--red) 80%, white), var(--red) 60%, color-mix(in srgb, var(--red) 80%, black))",
  badgeEdge: "0 0 0 2px var(--sidebar-bg), 0 1px 2px 2px rgb(0 0 0 / 0.12)",
});

/** On the minibar tile a bubble sits in: its hover, press and open state. */
export const bubbleHostMarker = stylex.defineMarker();

/**
 * The desktop shell and the Window Controls Overlay: where the window's
 * traffic lights sit (`env(titlebar-area-x)`, their right edge on macOS, 0
 * in fullscreen or with the controls on the right) and what clears them.
 * Read under `html.wco` / `html.desktop-shell` conditions.
 */
export const platform = stylex.defineConsts({
  /** The re-open control clears the lights, as the brand row does. */
  reopenLeft: "max(env(titlebar-area-x, 78px), 8px)",
  /** Beside the minibar, which already covers 52px of the lights. */
  reopenLeftMinibar: "max(calc(env(titlebar-area-x, 78px) - 52px), 8px)",
  /** The floating back/forward cluster: past the re-open control. */
  navLeft: "50px",
  navLeftWco: "calc(env(titlebar-area-x, 78px) + 42px)",
  navLeftMinibar: "calc(max(env(titlebar-area-x, 78px) - 52px, 8px) + 42px)",
  navTop: "calc((var(--desktop-header-h) - 30px + var(--row-drop, 0px)) / 2)",
  /** A header with the sidebar collapsed clears the lights and the
   *  floating controls. */
  collapsedInset: "calc(env(titlebar-area-x, 78px) + var(--collapsed-nav))",
  collapsedInsetMinibar:
    "calc(max(env(titlebar-area-x, 78px) - 52px, 8px) + var(--collapsed-nav))",
  /** A tab strip leading the collapsed row clears the floating controls. */
  tabsInsetMinibar: "calc(max(env(titlebar-area-x, 78px) - 52px, 8px) + 132px)",
  /** The media lightbox's top bar beside the window controls. */
  lightboxBarLeft: "max(16px, calc(env(titlebar-area-x, 78px) + 8px))",
  /** The titlebar row a modal keeps clear of. */
  headerHeight: "var(--desktop-header-h)",
  /** The pane row's labels sit this far below its middle in the shell. */
  rowDrop: "var(--row-drop, 0px)",
});

/**
 * The window's material: the macOS shell's native backdrop
 * (`html.material-backdrop`) and the Glass style's tinted chrome
 * (`html[data-material="glass"]`, styles/base-material.css defines the
 * `--glass-*` values these read).
 */
export const chromeMaterial = stylex.defineConsts({
  /** The sidebar colour at 88% over the native backdrop, with its sheen. */
  backdropSheen:
    "linear-gradient(180deg, var(--sidebar-material-sheen), transparent 180px), none",
  backdropFill: "var(--sidebar-material)",
  /** Glass, over the native backdrop: most of the solid grey goes. */
  backdropGlassFill: "color-mix(in srgb, var(--sidebar-bg) 35%, transparent)",
  /** Glass's grain over its tinted gradient. */
  glassChrome: "var(--glass-grain), var(--glass-chrome)",
  /** The workspace panel's shadow on the chrome (anchored, see the shell). */
  paneShadow: "var(--glass-pane-shadow)",
  paneShadowTop: "anchor(--glass-row bottom, anchor(--glass-pane top))",
  paneShadowRight: "anchor(--glass-pane right)",
  paneShadowBottom: "anchor(--glass-pane bottom)",
  paneShadowLeft: "anchor(--glass-pane left)",
  paneShadowLayer: "calc(var(--layer-shell-pane) - 1)",
  /** The side panel under Glass: its seam starts under the window row,
   *  and below the row it takes the panel's tinted surface. */
  panelImages:
    "linear-gradient(var(--divider), var(--divider)), linear-gradient(transparent calc(var(--desktop-header-h) - 1px), var(--panel-surface) 0)",
  panelPosition: "left 0 top var(--desktop-header-h), 0% 0%",
  panelSize: "1px 100%, auto",
  panelRepeat: "no-repeat, repeat",
  panelBox: "border-box, border-box",
  /** Its tab strip runs over the panel's (transparent) left border too, or
   *  the card shows through as a sliver in the row. */
  panelTabsBleed: "-1px",
});
