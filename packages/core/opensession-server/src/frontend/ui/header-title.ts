import * as stylex from "@stylexjs/stylex";
import { classString } from "./sx";
import {
  color,
  geometry,
  media,
  motion,
  radius,
  corner,
  space,
  text,
  weight,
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
  /** A crumb before the name: the session a worker was spawned from. Dim
   *  like the level above, lit on hover because it is the way back up. */
  crumbUp: {
    maxWidth: geometry.titleCrumbMaxWidth,
    flexShrink: 1,
    cursor: "pointer",
    textOverflow: "ellipsis",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty: "color, background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** The rename field, sized to sit in place of the name. */
  rename: {
    marginBlock: `calc(-1 * ${space.s2})`,
    minWidth: 0,
    maxWidth: geometry.titleRenameMaxWidth,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderWidth: geometry.hairline,
    borderStyle: "solid",
    borderColor: color.accent,
    backgroundColor: color.page,
    paddingInline: space.s4,
    paddingBlock: geometry.hairline,
    font: "inherit",
    fontSize: text.itemTitle,
    color: "inherit",
    outline: "none",
  },
});

/** The name as one class string, for primitives that take a `className`. */
export const HEADER_NAME = classString(headerTitle.name);

/** The editable name as one class string, for primitives that take a
 *  `className` (the title popover's trigger, OverflowFadeText). */
export const HEADER_NAME_EDITABLE = classString([
  headerTitle.name,
  headerTitle.box,
  headerTitle.editable,
]);
