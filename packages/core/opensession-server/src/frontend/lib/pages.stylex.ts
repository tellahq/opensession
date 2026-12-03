import * as stylex from "@stylexjs/stylex";

/**
 * Lengths and markers only the tool pages measure (analytics, automations,
 * goals, databases, feed, issues, reports, the swipe decks). Shared steps
 * live in ui/tokens.stylex.ts; these are one page's own geometry.
 */

/** The width breakpoints the dashboards reflow at, beyond phone/desktop:
 *  Tailwind's `sm`, `md` and `lg` (40, 48 and 64rem). */
export const pageMedia = stylex.defineConsts({
  sm: "@media (width >= 40rem)",
  md: "@media (width >= 48rem)",
  lg: "@media (width >= 64rem)",
  /** Where a list beside its open item gives the item the whole pane. */
  paneNarrow: "@media (width < 900px)",
});

/** Analytics: the dashboard column, and the caps on its table columns. */
export const analyticsScale = stylex.defineConsts({
  /** Wider than a reading page, so four stat cards sit on one row and
   *  two charts side by side keep room to read. Analytics, ChartMogul and
   *  PostHog share it. */
  column: "1320px",
  /** A person's name beside their bar, never narrower than this. */
  personMin: "112px",
  repoCellMax: "128px",
  personCellMax: "160px",
  automationCellMax: "176px",
  /** A row of the bar readout's table. */
  tipLine: "18px",
  /** The total beside a person's bar. */
  valueColumn: "56px",
});

/** Automations: the list and form's own widths. */
export const automationsScale = stylex.defineConsts({
  /** The data flow editor's source picker, and an output's kind label. */
  flowSourceMax: "152px",
  flowKindWidth: "112px",
  /** The list's rail beside an open automation. */
  railFlex: "0 0 340px",
  /** A row's next-run column, and its Running pill on a narrow window. */
  nextRunWidth: "84px",
  pillNarrowMax: "92px",
  /** The 16px status glyph drawn at 14 in a row's 20px slot. */
  statusGlyphScale: "0.875",
  /** A turned-off automation's name and glyph. */
  offOpacity: "0.55",
  /** The create dialog's template gallery, and the connector picker. */
  templatesMax: "32dvh",
  mcpListMax: "180px",
});

/** The sidebar's server health monitor: its container, and the widths it
 *  drops its labels and graphs at. */
export const healthMedia = stylex.defineConsts({
  compact: "@container server-health (width < 160px)",
  roomy: "@container server-health (width >= 64px)",
});

export const healthScale = stylex.defineConsts({
  /** The readout popover: 340px, never past the window's 8px margins. */
  popupWidth: "340px",
  popupMaxWidth: "calc(100vw - 16px)",
  /** A metric's graph in the readout. */
  graphHeight: "56px",
});

/** Reports and Databases: the index column down the left. */
export const listScale = stylex.defineConsts({
  column: "300px",
});

/** A Reports or Databases row, whose name and headline step up under the
 *  pointer and on the open row. */
export const reportsRowMarker = stylex.defineMarker();

/** Reports: the detail bar's history picker, and the empty page's alert. */
export const reportsScale = stylex.defineConsts({
  historyMax: "192px",
  alertMax: "420px",
  /** The fix-each dialog's task list, which scrolls inside the dialog. */
  tasksMax: "46dvh",
});

/** Databases: the query editor's resting height, and the table picker. */
export const databasesScale = stylex.defineConsts({
  queryMin: "88px",
  tableMax: "260px",
});

/** Feed: the phone page's top, under the floating header, and the repo
 *  picker's label. */
export const feedScale = stylex.defineConsts({
  phoneTop: "calc(var(--header-h) + 18px)",
  repoMax: "160px",
});

/** Issues: the repo picker's label, and the preview dialog on a desktop. */
export const issuesScale = stylex.defineConsts({
  repoMax: "152px",
  previewHeight: "min(760px, 85vh)",
  previewWidth: "min(880px, 92vw)",
});

/** The swipe decks (catch-up, Support Tinder): the header's top under the
 *  notch, and the deck's column. */
export const catchUpScale = stylex.defineConsts({
  barTop: "max(12px, env(safe-area-inset-top))",
  deckColumn: "640px",
});

/** Needs you: how much of a message a thread shows before "Show more".
 *  The ask that started a session is context, so it gets less room than
 *  the latest answer, which is what you came to read. */
export const needsYouScale = stylex.defineConsts({
  askMax: "8lh",
  answerMax: "18lh",
  /** A face in a thread, and the session's tile beside its title. */
  face: "32px",
  /** The faces' left edge in the card: the card's 4px padding and the
   *  row's 20px inset. The heading's tile stands on the same edge. */
  faceEdge: "24px",
  /** Where a message's text starts in its row: the row's 20px inset, the
   *  32px face and the 8px gap after it. */
  messageText: "60px",
  /** The card's corner: the open reply box's corner plus the 8px around it,
   *  so the two stay concentric. Scaled by --rf like every corner, since a
   *  squircle reads about 1/rf as round as its radius. */
  cardRadius: "calc(var(--composer-radius) + 8px * var(--rf))",
});

/** Board: the tile columns' cap, and a single picture's frame in a tile. */
export const boardScale = stylex.defineConsts({
  /** Three 360px tiles and their gaps, centred on a wide window. */
  column: "1160px",
  /** The width a tile column is dealt at (lib/agent-tiles columnCount). */
  tileMin: "320px",
  /** A lone picture or video: wide, not the full square a strip cell is. */
  heroAspect: "16 / 10",
  cellAspect: "4 / 3",
});
