import { checkClass, formatCheckDuration } from "../../lib/pr-status-derive";
import * as stylex from "@stylexjs/stylex";
import { CHECK_TEXT, pulseStyles } from "../../lib/pr-tone-classes";
import { checkRowMarker } from "../../lib/prs.stylex";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import type { PrCheck } from "../../lib/types";

/** A pending mark pulses and carries `data-pulse`, base-theme.css's hook for
 *  keeping it alive under prefers-reduced-motion. */
export function CheckRow({ check }: { check: PrCheck }) {
  const cls = checkClass(check.status, check.conclusion);
  const mark =
    cls === "check-success" ? "✓" : cls === "check-failure" ? "✕" : "●";
  const duration = formatCheckDuration(check);
  return (
    <div {...stylex.props(styles.row, checkRowMarker)}>
      <a
        {...stylex.props(styles.link)}
        href={check.url}
        target="_blank"
        rel="noopener"
      >
        <span
          data-pulse={cls === "check-pending" || undefined}
          {...stylex.props(
            styles.mark,
            CHECK_TEXT[cls],
            cls === "check-pending" && pulseStyles.live,
          )}
        >
          {mark}
        </span>
        <span {...stylex.props(styles.name)}>{check.name}</span>
        {duration && <span {...stylex.props(styles.duration)}>{duration}</span>}
        {check.url && <span {...stylex.props(styles.out)}>↗</span>}
      </a>
    </div>
  );
}

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s4,
    fontSize: text.label,
    color: color.fg,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty: "background",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  link: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    color: "inherit",
    textDecorationLine: "none",
  },
  mark: {
    width: space.s14,
    flexShrink: 0,
    textAlign: "center",
    fontSize: text.label,
  },
  name: {
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  duration: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  out: {
    fontSize: text.itemTitle,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", checkRowMarker)]: color.fg,
    },
  },
});
