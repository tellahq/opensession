import * as stylex from "@stylexjs/stylex";
import { color, media, shadow, text, weight } from "../../ui/tokens.stylex";
import {
  sidebarHeaderMarker,
  sidebarRowMarker,
  sidebarWorkspacesHeadMarker,
} from "../../ui/markers.stylex";

export const calmRows = stylex.create({
  title: {
    fontSize: text.itemTitle,
    fontWeight: {
      default: weight.regular,
      [stylex.when.ancestor(":is([data-finished-unread])", sidebarRowMarker)]:
        weight.heading,
    },
    color: color.fg,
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
