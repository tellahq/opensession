import * as stylex from "@stylexjs/stylex";
import { color, media, shadow, text, weight } from "../../ui/tokens.stylex";
import {
  sidebarHeaderMarker,
  sidebarWorkspacesHeadMarker,
} from "../../ui/markers.stylex";

export const calmRows = stylex.create({
  title: {
    fontSize: { default: text.label, [media.phone]: text.itemTitle },
    fontWeight: weight.regular,
    color: color.fg,
  },
  group: {
    fontSize: { default: text.label, [media.phone]: text.itemTitle },
    fontWeight: weight.regular,
    color: color.dim,
  },
  selected: { backgroundColor: color.panel },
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
