import * as stylex from "@stylexjs/stylex";

/**
 * Lengths only the sidebar area measures (the sidebar, its hover cards and
 * menus, the archive page and the repo controls), and the markers its parts
 * key a hover or a state off. The shared rail scale is `sidebarScale` in
 * ui/tokens.stylex.ts; these are the one-off boxes around it.
 */

/** Phone: room left under the last sidebar section so the new-session
 *  button floating over the bottom edge never covers it. */
export const sidebarClearance = stylex.defineConsts({
  fab: "80px",
});

/** A person's avatar: its squircle corner, a share of the box so it scales
 *  with the avatar (`--rp` is base-theme.css's corner proportion), and the
 *  hairline (`--avatar-edge`, set by UserAvatar per avatar) it wears. */
export const avatarFace = stylex.defineConsts({
  radius: "calc(32% * var(--rp))",
  edge: "var(--avatar-edge)",
  /** The hairline a photo wears, and the transparent stand-in the drawn
   *  fallback keeps so callers can still compose the variable. */
  photoEdge: "inset 0 0 0 1px color-mix(in srgb, var(--text) 14%, transparent)",
  noEdge: "0 0 0 0 transparent",
  /** A drawn avatar's glass rim: a lit top edge over a faint all-round
   *  edge, which the tile's own colours carry in either theme. */
  rim: "inset 0 1px 0 rgb(255 255 255 / 0.4), inset 0 0 0 1px rgb(255 255 255 / 0.12)",
  /** The initial on the drawn squares: white in both themes. */
  initialInk: "#fff",
  /** A caller's round frame (`rounded-full`) opts out of the squircle. */
  round: "round",
  inherit: "inherit",
});

/** The automation heading's settings cog: the wash under its glyph. */
export const sidebarCog = stylex.defineConsts({
  wash: "28px",
});

/** A tools-strip row (`sidebarToolRow`): its glyph brightens with the row's
 *  hover. */
export const sidebarToolMarker = stylex.defineMarker();

/** The tools strip's vertical pad, set per density on the rail's root
 *  (SIDEBAR_DENSITY_VARS). */
export const sidebarToolScale = stylex.defineConsts({
  padVar: "var(--sidebar-tool-pad)",
});

/** RepoTile's default box: the 18px a session row's own marks wear. */
export const repoTileScale = stylex.defineConsts({
  size: "18px",
});

/** The workspace and session hover cards (components/sidebar/HoverCards). */
export const hoverCardScale = stylex.defineConsts({
  /** An issue or PR number set a hair under the text it leads. */
  refText: "0.95em",
  /** A filmstrip frame's width (16:9 below it). */
  thumb: "128px",
  /** The play glyph's lift off a video frame. */
  playShadow:
    "drop-shadow(0 1px 2px rgb(0 0 0 / 0.1)) drop-shadow(0 1px 1px rgb(0 0 0 / 0.06))",
  /** A colour swatch in the phone sheet's Color page, in its 22px slot. */
  swatch: "14px",
  swatchSlot: "22px",
});

/** A toolbar's search field: its width at rest and the least it gives up
 *  to the controls beside it (Tailwind's `w-search` and `min-w-24`). */
export const searchField = stylex.defineConsts({
  rest: "200px",
  min: "96px",
});

/** The Archived page (components/Archived). */
export const archiveScale = stylex.defineConsts({
  /** The phone search dock's foot: 12px, or the home indicator's inset. */
  dockBottom: "max(12px, env(safe-area-inset-bottom, 0px))",
  /** The page's foot on a phone, clear of that dock. */
  phoneBottom: "calc(5.5rem + env(safe-area-inset-bottom, 0px))",
  /** With the keyboard up the dock rides on it, and the page clears less. */
  keyboardBottom: "5rem",
  keyboardTop: "max(env(safe-area-inset-top, 0px), 8px)",
  /** The fade behind the dock, so rows thin out as they pass under it. */
  dockFade: "linear-gradient(to bottom, transparent 0%, var(--bg) 48%)",
  /** A row's restore swipe: its slide, and the action's width. */
  swipeX: "translateX(var(--swipe-x, 0))",
  swipeActionWidth: "var(--swipe-action-w)",
  /** The trailing time's column. */
  timeWidth: "64px",
  /** A filter picker's value before it truncates. */
  pickerLabel: "160px",
});

/** An archived row inside its list item: its separator clears around the
 *  highlight through the item's state. */
export const archivedItemMarker = stylex.defineMarker();

/** The workspace options popover (components/sidebar/Filters). */
export const filterScale = stylex.defineConsts({
  /** Holds the longest row ("Last used time" and its answer) unwrapped. */
  popover: "288px",
  /** The repo filter chip's hairline gap between its body and its ×. */
  chipGap: "1px",
});

/** A row in the Customize sidebar dialog: its grip brightens with the
 *  row's hover. */
export const customizeRowMarker = stylex.defineMarker();

/** The Customize sidebar dialog. */
export const customizeScale = stylex.defineConsts({
  /** The phone sheet's cap, under the sheet's own. */
  sheetMaxHeight: "88dvh",
  /** The desktop dialog's cap. */
  modalMaxHeight: "80dvh",
});

/** Text for a screen reader only (Tailwind's `sr-only`): a 1px box pulled
 *  out of the flow. */
export const visuallyHidden = stylex.defineConsts({
  box: "1px",
  pull: "-1px",
  clip: "rect(0, 0, 0, 0)",
});

/** The New project dialog (components/ProjectsSection). */
export const projectScale = stylex.defineConsts({
  /** The form scrolls inside the dialog past this. */
  formMaxHeight: "60vh",
  /** A fetched sample item's preview. */
  sampleMaxHeight: "112px",
});

/** The repository menu (components/RepoBar). */
export const repoMenuScale = stylex.defineConsts({
  /** A menu whose rows carry a second line (Tailwind's `min-w-menu-wide`). */
  minWidth: "240px",
  /** A note or an error in it wraps at this measure. */
  noteMaxWidth: "240px",
  /** The inline error beside the trigger. */
  errorMaxWidth: "220px",
});

/** The lens bar's people glyph: a pixel up on a phone, where the body step
 *  sits its line lower (desktop takes `geometry.opticalNudge`). */
export const lensGlyph = stylex.defineConsts({
  phoneNudge: "0 -1px",
  /** The bar's own height on a phone: a 44px target plus air. */
  phoneHeight: "48px",
});

/** A session row's meta line and its mention face. */
export const rowMetaScale = stylex.defineConsts({
  /** The dot between meta parts, half the line's ink. */
  separatorOpacity: "0.5",
  /** The 2px cut that parts the mention's accent dot from the face, in
   *  the panel colour the row sits on. */
  mentionCutout: "0 0 0 2px var(--bg-panel)",
});

/** The Keep-in-sidebar mark: a 12px plus badge hung 4px past the inbox
 *  glyph, with a hole cut out of the glyph around it (2px wider than the
 *  badge, centred on it) rather than a ring painted in one colour. */
export const keepMarkScale = stylex.defineConsts({
  cutout:
    "radial-gradient(circle at calc(100% - 2px) calc(100% - 2px), transparent 8px, #000 8.5px)",
  badge: "12px",
  hang: "-4px",
});

/** A repo band's heading while it is the one being dragged: a ghost of
 *  itself, dimmed to half and outlined in the strong line. */
export const bandDragScale = stylex.defineConsts({
  ghostOpacity: "0.5",
  ghostRing: "inset 0 0 0 1px var(--border-strong)",
});

/** The pull request glyph sits a pixel right and up in its slot, onto the
 *  optical centre the other tools' glyphs have. */
export const toolGlyphScale = stylex.defineConsts({
  prNudge: "1px -1px",
});

/** The Feed row's team pile: its faces ring themselves in the surface the
 *  trigger sits on, which brightens with the row's hover. */
export const teamLensMarker = stylex.defineMarker();

/** Presence faces (components/TeamPresence). */
export const presenceScale = stylex.defineConsts({
  /** An away face: dimmed and drained of colour. */
  awayOpacity: "0.45",
  awayFilter: "grayscale(100%)",
});

/** A tool row's count pill: a pixel of padding above and below. */
export const toolCountScale = stylex.defineConsts({
  padBlock: "1px",
});

/** The sidebar column (components/AppSidebar). */
export const sidebarColumn = stylex.defineConsts({
  /** Where list icons sit from the column's left edge. */
  iconLeft: "16px",
  /** Desktop's chrome material over the sidebar colour, one surface with
   *  the exposed workspace gutter. */
  material: "linear-gradient(var(--sidebar-material), var(--sidebar-material))",
  width: "var(--sidebar-w, 280px)",
  /** The brand row: the desktop header's height, and a left pad that puts
   *  the logo on the icons' column (the trigger carries 8px of its own). */
  headerHeight: "var(--desktop-header-h)",
  brandPad: "calc(var(--sidebar-icon-left) - 8px)",
  /** In the new layout under window controls, the minibar already covers
   *  56px of the traffic lights, so the row clears only what is left. */
  brandPadWco:
    "max(calc(env(titlebar-area-x, 78px) - 56px), calc(var(--sidebar-icon-left) - 8px))",
  /** The resize edge: an 8px grab strip straddling the column's edge,
   *  drawing a 2px hairline at its centre. */
  handleOffset: "-4px",
  handleWidth: "8px",
  handleLine: "2px",
  handleCenter: "-50% 0",
});

/** The sidebar's scrollport (components/Sidebar). */
export const sidebarScroll = stylex.defineConsts({
  /** Tailwind's `md`: the repo chip's fallback row steps its right inset
   *  in from here. */
  md: "@media (min-width: 48rem)",
  /** On phones the list fades into the floating top bar it scrolls under,
   *  and its last section clears the home indicator. */
  phoneFade: "linear-gradient(to bottom, transparent 0, #000 var(--header-h))",
  phoneBottom: "max(24px, env(safe-area-inset-bottom, 0px))",
});

/** The update control's entrance: up 12px from a touch smaller. */
export const updateToastScale = stylex.defineConsts({
  from: "translateY(12px) scale(0.97)",
  to: "translateY(0) scale(1)",
});
