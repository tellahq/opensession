/**
 * The Settings shell — what used to be the `settings-page` / `settings-back` /
 * `settings-content` / `settings-panel-frame` rules in the old global stylesheet.
 *
 * Settings renders twice from one component file: a full-window page with a
 * side nav (desktop) and a bottom sheet with an iOS-style paged header
 * (phones, `MobileSettings`). The old sheet expressed the second as three
 * descendant overrides under `.settings-sheet`; here each surface names its
 * own finished string, because a descendant override is exactly the shape
 * that breaks when half a subtree migrates.
 *
 * `.settings-sheet` itself is NOT migrated and stays on the BottomSheet: it is
 * a hook, not styling — ui/settings.tsx reads it as `[.settings-sheet_&]:hidden`
 * to drop the page heading the sheet's own header already carries.
 *
 * One inherited quirk is preserved deliberately. A tool section (Automations,
 * Goals, Actions, Security) goes edge-to-edge on desktop, because those panels
 * bring their own padding and scrolling. Inside the sheet it does NOT: the old
 * `.settings-sheet .settings-content` was two class selectors and outranked
 * the single `.settings-content-tool`, so a tool section kept the sheet's 8px
 * gutter. That is almost certainly not what the override intended, but it is
 * what phones have been rendering, so SETTINGS_CONTENT_SHEET is the same
 * string either way rather than quietly re-cutting a layout this change is not
 * about.
 *
 * The desktop nav is not a cousin of the app's sidebar, it is the same design:
 * it takes that rail's surface, vertical scale, 22px glyph rail, hover layer
 * and selected wash from lib/sidebar-classes rather than re-deriving them
 * here. Anything below that reads as a settings-only number is a number the
 * two navs genuinely differ on, and says why.
 */

import * as stylex from "@stylexjs/stylex";
import { cn } from "../ui/cn";
import { SELECTABLE } from "../ui/dialog-styles";
import { classString as sx } from "../ui/sx";
import {
  blur,
  color,
  geometry,
  layer,
  media,
  motion,
  radius,
  corner,
  focus,
  leading,
  shadow,
  sidebarScale,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { platform } from "./shell.stylex";
import { appShellStyles } from "./app-shell-classes";
import { settingsColor, settingsSize } from "./settings.stylex";
import { sidebarStyles } from "./sidebar-classes";

// The modal rises into place over a fading scrim, and settles back out the
// same way. Reduced motion keeps the fade and drops the scale.
const fadeIn = stylex.keyframes({ from: { opacity: 0 } });
const fadeOut = stylex.keyframes({ to: { opacity: 0 } });
const panelIn = stylex.keyframes({
  from: { opacity: 0, transform: "scale(0.97)" },
});
const panelOut = stylex.keyframes({
  to: { opacity: 0, transform: "scale(0.98)" },
});

/** The Settings window's glass: a blur wide enough that the page behind it
 *  levels out into one soft tone instead of showing through in patches, and
 *  no saturation lift, so the theme's tint carries the colour. */
const WINDOW_GLASS = "blur(120px) saturate(1.1)";

/** A settings surface tinted toward the theme's accent, as the Glass shell
 *  tints its cards: enough to read as the theme, not as a wash of colour. */
const themed = (surface: string, amount: string) =>
  `color-mix(in oklab, ${surface}, ${color.accent} ${amount})`;

const styles = stylex.create({
  // The desktop modal: a scrim over the page Settings was opened from, and a
  // large panel inset from the window's edges, the way Amp's settings sit.
  modal: {
    position: "fixed",
    inset: space.s0,
    zIndex: layer.sheet,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: { default: space.s16, [media.desktop]: space.s48 },
    paddingBlock: { default: space.s16, [media.desktop]: space.s40 },
    // In the desktop shell it keeps clear of the titlebar row, where the
    // traffic lights and the window's drag region stay usable while it is
    // open.
    paddingTop: {
      default: null,
      ":is(html:is(.wco, .desktop-shell) *)": platform.headerHeight,
    },
  },
  scrim: {
    position: "absolute",
    inset: space.s0,
    // Half the modal tier's dimming: the window over it is glass, and a
    // full scrim left it nothing behind to pick up but grey.
    backgroundColor: `color-mix(in srgb, ${color.scrim} 45%, transparent)`,
    backdropFilter: blur.scrim,
    animationName: fadeIn,
    animationDuration: motion.standard,
    animationTimingFunction: motion.ease,
    animationFillMode: "both",
  },
  closing: { animationName: fadeOut },
  panelClosing: {
    animationName: { default: panelOut, [media.reducedMotion]: fadeOut },
  },
  close: {
    position: "absolute",
    top: space.s16,
    right: space.s16,
    zIndex: layer.float,
  },
  panel: {
    position: "relative",
    display: "flex",
    width: "100%",
    maxWidth: geometry.settingsModalMaxWidth,
    // Sized to what it holds rather than to the window: on a big screen the
    // window stops growing, so the nav and the page stay close together.
    height: "100%",
    maxHeight: geometry.settingsModalMaxHeight,
    minHeight: 0,
    flexDirection: "column",
    overflow: "hidden",
    // A window, not a dialog: rounder than Modal's corner, as macOS draws
    // one.
    borderRadius: radius.window,
    ["cornerShape"]: corner.squircle,
    "--smooth-ring-color": color.dialogRing,
    // Glass: the page shows through only as one even, heavily blurred
    // tone. The canvas carries a little of the theme's accent, evenly, so
    // the window takes the theme without a wash pooling anywhere.
    backgroundColor: `color-mix(in srgb, ${themed(color.settingsCanvas, "9%")} 88%, transparent)`,
    // The window's own tone, for what floats over its page (the back bar in
    // ui/settings), so it matches the glass instead of the plain page.
    "--settings-window-tone": themed(color.settingsCanvas, "9%"),
    backdropFilter: WINDOW_GLASS,
    WebkitBackdropFilter: WINDOW_GLASS,
    boxShadow: shadow.ringLg,
    animationName: { default: panelIn, [media.reducedMotion]: fadeIn },
    animationDuration: motion.standard,
    animationTimingFunction: motion.ease,
    animationFillMode: "both",
  },
  page: {
    position: "relative",
    display: "flex",
    height: "100%",
    minHeight: 0,
    flex: "1 1 0%",
  },
  // The nav sits flush in the window, a shade darker than the page as
  // Granola draws it, with one hairline down its right edge. Its gutter is
  // wider than the app sidebar's so the rows keep clear of the window's
  // round corners.
  nav: {
    position: "relative",
    display: "flex",
    width: geometry.settingsNavWidth,
    flexShrink: 0,
    flexDirection: "column",
    borderRightWidth: geometry.hairline,
    borderRightStyle: "solid",
    borderRightColor: color.divider,
    backgroundColor: `color-mix(in srgb, ${themed(color.settingsNav, "13%")} 70%, transparent)`,
    paddingInline: space.s16,
    paddingBlock: space.s16,
  },
  navList: {
    marginInline: `calc(-1 * ${space.s6})`,
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    overflowX: "hidden",
    overflowY: "auto",
    paddingTop: space.s8,
    paddingBottom: space.s8,
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  navGroup: { display: "flex", flexDirection: "column" },
  navCaption: {
    display: "flex",
    height: sidebarScale.captionVar,
    flexShrink: 0,
    alignItems: "center",
    paddingInline: space.s10,
    fontSize: text.label,
    fontWeight: weight.heading,
    color: color.dim,
  },
  // Back and the section rows: one box, so the chevron and the section
  // glyphs share a centre line.
  navRow: {
    outline: { default: null, ":focus-visible": focus.ring },
    outlineOffset: { default: null, ":focus-visible": focus.insetOffset },
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    // The selected row takes a shade of the accent the window is washed in,
    // not a grey plate laid on top of it.
    backgroundColor: {
      default: color.transparent,
      ":is([data-active])": `color-mix(in oklab, ${color.accent} 15%, transparent)`,
    },
    paddingBlock: sidebarScale.rowPadVar,
    paddingRight: space.s8,
    paddingLeft: space.s10,
    textAlign: "left",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    // A title's line, as Sign out's bare label reads; a section's label span
    // sets body leading (Settings.tsx).
    lineHeight: leading.title,
    // Full ink, as a macOS settings list sets its labels: the coloured tile
    // beside each one already carries the row, so a dim label only made the
    // list read greyed out.
    color: color.fg,
  },
  section: { marginTop: space.s2, width: "100%" },
  // Each group a card on the window's sunken page.
  cards: {
    "--settings-plate": settingsColor.cardPlate,
    "--settings-plate-edge": settingsColor.cardEdge,
  },
  // The search field's seam spans the column, past the nav's 16px gutter.
  navSearch: {
    paddingBottom: space.s8,
    "::after": { insetInline: `calc(-1 * ${space.s16})` },
  },
  contentHost: {
    position: "relative",
    display: "flex",
    minWidth: 0,
    minHeight: 0,
    flex: "1 1 0%",
  },
  // Under the close button (layer.float), over the page it floats on.
  backSlot: {
    position: "absolute",
    top: space.s0,
    insetInline: space.s0,
    zIndex: layer.sticky,
    pointerEvents: "none",
  },
  content: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    justifyContent: "center",
    overflowY: "auto",
    // Room for the scrollbar on both sides, so the centered column stays put
    // when moving between a short panel and one that scrolls.
    scrollbarGutter: "stable both-edges",
    paddingInline: space.s32,
    paddingTop: geometry.settingsContentTop,
  },
  contentTool: {
    backgroundColor: color.page,
    minHeight: 0,
    paddingInline: space.s0,
    paddingTop: space.s0,
    paddingBottom: space.s0,
  },
  contentSheet: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: "1 1 0%",
    justifyContent: "center",
    overflowY: "auto",
    paddingInline: space.s8,
    paddingTop: space.s16,
  },
  frame: {
    width: "100%",
    maxWidth: geometry.settingsColumn,
    alignSelf: "flex-start",
    paddingBottom: geometry.settingsPanelBottom,
  },
  frameGallery: { maxWidth: geometry.settingsColumnWide },
  frameSheet: { paddingBottom: space.s48 },
  sheetList: {
    height: "100%",
    overflowY: "auto",
    paddingInline: space.s16,
    paddingBottom: geometry.settingsSheetListBottom,
  },
  // Glass in the phone app header's terms: a layer that blurs what passes
  // behind, tinted with the page colour and masked so the blur ends softly.
  // The layer's `zIndex: -1` needs the bar's own stacking context.
  sheetSearchBar: {
    position: "absolute",
    insetInline: space.s0,
    bottom: space.s0,
    zIndex: layer.overPreview,
    paddingInline: space.s16,
    paddingBottom: space.s10,
    paddingTop: space.s8,
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      insetInline: space.s0,
      bottom: space.s0,
      top: "auto",
      zIndex: -1,
      height: geometry.settingsSheetGlassReach,
      // Translucent all the way down, not opaque at the base: glass that
      // admits nothing is just a panel. It only firms up (88%) at the very
      // bottom edge, where a row would otherwise read THROUGH the field.
      backgroundImage: `linear-gradient(to top, color-mix(in srgb, ${color.page} 88%, transparent) 0%, color-mix(in srgb, ${color.page} 76%, transparent) 55%, color-mix(in srgb, ${color.page} 45%, transparent) 78%, transparent 100%)`,
      backdropFilter: blur.sheetSearch,
      WebkitBackdropFilter: blur.sheetSearch,
      WebkitMaskImage: `linear-gradient(to top, ${color.mask} 0%, ${color.mask} 62%, transparent 100%)`,
      maskImage: `linear-gradient(to top, ${color.mask} 0%, ${color.mask} 62%, transparent 100%)`,
    },
  },
  sheetCaption: {
    marginBottom: space.s8,
    marginTop: space.s20,
    paddingInline: space.s4,
    fontSize: text.label,
    fontWeight: weight.heading,
    color: color.faint,
  },
  sheetRow: {
    outline: { default: null, ":focus-visible": focus.ring },
    outlineOffset: { default: null, ":focus-visible": focus.insetOffset },
    position: "relative",
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: space.s12,
    borderStyle: "none",
    backgroundColor: { default: color.transparent, ":active": color.hover },
    paddingInline: space.s14,
    paddingBlock: space.s12,
    textAlign: "left",
    lineHeight: leading.body,
    // The rule under each row, inset past the glyph, gone on the last.
    "::after": {
      content: "''",
      position: "absolute",
      right: space.s0,
      bottom: space.s0,
      left: settingsSize.sheetRowInset,
      height: geometry.hairline,
      backgroundColor: color.dividerSoft,
    },
    ":last-child::after": { display: "none" },
  },
  sheetGlyph: {
    display: "flex",
    width: geometry.settingsSheetGlyph,
    height: geometry.settingsSheetGlyph,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetLabel: {
    minWidth: 0,
    flex: "1 1 0%",
    fontSize: text.itemTitle,
    lineHeight: leading.title,
    fontWeight: weight.medium,
    color: color.fg,
  },
  sheetHint: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    color: color.faint,
  },
  sheetEmpty: {
    marginTop: space.s24,
    paddingInline: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  accountFooter: {
    position: "sticky",
    bottom: space.s0,
    marginInline: `calc(-1 * ${space.s16})`,
    marginBottom: `calc(-1 * ${space.s16})`,
    marginTop: "auto",
    display: "flex",
    flexDirection: "column",
    borderTopWidth: geometry.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.divider,
    // Clear, like the nav above it: the section list scrolls in its own box,
    // so nothing passes under the footer, and a fill here cut a grey band
    // across the tinted window.
    paddingInline: space.s10,
    paddingBottom: space.s10,
    paddingTop: space.s10,
  },
  accountRow: {
    display: "flex",
    alignItems: "center",
    paddingBlock: sidebarScale.rowPadVar,
    paddingLeft: space.s10,
    paddingRight: space.s8,
  },
  accountSwitch: {
    width: "100%",
    minWidth: 0,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: {
      default: color.transparent,
      ":is([data-popup-open])": `color-mix(in oklab, ${color.accent} 15%, transparent)`,
    },
    textAlign: "left",
  },
  // Hover in the window's accent, a lighter step of the selected row's
  // shade, rather than the sidebar's grey.
  navHover: {
    backgroundImage: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: `linear-gradient(color-mix(in oklab, ${color.accent} 8%, transparent), color-mix(in oklab, ${color.accent} 8%, transparent))`,
      },
    },
  },
});

/**
 * The full-window page: side nav + content, filling the app body.
 *
 * It paints the SIDEBAR's surface rather than the page's, which is what
 * APP_BODY does and the first half of why the two navs read as one design. A
 * nav is a column of chrome; what separates it from the content is the seam
 * and the shadow on the content's left edge (see SETTINGS_CONTENT), so the
 * column itself needs no fill and no border of its own.
 */
export const SETTINGS_PAGE = sx(styles.page);

/** The desktop modal's frame, its scrim, the panel and the tab header.
 *  `settings-modal` is a hook: base-platform.css hands the minibar's drag
 *  region back to the page while it is open. */
export const SETTINGS_MODAL = cn("settings-modal", sx(styles.modal));
export const SETTINGS_SCRIM = sx(styles.scrim);
export const SETTINGS_SCRIM_CLOSING = sx(styles.scrim, styles.closing);
export const SETTINGS_PANEL = sx(styles.panel);
export const SETTINGS_PANEL_CLOSING = sx(styles.panel, styles.panelClosing);
/** Where the close button sits: the panel's top-right corner. */
export const SETTINGS_CLOSE = sx(styles.close);
/** The page column with its back bar: the scroller, and the slot over its
 *  top a sub-page fills (ui/settings SettingsPageBack). */
export const SETTINGS_CONTENT_HOST = sx(styles.contentHost);
export const SETTINGS_BACK_SLOT = sx(styles.backSlot);

/** Each group as a card on the desktop window's sunken page, as Granola does
 *  it. The phone sheet keeps its own plates. */
export const SETTINGS_CARDS = sx(styles.cards);

/**
 * The nav column. No fill, no edge: the page under it is already the sidebar
 * surface, exactly as the app's own sidebar sits on APP_BODY's.
 *
 * It also sets the sidebar's vertical scale, so a settings row, its caption
 * and the app's rows run on one set of numbers instead of two copies that
 * drift. The compact overrides in that string key off a `data-density`
 * attribute this element deliberately does not carry: the preference is named
 * "Compact sidebar" and retunes the rail you work in, not a nav you visit.
 */
export const SETTINGS_NAV = cn(
  "settings-nav",
  sx(styles.nav, sidebarStyles.density),
);

/**
 * The nav's search field, and the seam it grows once the section list travels
 * under it.
 *
 * At rest there is no line: the field and the list sit on one fill, so there is
 * nothing between them to close off. Once the list has scrolled there is a cut
 * edge, a row sliced in half at the top of the scrollport, and this closes it.
 * The app's own chrome rows answer their scroller on the same terms; see
 * SCROLL_EDGE_DIVIDER, and hooks/useScrollEdge.ts for why the state arrives as
 * an attribute rather than a scroll timeline.
 *
 * The line runs to the column's own edges rather than the field's, which is
 * where SettingsAccountFooter puts its top border: a seam across the column is
 * as wide as the column. The 8px under the field is the air that keeps a
 * half-scrolled row off the field's edge, and the list's own `pt-2` matches it
 * at rest, so the line lands centred in the gap it appears in.
 */
export const SETTINGS_NAV_SEARCH = sx(
  appShellStyles.scrollEdge,
  styles.navSearch,
);

/**
 * The scrolling section list, and one group inside it.
 *
 * The list is outdented past the nav's gutter so a row's pill sits 6px from
 * the column edge and its content lands on the app sidebar's 16px rail
 * (6 + the row's own 10px). That overflow is what gives the rail its
 * Conductor-style pill; see SIDEBAR_LIST, which is the same move from the
 * other direction. Its scrollbar is hidden for the reason the app's is: a
 * track down the middle of the window cuts the nav off from the content.
 */
export const SETTINGS_NAV_LIST = sx(styles.navList);

export const SETTINGS_NAV_GROUP = sx(styles.navGroup, sidebarStyles.group);

/**
 * A group's caption: Personal, Organization. The app's band headings in every
 * respect that shows: the caption height, 13px semibold, and dim ink rather
 * than faint. It was 11px bold with letterspacing, which is a different
 * typographic idea (a small-caps label) from the one the sidebar uses.
 */
export const SETTINGS_NAV_CAPTION = sx(styles.navCaption);

/**
 * The scrolling content column beside the nav. `tool` sections fill it
 * edge-to-edge. `settings-content` and `settings-content-tool` stay on the
 * markup as hooks: base-platform.css keeps the desktop shell's titlebar clear
 * of every face but the tool one.
 *
 * The only thing between the nav and the content is a hairline: no shadow,
 * so the two read as one flat window, as in Granola.
 *
 * The page has no entrance. Opening Settings was animated twice (a fade and
 * slide, then a seam glide that started the column at the app rail's own edge)
 * and neither earned its place: Settings is somewhere you go, not something
 * that arrives, and any motion here delays a page you already asked for. It
 * cuts.
 */
export function settingsContent(tool: boolean): string {
  // One StyleX call, so the tool face's zero padding beats the column's.
  return cn(
    "settings-content",
    tool && "settings-content-tool",
    sx(styles.content, tool && styles.contentTool),
  );
}

/** Same column inside the phone sheet — a phone gutter instead of the desktop one. */
export const SETTINGS_CONTENT_SHEET = sx(styles.contentSheet);

/** The reading column a settings panel sits in, and its bottom air. */
export const SETTINGS_PANEL_FRAME = sx(styles.frame);

/**
 * The column a settings panel that BROWSES sits in. The Library is a catalog
 * rather than a form: its cards go two up, and at the reading column's 720px
 * a card is narrow enough that the sentence saying what it does gets cut off
 * mid-word. The measure that matters here is the card's, not the paragraph's.
 */
export const SETTINGS_PANEL_FRAME_GALLERY = sx(
  styles.frame,
  styles.frameGallery,
);
export const SETTINGS_PANEL_FRAME_SHEET = sx(styles.frame, styles.frameSheet);

/**
 * The phone sheet's section list and the search bar floating over its bottom
 * edge, where iOS 26 puts a list's search.
 *
 * The bar is glass, in the same terms the phone app header uses (APP_HEADER):
 * a `before:` layer that blurs what passes behind it, tinted with a gradient
 * of the page colour and masked so the blur ends softly instead of on a line.
 * That only reads as glass if there IS something behind it, so the list scrolls
 * the full height of the page and reserves the bar's height as bottom padding —
 * the last row can still be scrolled clear of it.
 *
 * The layer's negative z-index needs the bar's own: without a stacking context
 * of its own, a negative-z pseudo drops behind the list rather than sitting
 * under its parent's content.
 */
export const SETTINGS_SHEET_LIST = sx(styles.sheetList);

export const SETTINGS_SHEET_SEARCH_BAR = sx(styles.sheetSearchBar);

/**
 * A row in the settings navigation: the section list and the account block
 * under it, which are one list visually and were two copies of this string.
 *
 * This is the sidebar row (sidebarRow): the same 2px gap between rows, the same
 * `--sidebar-row-pad` box around a 22px rail, the same 7px to the title, the
 * same asymmetric 10/8 gutters.
 *
 * The two fills are the point of the exercise. Selected was `bg-active`
 * (#e0e0e0 in light), an opaque surface from the top of the elevation ramp,
 * which put a grey plate on the one row you are already reading. It takes
 * `--selected` now, the translucent ink the app marks an open session with,
 * and hover is the sidebar's LAYER rather than a colour, so pointing at the
 * selected row lifts it instead of swapping one wash for a lighter one. See
 * SIDEBAR_HOVER_LAYER, which explains why that has to be a layer.
 */
export const SETTINGS_NAV_ROW = [
  styles.navRow,
  sidebarStyles.railGap,
  styles.navHover,
  styles.section,
];

/**
 * The row's glyph well: the sidebar's 22px rail, not an 18px box. The glyphs
 * themselves use the Iconic set's standard 22px step. The rail is what puts
 * every settings label on the same left edge as every sidebar title, and it
 * centres each mark on that column.
 */
export const SETTINGS_NAV_ICON = sx(sidebarStyles.rail);

/**
 * The phone sheet's root list: a caption over each group, the group's plate
 * (SettingCard's surface, from ui/settings), and the rows on it. The account
 * card at the bottom of the list is the same object, so it takes the same
 * strings.
 */
export const SETTINGS_SHEET_CAPTION = sx(styles.sheetCaption);

/** A row on the plate. Its rule is inset past the glyph and stops on the
 *  last row. */
export const SETTINGS_SHEET_ROW = styles.sheetRow;
export const SETTINGS_SHEET_GLYPH = sx(styles.sheetGlyph);
export const SETTINGS_SHEET_LABEL = sx(styles.sheetLabel);
export const SETTINGS_SHEET_HINT = sx(styles.sheetHint);
// `selectable`: the message was `text-supporting`, which base-global.css
// leaves selectable.
export const SETTINGS_SHEET_EMPTY = cn(SELECTABLE, sx(styles.sheetEmpty));

/**
 * The desktop nav's account block: sticky at the bottom of the column, on the
 * nav's own surface. Its 10px gutter is the list's outdent spelled
 * forwards, so the account row and Sign out sit on the same rail as the
 * sections.
 */
export const SETTINGS_ACCOUNT_FOOTER = sx(styles.accountFooter);
export const SETTINGS_ACCOUNT_ROW = sx(
  styles.accountRow,
  sidebarStyles.railGap,
);
export const SETTINGS_ACCOUNT_SWITCH = [
  styles.accountRow,
  sidebarStyles.railGap,
  styles.accountSwitch,
  styles.navHover,
];
