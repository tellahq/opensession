import * as stylex from "@stylexjs/stylex";
import { classString } from "./sx";
import {
  color,
  geometry,
  media,
  radius,
  corner,
  space,
  text,
} from "./tokens.stylex";

/**
 * The session and workspace header's title pieces: the name, the crumb back
 * to a parent session, the hover box that hints a name can be renamed, and
 * the rename field that takes its place.
 */
export const headerTitle = stylex.create({
  /** The name. Capped so a long one clips instead of eating the bar. The
   *  shell makes the header a window drag region, so the name opts out and
   *  stays selectable. */
  name: {
    minWidth: 0,
    maxWidth: geometry.titleMaxWidth,
    userSelect: "text",
    overflow: "hidden",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    WebkitTouchCallout: "default",
    WebkitAppRegion: "no-drag",
    appRegion: "no-drag",
  },
  /** The hover box the name, the crumb and the repo mark share. */
  box: {
    marginInline: `calc(-1 * ${space.s6})`,
    marginBlock: `calc(-1 * ${geometry.titleBoxBleed})`,
    height: geometry.titleBox,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: geometry.hairline,
    lineHeight: geometry.titleLine,
  },
  /** Double-click to rename, hinted on hover without shifting the row. */
  editable: {
    cursor: "text",
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  /** A crumb before the name: the session a worker was spawned from, as a
   *  ghost Button's placement (its look is the Button's). Capped and the
   *  first to give way, so the name keeps its room. Its hover box bleeds
   *  past the text like the name's, leaving a 2px seam to the repo mark and
   *  the chevron on either side. */
  crumbUp: {
    marginInline: `calc(-1 * ${space.s8})`,
    maxWidth: geometry.titleCrumbMaxWidth,
    flexShrink: 1,
  },
  /** The rename field (`<Input size="inline">`) in place of the name: the
   *  name's type, capped so a long one scrolls inside the field. */
  rename: {
    minWidth: 0,
    maxWidth: geometry.titleRenameMaxWidth,
    fontSize: text.itemTitle,
  },
});

/** The rename field's sizing as one class string, for `Input`'s className. */
export const HEADER_RENAME = classString(headerTitle.rename);

/** The name as one class string, for primitives that take a `className`. */
export const HEADER_NAME = classString(headerTitle.name);

/** The editable name as one class string, for primitives that take a
 *  `className` (the title popover's trigger, OverflowFadeText). */
export const HEADER_NAME_EDITABLE = classString([
  headerTitle.name,
  headerTitle.box,
  headerTitle.editable,
]);
