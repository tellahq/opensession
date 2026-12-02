import * as stylex from "@stylexjs/stylex";

/**
 * Named markers for `stylex.when.ancestor(...)`: a child styled off its own
 * control's hover or state, rather than off any ancestor that happens to carry
 * StyleX's shared default marker.
 */
export const tabMarker = stylex.defineMarker();
export const disclosureMarker = stylex.defineMarker();
export const deviceCodeMarker = stylex.defineMarker();
/** The preview an `OverlayAction` sits over: hovering it reveals the action. */
export const overlayActionMarker = stylex.defineMarker();
/** The tappable session title pill: its name dims while the pill is pressed. */
export const titlePillMarker = stylex.defineMarker();
/** A sidebar group heading: its chevron shows with the heading's hover. */
export const sidebarHeaderMarker = stylex.defineMarker();
/** A sidebar row: its title, chips, time and facepile read its hover and its
 *  `data-selected` / `data-waiting` / `data-unread` state through this. */
export const sidebarRowMarker = stylex.defineMarker();
/** A sidebar band toggle (Automations, Team, Workspaces): its chevron shows
 *  with the toggle's hover. */
export const sidebarBandMarker = stylex.defineMarker();
/** The Workspaces header row: its caption brightens with the row's hover. */
export const sidebarWorkspacesHeadMarker = stylex.defineMarker();
/** A row of stat tiles that is one action (a summary that opens its
 *  dashboard): each tile's wash shows while the row is hovered. */
export const statGroupMarker = stylex.defineMarker();
/** A page's empty state: its sheets of paper fan out with its hover. */
export const emptyArtMarker = stylex.defineMarker();
/**
 * The app body (`APP_BODY`, AppContent): everything beside and under the
 * sidebar. It carries the shell's state as attributes, so a part anywhere in
 * the body styles off it with `stylex.when.ancestor`:
 *
 *   `[data-new-layout]`        the minibar is showing (desktop, new layout)
 *   `[data-sidebar-collapsed]` the sidebar is collapsed (`.sidebar-collapsed`)
 *   `[data-mobile-detail]`     a phone is showing a detail page
 *
 *   color: { default: color.dim,
 *     [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: color.fg }
 */
export const appBodyMarker = stylex.defineMarker();
/** A Feed entry: its reference and size show with the entry's hover. */
export const feedItemMarker = stylex.defineMarker();
/** A transcript message (a person's bubble row, an answer's action row): its
 *  action row shows with the message's hover. */
export const messageMarker = stylex.defineMarker();
/** An agent answer: the action row right after it (its TurnFooter) shows
 *  with the answer's hover, through `when.ancestor(":hover + *", …)`. */
export const answerMarker = stylex.defineMarker();
/** A settings link row: its chevron and trailing value darken with the
 *  row's hover, in place of a fill (ui/settings SettingLinkRow). */
export const linkRowMarker = stylex.defineMarker();
