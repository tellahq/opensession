import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { geometry, media, space } from "../ui/tokens.stylex";

/**
 * The Library pages (Automations, Goals, Security): the settings reading
 * column with a `SettingsHeader` on top, scrolling in the same frame the
 * settings page gives its panels. The air above and below is the settings
 * page's own (`settingsContentTop`, `settingsPanelBottom`), so moving
 * between Settings and a Library page keeps the title where it was.
 */
const styles = stylex.create({
  page: {
    display: "flex",
    minWidth: 0,
    minHeight: 0,
    flex: "1 1 0%",
    justifyContent: "center",
    overflowY: "auto",
    paddingInline: { default: space.s32, [media.phone]: space.s16 },
    paddingTop: {
      default: geometry.settingsContentTop,
      [media.phone]: space.s20,
    },
    paddingBottom: {
      default: geometry.settingsPanelBottom,
      [media.phone]: space.s48,
    },
  },
  pageScroll: {
    minHeight: 0,
    minWidth: 0,
    flex: "1 1 0%",
    overflowY: "auto",
    scrollbarGutter: "stable both-edges",
  },
  pagePanel: {
    marginInline: "auto",
    maxWidth: geometry.pageWide,
    paddingInline: space.s24,
    paddingTop: space.s8,
    paddingBottom: space.s48,
  },
});

export const LIBRARY_PAGE = classString(styles.page);

/** The same pages as pages of the app (the new layout's Library), under a
 *  `Page` header (ui/page.tsx): the list scrolls in the column every list
 *  page reads in, so the title above lines up with the cards below. */
export const LIBRARY_PAGE_SCROLL = classString(styles.pageScroll);

/** The settings column inside it, widened to the list pages' column, for
 *  SettingsPanel's `xstyle`. */
export const libraryPanel = styles.pagePanel;

/** The same column as Tailwind, for callers that still hand SettingsPanel
 *  a className: a StyleX class there would tie with the panel's own
 *  padding. Goes once those pages pass `libraryPanel` as `xstyle`. */
export const LIBRARY_PAGE_PANEL = "mx-auto px-6 pt-2 pb-12";
export const LIBRARY_PAGE_PANEL_STYLE = {
  maxWidth: "var(--container-page-wide)",
} as const;
