import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { headerScale, paneScale } from "../lib/shell.stylex";
import { media, space, stroke } from "./tokens.stylex";

/**
 * A strip of chrome that sets one size for every control in it, including
 * the ones other components draw into it, the way a native toolbar sets its
 * items' control size. `Button` and `HeaderTitleButton` read it.
 *
 * - `window`: the new layout's window row beside the minibar (AppSidebar):
 *   a 30px square box whether the sidebar is open or closed.
 * - `header`: the session header on a desktop (SessionHeader): 30px tall,
 *   an icon-only control a 30px square.
 * - `headerPhone`: the session header's actions in the phone top bar: a 44px
 *   touch target at the label size. `headerStandalone` is the same in the
 *   installed phone app, in the foreground ink.
 *
 * Popups (ui/popover, menu, select, tooltip, …) clear it with
 * `ControlScaleReset`, so a menu or card opened from the strip keeps its own
 * sizes.
 */
export type ControlScaleName =
  | "window"
  | "header"
  | "headerPhone"
  | "headerStandalone";

export const ControlScale = React.createContext<ControlScaleName | null>(null);

/**
 * StyleX the icons in `components/icons.tsx` take inside a surface that sizes
 * or colours its glyphs (a strip of chrome, a sheet action row). Set by the
 * surface around the glyphs it owns; cleared by popups like `ControlScale`.
 */
export const IconStyle = React.createContext<StyleXStyles | null>(null);

/** Weighted like an element-qualified rule, so a strip's size holds over a
 *  glyph's own single-class size. */
const SVG = ":is(svg)";
/** A glyph on one of the strip's buttons, weighted the same way. */
const IN_BUTTON = ":is(button *)";

/**
 * The glyph sizes the strips set (`IconStyle`): 22px in the window row, 20px
 * in the session header, 25px on the header's buttons in the installed
 * phone app, and 24px at a heavier weight in the phone top bar's grouped
 * capsule (iOS nav-bar glyphs are bold; these read spindly otherwise).
 */
export const chromeGlyph = stylex.create({
  window: {
    width: { default: null, [SVG]: paneScale.chromeGlyph },
    height: { default: null, [SVG]: paneScale.chromeGlyph },
  },
  header: {
    width: { default: null, [SVG]: space.s20 },
    height: { default: null, [SVG]: space.s20 },
  },
  standalone: {
    width: { default: null, [IN_BUTTON]: headerScale.standaloneGlyph },
    height: { default: null, [IN_BUTTON]: headerScale.standaloneGlyph },
  },
  capsule: {
    width: {
      default: null,
      [media.phone]: { default: null, [SVG]: space.s24 },
    },
    height: {
      default: null,
      [media.phone]: { default: null, [SVG]: space.s24 },
    },
    strokeWidth: {
      default: null,
      [media.phone]: { default: null, [SVG]: stroke.double },
    },
  },
});
