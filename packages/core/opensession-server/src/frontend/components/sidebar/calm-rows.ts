import * as stylex from "@stylexjs/stylex";
import { sidebarColumn } from "../../lib/sidebar.stylex";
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
  // Navigation and session rows share a 35px pitch including the 2px gap.
  density: {
    "--sidebar-row-pad": {
      default: sidebarScale.balancedPad,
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
    fontWeight: weight.heading,
    color: color.fg,
  },
  // Move the leading column only, not the selection plate or trailing controls.
  nested: {
    "--sidebar-icon-left": {
      default: null,
      [media.desktop]: `calc(${sidebarColumn.iconLeft} + ${sidebarScale.railGap})`,
    },
  },
  caption: {
    fontSize: { default: text.label, [media.desktop]: text.meta },
    fontWeight: weight.medium,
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
    // ui-audit-keep: secondary heading actions stay visible on touch and focus.
    // Keep the reveal in the same media branch as the resting opacity:
    // StyleX emits ancestor selectors in :where(), not a stronger selector.
    opacity: {
      default: 1,
      [media.hover]: {
        default: 0,
        ":focus-within": 1,
        [stylex.when.ancestor(":hover", sidebarHeaderMarker)]: 1,
        [stylex.when.ancestor(":hover", sidebarWorkspacesHeadMarker)]: 1,
      },
    },
  },
});
