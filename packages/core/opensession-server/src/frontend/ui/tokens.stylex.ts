/**
 * The design system's decisions, as the only values StyleX code may use.
 *
 * Every scale here is closed on purpose. A primitive that needs a size, a
 * colour or a corner picks one of these by name; there is no escape hatch for
 * "just this once 31px", because each of those is how the app ended up with
 * 39 control heights and 30 horizontal paddings. `bun scripts/ui-audit.ts`
 * rejects a raw length or colour inside `stylex.create` anywhere but this file.
 * See docs/design-system.md for the reasoning behind each scale.
 *
 * Colours and type are thin names over the theme properties in
 * styles/base-theme.css. They are `defineConsts`, not `defineVars`: StyleX
 * inlines them, so `var(--text)` still resolves wherever an ancestor re-points
 * `--text` (the side panel's plate, a popup's inverted surface). Light and
 * dark keep switching in base-theme.css.
 */
import * as stylex from "@stylexjs/stylex";

/** The spectral sweep and matching trails during a direct ship. */
export const launch = stylex.defineConsts({
  ink: "#152646",
  gold: "#ffda58",
  mint: "#55e995",
  cyan: "#42ddec",
  blue: "#60a6ff",
  violet: "#b990ff",
  wash: "linear-gradient(110deg, #ffe990, #9bffb8 26%, #7df5f8 52%, #9bcaff 77%, #d6baff)",
  glow: "0 0 16px 3px rgb(102 183 255 / .44), 0 0 6px rgb(92 245 216 / .4)",
});

/** Surface, ink, edge and status colours. */
export const color = stylex.defineConsts({
  // Surfaces, L0 to L3.
  page: "var(--bg)",
  raised: "var(--bg-raised)",
  panel: "var(--bg-panel)",
  control: "var(--control-surface)",
  button: "var(--button-surface)",
  popup: "var(--popup-surface)",
  /** The popup surface held up to the light: translucent where the platform
   *  can blur behind it, solid where it cannot. */
  popupGlass: "var(--popup-glass)",
  /** The panels that tuck under the composer: a step dimmer than the box. */
  composerFlap: "var(--composer-flap-surface)",
  /** The composer's quiet edge: its border token at 35%. */
  composerLine: "color-mix(in srgb, var(--composer-border) 35%, transparent)",
  popupRing: "var(--popup-ring)",
  /** The edge of small chrome over a transcript: softer in light only. */
  floatingRing: "var(--floating-ring)",
  // Interaction washes: translucent ink, so one value reads on any surface.
  hover: "var(--hover)",
  /** A whole row of a settings card lit on hover: half the wash, since the
   *  row spans the card and the full one reads as a grey band. */
  rowHover: "color-mix(in oklab, var(--hover) 50%, transparent)",
  /** The solid grey a hover wash lands on (a chip resting on a field). */
  hoverSolid: "var(--bg-hover)",
  /** The person's own message bubble (and the pill that quotes it). */
  bubbleUser: "var(--bubble-user)",
  pressed: "var(--hover-strong)",
  selected: "var(--selected)",
  /** Opaque track surface: switches, meters, neutral badges. */
  active: "var(--bg-active)",
  /** A switch's track while it is off (base-theme.css). */
  switchTrack: "var(--switch-track)",
  /** The well code and logs sit in, and its ink. */
  codeWell: "var(--code-well)",
  codeWellInk: "var(--code-well-ink)",
  // Ink.
  fg: "var(--text)",
  dim: "var(--text-dim)",
  faint: "var(--text-faint)",
  link: "var(--link)",
  // Edges.
  line: "var(--border)",
  lineStrong: "var(--border-strong)",
  divider: "var(--divider)",
  // Accent.
  accent: "var(--accent)",
  accentHover: "var(--accent-hover)",
  accentInk: "var(--accent-ink)",
  accentSoft: "var(--accent-soft)",
  onAccent: "var(--on-accent)",
  // Status ink and their soft plates.
  green: "var(--green)",
  greenSoft: "var(--green-soft)",
  yellow: "var(--yellow)",
  yellowSoft: "var(--yellow-soft)",
  red: "var(--red)",
  redSoft: "var(--red-soft)",
  blue: "var(--blue)",
  blueSoft: "var(--blue-soft)",
  /** A tone chip: a quarter of the hue over the control surface, solid on
   *  any page (Tailwind's `bg-tone-*`). Hovering deepens the chip's ink. */
  toneGreen: "color-mix(in srgb, var(--green) 24%, var(--control-surface))",
  toneYellow: "color-mix(in srgb, var(--yellow) 24%, var(--control-surface))",
  toneRed: "color-mix(in srgb, var(--red) 24%, var(--control-surface))",
  toneBlue: "color-mix(in srgb, var(--blue) 24%, var(--control-surface))",
  tonePurple: "color-mix(in srgb, var(--purple) 24%, var(--control-surface))",
  toneHover: "color-mix(in srgb, currentColor 34%, var(--control-surface))",
  // Ink on a dark media scrim, where the theme does not apply.
  onScrim: "#fff",
  /** Ink on a solid red or yellow plate (a phone row's swipe actions). */
  onRed: "#fff",
  /** Ink on a solid blue, green or purple plate (an inbox row's kind badge):
   *  white in both themes, as on red. */
  onTone: "#fff",
  onYellow: "var(--on-yellow)",
  transparent: "transparent",
  /** The sidebar's hover wash pre-composited onto its surface: an action
   *  chip floating on a hovered row (see base.css). */
  rowChip: "var(--row-chip)",
  current: "currentColor",
  /** A switch knob: white on every track, in both themes. */
  knob: "#fff",
  /** The "on" fill of a switch, checkbox or radio. Two accents (white and
   *  yellow) swap it for blue, where the accent itself reads as off. */
  accentControl: "var(--accent-control, var(--accent))",
  onAccentControl: "var(--on-accent-control, var(--on-accent))",
  panelSurface: "var(--panel-surface)",
  /** A palette: denser glass than a menu, since it sits over a scrim. */
  /** The hairline a shell on a scrim needs: firmer than a menu's. */
  dialogRing: "var(--dialog-ring)",
  /** The dimming under a dialog, and the lighter one under a glass palette
   *  (the palette composites the scrim through its own fill). */
  scrim: "rgb(0 0 0 / 0.25)",
  /** A pane washed out in its own page colour while work it cannot show
   *  finishes (a session being deleted). */
  veil: "color-mix(in srgb, var(--bg) 72%, transparent)",
  /** The whole page under a file drag: the panel colour, see-through. */
  dropWash: "color-mix(in srgb, var(--bg-panel) 68%, transparent)",
  scrimLight: "rgb(0 0 0 / 0.22)",
  /** The heavier dimming under a bottom sheet or sheet-style dialog. */
  scrimSheet: "rgb(0 0 0 / 0.45)",
  /** Opaque ink for a mask gradient: only its alpha matters. */
  mask: "#000",
  purple: "var(--purple)",
  tooltip: "var(--tooltip-bg)",
  tooltipFg: "var(--tooltip-fg)",
  segmentedKnob: "var(--segmented-knob-surface)",
  segmentedKnobEdge: "var(--segmented-knob-edge)",
  /** A settings group's plate: lighter than `raised`, held by a soft edge. */
  settingsPlate: "var(--settings-plate)",
  settingsPlateEdge: "var(--settings-plate-edge)",
  settingsCanvas: "var(--settings-canvas)",
  settingsNav: "var(--settings-nav)",
  /** A card on the settings canvas, and the nav's search field. */
  settingsCard: "var(--settings-card)",
  /** `line` at a third: closes a block's shape without reading as a rule. */
  dividerSoft: "var(--divider-soft)",
  /** A control over an image: white in both themes, so its glyph and edge
   *  are light-theme ink in both themes too. */
  overlaySurface: "#fff",
  overlayInk: "#646464",
  overlayInkHover: "#1a1a1a",
  overlayEdge: "#e2e2e2",
  /** The app's chrome column (sidebar, and the phone top bar at rest). */
  sidebar: "var(--sidebar-bg)",
  /** The phone top bar's floating controls: a thinned fill, its edge. */
  headerControl: "var(--mobile-header-control-surface)",
  headerControlEdge: "var(--mobile-header-control-border)",
});

/**
 * Control heights. Four on desktop and one touch target: a control is 26
 * (chips, inline actions), 32 (the default), 36 (a page's primary row) or 40
 * (a tile on the new layout's minibar), and anything a finger operates on a
 * phone is 44. Nothing in between. Below them, 20 is a glyph control nested
 * inside another control (a tab's close), which takes 26 on a phone because
 * its host cannot grow to 44.
 */
export const controlHeight = stylex.defineConsts({
  xs: "20px",
  sm: "26px",
  md: "32px",
  lg: "36px",
  xl: "40px",
  touch: "44px",
  /** A floating action button on a phone: the thumb-corner circle. */
  fab: "56px",
});

/**
 * Spacing, in px. A 2px step up to 16, then 4px, then 8px. The name is the
 * value, so a review can see what was picked. Odd values (3, 5, 7, 9, 11,
 * 13) are not on the scale: they are a 1px nudge standing in for a decision.
 */
export const space = stylex.defineConsts({
  s0: "0px",
  s2: "2px",
  s4: "4px",
  s6: "6px",
  s8: "8px",
  s10: "10px",
  s12: "12px",
  s14: "14px",
  s16: "16px",
  s20: "20px",
  s24: "24px",
  s32: "32px",
  s40: "40px",
  s48: "48px",
});

/**
 * Corner radii, chosen by the size of the box. Three steps and the special
 * shapes, nothing in between: `sm` (6) for a small thing inside a row (a
 * badge, inline code, a keycap, a chip), `control` (12) for anything you
 * press or type into and a row inside a popup, `card` (18) for anything that
 * holds rows (a card, a popup, a dialog, a tooltip's plate). A popup's 6px
 * padding keeps its lit row concentric: 18 - 6 = 12. Each scales with `--rf`,
 * so a browser with `corner-shape: squircle` draws them 1.35x larger. `pill`
 * is a true circle at the ends and opts out of the squircle; there is no
 * other escape.
 */
export const radius = stylex.defineConsts({
  sm: "calc(6px * var(--rf))",
  control: "calc(12px * var(--rf))",
  card: "calc(18px * var(--rf))",
  /** A window-sized modal (Settings): rounder than a dialog, as a macOS
   *  window is. */
  window: "calc(30px * var(--rf))",
  pill: "calc(infinity * 1px)",
  /** A person's picture (Tailwind's `rounded-avatar`): a share of the box,
   *  so any avatar size keeps the same shape. A tile standing in a picture's
   *  place takes it too. */
  avatar: "calc(32% * var(--rp))",
  /** A bottom sheet's top corners, which a surface can override through
   *  `--sheet-radius`. */
  sheet: "calc(var(--sheet-radius, 34px) * var(--rf))",
  /** A pill that keeps the squircle (Tailwind's `rounded-capsule`). */
  capsule: "999px",
  /** The composer's own corner (base-theme.css). */
  composer: "var(--composer-radius)",
});

/**
 * The corner shape every radius except `pill` takes: `squircle` where the
 * browser supports it, plain `round` elsewhere (base-global.css sets `--cs`).
 * A rounded element sets `["cornerShape"]: corner.squircle` beside its
 * radius.
 */
export const corner = stylex.defineConsts({
  squircle: "var(--cs)",
});

/**
 * Type roles. Pick by purpose, not by nearest number. Each promotes one rung
 * at phone width through base-theme.css, so no call site writes a phone size.
 */
export const text = stylex.defineConsts({
  meta: "var(--type-meta)",
  label: "var(--type-label)",
  itemTitle: "var(--type-item-title)",
  body: "var(--type-body)",
  /** One heading step between body and a page title: a dialog's, a sheet's
   *  and a section's inside a page. */
  title: "var(--type-title)",
  pageTitle: "var(--type-page-title)",
  /** A place's own page (ui/page.tsx), whose title is its only heading. */
  pageDisplay: "var(--type-page-display)",
  stat: "var(--type-stat)",
  /** A lone emoji that is the whole illustration of a screen. */
  glyphHero: "2.25rem",
  inputPhone: "var(--type-input-phone)",
});

/**
 * Line heights, as unitless ratios. `label` is every single-line control
 * label (buttons, chips, tabs): 18.6px on a 13px label, 21.4px on a 15px one.
 *
 * Unlike the other scales these are `defineVars`, so a surface can retune
 * the whole rhythm under it with `stylex.createTheme`: Settings sets every
 * step to body leading and its titles to `title` (`settingsLeading` in
 * lib/settings.stylex.ts). The defaults are the values everywhere else.
 */
export const leading = stylex.defineVars({
  label: "calc(1.25 / 0.875)",
  /** The browser's own line, which a `<button>` row keeps from its UA font. */
  normal: "normal",
  /** A title's line: its surface's by default, `title` where a surface sets
   *  a compact title rhythm (Settings). */
  heading: "inherit",
  /** One line exactly the size of the type: a single-line input centred in
   *  its box. */
  none: "1",
  /** Running text: a textarea, a description. */
  body: "1.5",
  /** Headings: a dialog title. */
  tight: "1.25",
  /** Supporting prose under a heading. */
  relaxed: "1.625",
  /** A tooltip's line, a little tighter than running text. */
  snug: "1.375",
  /** `text.glyphHero`'s own line. */
  hero: "calc(2.5 / 2.25)",
  /** A compact title, or a line of metadata pinned under one. */
  title: "1.1",
  /** A field's small step, which keeps Tailwind's `text-xs` leading. */
  small: "calc(1 / 0.75)",
  /** A line box of a fixed height, so a single line sits exactly in a row
   *  or a control of that height (Tailwind's `leading-4` to `leading-6.5`). */
  box16: "16px",
  box20: "20px",
  box22: "22px",
  box24: "24px",
  box26: "26px",
});

/**
 * Weights. Medium is the app's regular; metadata and supporting copy drop to
 * regular; headings take `title` (500 in dark, 600 in light). Semibold and
 * bold are for prose emphasis, not chrome.
 */
/** Font families: the app's own stack is inherited, so only the exceptions
 *  are named. */
export const font = stylex.defineConsts({
  mono: "var(--mono)",
});

/** Letter spacing. `tight` pulls small bold labels together a hair. */
export const tracking = stylex.defineConsts({
  tight: "-0.01em",
  /** A page's own title. */
  title: "-0.02em",
  /** A stamped word in capitals' spirit, spaced out. */
  wide: "0.025em",
});

export const weight = stylex.defineConsts({
  regular: "400",
  medium: "500",
  /** The selected underline tab, and emphasis inside prose. */
  strong: "600",
  /** A code to read out and type elsewhere. */
  bold: "700",
  /** Group labels and section kickers. */
  heading: "600",
  title: "var(--title-weight)",
});

/** The few opacities that mean something. */
export const opacity = stylex.defineConsts({
  disabled: "0.4",
  /** A count beside a label it qualifies (a steer's wait). */
  quiet: "0.7",
  /** A supporting glyph beside a label on a neutral control, and the
   *  trailing chevron of a menu trigger. */
  glyphMuted: "0.6",
  /** The same glyph on a tinted or solid plate, where 0.6 reads as dirt. */
  glyphOnTone: "0.8",
  /** A trailing glyph that only firms up under the pointer. */
  glyphResting: "0.45",
  /** The next card peeking out under a swipe deck's top one. */
  peek: "0.6",
  /** A day outside the range a calendar allows. */
  outOfRange: "0.45",
  /** The body under an alert's title, a step behind it. */
  secondary: "0.9",
  /** A glass control in the phone top bar under the thumb, and a segment of
   *  a grouped one (thinner, as the capsule around it stays put). */
  pressedGlass: "0.4",
  pressedSegment: "0.35",
  /** Text that is itself the tap target (the session title) while pressed. */
  pressedText: "0.6",
  /** The full ring behind a spinner's arc: there, but well behind it. */
  spinnerTrack: "0.25",
  /** SpinnerHalo's arc, a little see-through over the glyph's ink. */
  spinnerHalo: "0.9",
  /** A teammate's face in a pile while they are not here. */
  away: "0.4",
});

export const motion = stylex.defineConsts({
  ease: "var(--ease)",
  micro: "var(--dur-micro)",
  /** Whole-control press tick. */
  pressScale: "0.96",
  /** The desk popping open from its launcher (Tailwind `duration-pop`,
   *  `scale-pop`). */
  pop: "100ms",
  popScale: "0.9",
  /** A sliding indicator (the underline under a tab). */
  slide: "200ms",
  easeOut: "cubic-bezier(0, 0, 0.2, 1)",
  /** One turn of a progress spinner, and one grow-and-shrink of its arc:
   *  two clocks that never line up, so the motion never visibly loops. */
  spin: "1.4s",
  arc: "1.2s",
  /** The arc's ease: its front races ahead, then creeps while the back
   *  catches up. */
  arcEase: "cubic-bezier(0.4, 0, 0.2, 1)",
  /** Spatial changes that cross the screen: a sheet sliding up. */
  long: "var(--dur-lg)",
  /** A dialog's enter and exit, a step slower than a control's. */
  standard: "var(--dur)",
  /** A palette drops in from just above its resting place. */
  paletteDrop: "0 -6px",
  paletteScale: "0.99",
  /** A dialog pops in from a touch smaller, and leaves a touch less so. */
  dialogEnterScale: "0.96",
  dialogExitScale: "0.97",
  /** A popup's enter and exit. */
  popup: "120ms",
  /** One breath of a liveness dot. */
  pulse: "1.4s",
  /** A waiting dot breathes a touch quicker: it is asking for someone. */
  pulseWaiting: "1.2s",
  /** How far a popup or tooltip grows into place. */
  popupScale: "0.97",
  /** A pressed plate that gives slightly, less than a button does. */
  pressPlateScale: "0.98",
  tooltipScale: "0.96",
  /** A skeleton's slow breath, and how long it holds back before showing. */
  breath: "2s",
  breathEase: "cubic-bezier(0.4, 0, 0.6, 1)",
  ghostDelay: "180ms",
  /** How long the pointer rests on a message before its action row fades
   *  in: sweeping across the transcript lights nothing up. */
  hoverIntent: "120ms",
  /** A toast settling into its stack: a long, soft ease-out. */
  toastEase: "cubic-bezier(0.23, 1, 0.32, 1)",
  /** How far a toast rises and grows as it arrives and leaves. */
  toastDrop: "0 8px",
  toastScale: "0.96",
});

/** The one keyboard focus treatment: a 2px accent-ink ring, 2px out. */
export const focus = stylex.defineConsts({
  ring: "2px solid var(--accent-ink)",
  offset: "2px",
  /** Inside a list or track that clips: the ring draws on the box's edge. */
  insetOffset: "-2px",
});

/**
 * Elevation tiers. Never a stock shadow, and never a border on top of a ring
 * tier: the ring IS the edge. The ring follows `--smooth-ring-color` /
 * `--smooth-ring-width`, so a surface can re-tint it.
 */
export const shadow = stylex.defineConsts({
  /** A 2px cut in the page colour, so a count badge reads apart from the
   *  icon it sits on. */
  cutout: "0 0 0 2px var(--bg)",
  /** The glow around a status dot that needs a person: failed, waiting. */
  glowRed: "0 0 6px var(--red)",
  glowBlue: "0 0 6px var(--blue)",
  /** A status dot's or a focused field's soft 3px ring in its tone
   *  (Tailwind's `shadow-halo-*`). */
  haloGreen: "0 0 0 3px var(--green-soft)",
  haloRed: "0 0 0 3px var(--red-soft)",
  haloAccent: "0 0 0 3px var(--accent-soft)",
  /** A lane lit up as a drop target. */
  dropRing: "inset 0 0 0 1px var(--accent, #6b8afd)",
  /** Three elevations and nothing between: `sm` rests on the page (a
   *  toolbar button, a pill), `md` floats over it (a menu, a popover, a
   *  hover card), `lg` sits over everything (a dialog, a palette, a card
   *  you are dragging). Each has a `ring*` twin that draws its own edge. */
  sm: "0 1px 3px -1px color-mix(in srgb, black 6%, transparent), 0 4px 10px -4px color-mix(in srgb, black 9%, transparent)",
  ringSm:
    "0 1px 3px -1px color-mix(in srgb, black 6%, transparent), 0 4px 10px -4px color-mix(in srgb, black 9%, transparent), 0 0 0 var(--smooth-ring-width, 1px) color-mix(in srgb, var(--smooth-ring-color) 80%, transparent)",
  md: "0 2px 6px -2px color-mix(in srgb, black 5%, transparent), 0 10px 28px -8px color-mix(in srgb, black 10%, transparent)",
  ringMd:
    "0 2px 6px -2px color-mix(in srgb, black 5%, transparent), 0 10px 28px -8px color-mix(in srgb, black 10%, transparent), 0 0 0 var(--smooth-ring-width, 1px) color-mix(in srgb, var(--smooth-ring-color) 65%, transparent)",
  lg: "0 4px 12px -4px color-mix(in srgb, black 5%, transparent), 0 18px 48px -14px color-mix(in srgb, black 11%, transparent)",
  ringLg:
    "0 4px 12px -4px color-mix(in srgb, black 5%, transparent), 0 18px 48px -14px color-mix(in srgb, black 11%, transparent), 0 0 0 var(--smooth-ring-width, 1px) color-mix(in srgb, var(--smooth-ring-color) 50%, transparent)",
  /** A bottom sheet's drop shadow, cast upward. */
  sheet: "0 -12px 40px rgba(0, 0, 0, 0.35)",
  /** The seam under a sticky bar once content scrolls beneath it. */
  stickySeam: "inset 0 -1px 0 var(--divider)",
  /** The tooltip chip: a soft drop plus its own ring colour. */
  tooltip:
    "0px 10px 38px -10px rgba(14, 18, 22, 0.35), 0px 10px 20px -15px rgba(14, 18, 22, 0.2), 0 0 0 1px var(--tooltip-ring)",
  /** The switch knob: a tight contact shadow plus a hairline, on white. */
  knob: "0 1px 3px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(0, 0, 0, 0.07)",
  /** A small coloured bubble on a picture's corner (an inbox row's kind):
   *  light caught on its top half and a lit top edge over a shaded floor, so
   *  it reads as a raised drop rather than a flat disc. */
  bubbleGloss:
    "linear-gradient(to bottom, rgb(255 255 255 / 0.28), rgb(255 255 255 / 0) 60%)",
  bubbleRim:
    "inset 0 1px 0 rgb(255 255 255 / 0.35), inset 0 -1px 0 rgb(0 0 0 / 0.12)",
  /** Top-down shading that gives a solid plate a face (Tailwind's `plate-sheen`). */
  plateSheen:
    "linear-gradient(to bottom, transparent, rgb(255 255 255 / 0.035) 35%, rgb(255 255 255 / 0.01) 55%, rgb(0 0 0 / 0.05))",
  /** The forced-colors stand-in for a ring tier, which Windows High Contrast
   *  strips along with every box-shadow. */
  ringForced: "var(--smooth-ring-width, 1px) solid CanvasText",
  /** A floating control in the phone top bar. */
  headerControl: "var(--mobile-header-control-shadow)",
  ringForcedOffset: "calc(-1 * var(--smooth-ring-width, 1px))",
});

/**
 * The Glass material (Settings, Appearance, Glass). Each value reads a
 * property that styles/base-material.css sets only under
 * `html[data-material="glass"]`, and falls back to the flat look, so a
 * primitive reads one token and stays unchanged with Glass off.
 *
 * A glow is mixed at the element that casts it, from that element's own
 * fill, because a custom property defined on <html> resolves its var()s
 * there: `--glass-glow` is only the strength, 0% when flat.
 */
/** A dashboard card under Glass (Card `surface="dashboard"`): the
 *  composer's paper, thinner, and a softer shadow, since a page holds a dozen
 *  of them. The dots on a chart ring in the same paper (`--viz-card-fill`). */
export const glassCard = stylex.defineConsts({
  fill: "var(--composer-surface)",
  paper:
    "color-mix(in srgb, var(--composer-surface) var(--glass-card-alpha), transparent)",
  sheen: "var(--glass-composer-sheen)",
  shadow: "var(--glass-card-shadow)",
});

/** The place you are in, under Glass: the selected sidebar row or tool row
 *  stands up off the chrome as a plate rather than sitting in a grey wash.
 *  A translucent white in dark, which takes the chrome's colour under it. */
export const glassRow = stylex.defineConsts({
  plate: "var(--glass-row-plate)",
  gloss: "var(--glass-control-gloss)",
  shadow: "var(--glass-control-shadow)",
});

export const material = stylex.defineConsts({
  /** Light caught on a filled plate: primary, send, stop, a switch that is
   *  on. Flat keeps the plate's quiet sheen. */
  plateGloss:
    "var(--glass-plate-gloss, linear-gradient(to bottom, transparent, rgb(255 255 255 / 0.035) 35%, rgb(255 255 255 / 0.01) 55%, rgb(0 0 0 / 0.05)))",
  /** The send disc's face: nothing when flat. */
  discGloss: "var(--glass-plate-gloss, none)",
  /** A plate's rim: a lit top edge and a shaded floor. */
  plateRim: "var(--glass-plate-rim, 0 0 #0000)",
  /** The coloured light a filled plate casts on what is under it. */
  accentGlow:
    "0 6px 18px -6px color-mix(in srgb, var(--accent) var(--glass-glow, 0%), transparent)",
  redGlow:
    "0 6px 18px -6px color-mix(in srgb, var(--red) var(--glass-glow, 0%), transparent)",
  /** A raised neutral control (Button `default`, the segmented knob). */
  controlGloss: "var(--glass-control-gloss, none)",
  /** A neutral button's fill: paper when flat; under Glass a soft tone of
   *  the surface it sits on, which separates it by colour instead of by an
   *  edge, and the wash it takes under the pointer, which the flat look
   *  shows with a firmer edge instead. */
  controlFill: "var(--glass-control-fill, var(--button-surface))",
  controlHover: "var(--glass-control-hover, none)",
  /** A raised control's hairline, and the firmer one under the pointer.
   *  Glass draws the edge in its shadow stack instead. */
  controlEdge: "var(--glass-control-edge, var(--border))",
  controlEdgeHover: "var(--glass-control-edge, var(--border-strong))",
  controlShadow:
    "var(--glass-control-shadow, 0 1px 2px -1px color-mix(in srgb, black 5%, transparent), 0 2px 5px -3px color-mix(in srgb, black 7%, transparent))",
  knobShadow:
    "var(--glass-knob-plate-shadow, 0 1px 3px -1px color-mix(in srgb, black 6%, transparent), 0 4px 10px -4px color-mix(in srgb, black 9%, transparent))",
  switchKnobShadow:
    "var(--glass-knob-shadow, 0 1px 3px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(0, 0, 0, 0.07))",
  /** The lit top edge of a floating surface: popups and floating pills. */
  rim: "var(--glass-rim, 0 0 #0000)",
  /** How far a pressed control sinks, and the curve it moves on: a spring
   *  that overshoots on the way back up under Glass, the shared ease when
   *  flat. Only the scale takes it; colours keep `motion.ease`. */
  pressScale: "var(--glass-press-scale, 0.96)",
  pressEase: "var(--glass-press-ease, var(--ease))",
  pressDuration: "var(--glass-press-duration, var(--dur-micro))",
});

/**
 * Fixed control geometry measured off a native reference rather than picked
 * from the scales. The switch is macOS 26's NSSwitch: a 54x24 track with a
 * 2px inset and a 32x20 capsule knob; `sm` is the same switch at 44x20.
 */
export const geometry = stylex.defineConsts({
  /**
   * How far a hit area reaches past a control to make it 44px tall (the
   * phone touch target), as a top/bottom inset on an absolute ::after inside
   * it. Never positive, so a taller control keeps its own box.
   */
  touchBleed: "min(0px, calc((100% - 44px) / 2))",
  /** A count badge: 16px, 18px on a phone, riding 2px past its control's
   *  top-right corner. */
  countBadge: "16px",
  countBadgePhone: "18px",
  countBadgeOffset: "-2px",
  /** A count in a row's text: one 20px circle at every width, wide enough
   *  for two digits, so 3 and 12 wear the same badge. */
  countBadgeInline: "20px",
  /** SpinnerHalo: the 20px spinner grown to 22px, so its arc clears a 20px
   *  glyph's own outline. */
  spinnerHaloScale: "1.1",
  switchTrackW: "54px",
  switchTrackH: "24px",
  switchThumbW: "32px",
  switchThumbH: "20px",
  switchTravel: "18px",
  switchTrackWSm: "44px",
  switchTrackHSm: "20px",
  switchThumbWSm: "26px",
  switchThumbHSm: "16px",
  switchTravelSm: "14px",
  /** Checkbox and radio box, and the check glyph inside it. */
  checkBox: "16px",
  checkGlyph: "12px",
  radioDot: "6px",
  /** A floating list: never narrower than a short label plus its glyph, and
   *  never taller than the room the positioner reports. */
  popupMinWidth: "220px",
  /** A menu row's resting height, the macOS menu's own 28px. Two-line rows
   *  grow past it; a phone row takes the touch target instead. */
  popupRow: "28px",
  /** A menu grows to fit its rows up to this, then its labels truncate.
   *  Pickers whose rows carry a second line (models, new-session options)
   *  set a wider cap of their own. */
  menuMaxWidth: "min(320px, calc(100vw - 1rem))",
  /** A sidebar row's hover card, and the label column of its facts. */
  hoverCardWidth: "min(300px, calc(100vw - 24px))",
  hoverCardFactLabel: "72px",
  /** A select or combobox: its options can run long, so it stops at a
   *  fixed height and scrolls. */
  popupMaxHeight: "min(60dvh, 420px, var(--available-height))",
  /** A menu's actions all show while the window has room: it takes the
   *  space the positioner reports, and scrolls only once that runs out. */
  menuMaxHeight: "min(85dvh, var(--available-height))",
  /** On a phone a row is a 44px finger target, so a menu gets most of the
   *  screen before it scrolls. */
  popupMaxHeightPhone: "min(80dvh, var(--available-height))",
  /** A menu with a docked footer gets more room, since the footer does not
   *  scroll with the list. */
  popupMaxHeightFooter: "min(80dvh, 560px, var(--available-height))",
  /** A popover's pointer: a 10px square on its point, hanging half off
   *  the edge (one pixel less on the right, where the hairline sits). */
  arrow: "10px",
  arrowHang: "-6px",
  arrowHangRight: "-5px",
  /** The widest a tooltip runs before it truncates, or wraps when it is
   *  multiline. */
  tooltipMax: "280px",
  tooltipMaxMultiline: "360px",
  tooltipMaxHeight: "50vh",
  /** Room for ascenders and descenders around a cap-trimmed line that also
   *  clips (a truncating tooltip label): padded in, margined back out. */
  inkRoom: "0.3em",
  /** A key cap inside a tooltip. */
  keyCap: "16px",
  keyCapPad: "3px",
  /** The centered dialog: most of a phone's width, ~28rem on a desktop,
   *  and never taller than the viewport leaves room for. */
  dialogWidth: "90vw",
  dialogMaxWidth: "28rem",
  /** The other steps of `Modal.Content`'s `width`, Tailwind's container
   *  scale: sm 24rem, lg 32rem, xl 36rem, 2xl 42rem, 3xl 48rem. `media` is a
   *  picture or a stream shown as large as the window allows. */
  dialogSm: "24rem",
  dialogLg: "32rem",
  dialogXl: "36rem",
  dialog2xl: "42rem",
  dialog3xl: "48rem",
  dialogMedia: "min(1600px, 96vw)",
  dialogMediaWidth: "96vw",
  dialogMaxHeight: "85dvh",
  /** A palette, and how far below the top it rests (less on a short
   *  window). */
  paletteWidth: "min(820px, 100%)",
  paletteTop: "11vh",
  paletteTopNarrow: "7vh",
  /** A bottom sheet stops short of the top, and its sheet-style desktop
   *  dialog is a little wider than a modal's. */
  sheetMaxHeight: "94dvh",
  sheetDialogWidth: "92vw",
  sheetDialogMaxWidth: "30rem",
  sheetDialogMaxHeight: "85vh",
  /** The grabber pill at the top of a bottom sheet. */
  grabberWidth: "36px",
  grabberHeight: "5px",
  /** An iOS action-sheet row: a 13px icon gap and 15px of block padding. */
  sheetRowGap: "13px",
  sheetRowPad: "15px",
  /** A surface as tall as the dynamic viewport. */
  fullHeight: "100dvh",
  /** The safe areas a full-height surface keeps clear of. */
  safeTop: "env(safe-area-inset-top)",
  safeBottom: "env(safe-area-inset-bottom)",
  /** A dialog that is a bottom sheet on a phone: its 24px of padding, plus
   *  the home indicator. */
  sheetPadBottom: "calc(24px + env(safe-area-inset-bottom))",
  /** A full-screen phone page's foot: 16px, or the home indicator's inset. */
  pagePadBottom: "max(16px, env(safe-area-inset-bottom, 0px))",
  /** A liveness dot: the chat's busy row, standalone, and inline in text or
   * a pill. */
  dotLarge: "9px",
  dot: "8px",
  dotInline: "7px",
  /** The fade at the end of a clipped single line. */
  fadeEdge: "24px",
  /** Page column widths. */
  pageNarrow: "760px",
  pageDefault: "860px",
  pageWide: "920px",
  /** A lone card set in a column (Tailwind `max-w-card`). */
  card: "560px",
  /** A page's own padding, and the gaps under its header and filters. These
   *  sit off the spacing scale on purpose for now; folding them in is an
   *  open decision (docs/design-system.md). */
  pageTop: "28px",
  pageBottom: "60px",
  pageTopNarrow: "18px",
  pageHeaderGap: "22px",
  /** A Page's header row (ui/page.tsx): the window row's height, so the
   *  page's name sits on the line the tabs and the sidebar's row do. */
  pageHeaderRow: "var(--desktop-header-h)",
  /** A Page's first line on a phone: under the app's top bar where it
   *  floats over the pane (`--pane-header-h`), then 16px of air. */
  pagePhoneTop: "calc(var(--pane-header-h, 0px) + 16px)",
  /** A search field in a Page's header row: wide enough for a phrase, not
   *  the row's whole free width. */
  pageSearch: "320px",
  /** A page's empty state (EmptyState placement="page"): the plate its 40px
   *  glyph sits on, and the air above it, so an empty page reads as resting
   *  rather than as a list that failed to arrive. */
  pageFiltersGap: "18px",
  /** The Running pill's block padding. */
  pillPadBlock: "3px",
  /** A device code's letter spacing, handed back after the last letter so
   *  the code stays centred. */
  codeTracking: "0.14em",
  codeTrackingBack: "-0.14em",
  /** Half a pixel down: a word reads a touch high at the geometric centre. */
  opticalNudge: "0 0.5px",
  /** A data grid's widest header label and widest cell before truncating. */
  gridHeaderMax: "320px",
  gridCellMax: "420px",
  /** A divider rule. */
  hairline: "1px",
  /** Where a transcript step row's words start: its 4px inset, the 22px
   *  glyph slot (`size-step-glyph`) and the 8px gap. */
  stepTextIndent: "34px",
  /** The thumbnails under a run of tool steps: tall enough to tell one
   *  screenshot from the next, short enough that a run stays one line of
   *  pictures. */
  runThumbHeight: "72px",
  runThumbMaxWidth: "160px",
  /** A select's popup is never narrower than its trigger. */
  anchorWidth: "var(--anchor-width)",
  /** A searchable list: room for a query even off a narrow trigger. */
  searchPopupMinWidth: "max(var(--anchor-width), 16rem)",
  /** The tick column on a selectable row, the glyph's own box. */
  tick: "17px",
  /** A row's leading glyph. */
  rowIcon: "16px",
  /** A settings page's reading column. */
  settingsColumn: "720px",
  /** The space above a settings group's label: what separates the groups. */
  settingsGroupGap: "36px",
  /** A row's quiet overflow-menu trigger. */
  rowMenuTrigger: "28px",
  /** A status chip's dot. */
  dotSmall: "6px",
  /** A state dot pinned to an avatar's corner. */
  dotBadge: "10px",
  /** A link's underline, clear of descenders. */
  underlineOffset: "2px",
  /** Ghost rows: the padding of the row each one stands in for. */
  ghostCardPadBlock: "11px",
  ghostRowPadBlock: "13px",
  /** The transcript's reading column, and the space between two turns. */
  sessionColumn: "var(--session-col)",
  /** The reading column plus the 20px gutters a row inside it pads by. */
  sessionColumnPadded: "calc(var(--session-col) + 40px)",
  /** The pinned prompt pill: one line, at most 480px or 70% of the column. */
  stickyPromptMaxWidth: "min(480px, 70%)",
  /** A card over a person's bubble (the Slack thread it was asked in): as
   *  wide as the bubble may grow. */
  bubbleCardMaxWidth: "min(600px, 90%)",
  /** The cards of the threads a turn started: a row's width, not the
   *  column's, so a short title does not stretch a panel across the turn. */
  threadCardMaxWidth: "520px",
  /** A reply suggestion over the transcript's foot: its height is what the
   *  transcript clears below the last turn (SUGGESTIONS_CLEARANCE). */
  floatingChip: "28px",
  /** The same chip at phone width: a thumb's target, not a cursor's. */
  floatingChipPhone: "36px",
  /** Just below a phone pane's floating header and its docked tab strip. */
  belowPaneHeader: "calc(var(--pane-header-h) + var(--strip-clearance, 0px))",
  /** The phone workspace page holds this much below its identity, so the
   *  page does not jump while its sections load. */
  infoContentMinHeight: "320px",
  /** Below the phone workspace page's taller bar: 52px plus the notch. */
  infoBarClearance: "calc(env(safe-area-inset-top, 0px) + 52px)",
  /** The live status row under a running turn: 5px above and below. */
  busyRowPadBlock: "5px",
  /** A pane's waiting state: at least this tall, its copy this wide. */
  paneEmptyMinHeight: "240px",
  paneEmptyMeasure: "340px",
  /** A page's empty state: it rests a little above the middle, and leads
   *  with two sheets of paper this size, the back one peeking out to the
   *  left by `emptyArtWidth` less a sheet. The picture's top sits at one
   *  height in the window on every page, whatever the page draws above the
   *  state (a large title, a field, filters): 27vh under the window row and
   *  the page's top gutter (50px), less the state's own offset from the top
   *  of the window (`--empty-lead`, which `EmptyState` measures), and never
   *  under 64px of air. Unmeasured, it falls back to the desktop list
   *  page's offset. */
  emptyPageTop:
    "max(64px, calc(clamp(64px, 27vh, 270px) + 50px - var(--empty-lead, 50px)))",
  emptyArtWidth: "96px",
  emptyArtHeight: "92px",
  emptySheetWidth: "66px",
  emptySheetHeight: "84px",
  emptySheetPad: "11px",
  emptySheetBar: "4px",
  emptySheetBarGap: "5px",
  /** The conversation picture (Support): two message bubbles, the reply
   *  overlapping the message under it, in a box this wide. */
  emptyChatArtWidth: "124px",
  /** Short enough that the reply's top third overlaps the message's foot,
   *  so the two read as one exchange rather than a stack. */
  emptyChatArtHeight: "68px",
  emptyBubbleWidth: "84px",
  emptyPageMeasure: "44ch",
  turnGap: "18px",
  /** A toast: as wide as its message, up to 480px, never past the window. */
  toastMaxWidth: "min(480px, calc(100vw - 32px))",
  /** A file chip: at most 240px wide, led by a 34px type badge. */
  fileChipMaxWidth: "240px",
  /** The composer's draft grows to this, then scrolls. */
  /** The header title's hover box: 28px, hung 5px past its 18px line so
   *  it never sets the row's height. Names are capped at 420px, crumbs and
   *  the rename field at 240 and 280. */
  titleBox: "28px",
  titleBoxBleed: "5px",
  titleLine: "26px",
  titleMaxWidth: "420px",
  titleCrumbMaxWidth: "240px",
  titleRenameMaxWidth: "280px",
  /** A usage meter's track: 4px tall, 32px wide inline. */
  meterTrack: "4px",
  meterInline: "32px",
  composerFieldMax: "320px",
  composerFieldMaxPhone: "240px",
  /** The composer's own left padding, which its "+" menu aligns to. */
  composerInsetLeft: "var(--composer-inset-left, 17px)",
  fileChipBadge: "34px",
  toastMaxWidthPhone: "calc(100vw - 24px)",
  toastFrontHeight: "var(--toast-frontmost-height)",
  /** How far each toast behind the front one peeks out, and shrinks. */
  toastStackStep: "8px",
  toastStackShrink: "0.04",
  /** A swipe card's intent stamp, under the card's header. */
  stampInset: "16px",
  stampTop: "64px",
  stampBorder: "2px",
  /** A line of prose under a headline, centred. */
  measureNarrow: "20rem",
  /** The phone top bar: its height (base.css owns it, with the 8px inset its
   *  40px segments assume), and the safe area it clears. */
  headerHeight: "var(--header-h)",
  headerSafeTop: "env(safe-area-inset-top, 0px)",
  headerSafeTopPhone: "max(env(safe-area-inset-top, 0px), 8px)",
  /** The title pill's optical padding: the repo tile's side is tighter, and
   *  the name sits 9px from the tile and 7px from its badges. */
  headerPillPadBlock: "5px",
  headerPillPadStart: "11px",
  headerPillGap: "9px",
  headerTitleGap: "7px",
  /** A grouped bar control's segment: wider than tall, so the target the
   *  thumb meets stays past 44px across. */
  headerSegmentWidth: "52px",
  headerSegmentHeight: "40px",
  /** The connection dot on the organization mark, and its cut-out ring. */
  logoStatusDot: "10px",
  logoStatusRing: "2px",
  logoStatusOffset: "-2px",
  /** The notch's soft edge, so the cut-out circle is not jagged. */
  logoStatusFeather: "0.5px",
  /** The settings page: its nav column, the air above its content, the
   *  catalog column the Library takes, and the bottom air under a panel. */
  settingsNavWidth: "244px",
  settingsModalMaxWidth: "1180px",
  settingsModalMaxHeight: "880px",
  settingsContentTop: "40px",
  settingsColumnWide: "980px",
  settingsPanelBottom: "88px",
  /** The phone settings sheet: the list's bottom room for the search bar,
   *  the inset of a row's rule (past the glyph), and the search glass's
   *  reach above the bar. */
  settingsSheetListBottom: "72px",
  settingsSheetRuleInset: "54px",
  settingsSheetGlyph: "28px",
  settingsSheetGlassReach: "calc(100% + 30px)",
  /** The desktop titlebar strip, and the shadow on the content's left edge
   *  (`none` in dark). */
  desktopHeaderHeight: "var(--desktop-header-h)",
  contentEdgeShadow: "var(--content-edge-shadow)",
  /** A month grid: 36px day columns, 44px on a phone (still inside 390px). */
  monthWidth: "252px",
  /** The named-range column beside a range calendar. */
  rangeShortcuts: "148px",
  monthWidthPhone: "308px",
  /** The next card peeking out under a swipe deck's top one: a touch
   *  narrower, so its sides tuck in under the card. */
  deckPeekScale: "0.97",
});

/** The one breakpoint (720px, inclusive on the phone side) and hover gating. */
/**
 * Stacking layers, bottom to top: base-theme.css `--layer-*`. A feature that needs a new layer adds it
 * there, named for what it sits above. Inside a component's own stacking
 * context, order siblings with small integers instead. The top two are
 * numbers: through var(), Chrome rounds both to 2147480000, which ties them.
 */
export const layer = stylex.defineConsts({
  /** A sticky bar or a veil over a surface's own content. */
  sticky: "var(--layer-sticky)",
  /** A surface's own floating controls and band headings, over its sticky bars. */
  float: "var(--layer-float)",
  /** The session header's actions, over its title's floats. */
  headerActions: "var(--layer-header-actions)",
  /** The content pane beside the sidebar, and a side panel floating over it. */
  shellPane: "var(--layer-shell-pane)",
  /** Over the shell panes: the sidebar's resize edge, the comments pane, a pane-wide confirm. */
  shellOverlay: "var(--layer-shell-overlay)",
  /** The session tab strip, over the shell overlays it docks beside. */
  tabStrip: "var(--layer-tab-strip)",
  /** App chrome over a pane: the phone header overlay and the composer's menus. */
  chrome: "var(--layer-chrome)",
  /** A phone side panel, a drawer over the chrome. */
  drawer: "var(--layer-drawer)",
  /** A docked call window. */
  dock: "var(--layer-dock)",
  /** A full-screen phone sheet inside the session viewer. */
  sheet: "var(--layer-sheet)",
  /** Development readouts. */
  debug: "var(--layer-debug)",
  /** The voice session controls. */
  voice: "var(--layer-voice)",
  /** A dragged element's ghost. */
  dragGhost: "var(--layer-drag-ghost)",
  /** Notification banners. */
  notice: "var(--layer-notice)",
  /** A small modal's scrim, and a phone filter sheet's. */
  sheetScrim: "var(--layer-sheet-scrim)",
  /** The small modal or phone sheet over that scrim. */
  sheetPopup: "var(--layer-sheet-popup)",
  /** The phone's floating action button. */
  fab: "var(--layer-fab)",
  /** A float anchored to content: a selection's toolbar, a chart's tooltip. */
  inlineFloat: "var(--layer-inline-float)",
  /** A hand-rolled right-click menu. */
  contextMenu: "var(--layer-context-menu)",
  /** A panel you keep open (above the page and its floating triggers). */
  panel: "var(--layer-panel)",
  /** A palette's scrim. */
  paletteScrim: "var(--layer-palette-scrim)",
  /** A palette over its scrim. */
  palette: "var(--layer-palette)",
  /** Toasts, under the modal tier. */
  toast: "var(--layer-toast)",
  /** The modal tier: a dialog's scrim, and full-screen blocking overlays. */
  modalScrim: "var(--layer-modal-scrim)",
  /** A dialog over its scrim. */
  modal: "var(--layer-modal)",
  /** What shows through the lightbox's composer hole. */
  lightboxUnder: "var(--layer-lightbox-under)",
  /** The media lightbox. */
  lightbox: "var(--layer-lightbox)",
  /** The composer riding over the lightbox. */
  lightboxComposer: "var(--layer-lightbox-composer)",
  /** The full-page file drop target. */
  dropTarget: "var(--layer-drop-target)",
  /** A live frame's hole, and the pinned workspace summary's popover, just under floating. */
  frameHole: "2147483646",
  /** The app's top interaction layer: every menu, select, tooltip and hover preview. */
  floating: "2147483647",
  /** A sticky table head over its own rows (local). */
  tableHead: "1",
  /** An action pinned over a preview it belongs to (local). */
  overPreview: "1",
});

/** Backdrop blurs: the faint one under a dialog's scrim, the heavier one
 *  under a palette's. */
export const blur = stylex.defineConsts({
  scrim: "blur(1px)",
  veil: "blur(2px)",
  dropWash: "blur(8px)",
  paletteScrim: "blur(6px)",
  /** The phone top bar's glass. base-theme.css swaps the fill when the
   *  browser has no backdrop-filter or the person asks for less transparency. */
  headerControl: "var(--mobile-header-control-blur)",
  /** The phone settings sheet's search bar glass. */
  sheetSearch: "blur(16px) saturate(1.35)",
  /** A glass control over a picture (Button `glass`, the lightbox's discs). */
  glassControl: "blur(24px) saturate(1.5)",
  /** Tailwind's backdrop blur steps, as the app's glass surfaces use them. */
  md: "blur(12px)",
  xl: "blur(24px)",
  xxl: "blur(40px)",
});

/**
 * A colour seen through: `<colour><percent>` is that much of the colour over
 * transparent, mixed in oklab exactly as Tailwind's `bg-red/10` did, so a port
 * renders the same. Prefer the soft plates in `color` (`redSoft`) and the
 * opacity steps the design system names (6, 10, 16, 22, 34, 40) for new UI;
 * this list is the steps the app already uses, not an invitation to add one
 * per surface.
 */
export const tint = stylex.defineConsts({
  black10: "color-mix(in oklab, #000 10%, transparent)",
  black30: "color-mix(in oklab, #000 30%, transparent)",
  black35: "color-mix(in oklab, #000 35%, transparent)",
  black45: "color-mix(in oklab, #000 45%, transparent)",
  black50: "color-mix(in oklab, #000 50%, transparent)",
  black55: "color-mix(in oklab, #000 55%, transparent)",
  black70: "color-mix(in oklab, #000 70%, transparent)",
  black75: "color-mix(in oklab, #000 75%, transparent)",
  black85: "color-mix(in oklab, #000 85%, transparent)",
  white10: "color-mix(in oklab, #fff 10%, transparent)",
  white20: "color-mix(in oklab, #fff 20%, transparent)",
  white25: "color-mix(in oklab, #fff 25%, transparent)",
  white35: "color-mix(in oklab, #fff 35%, transparent)",
  white45: "color-mix(in oklab, #fff 45%, transparent)",
  white55: "color-mix(in oklab, #fff 55%, transparent)",
  white60: "color-mix(in oklab, #fff 60%, transparent)",
  white70: "color-mix(in oklab, #fff 70%, transparent)",
  white75: "color-mix(in oklab, #fff 75%, transparent)",
  current34: "color-mix(in oklab, currentcolor 34%, transparent)",
  accent10: "color-mix(in oklab, var(--accent) 10%, transparent)",
  accent16: "color-mix(in oklab, var(--accent) 16%, transparent)",
  accent40: "color-mix(in oklab, var(--accent) 40%, transparent)",
  page55: "color-mix(in oklab, var(--bg) 55%, transparent)",
  page65: "color-mix(in oklab, var(--bg) 65%, transparent)",
  page75: "color-mix(in oklab, var(--bg) 75%, transparent)",
  page85: "color-mix(in oklab, var(--bg) 85%, transparent)",
  page90: "color-mix(in oklab, var(--bg) 90%, transparent)",
  page92: "color-mix(in oklab, var(--bg) 92%, transparent)",
  panel25: "color-mix(in oklab, var(--bg-panel) 25%, transparent)",
  panel95: "color-mix(in oklab, var(--bg-panel) 95%, transparent)",
  raised70: "color-mix(in oklab, var(--bg-raised) 70%, transparent)",
  blue10: "color-mix(in oklab, var(--blue) 10%, transparent)",
  blue16: "color-mix(in oklab, var(--blue) 16%, transparent)",
  blue6: "color-mix(in oklab, var(--blue) 6%, transparent)",
  line60: "color-mix(in oklab, var(--border) 60%, transparent)",
  line70: "color-mix(in oklab, var(--border) 70%, transparent)",
  green10: "color-mix(in oklab, var(--green) 10%, transparent)",
  green16: "color-mix(in oklab, var(--green) 16%, transparent)",
  green22: "color-mix(in oklab, var(--green) 22%, transparent)",
  onAccent22: "color-mix(in oklab, var(--on-accent) 22%, transparent)",
  popup76: "color-mix(in oklab, var(--popup-surface) 76%, transparent)",
  purple10: "color-mix(in oklab, var(--purple) 10%, transparent)",
  purple22: "color-mix(in oklab, var(--purple) 22%, transparent)",
  red10: "color-mix(in oklab, var(--red) 10%, transparent)",
  red22: "color-mix(in oklab, var(--red) 22%, transparent)",
  red25: "color-mix(in oklab, var(--red) 25%, transparent)",
  red34: "color-mix(in oklab, var(--red) 34%, transparent)",
  red40: "color-mix(in oklab, var(--red) 40%, transparent)",
  red70: "color-mix(in oklab, var(--red) 70%, transparent)",
  red80: "color-mix(in oklab, var(--red) 80%, transparent)",
  rowTint10: "color-mix(in oklab, var(--row-tint) 10%, transparent)",
  tabColor10: "color-mix(in oklab, var(--tab-color) 10%, transparent)",
  tabColor22: "color-mix(in oklab, var(--tab-color) 22%, transparent)",
  fg30: "color-mix(in oklab, var(--text) 30%, transparent)",
  fg45: "color-mix(in oklab, var(--text) 45%, transparent)",
  fg55: "color-mix(in oklab, var(--text) 55%, transparent)",
  fg65: "color-mix(in oklab, var(--text) 65%, transparent)",
  fg8: "color-mix(in oklab, var(--text) 8%, transparent)",
  fg80: "color-mix(in oklab, var(--text) 80%, transparent)",
  fg85: "color-mix(in oklab, var(--text) 85%, transparent)",
  faint10: "color-mix(in oklab, var(--text-faint) 10%, transparent)",
  faint35: "color-mix(in oklab, var(--text-faint) 35%, transparent)",
  faint60: "color-mix(in oklab, var(--text-faint) 60%, transparent)",
  faint75: "color-mix(in oklab, var(--text-faint) 75%, transparent)",
  tooltipFg60: "color-mix(in oklab, var(--tooltip-fg) 60%, transparent)",
  tooltipFg70: "color-mix(in oklab, var(--tooltip-fg) 70%, transparent)",
  tooltipFg75: "color-mix(in oklab, var(--tooltip-fg) 75%, transparent)",
  yellow10: "color-mix(in oklab, var(--yellow) 10%, transparent)",
  yellow15: "color-mix(in oklab, var(--yellow) 15%, transparent)",
  yellow16: "color-mix(in oklab, var(--yellow) 16%, transparent)",
  yellow22: "color-mix(in oklab, var(--yellow) 22%, transparent)",
  yellowTint16: "color-mix(in oklab, var(--yellow-tint) 16%, transparent)",
});

/** Line widths: a hairline rule or edge, a 2px emphasis, a 4px bar. */
export const stroke = stylex.defineConsts({
  hairline: "1px",
  double: "2px",
  bar: "4px",
});

export const media = stylex.defineConsts({
  phone: "@media (max-width: 720px)",
  desktop: "@media (min-width: 721px)",
  hover: "@media (hover: hover)",
  /** A touch-first device: what a pointer would reveal stands instead. */
  touch: "@media (hover: none)",
  forcedColors: "@media (forced-colors: active)",
  /** A short or narrow window that pulls a palette up. */
  narrow: "@media (width < 560px)",
  /** Where a two-column form folds to one. */
  small: "@media (width < 40rem)",
  reducedMotion: "@media (prefers-reduced-motion: reduce)",
  /** Someone who asked for solid surfaces over see-through ones. */
  reducedTransparency: "@media (prefers-reduced-transparency: reduce)",
  /** The installed phone app (a home-screen PWA). */
  standalonePhone: "@media (display-mode: standalone) and (max-width: 720px)",
  /** Motion that only plays for someone who has not asked for less. */
  motionOk: "@media (prefers-reduced-motion: no-preference)",
  /** A strip that is itself a size container (`containerType: inline-size`)
   *  narrower than its actions' labels: Button `collapseLabel` folds to its
   *  icon here (the PR bar's strip). */
  narrowStrip: "@container (max-width: 440px)",
});

/**
 * The sidebar's scale. The values the "Compact sidebar" preference swaps live
 * in custom properties set on the rail's root (`SIDEBAR_DENSITY_VARS` in
 * lib/sidebar-classes.ts); a row reads them through the `*Var` entries so one
 * attribute retunes every row. The 22px rail and the 7px gap after it do not
 * move with density: they are the left edge every title shares.
 */
export const sidebarScale = stylex.defineConsts({
  rowPad: "7px",
  balancedPad: "5.5px",
  rowPadCompact: "4px",
  toolPad: "5px",
  toolPadCompact: "4px",
  /** Channels' conversation rows: Slack's tight list, 30px and 28px. */
  channelPad: "4px",
  channelPadCompact: "3px",
  lineHeight: "36px",
  lineHeightCompact: "30px",
  caption: "28px",
  captionCompact: "24px",
  bandSlot: "32px",
  bandSlotCompact: "28px",
  groupGap: "14px",
  groupGapCompact: "8px",
  rowAction: "26px",
  rowActionCompact: "24px",
  rail: "22px",
  railGap: "7px",
  rowPadVar: "var(--sidebar-row-pad)",
  captionVar: "var(--sidebar-cap-h)",
  groupGapVar: "var(--sidebar-group-gap)",
  lineHeightVar: "var(--sidebar-line-h)",
  bandSlotVar: "var(--sidebar-band-slot)",
  /** The air between the column's edges and the boxes in it (the pill, the
   *  bands), and the left pad that puts a box's mark back on the rail. */
  navX: "6px",
  navXDesktop: "10px",
  navXVar: "var(--sidebar-nav-x)",
  railPadVar:
    "calc(var(--sidebar-icon-left, 16px) - var(--sidebar-nav-x, 6px))",
  /** The list's top hairline of air, so a first row's pill clears the edge. */
  listTop: "1px",
  /** The air between a project heading and the block of lanes and rows
   *  under it. A lane pinned under that heading keeps it, so the lane pins
   *  where it rests and does not slide up as the list starts to scroll. */
  bandRowsTop: "2px",
  /** Headings: the rounded box, a phone heading's taller tap padding, and a
   *  lane caption's tighter gap and phone padding. */
  headerRadius: "calc(10px * var(--rf))",
  headerPadPhone: "11px",
  laneGap: "5px",
  lanePadTopPhone: "9px",
  lanePadBottomPhone: "5px",
  /** A pinned lane caption sits under the band slot; one nested under a repo
   *  band sits a step lower in the stack. */
  laneLayer: "15",
  nestedLaneLayer: "14",
  /** The liveness dot a lane or automation heading leads with. */
  dot: "7px",
  dotOpacity: "0.85",
  /** Rows: a phone row's tap padding, and its left inset onto the 16px
   *  rail (written against `--sidebar-icon-left` so a nested family indents
   *  at phone width too). */
  rowPadPhone: "13px",
  rowInsetPhone: "calc(var(--sidebar-icon-left, 16px) - 12px)",
  /** The right end a row gives up to its chips: 8px of edge plus 30px per
   *  chip, and a standing chip's 44px touch box plus that edge on phones. */
  reserve1: "38px",
  reserve2: "68px",
  reserve3: "98px",
  reserve4: "128px",
  reserveStandingPhone: "52px",
  /** A standing add mark's reserve on desktop: its 10px edge plus its box
   *  (the row chip plus 6px), less the 2px its glyph sits inside that box,
   *  plus 6px of air, so the robot or origin mark beside the title keeps a
   *  clear gap from the inbox glyph. */
  reserveStanding: "calc(var(--sidebar-row-action, 26px) + 20px)",
  /** A row title: its leading, and where its trailing fade starts. */
  titleLeading: "1.35",
  titleFade: "calc(100% - 24px)",
  /** A row's hover chip: its density-following box, the glyph metric inside
   *  it, and the two slots it takes (the row's edge, and one chip in from
   *  it plus the 4px between them). */
  rowActionVar: "var(--sidebar-row-action, 26px)",
  /** The add mark's chip: 6px past the row chip, since its glyph and badge
   *  together are 24px, not 20px, and need room inside the wash. */
  keepMarkVar: "calc(var(--sidebar-row-action, 26px) + 6px)",
  chipGlyph: "15px",
  chipEdge: "7px",
  chipSecond: "calc(var(--sidebar-row-action, 26px) + 11px)",
  touchTarget: "44px",
  /** A row's trailing time, ticker and facepile. */
  timeMin: "28px",
  timeMinDesktop: "34px",
  faceOverlap: "-6px",
  faceRing: "var(--sidebar-bg)",
  faceRingHover: "var(--sidebar-row-hover)",
  faceRingSelected: "var(--sidebar-row-selected)",
  faceRingSelectedHover: "var(--sidebar-row-selected-hover)",
  /** A phone row's swipe action: as wide as the drag has pulled it. */
  swipeActionWidth: "var(--swipe-action-w, 82px)",
  /** A lane that would take a drop but holds nothing yet. */
  laneEmpty: "0.55",
  /** A pinned entry being dragged rides above its neighbours. */
  dragLayer: "5",
  /** The urgent count on a band: a glyph metric, and the line it centres on. */
  attnText: "10px",
  attnLeading: "16px",
  /** An automation's runs indent their marks one step past the heading's. */
  nestedIconLeft: "28px",
  /** Band headings: the toggle's corner, the filter button's box, and the
   *  dot that marks a set filter (inset from the button's corner). */
  bandRadius: "calc(8px * var(--rf))",
  bandAction: "28px",
  filterDot: "6px",
  filterDotInset: "5px",
  /** The automation cog: a 24px slot that eats the heading's 4px padding so
   *  its target runs the row's full height. */
  cogWidth: "24px",
  cogBleed: "-4px",
  /** The sticky band slot rides above the pinned lanes. */
  bandLayer: "var(--layer-float)",
});
