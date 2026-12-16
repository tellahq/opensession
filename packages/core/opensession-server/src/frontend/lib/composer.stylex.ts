import * as stylex from "@stylexjs/stylex";

/**
 * The composer and new-session area's own measures: values only this area
 * uses, so they live here rather than on the shared scales in
 * ui/tokens.stylex.ts. Each group says what it measures.
 */

/** The composer box: the session composer, the Plain reply panel and the
 *  new-session card wear it. */
export const composerBox = stylex.defineConsts({
  surface: "var(--composer-surface)",
  /** The resting edge: the composer's own shadow under the base tiers. */
  shadow: "var(--composer-shadow)",
  /** The desktop edge, `smooth-shadow-ring-soft` tinted to the composer's
   *  border: a soft drop with a 35% ring. */
  ringSoft:
    "0 3px 10px -3px color-mix(in srgb, black 4%, transparent), 0 20px 56px -16px color-mix(in srgb, black 12%, transparent), 0 0 0 var(--smooth-ring-width, 1px) color-mix(in srgb, var(--composer-border) 35%, transparent)",
  /** How far the "+" menu reaches left to meet the box's outer edge, one per
   *  box shape: the padding plus the 1px border. */
  insetExpanded: "15px",
  insetExpandedPhone: "13px",
  insetMinimized: "5px",
  /** The empty box's resting height (the expanded box on a desktop, the
   *  pill on a phone), for the ghost that stands in while a session opens. */
  restingHeight: "104px",
  restingHeightPhone: "50px",
  /** A mode's tint over the box, set by the host as `--composer-wash`. */
  wash: "var(--composer-wash)",
  /** The placeholder on the note fill: the faint ink warmed toward yellow. */
  placeholderNote: "color-mix(in srgb, var(--text-faint) 84%, var(--yellow))",
  /** Glass: the box in its rim, sheen and the light under its floor, but
   *  opaque in light and only a little see-through in dark. No
   *  backdrop-filter: that would make the box a backdrop root, and the menus
   *  that open inside it would lose their own blur. */
  glassFill:
    "color-mix(in srgb, var(--composer-surface) var(--glass-composer-alpha), transparent)",
  glassSheen: "var(--glass-composer-sheen)",
  glassShadow: "var(--glass-composer-shadow)",
  /** A box that cannot take input, or a stop already pressed. */
  dimmed: "0.6",
  /** Where the toolbar's spare width is too narrow for the phone's
   *  "Double tap" hint. */
  hintRoom: "@container (width < 68px)",
  /** The send button's right-click menu: the wider menu floor. */
  menuWide: "240px",
});

/** The new-session card and palette. */
export const newSession = stylex.defineConsts({
  /** The inline card's cap: tall enough for a long prompt, short enough to
   *  leave the page under it in view. */
  inlineMaxHeight: "min(560px, 68dvh)",
  /** The palette's caps: under the top inset on a desktop; a phone sheet
   *  takes the screen less a sliver, and the strip a keyboard leaves while
   *  one is up. */
  paletteMaxHeight: "calc(89dvh - 1rem)",
  sheetMaxHeight: "calc(100dvh - 12px)",
  sheetMaxHeightKeyboard: "min(43dvh, 100%)",
  /** The footer's bottom pad on a phone: the 12px pad over the home
   *  indicator. */
  footerPadPhone: "calc(0.75rem + env(safe-area-inset-bottom))",
  /** How much of the window the on-screen keyboard covers
   *  (lib/keyboard-inset). */
  keyboardInset: "var(--kb-inset, 0px)",
  /** The sheet's title bar inset from the screen edge: its 44px discs sit
   *  concentric with the sheet's corner. */
  sheetInset: "18px",
  /** A phone sheet's prompt starts this tall, so it reads as a page. */
  promptMinPhone: "10rem",
  /** The goal readout on its menu row: under half the row. */
  goalReadout: "45%",
  /** A services hint's measure inside its submenu. */
  servicesHint: "300px",
});

/** Menus and pickers this area opens. */
export const picker = stylex.defineConsts({
  /** A picker whose rows carry a second line (models, new-session options)
   *  caps at 360 rather than a menu's 320. */
  maxWidth: "min(360px, calc(100vw - 1rem))",
  /** The model menu: with its notes docked under the list, and with them in
   *  a card beside it. */
  modelWidth: "min(376px, calc(100vw - 1rem))",
  modelWidthAside: "min(620px, calc(100vw - 1rem))",
  /** The wider menu floor, for rows with a submenu or a readout. */
  menuWide: "240px",
  /** The pull request picker: room for a PR title on its second line. */
  prWidth: "min(380px, calc(100vw - 1rem))",
  /** The model menu's side panel, and the floor that keeps a model's notes
   *  whole when the list is short. */
  asideWidth: "288px",
  asideMinHeight: "240px",
  /** Fixed popup widths: the usage card, the limits card, the account
   *  list. */
  usageWidth: "256px",
  limitsWidth: "240px",
  accountWidth: "320px",
  /** The model pill's cap, and the quiet opacity of a pill or row that cannot
   *  act right now. */
  pillMaxWidth: "180px",
  quiet: "0.55",
});

/** The categorical chart palette (`--chart-1..8`), for the context
 *  breakdown's bar and legend. */
export const chart = stylex.defineConsts({
  c1: "var(--chart-1)",
  c2: "var(--chart-2)",
  c3: "var(--chart-3)",
  c4: "var(--chart-4)",
  c5: "var(--chart-5)",
  c6: "var(--chart-6)",
  c7: "var(--chart-7)",
  c8: "var(--chart-8)",
});

/** The model notes card (ModelGuidanceFooter). */
export const guidance = stylex.defineConsts({
  /** One line box of the text beside it, so a dot centres on a first line. */
  lineBox: "1lh",
  /** A phone-shaped pointer: no hover to preview a model with. */
  coarseTouch: "@media (hover: none) and (pointer: coarse)",
});

/** Dictation's live pill (VoiceInput). */
export const voice = stylex.defineConsts({
  /** The meter bars follow each level sample at the meter's own pace. */
  meter: "var(--dur-meter)",
  /** The error bubble floats over its row's siblings (Tailwind's `z-7`). */
  errorLayer: "7",
});

/** A context chip over the composer's field (ComposerContextChip), and the
 *  attachment chips beside it. */
export const chip = stylex.defineConsts({
  height: "28px",
});

/** An image attached to a draft (ImageThumbs): 56px tall, at most 120px
 *  wide; a pending one holds 100px, a 16:9 screenshot at this height. */
export const thumb = stylex.defineConsts({
  height: "56px",
  maxWidth: "120px",
  placeholderWidth: "100px",
});

/** The send-later dialog's time field: wide enough for "12:45 PM", a step
 *  wider on a phone's larger type. */
export const schedule = stylex.defineConsts({
  time: "128px",
  timePhone: "144px",
});

/** The Slack share card under a shipped change (ShippedChangeComposer): its
 *  message field grows with the text between these. */
export const shipped = stylex.defineConsts({
  fieldMin: "56px",
  fieldMax: "128px",
});

/** The source chip's tints (`--chip-*` in base-theme.css), which re-tone for
 *  the light theme on their own. */
export const sourceChip = stylex.defineConsts({
  slackBg: "var(--chip-slack-bg)",
  slackFg: "var(--chip-slack-fg)",
  linearBg: "var(--chip-linear-bg)",
  linearFg: "var(--chip-linear-fg)",
});

/** The new-session prompt field (NewSessionPrompt). */
export const prompt = stylex.defineConsts({
  /** About five lines at rest, so the card reads as a place to write. */
  minHeight: "132px",
  /** The app's sans stack, which a bare textarea does not inherit. */
  fontSans: "var(--sans)",
  /** A field that cannot take input while a session is being created. */
  disabled: "0.6",
});

/** The run status flap above the composer (ComposerAgents). */
export const agents = stylex.defineConsts({
  /** The rule between its sections, and a step marker's ring. */
  rule: "1px",
  /** The caret points up while closed: the card opens upward. */
  flip: "rotate(180deg)",
  /** The plan's own scroller: six rows. */
  planMax: "168px",
  /** The running agents' list: four rows and a "more". */
  runningMax: "108px",
});

/** The sign-in card every pre-app screen shares (UserPicker). */
export const auth = stylex.defineConsts({
  screen: "100vh",
  cardWidth: "400px",
  /** The organization's mark, or the app's, over the title. */
  mark: "56px",
  /** The sentence under the title keeps a short measure. */
  measure: "32ch",
  /** The card's edge: a cast in light, a hairline in dark (base.css). */
  edge: "var(--auth-card-edge)",
  /** The popup glass's blur, so the artwork reads through. */
  blur: "var(--popup-blur)",
  twoColumns: "repeat(2, minmax(0, 1fr))",
  oneColumn: "minmax(0, 1fr)",
});

/** The sign-in code: its copy glyph brightens with the code's hover. */
export const authCodeMarker = stylex.defineMarker();

/** The "@" and "/" picker under the caret (useFileMentions). */
export const mention = stylex.defineConsts({
  /** The menus' glass blur. */
  blur: "var(--popup-blur)",
});

/** The command palette (SessionSearch). */
export const search = stylex.defineConsts({
  /** A fixed height, so results arriving do not move the field. */
  height: "min(580px, 78vh)",
  heightNarrow: "min(620px, 84vh)",
  /** Keycaps set in the app's sans, not the platform's monospace. */
  fontSans: "var(--sans)",
  /** A branch or workspace name beside the repo. */
  metaMax: "220px",
  /** "11h ago" and its neighbours end on one edge. */
  timeMin: "52px",
  filterMax: "min(320px, calc(100vw - 1rem))",
  filterGlyph: "18px",
});

/** A command palette result row: its glyph brightens while the row is lit. */
export const searchRowMarker = stylex.defineMarker();
