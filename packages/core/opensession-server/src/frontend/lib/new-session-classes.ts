import * as stylex from "@stylexjs/stylex";
import { newSession } from "./composer.stylex";
import { isApple } from "./platform";
import {
  color,
  controlHeight,
  geometry,
  media,
  opacity,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

/* ── Palette chrome ───────────────────────────────────────────────────────
   The new-session card's rows, shared by the palette and the inline card.
   The icon button and the model pill are shared with the composer toolbar,
   so they live in lib/palette-classes.ts rather than being restated here. */
export const newSessionStyles = stylex.create({
  /** The hairline is a cutoff for content passing under the header, so it
   *  stays transparent until the prompt has actually scrolled beneath it. The
   *  border itself is always present: switching the colour keeps the height
   *  steady, where toggling a border would jog the layout by a pixel.
   *
   *  Padding is asymmetric for the same reason the footer's is: the top is
   *  the card's own edge, the bottom only a hairline. On a phone the row is
   *  the sheet's title bar, inset by `newSession.sheetInset` so its 44px discs sit
   *  concentric with the sheet's corner.
   *
   *  One control wide on a desktop, since the branch moved into the footer's
   *  overflow menu. On a phone this row IS the sheet's title bar: dismiss on
   *  the left, the project in the middle, commit on the right. It used to be
   *  a second row under that bar, and the two rows together pushed the sheet
   *  taller than the strip a keyboard leaves visible, which cut the bar off
   *  the top of the screen as soon as an attachment took its own space. */
  header: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.transparent,
    height: { default: null, [media.phone]: "auto" },
    paddingInline: { default: space.s16, [media.phone]: newSession.sheetInset },
    paddingTop: { default: space.s16, [media.phone]: newSession.sheetInset },
    paddingBottom: space.s12,
  },
  headerEdge: { borderBottomColor: color.line },
  /** A pass-through on a desktop, where the picker is the header's one
   *  control. On a phone it is the middle slot of the title bar: it takes the
   *  space the two discs leave and centres the title inside it, so the row
   *  reads as one balanced bar rather than a label pushed against the close
   *  button. */
  mobilePicker: {
    display: { default: "contents", [media.phone]: "flex" },
    minWidth: { default: null, [media.phone]: 0 },
    flex: { default: null, [media.phone]: "1 1 0%" },
    justifyContent: { default: null, [media.phone]: "center" },
  },
  /** The palette's title: full ink, where the ghost button's own label is
   *  dim. */
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  extraRepos: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  body: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flexDirection: "column",
  },
  bodyInner: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  /** Picked services, folders and a PR, above the field. */
  chips: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    columnGap: space.s4,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingTop: { default: null, [media.phone]: space.s4 },
  },
  /** "Using", on a phone only, where the chips need the word. */
  using: {
    marginRight: space.s4,
    alignSelf: "center",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
    display: { default: "none", [media.phone]: "block" },
  },
  alert: { marginInline: space.s16, marginBottom: space.s8 },
  /* Single-line footer: the model pill is the only flexible item — it gives
     way (its label ellipsizes) while the icon buttons and Create keep their
     size. Phones let the row wrap instead of crushing every pill to one
     letter.

     The bottom pad is deeper than the top one because it is measured
     against a different thing: the top is a hairline, the bottom is the
     card's own edge, rounded at ~30px. Create is a 36px plate inside a 40px
     row, so 14px here leaves it the same 16px clearance the side padding
     gives it. The safe-area inset clears the home indicator at rest, but the
     keyboard covers that edge while a field is focused, so the ordinary
     12px pad takes over then (`footerKeyboard`). */
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: { default: space.s8, [media.narrow]: space.s6 },
    rowGap: space.s8,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.transparent,
    paddingTop: space.s10,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingBottom: {
      default: space.s14,
      [media.phone]: newSession.footerPadPhone,
    },
    flexWrap: { default: null, [media.phone]: "wrap" },
  },
  footerEdge: { borderTopColor: color.line },
  footerKeyboard: {
    paddingBottom: { default: space.s14, [media.phone]: space.s12 },
  },
  footerLeft: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: { default: space.s6, [media.narrow]: space.s4 },
    flex: { default: null, [media.phone]: "1 1 0%" },
  },
  footerRight: {
    display: { default: "flex", [media.phone]: "contents" },
    minWidth: 0,
    alignItems: "center",
    gap: { default: space.s6, [media.narrow]: space.s4 },
  },
  hidden: { display: "none" },
  /** The one flexible footer item, last on the left beside the attach and
   *  overflow buttons. The palette has room for the model's full name, so it
   *  opts out of the pill's generic 180px cap. */
  modelPill: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "none",
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    paddingInline: { default: space.s12, [media.narrow]: space.s8 },
  },
  /** Create's key hint, quieter than its label. */
  createKbd: { opacity: opacity.quiet },
  createChord: { fontSize: text.label },
  /** The card's corner, shared by the palette and the inline card. Round
   *  enough to sit concentric with the pill-shaped Create and model controls
   *  at its bottom edge: an 18px pill radius plus the 16px clearance around
   *  it. */
  cardRadius: { borderRadius: radius.sheet },
  /**
   * The same card rendered on the page rather than over a dimmed one: what
   * the empty state shows when there is no session to open yet.
   *
   * Not the palette's glass: `--popup-glass` is mixed to composite over a
   * backdrop, and on the pane's own surface there is little behind it to
   * blur. So it takes the composer's box, the tokens for the surface you
   * type into, which is also what the workspace home's first-session
   * composer already wears.
   *
   * The layout half is the palette's and is load-bearing, not decoration:
   * the prompt is `flex: 1` and only scrolls inside a bounded column, and the
   * header and footer hairlines are keyed off that scroll. `relative`
   * anchors the dictation HUD; `overflow: hidden` keeps the rows' dividers
   * inside the rounded shell.
   */
  inlineCard: {
    position: "relative",
    display: "flex",
    width: "100%",
    flexDirection: "column",
    overflow: "hidden",
    maxHeight: newSession.inlineMaxHeight,
  },
  /** The palette: under the top inset on a desktop. A phone sheet carries a
   *  rounder top corner than the floating palette does: it meets the
   *  screen's own edge on three sides, so the two corners it keeps are the
   *  whole of its shape. The keyboard cap (`paletteKeyboard`) keeps the
   *  title bar on screen. */
  palette: {
    maxHeight: {
      default: newSession.paletteMaxHeight,
      [media.phone]: newSession.sheetMaxHeight,
    },
    borderTopLeftRadius: { default: null, [media.phone]: radius.sheet },
    borderTopRightRadius: { default: null, [media.phone]: radius.sheet },
    borderBottomLeftRadius: { default: null, [media.phone]: 0 },
    borderBottomRightRadius: { default: null, [media.phone]: 0 },
  },
  /** A tall enough sheet (a prompt carrying an image) ran off the top and
   *  took dismiss and send with it. 43dvh fits the strip left above an
   *  iPhone keyboard and its suggestion bar, and the 100% holds the sheet
   *  inside that strip on a client whose keyboard is taller than the one
   *  43dvh was measured against. Past the cap the prompt scrolls. */
  paletteKeyboard: {
    maxHeight: {
      default: newSession.paletteMaxHeight,
      [media.phone]: newSession.sheetMaxHeightKeyboard,
    },
  },
  /** The palette's viewport on a phone: the sheet rests on the bottom edge,
   *  lifted by the keyboard's own height (lib/keyboard-inset). The sheet is
   *  anchored to the bottom of the LAYOUT viewport, which iOS does not shrink
   *  for the keyboard, so without it the composer sits behind the keys.
   *
   *  A later StyleX style replaces a property at every width, so each one
   *  restates the desktop value Modal's viewport gives it. A `null` default
   *  here would drop it: the palette then stretches to the window's height
   *  and loses its top inset. */
  viewport: {
    alignItems: { default: "flex-start", [media.phone]: "flex-end" },
    paddingInline: { default: space.s16, [media.phone]: 0 },
    paddingBottom: {
      default: space.s16,
      [media.phone]: newSession.keyboardInset,
    },
    paddingTop: { default: geometry.paletteTop, [media.phone]: space.s12 },
  },
});

// A dropped socket is recoverable: the same idempotent create is replayed as
// soon as the connection returns. "failed" is reserved for a server response.
export type CreateStatus =
  | { kind: "idle" }
  | { kind: "creating" }
  | { kind: "reconnecting" }
  | { kind: "failed"; message: string };
/** Held while picking a repo, it adds one instead of replacing the choice. */
export const MULTI_MODIFIER = isApple ? "⌘" : "Ctrl";
