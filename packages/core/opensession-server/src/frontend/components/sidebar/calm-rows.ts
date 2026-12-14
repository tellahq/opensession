import * as stylex from "@stylexjs/stylex";
import { color, media, shadow, text, weight } from "../../ui/tokens.stylex";
import {
  sidebarHeaderMarker,
  sidebarRowMarker,
  sidebarWorkspacesHeadMarker,
} from "../../ui/markers.stylex";

export const calmRows = stylex.create({
  title: {
    fontSize: { default: text.label, [media.phone]: text.itemTitle },
    fontWeight: {
      default: weight.regular,
      [stylex.when.ancestor(":is([data-finished-unread])", sidebarRowMarker)]:
        weight.heading,
    },
    color: color.fg,
  },
  group: {
    fontSize: { default: text.label, [media.phone]: text.itemTitle },
    fontWeight: weight.regular,
    color: color.dim,
  },
  caption: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  selected: { backgroundColor: color.button },
  elevation: { boxShadow: shadow.ringSm },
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
