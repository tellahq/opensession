import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { appBodyMarker } from "../../ui/markers.stylex";
import {
  color,
  corner,
  layer,
  media,
  radius,
  shadow,
  space,
} from "../../ui/tokens.stylex";

/** The new layout's Review is a tab of the workspace, so its bar runs edge
 *  to edge instead of floating as a card inside it. */
// (StyleX compiles `stylex.when.ancestor` only inline, so each key below
// spells out the new-layout condition.)

/**
 * The floating review toolbar shared by branches with and without a pull
 * request. It stays edge to edge on phone and clears the standing workspace
 * summary on wide review canvases. Only the rounded inner bar paints, so review
 * content remains visible as it passes beneath the transparent sticky inset.
 */
export function ReviewToolbar({
  children,
  compact,
}: {
  children: ReactNode;
  compact: boolean;
}) {
  return (
    <div
      {...stylex.props(
        styles.placement,
        compact ? styles.compact : styles.floating,
      )}
    >
      <div
        {...stylex.props(
          styles.bar,
          compact ? styles.barClipped : styles.barOpen,
        )}
      >
        {children}
      </div>
    </div>
  );
}

const styles = stylex.create({
  placement: {
    position: "relative",
    flexShrink: 0,
    paddingTop: {
      default: null,
      [media.desktop]: {
        default: space.s10,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
  },
  /** Pinned to the top of the canvas, clear of the summary card beside it. */
  compact: {
    position: "sticky",
    top: 0,
    zIndex: layer.float,
    marginBottom: { default: null, [media.desktop]: 0 },
    marginLeft: {
      default: null,
      [media.desktop]: {
        default: space.s8,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
    marginRight: {
      default: null,
      [media.desktop]: {
        default: prScale.summaryClearance,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
    paddingBottom: {
      default: null,
      [media.desktop]: {
        default: space.s8,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
  },
  floating: {
    marginInline: {
      default: null,
      [media.desktop]: {
        default: space.s8,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
    marginBottom: {
      default: null,
      [media.desktop]: {
        default: space.s8,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
  },
  bar: {
    position: "relative",
    backgroundColor: color.page,
    borderRadius: {
      default: null,
      [media.desktop]: {
        default: radius.control,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
    ["cornerShape"]: corner.squircle,
    boxShadow: {
      default: null,
      [media.desktop]: {
        default: shadow.ringSm,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
      },
    },
  },
  barClipped: { overflow: { default: null, [media.desktop]: "hidden" } },
  barOpen: { overflow: { default: null, [media.desktop]: "visible" } },
});
