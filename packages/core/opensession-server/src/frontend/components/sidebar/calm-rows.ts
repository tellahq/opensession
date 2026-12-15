import * as stylex from "@stylexjs/stylex";
import {
  color,
  media,
  shadow,
  sidebarScale,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import {
  sidebarHeaderMarker,
  sidebarRowMarker,
  sidebarWorkspacesHeadMarker,
} from "../../ui/markers.stylex";

export const calmRows = stylex.create({
  // The 22px rail plus padding sets both the row and its sticky heading.
  // The list adds 2px between rows, for a 32px pitch (30px compact).
  density: {
    "--sidebar-row-pad": {
      default: sidebarScale.channelPad,
      ":is([data-density=compact])": sidebarScale.channelPadCompact,
    },
    "--sidebar-line-h": `calc(${sidebarScale.rail} + 2 * ${sidebarScale.rowPadVar})`,
  },
  title: {
    fontSize: text.itemTitle,
    fontWeight: {
      default: weight.regular,
      [stylex.when.ancestor(":is([data-finished-unread])", sidebarRowMarker)]:
        weight.heading,
    },
    color: {
      default: tint.fg85,
      [stylex.when.ancestor(":is([data-unread])", sidebarRowMarker)]: color.fg,
      [stylex.when.ancestor(":is([data-selected])", sidebarRowMarker)]:
        color.fg,
    },
  },
  group: {
    fontSize: text.itemTitle,
    fontWeight: weight.regular,
    color: color.dim,
  },
  caption: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  // A solid dark plate can be darker than the window material behind it.
  selected: {
    backgroundColor: {
      default: color.pressed,
      ":is(html[data-theme=light] *)": color.button,
    },
  },
  elevation: {
    boxShadow: {
      default: "none",
      ":is(html[data-theme=light] *)": shadow.ringSm,
    },
  },
  action: {
    opacity: {
      default: 1,
      [media.hover]: 0,
      ":focus-within": 1,
      [stylex.when.ancestor(":hover", sidebarHeaderMarker)]: 1,
      [stylex.when.ancestor(":hover", sidebarWorkspacesHeadMarker)]: 1,
    },
  },
});
