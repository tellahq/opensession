import { resetsIn } from "../../lib/account-limits";
import type { ProviderAccountOption } from "../../lib/api";
import { providerAccountLabel } from "../../lib/provider-account";
import { limitTone } from "../../lib/usage-format";
import { limitFill, type LimitRow } from "../../lib/usage-summary";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  geometry,
  media,
  motion,
  radius,
  space,
} from "../../ui/tokens.stylex";
import { BrandMark } from "../BrandTile";

const styles = stylex.create({
  track: {
    display: "block",
    height: geometry.meterTrack,
    flex: "none",
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: color.active,
  },
  inline: {
    width: geometry.meterInline,
    display: { default: "block", [media.phone]: "none" },
  },
  wide: { width: "100%" },
  fill: {
    display: "block",
    height: "100%",
    borderRadius: radius.pill,
    transitionProperty: "width",
    transitionDuration: motion.long,
    transitionTimingFunction: motion.ease,
  },
  name: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  auto: { flex: "none", color: color.faint },
  rows: { display: "flex", flexDirection: "column", gap: space.s8 },
  row: { display: "flex", flexDirection: "column", gap: space.s4 },
  head: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s16,
  },
  dim: { color: color.dim },
  used: { fontVariantNumeric: "tabular-nums", color: color.fg },
  faint: { color: color.faint },
  mark: { flex: "none", color: color.fg },
});

/** A thin fill track: the usage bar's inline one, or full width in a popup. */
export function Track({
  pct,
  fill,
  wide,
}: {
  pct: number;
  /** The fill's colour, from `limitFill` or the context tone. */
  fill: stylex.StyleXStyles;
  wide?: boolean;
}) {
  return (
    <span
      {...stylex.props(styles.track, wide ? styles.wide : styles.inline)}
      aria-hidden
    >
      <span
        {...stylex.props(styles.fill, fill)}
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </span>
  );
}

/** The account a session runs on: brand mark, name, and "Auto" when routed. */
export function AccountValue({
  account,
  auto,
}: {
  account: ProviderAccountOption;
  auto: boolean;
}) {
  return (
    <>
      <BrandMark
        name={account.provider}
        size={14}
        className={stylex.props(styles.mark).className}
      />
      <span {...stylex.props(styles.name)}>
        {providerAccountLabel(account)}
      </span>
      {auto && <span {...stylex.props(styles.auto)}>Auto</span>}
    </>
  );
}

export const ACCOUNT_TITLE = {
  auto: "Picked automatically for the next turn. Pin one from the model menu.",
  pinned: "Pinned for this session",
};

/** Each limit with its track and how long until it frees up. */
export function LimitRows({ rows }: { rows: LimitRow[] }) {
  return (
    <div {...stylex.props(styles.rows)}>
      {rows.map((row) => {
        const reset = resetsIn(row.limit.resetsAt);
        return (
          <div key={row.name} {...stylex.props(styles.row)}>
            <div {...stylex.props(styles.head)}>
              <span {...stylex.props(styles.dim)}>{row.long}</span>
              <span {...stylex.props(styles.used, limitTone(row.limit.used))}>
                {row.limit.used}% used
              </span>
            </div>
            <Track pct={row.limit.used} fill={limitFill(row.limit.used)} wide />
            {reset && (
              <div {...stylex.props(styles.faint)}>
                {reset === "now" ? "Resets now" : `Resets in ${reset}`}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
