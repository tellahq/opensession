import * as stylex from "@stylexjs/stylex";

/**
 * Geometry and markers only the session viewer measures: its transcript,
 * composer band, threads panel, notifications and the overlays that float
 * over the conversation. Shared scales stay in ui/tokens.stylex.ts; a value
 * lands here only when nothing outside this area lines up against it.
 */

/** The transcript scroller and the composer band under it
 *  (lib/session-viewer-classes.ts). */
export const transcript = stylex.defineConsts({
  /** Bottom padding of the scroller: the composer's overlap, the quick-reply
   *  band, and the 32px fade above the input. */
  messagesPadBottom:
    "calc(var(--session-under) + var(--suggestions-under, 0px) + 32px)",
  /** The same with the phone keyboard up: the focused composer is fixed, so
   *  the scroller clears the keyboard and the measured input instead. */
  messagesPadBottomKeyboard:
    "calc(var(--kb-inset, 0px) + var(--viewer-input-height, 64px) + var(--suggestions-under, 0px) + 32px)",
  /** Phone: clear the floating pills and the docked tab strip, plus 8px. */
  belowChrome: "calc(var(--pane-header-h) + var(--strip-clearance, 0px) + 8px)",
  /** The composer band rises over the transcript by its own overlap. */
  inputOverlap: "calc(-1 * var(--session-under))",
  /** The band's solid fill, leaving an overlay scrollbar's 14px gutter
   *  unpainted: one gradient layer, sized and pinned bottom left. */
  inputFill: "linear-gradient(var(--bg), var(--bg))",
  inputFillPosition: "left bottom",
  inputFillSize: "calc(100% - 14px) calc(100% - var(--session-under))",
  /** The fade above the composer: from 32px above the box down to its edge,
   *  short of the scrollbar's 14px gutter. */
  inputFadeTop: "-32px",
  inputFadeHeight: "calc(32px + var(--session-under))",
  inputFadeRight: "14px",
  /** The rail gutter (lib/message-rail.ts `RAIL_GUTTER`): the rail's 22px
   *  strip plus the 15px kept clear outboard of it, on both sides. */
  railGutter: "37px",
  /** Where the summary card steps the column aside (`--ws-summary-step`). */
  summaryStep: "var(--ws-summary-step, 0px)",
  /** A pill centred on the column rather than on the pane. */
  pillCentred: "calc(-50% + var(--ws-summary-step, 0px))",
  /** The catch-up dot's lift: clear of the composer and any action band. */
  syncSpotBottom:
    "calc(var(--session-under, 0px) + var(--suggestions-under, 0px) + 8px)",
  /** The reading action's lift above the composer band. */
  scrollActionBottom: "calc(24px + var(--suggestions-under, 0px))",
  /** Desktop: the reading action centred between replies and Next. */
  actionRowColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
  /** Phone: the reading action in a lane beside the centred Next pill. */
  phoneActionColumns: "2.75rem minmax(0, max-content) 2.75rem",
});

/**
 * `--suggestions-under`: the room the transcript keeps clear while the action
 * band floats over its last rows. Each is a control's height plus the band's
 * 6px standoff. ReplySuggestions.test.tsx holds them to the controls.
 */
export const clearance = stylex.defineConsts({
  /** A 28px quick-reply pill. */
  replies: "34px",
  /** The same pill at phone width (36px). */
  repliesPhone: "42px",
  /** A 32px reading action or Next pill. */
  scrollAction: "38px",
  /** A 40px Next button. */
  next: "46px",
  /** The phone Next pill (44px plus its hairline), with room to spare. */
  nextPhone: "54px",
  /** Phone: quick replies stacked above the Next pill. */
  nextWithRepliesPhone: "98px",
  none: "0px",
});

/** The session header row and the quick-reply row under the composer. */
export const viewerHeader = stylex.defineConsts({
  /** The collapsed desktop sidebar's floating nav cluster, which the row
   *  starts past (`--spacing-collapsed-nav`; in the desktop shell the
   *  window controls' width is added to it, lib/shell.stylex.ts). */
  collapsedNav: "148px",
  /** The new layout's 40px window row holds 30px controls. */
  newLayoutControl: "30px",
  /** Where reply suggestions start: the composer's content inset plus the
   *  4px the row keeps for the pills' cast shadow. */
  suggestionsInset: "19px",
  suggestionsInsetPhone: "17px",
});

/** The session info page's bar (phone). */
export const infoBar = stylex.defineConsts({
  /** The title's line box: the 52px bar under the status bar. */
  titleLine: "52px",
  /** Its frosted fill once the page scrolls. */
  frost: "blur(18px) saturate(1.35)",
  /** The title rises into place as the page scrolls. */
  titleRise: "translateY(5px)",
  titleRest: "translateY(0)",
});

/** Menus and popups the viewer opens. */
export const viewerPopup = stylex.defineConsts({
  /** A menu whose rows carry a second line or a submenu (the session ⋯
   *  menu, archived sessions): wider than a plain menu's 220px floor. */
  menuWide: "240px",
  /** The message rail's preview card. */
  railCard: "320px",
  /** Next unread: the desktop pill's cap, and the chooser it opens. */
  nextPillMax: "min(20rem, 100%)",
  unreadMenu: "320px",
  unreadMenuMax: "calc(100vw - 24px)",
  unreadListMax: "288px",
});

/** Media conditions only the viewer combines. */
export const viewerMedia = stylex.defineConsts({
  /** Where the message rail can be used, and so where the transcript, the
   *  composer and the action band keep its gutter: a desktop width with a
   *  pointer that hovers (lib/message-rail.ts). One query, so neither half
   *  can out-order the other. */
  railGutter: "@media (min-width: 721px) and (hover: hover)",
});

/**
 * Eased page-colour fades (styles/scrim.css's `scrim-to-b`): almost nothing
 * across the outer half, then a steep rise into solid page colour at the
 * chrome's edge, so the start of the fade never reads as an edge of its own.
 */
export const viewerScrim = stylex.defineConsts({
  /** Solid at the top: the soft edge under the session bar. */
  toTop:
    "linear-gradient(to top, transparent 0%, color-mix(in srgb, var(--bg) 0.2%, transparent) 1.8%, color-mix(in srgb, var(--bg) 0.8%, transparent) 4.8%, color-mix(in srgb, var(--bg) 2.1%, transparent) 9%, color-mix(in srgb, var(--bg) 4.2%, transparent) 13.9%, color-mix(in srgb, var(--bg) 7.5%, transparent) 19.8%, color-mix(in srgb, var(--bg) 12.6%, transparent) 27%, color-mix(in srgb, var(--bg) 19.4%, transparent) 35%, color-mix(in srgb, var(--bg) 27.8%, transparent) 43.5%, color-mix(in srgb, var(--bg) 38.2%, transparent) 53%, color-mix(in srgb, var(--bg) 54.1%, transparent) 66%, color-mix(in srgb, var(--bg) 73.8%, transparent) 81%, var(--bg) 100%)",
  /** Solid at the bottom: the fade above the composer. */
  toBottom:
    "linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--bg) 0.2%, transparent) 1.8%, color-mix(in srgb, var(--bg) 0.8%, transparent) 4.8%, color-mix(in srgb, var(--bg) 2.1%, transparent) 9%, color-mix(in srgb, var(--bg) 4.2%, transparent) 13.9%, color-mix(in srgb, var(--bg) 7.5%, transparent) 19.8%, color-mix(in srgb, var(--bg) 12.6%, transparent) 27%, color-mix(in srgb, var(--bg) 19.4%, transparent) 35%, color-mix(in srgb, var(--bg) 27.8%, transparent) 43.5%, color-mix(in srgb, var(--bg) 38.2%, transparent) 53%, color-mix(in srgb, var(--bg) 54.1%, transparent) 66%, color-mix(in srgb, var(--bg) 73.8%, transparent) 81%, var(--bg) 100%)",
});

/** A floating pill ("Load all", the scroll arrow): its glyph nudges toward
 *  where the pill takes you while the pill is hovered. */
export const floatingPillMarker = stylex.defineMarker();

/** Threads: the cards a turn's delegated work shows as, and the panel. */
export const threadMark = stylex.defineConsts({
  /** The round tile an agent's robot sits on. */
  tile: "28px",
  /** A card row's text column: its 12px inset, the tile, and the 12px gap,
   *  where reactions and comments under the row line up. */
  textInset: "52px",
  /** The state dot on the tile's corner, cut out of the card's fill. */
  dotCutout: "0 0 0 2px var(--viz-card-fill, var(--bg-raised))",
  /** The transcript's sans, for a card set inside a turn styled otherwise. */
  sans: "var(--sans)",
});

/** A thread card's row under a turn: its reaction and comment buttons show
 *  with the row's hover. */
export const threadCardMarker = stylex.defineMarker();

/** A link row in the threads panel (a PR): its outbound arrow shows with the
 *  row's hover or keyboard focus. */
export const threadLinkMarker = stylex.defineMarker();

/** Screen-level notices (lib/notification-classes.ts). */
export const notice = stylex.defineConsts({
  /** Live status, 8px under the desktop session header. */
  belowDesktopHeader: "calc(var(--desktop-header-h) + 8px)",
  /** Live status, 8px under the phone app header. */
  belowHeader: "calc(var(--header-h) + 8px)",
  /** Phone: clear the fixed header and a docked tab strip, plus 8px. */
  belowPaneChrome:
    "calc(var(--pane-header-h) + var(--strip-clearance, 0px) + 8px)",
  /** Toast receipts rise this far, clear of a session's composer. */
  composerClearance: "124px",
  /** The persistent shelf keeps 8px from each screen edge. */
  shelfMaxWidth: "calc(100vw - 16px)",
  /** A persistent card wears the composer's material. */
  cardFill: "var(--composer-surface)",
  cardEdge: "var(--composer-border)",
  cardShadowPhone: "var(--composer-shadow)",
});

/** A session voice call: its orb, and the floating dock that carries it
 *  away from the session. */
export const voice = stylex.defineConsts({
  orb: "48px",
  orbLarge: "64px",
  dockWidth: "384px",
  /** The dock floats this far up, clear of the composer. */
  dockClearance: "96px",
  dockClearancePhone: "calc(env(safe-area-inset-bottom) + 96px)",
});

/** Find in session: the bar over the transcript's top right corner. */
export const findBar = stylex.defineConsts({
  width: "min(380px, calc(100% - 24px))",
  /** Beside a standing summary card: its 12px edge, 300px card and 12px
   *  gap (`--spacing-summary-clear`). */
  besideSummary: "324px",
});
