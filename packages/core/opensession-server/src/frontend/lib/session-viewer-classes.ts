/**
 * The session viewer's own chrome, as StyleX class strings: what used to be
 * the `viewer-*` family in the old global stylesheet, plus the banner row and the
 * delete-in-flight label that sit with it.
 *
 * They stay strings because several surfaces outside this file compose them
 * (SessionHeader, WorkspacePane, SessionPreviewSurface), and those still pass
 * `className`. Every style one element wears is one `classString` call, so two
 * values for one property are settled by argument order, not by the sheet.
 *
 * Ancestor state that is not this area's own markup (the phone app header the
 * row is portaled into, the tab strip leading the window row, the keyboard
 * class on `<body>`) is a condition on the element itself,
 * `":is(<ancestor> *)"`: the element matches while it sits inside that
 * ancestor. The app body's own state (`data-new-layout`,
 * `data-sidebar-collapsed`) reads through `appBodyMarker`.
 *
 * Three class names stay on the markup as bare hooks with no styling of their
 * own, because things outside this family name them:
 *
 *   · `viewer-header` — a name for the row. Dragging the window by the row
 *     comes from `wco-chrome` beside it, the one name every top-of-pane row
 *     wears; the row's controls take their size from SessionHeader's
 *     ui/control-scale scope;
 *   · `viewer-header-actions` — lib/pr-tone-classes.ts spaces the PR chip off
 *     the row with `:is(.viewer-header-actions *)`;
 *   · `viewer-messages` — base-global.css sizes its rows, and MarkdownBody,
 *     VirtualTranscriptList and CodeHighlight all find their scroll container
 *     with `closest(".viewer-messages")`.
 *
 * `viewer-input` joins it for base-global.css's summary step over the
 * composer band's children.
 */

import * as stylex from "@stylexjs/stylex";
import { cn } from "../ui/cn";
import { appBodyMarker } from "../ui/markers.stylex";
import { classString } from "../ui/sx";
import {
  color,
  geometry,
  layer,
  media,
  space,
  text,
  tint,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import {
  clearance,
  infoBar,
  transcript,
  viewerHeader,
  viewerMedia,
  viewerScrim,
} from "./viewer.stylex";
import { platform } from "./shell.stylex";

/* ── Ancestor conditions ────────────────────────────────────────────────── */

/** The new layout's tab strip leads the window row this element sits in. */
const BESIDE_TABS = ":is([data-pane-top-row-tabs] ~ * *)";
/** The collapsed desktop sidebar, when no tab strip leads the row. */
const COLLAPSED_ALONE =
  ":is([data-sidebar-collapsed] *):not([data-pane-top-row-tabs] ~ * *)";
/** Portaled into the phone app header's actions (lib/app-header-classes). */
const IN_APP_HEADER = ":is(.app-header-actions *)";
/** The phone keyboard is up (hooks/useAppDocumentInteractions). */
const KB_OPEN = ":is(body.kb-open *)";
/** The media viewer keeps the composer above its scrim. */
const LIGHTBOX_COMPOSER = ":is(html[data-lightbox-composer] *)";

/** Inside a button: copy there stays unselectable chrome. */
const IN_BUTTON = ':is(button *, [role="button"] *)';

const styles = stylex.create({
  /* ── Top bar ──────────────────────────────────────────────────────────── */

  /**
   * Fixed height so the bar lines up with the sidebar's brand row instead of
   * growing with its tallest button, including when a tab strip follows. The
   * session body's colour rather than the lifted topbar tint keeps the whole
   * top region reading as one surface, and the PR strip sharing the row takes
   * the same one.
   *
   * Nothing divides the bar from the content. The two share one fill, so the
   * transcript simply runs up under the row as it scrolls instead of meeting
   * a line. The tab strip, when it follows the bar, still carries its own
   * baseline rule: that line is what the active tab's underline rests on.
   *
   * Beside the tab strip the bar holds only its trailing controls, and the
   * collapsed-sidebar inset belongs to the strip, which leads the row. With the
   * desktop sidebar collapsed and no strip, the floating re-open + nav cluster
   * overlays the pane's left edge, so the row's text starts past it.
   *
   * On phones the bar is a set of floating pills inside the app header, not a
   * row of its own.
   */
  header: {
    display: "flex",
    height: {
      default: geometry.desktopHeaderHeight,
      [media.phone]: {
        default: geometry.desktopHeaderHeight,
        [IN_APP_HEADER]: "auto",
      },
    },
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: {
      default: space.s12,
      [media.phone]: { default: space.s12, [IN_APP_HEADER]: space.s6 },
    },
    backgroundColor: {
      default: color.page,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.transparent,
      [media.phone]: {
        default: color.page,
        [IN_APP_HEADER]: color.transparent,
      },
    },
    paddingRight: {
      default: space.s16,
      [media.phone]: { default: space.s16, [IN_APP_HEADER]: 0 },
    },
    paddingLeft: {
      default: space.s16,
      [BESIDE_TABS]: space.s8,
      [media.desktop]: {
        default: space.s16,
        [BESIDE_TABS]: space.s8,
        [COLLAPSED_ALONE]: viewerHeader.collapsedNav,
      },
      [media.phone]: { default: space.s16, [IN_APP_HEADER]: 0 },
      // In the desktop shell the pane starts under the traffic lights, so a
      // collapsed sidebar's header clears them too (what the minibar leaves
      // of them); beside a tab strip the strip has already cleared them.
      ":is(html.wco .app-body.sidebar-collapsed *):not(:is([data-minibar] ~ * *)):not(:is([data-pane-top-row-tabs] ~ * *))":
        platform.collapsedInset,
      ":is(html.wco .app-body.sidebar-collapsed [data-minibar] ~ * *):not(:is([data-pane-top-row-tabs] ~ * *))":
        platform.collapsedInsetMinibar,
      ":is(html.wco .app-body.sidebar-collapsed [data-pane-top-row-tabs] ~ * *)":
        space.s8,
    },
    paddingBlock: {
      default: null,
      [media.phone]: { default: null, [IN_APP_HEADER]: 0 },
    },
    // In the window row its controls keep to the traffic lights' line,
    // `--row-drop` below the row's middle in the desktop shell.
    paddingTop: {
      default: null,
      ":is([data-pane-top-row] *)": platform.rowDrop,
    },
  },

  /**
   * Hidden while the new layout's tab strip leads the window row. The tabs
   * name the sessions there, so the header drops the name it would say again
   * and keeps the marks and controls around it.
   */
  hiddenBesideTabs: {
    display: { default: null, [BESIDE_TABS]: "none" },
  },

  /** Workspace name + origin chip + status. Hidden on phones, where the ⋯
   *  menu carries what it holds. Longhand gaps, so they settle over
   *  TopBarLeading's own `gap`. */
  title: {
    display: { default: "flex", [media.phone]: "none" },
    minWidth: 0,
    alignItems: "center",
    columnGap: space.s10,
    rowGap: space.s10,
    fontWeight: weight.medium,
  },

  /**
   * The trailing controls. Icon buttons sit in a tight cluster so they read
   * as one group; the labelled items in the row (the Linear/Plain links, the
   * presence facepile, the PR chip) space themselves.
   *
   * The tab strip overlaps the header's lower edge to tighten the two rows.
   * Keep every header action above that overlap so its bottom edge and hit
   * area remain intact, and above the chat's sticky prompt pill (`layer.float`,
   * StickyActivePrompt.tsx): the workspace summary card is portaled into this
   * row and hangs over the top of the chat, so this row's step is the card's.
   */
  headerActions: {
    position: "relative",
    zIndex: layer.headerActions,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    justifyContent: { default: null, [media.phone]: "flex-end" },
  },

  /* ── Panes ────────────────────────────────────────────────────────────── */

  /**
   * Full-width review host: a flex child of the session column that
   * stretches, so the PrPanel (whose split is `height: 100%`) fills the whole
   * area. Unlike the transcript it doesn't self-pad for the phone's fixed
   * header and docked tab bar, so it is pushed below them instead.
   */
  reviewMain: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    paddingTop: { default: null, [media.phone]: geometry.belowPaneHeader },
  },
  relative: { position: "relative" },
  /** Review with no tab strip on a phone clears only the status bar. */
  reviewMainSafeTop: {
    paddingTop: { default: null, [media.phone]: geometry.headerSafeTop },
  },

  /* ── Transcript ───────────────────────────────────────────────────────── */

  /**
   * The scroll container.
   *
   * Never a sideways-pannable session: anything internally wide (code,
   * tables) scrolls inside its own pane. A flex column rather than block
   * flow, because WebKit paints cross-block selection as full-width bands
   * across a block container; it skips flex containers, so selection hugs the
   * text. That is also why the children need an explicit width
   * (base-global.css): auto side margins centre them, and in a flex container
   * auto cross-axis margins disable `align-items: stretch`.
   *
   * Bottom padding pays for the composer's overlap plus the 32px fade above
   * it (`input`), so the last row rests clear of the fade.
   * `--suggestions-under` is the third term, and it is 0 almost always: the
   * quick-reply row floats on these last rows instead of taking flow height.
   *
   * A focused phone composer is fixed and no longer reserves flow height,
   * while the transcript's layout viewport still extends behind the keyboard,
   * so the padding then clears both measured obstructions.
   *
   * Where the platform draws a scrollbar that takes space, the same gutter is
   * reserved on the left so the reading column stays centred under the
   * composer. Wider side padding where the message rail lives, so its ticks
   * have a gutter of their own (lib/message-rail.ts).
   *
   * 12px of clear space under the bar at rest on desktop; on a phone, clear
   * the floating pills (and the docked tab bar on a multi-session
   * workspace), then scroll under them.
   *
   * No mask-image on the scroll container. The header's own wash is what
   * dissolves the transcript as it scrolls under the pills. A mask on the
   * scroller used to sharpen that fade, and on iOS Safari it left a hard-edged,
   * full-width band of the viewport unpainted after scrolling into history
   * while a session streamed.
   */
  messages: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    overflowX: "hidden",
    overflowY: "auto",
    overscrollBehavior: "contain",
    // Keep the reader's place when content loads or expands above them.
    overflowAnchor: "auto",
    scrollbarGutter: "stable both-edges",
    paddingInline: {
      default: space.s20,
      [viewerMedia.railGutter]: transcript.railGutter,
      [media.phone]: space.s12,
    },
    paddingTop: {
      default: 0,
      [media.desktop]: space.s12,
      [media.phone]: transcript.belowChrome,
    },
    paddingBottom: {
      default: transcript.messagesPadBottom,
      [media.phone]: {
        default: transcript.messagesPadBottom,
        [KB_OPEN]: transcript.messagesPadBottomKeyboard,
      },
    },
  },

  /**
   * The composer floats up over the transcript so the session scrolls UNDER
   * it, in normal flow: a negative top margin only shifts it visually, which
   * keeps the iOS keyboard handling untouched. Its top padding is smaller
   * than that margin, so the last row tucks slightly under it.
   *
   * An eased page-colour fade (`::before`) rises 32px above the box and
   * reaches solid at the composer's edge. Below that edge the box itself is
   * solid page colour, painted short of an overlay scrollbar's gutter (the
   * fade is a later sibling of the native scroller, so painting it edge to
   * edge would fade the scrollbar too). The fade sits at `z-index: -1` inside
   * the box's own stacking context: behind the composer and the floating
   * action band, over the transcript.
   *
   * Phone: clear the home indicator rather than jamming the composer against
   * the very bottom edge. Keyboard up: pin the input to Safari's fixed
   * viewport instead of relying on its focus pan. Fixed bottom already follows
   * the visible keyboard edge on iOS Safari, so `--kb-inset` is not added
   * again.
   *
   * An open media viewer keeps the input (Composer's root, with its queue
   * flaps) above its scrim: dropping this box's stacking context lets that one
   * child out (base-global.css lifts it); the fade and the floating actions
   * stay under the blur.
   */
  input: {
    position: {
      default: "relative",
      [media.phone]: { default: "relative", [KB_OPEN]: "fixed" },
    },
    insetInline: {
      default: null,
      [media.phone]: { default: null, [KB_OPEN]: 0 },
    },
    bottom: {
      default: null,
      [media.phone]: { default: null, [KB_OPEN]: 0 },
    },
    zIndex: { default: 1, [LIGHTBOX_COMPOSER]: "auto" },
    marginTop: transcript.inputOverlap,
    flexShrink: 0,
    paddingInline: {
      default: space.s20,
      [viewerMedia.railGutter]: transcript.railGutter,
      [media.phone]: space.s12,
    },
    paddingTop: space.s4,
    paddingBottom: {
      default: space.s14,
      [media.phone]: { default: geometry.pagePadBottom, [KB_OPEN]: space.s8 },
    },
    backgroundImage: transcript.inputFill,
    backgroundPosition: transcript.inputFillPosition,
    backgroundSize: transcript.inputFillSize,
    backgroundRepeat: "no-repeat",
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      left: 0,
      right: transcript.inputFadeRight,
      top: transcript.inputFadeTop,
      zIndex: -1,
      height: transcript.inputFadeHeight,
      backgroundImage: viewerScrim.toBottom,
    },
  },

  /**
   * The session's floating actions on the composer's own width. Desktop keeps
   * quick replies and Next on one row. Phone stacks quick replies above a
   * centred Next pill with the scroll arrow in a lane beside it, as the native
   * app does.
   *
   * The band already repeats the input's side padding, so `--session-col` +
   * 40px here is the composer's own box. Desktop keeps the input's 20px right
   * inset.
   */
  actionRow: {
    display: "flex",
    width: "100%",
    maxWidth: geometry.sessionColumnPadded,
    alignItems: "center",
    justifyContent: "flex-end",
    flexDirection: { default: null, [media.phone]: "column" },
    gap: { default: space.s12, [media.phone]: space.s8 },
    paddingRight: { default: space.s20, [media.phone]: 0 },
  },
  /** Keep the reading action centred between replies and Next when all three
   *  share the desktop row. Equal side tracks let either side yield and
   *  scroll without moving the middle control off the conversation's centre
   *  line. */
  actionRowWithScroll: {
    display: { default: "flex", [media.desktop]: "grid" },
    gridTemplateColumns: {
      default: null,
      [media.desktop]: transcript.actionRowColumns,
    },
  },

  /** The reading action is 32px against the chips' 28px, and it only appears
   *  once you scroll away from the end. Taking the difference back in margin
   *  keeps the row at the chips' height, so they stay put as it comes and
   *  goes. The 2px it overhangs at each end stays inside the scroll action's
   *  clearance. */
  besideReplies: { marginBlock: `calc(-1 * ${space.s2})` },

  /**
   * The band the session's own offers hang in: the quick-reply chips and the
   * Next action (`actionRow`).
   *
   * `bottom: 100%` lifts it off the top of the input box, so the band lies on
   * the transcript's last rows and costs the input no height. The transcript
   * pays for what it covers in bottom padding instead (`--suggestions-under`).
   *
   * It stands off the composer by 10px: 6px of its own plus the input's 4px
   * of top padding, close enough to belong to the message you are being
   * invited to write, far enough that the pills' cast shadow does not land on
   * the composer's top edge.
   *
   * It repeats the input's own side padding rather than insetting by the 20px
   * that padding reads as, because the rail gutter widens it on a pointer.
   * Nothing here may take a click but the pills: the rest of the band is
   * transcript you should still be able to select.
   */
  suggestions: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: "100%",
    display: "flex",
    justifyContent: "center",
    paddingInline: {
      default: space.s20,
      [viewerMedia.railGutter]: transcript.railGutter,
      [media.phone]: space.s12,
    },
    paddingBottom: space.s6,
  },

  /**
   * The chips themselves, filling the action row beside Next.
   *
   * The 4px of padding, and the negative margins that pay it back, are for
   * the pills' cast shadow: the row scrolls sideways, and a scroll container
   * clips. The left side carries that allowance plus an indent, so the first
   * pill starts on the composer's own content rail (15px in, 13px on a
   * phone). ReplySuggestions.test.tsx holds the two together.
   */
  suggestionsRow: {
    minWidth: 0,
    flex: 1,
    marginBlock: `calc(-1 * ${space.s4})`,
    marginLeft: `calc(-1 * ${space.s4})`,
    paddingBlock: space.s4,
    paddingRight: space.s4,
    paddingLeft: {
      default: viewerHeader.suggestionsInset,
      [media.phone]: viewerHeader.suggestionsInsetPhone,
    },
  },

  /* `--suggestions-under`: the room the transcript keeps clear while the
   * action band is up, set on the session column and 0 the rest of the time.
   * The band floats ON the last rows of the transcript, so without this the
   * answer's own last line ends underneath it. */

  /** One reply pill tall (28px) plus the band's standoff. */
  suggestionsClearance: {
    "--suggestions-under": {
      default: clearance.replies,
      [media.phone]: clearance.repliesPhone,
    },
  },
  /** A 32px reading action or Next pill plus the band's standoff. */
  scrollActionClearance: { "--suggestions-under": clearance.scrollAction },
  /** Next shares the band and gives it its height: a 40px button, or the
   *  phone Next pill. The phone row hides while the keyboard is open, so its
   *  clearance retires too. */
  actionClearance: {
    "--suggestions-under": {
      default: clearance.next,
      [media.phone]: {
        default: clearance.nextPhone,
        [KB_OPEN]: clearance.none,
      },
    },
  },
  /** Phone stacks quick replies above the Next pill. With the keyboard up,
   *  only the 28px reply row and its standoff remain. */
  actionWithRepliesClearance: {
    "--suggestions-under": {
      default: clearance.next,
      [media.phone]: {
        default: clearance.nextWithRepliesPhone,
        [KB_OPEN]: clearance.repliesPhone,
      },
    },
  },

  /* ── Floating transcript pills ──────────────────────────────────────────
   *
   * The pills themselves ("Load all", "Scroll to the bottom", the support
   * rail, the pinned prompt) are ui/floating-pill.ts. What stays here is
   * where they float.
   */

  /**
   * Centring for a pill that floats over the transcript, on the reading
   * column rather than the pane: while the workspace summary card is up, the
   * transcript and the composer step aside by `--ws-summary-step`, and these
   * pills are siblings of the scroller. The variable is only ever set while
   * the card is up, which never happens on a phone.
   */
  pillCentred: { translate: `${transcript.pillCentred} 0` },

  /**
   * Where the top pill ("Load all", and the loading state it swaps to)
   * floats. A sibling of the scroll area, so on a phone it clears the same
   * fixed chrome the transcript clears.
   */
  pillTop: {
    pointerEvents: "none",
    position: "absolute",
    top: { default: space.s12, [media.phone]: transcript.belowChrome },
    left: "50%",
    zIndex: 5,
  },

  /**
   * Where the catch-up dot floats while held entries wait for the watch
   * handshake. A sibling of the scroll area like the top pill, so it never
   * moves a row. It spans the pane with the scroller's own side padding, and
   * sits in the clear resting space above the composer and any action band.
   */
  syncSpot: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    zIndex: 5,
    paddingInline: {
      default: space.s20,
      [viewerMedia.railGutter]: transcript.railGutter,
      [media.phone]: space.s12,
    },
    bottom: transcript.syncSpotBottom,
  },

  /* ── Session info page (phone) ──────────────────────────────────────────
   *
   * Tapping the top-bar title opens this as a deeper page: a full-screen sheet
   * with the session identity up top and every action below. The page renders
   * only when `useIsPhone()` is true, so none of it is a phone override.
   * `session-info-topbar` stays on the markup as a bare hook: the scroll
   * handler finds the bar with `querySelector`.
   */
  infoTopbar: {
    position: "sticky",
    top: 0,
    zIndex: 4,
    display: "flex",
    alignItems: "center",
    minHeight: geometry.infoBarClearance,
    paddingTop: geometry.headerSafeTop,
    paddingInline: space.s8,
    paddingBottom: 0,
    transitionProperty: "background-color",
    transitionDuration: "var(--dur)",
    transitionTimingFunction: "var(--ease)",
    backgroundColor: color.transparent,
  },
  /** Scrolled: a frosted surface. The fill and blur separate the fixed chrome
   *  without drawing a grey rule across it. */
  infoTopbarScrolled: {
    backgroundColor: tint.page92,
    WebkitBackdropFilter: infoBar.frost,
    backdropFilter: infoBar.frost,
  },
  infoTopbarTitle: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: space.s48,
    bottom: 0,
    display: "block",
    height: infoBar.titleLine,
    paddingInline: space.s8,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "center",
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    lineHeight: infoBar.titleLine,
    letterSpacing: tracking.tight,
    color: color.fg,
    transitionProperty: "opacity, transform",
    transitionDuration: "var(--dur)",
    transitionTimingFunction: "var(--ease)",
    opacity: 0,
    transform: infoBar.titleRise,
  },
  infoTopbarTitleShown: { opacity: 1, transform: infoBar.titleRest },
});

/* ── Exports ────────────────────────────────────────────────────────────── */

export const VIEWER_HEADER = cn(
  "viewer-header wco-chrome",
  classString(styles.header),
);

export const HIDDEN_BESIDE_TABS = classString(styles.hiddenBesideTabs);

export const VIEWER_TITLE = classString(styles.title);

/** The header's actions. Their sizes come from the strip around them
 *  (SessionHeader's ui/control-scale scope). */
export const VIEWER_HEADER_ACTIONS = cn(
  "viewer-header-actions",
  classString(styles.headerActions),
);

export const VIEWER_REVIEW_MAIN = classString(styles.reviewMain);
/** The review host when something inside it positions against it. */
export const VIEWER_REVIEW_MAIN_RELATIVE = classString(
  styles.reviewMain,
  styles.relative,
);
/** Review on a phone with no docked tab strip: only the status bar to clear. */
export const VIEWER_REVIEW_MAIN_SAFE_TOP = classString(
  styles.reviewMain,
  styles.reviewMainSafeTop,
);

export const VIEWER_MESSAGES = cn(
  "viewer-messages",
  classString(styles.messages),
);

export const VIEWER_INPUT = cn("viewer-input", classString(styles.input));

/**
 * The step the transcript and the composer take while the workspace summary
 * card is up: a data attribute their children read (base-global.css), since
 * the step moves the children, not the scroller, so the scroll container
 * keeps its own box, padding and overflow exactly where they were.
 */
export const SUMMARY_STEP_ATTR = "data-summary-step";

export const VIEWER_ACTION_ROW = classString(styles.actionRow);
export const VIEWER_ACTION_ROW_WITH_SCROLL = classString(
  styles.actionRow,
  styles.actionRowWithScroll,
);
export const VIEWER_SUGGESTIONS = classString(styles.suggestions);

export const SUGGESTIONS_CLEARANCE = classString(styles.suggestionsClearance);
export const SCROLL_ACTION_CLEARANCE = classString(
  styles.scrollActionClearance,
);
export const ACTION_CLEARANCE = classString(styles.actionClearance);
export const ACTION_WITH_REPLIES_CLEARANCE = classString(
  styles.actionWithRepliesClearance,
);

export const TRANSCRIPT_PILL_TOP = classString(
  styles.pillTop,
  styles.pillCentred,
);
export const TRANSCRIPT_SYNC_SPOT = classString(styles.syncSpot);

/** Styles the viewer's own components compose with their own, in one
 *  `stylex.props` call. */
export const viewerStyles = {
  suggestionsRow: styles.suggestionsRow,
  besideReplies: styles.besideReplies,
  pillCentred: styles.pillCentred,
};

/** Transparent until the page scrolls, then a frosted surface. */
export const infoTopbarClass = (scrolled: boolean) =>
  cn(
    "session-info-topbar",
    classString(styles.infoTopbar, scrolled && styles.infoTopbarScrolled),
  );

/** The bar's own title can fade with a page hero or stay visible when the
 * compact summary starts immediately below it. */
export const infoTopbarTitleClass = (scrolled: boolean) =>
  classString(styles.infoTopbarTitle, scrolled && styles.infoTopbarTitleShown);
