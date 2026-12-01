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
  // Under a top bar that names the page, the list pages' air (Pull
  // requests, Issues: PR_PAGE_PADDING), not the settings page's.
  underBar: { paddingTop: space.s32 },
});

export const LIBRARY_PAGE = classString(styles.page);

/** The same page in the new layout's Library, where the top bar at the top
 *  of the panel holds the page's name and its button (SettingsHeader
 *  `barEl`), the way it does on Pull requests, Issues and Analytics. */
export const LIBRARY_PAGE_UNDER_BAR = classString(styles.page, styles.underBar);

/** That bar's title and button, over the page's reading column, the title
 *  on the same left edge as the header's sentence below it. */
export const LIBRARY_BAR_COLUMN =
  "mx-auto w-full max-w-[calc(var(--container-settings)+4rem)] px-12";
