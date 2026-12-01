import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { setUsageBarPref } from "../../lib/usage-bar-pref";
import { fmtTokens, fmtUsd, limitTone } from "../../lib/usage-format";
import {
  usageSummary,
  type LimitRow,
  type UsageSummaryInput,
} from "../../lib/usage-summary";
import type { SessionUsage } from "../../lib/types";
import { ListRow } from "../../ui/list-row";
import { ContextMenu, MENU_ICON } from "../../ui/menu";
import { composerFlap } from "../../ui/composer-flap";
import { Popover } from "../../ui/popover";
import {
  color,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { picker } from "../../lib/composer.stylex";
import { IconEyeOff } from "../icons";
import { UsageDetails } from "../UsageMeter";
import { useCurrentUser } from "../UserPicker";
import { ACCOUNT_TITLE, AccountValue, LimitRows, Track } from "./UsageParts";

const styles = stylex.create({
  /** The cells carry their own padding, so the flap's top inset is less. */
  flap: { paddingTop: space.s4 },
  /** Pulled out by a cell's padding, so the first label lines up with the
   *  flap. Two columns on a phone. */
  row: {
    marginInline: `calc(-1 * ${space.s8})`,
    display: { default: "flex", [media.phone]: "grid" },
    alignItems: "stretch",
    gridTemplateColumns: {
      default: null,
      [media.phone]: "repeat(2, minmax(0, 1fr))",
    },
  },
  // Each cell sits in a slot that owns the divider, so a cell's rounded hover
  // wash never bends the line beside it.
  slot: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    borderLeftStyle: { default: null, [media.desktop]: "solid" },
    borderLeftColor: { default: null, [media.desktop]: color.line },
    borderLeftWidth: {
      default: null,
      [media.desktop]: { default: stroke.hairline, ":first-child": 0 },
    },
    paddingLeft: {
      default: null,
      [media.desktop]: { default: space.s4, ":first-child": 0 },
    },
    paddingRight: {
      default: null,
      [media.desktop]: { default: space.s4, ":last-child": 0 },
    },
  },
  // A cell that opens a breakdown is a ListRow: its wash, focus ring, padding
  // and 44px phone target are the row's. A cell with nothing to open takes the
  // same padding so the labels stay on one rail.
  cell: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s2,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    textAlign: "left",
  },
  cellStack: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s2,
  },
  cellLabel: { fontSize: text.meta, color: color.faint },
  cellValue: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  strong: { fontWeight: weight.medium, color: color.fg },
  red: { color: color.red },
  limit: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
  },
  card: {
    padding: space.s12,
    fontSize: text.label,
    lineHeight: leading.small,
  },
  usageCard: { width: picker.usageWidth },
  limitsCard: { width: picker.limitsWidth },
  cardTitle: {
    marginBottom: space.s8,
    fontWeight: weight.medium,
    color: color.fg,
  },
});

const fills = stylex.create({
  red: { backgroundColor: color.red },
  accent: { backgroundColor: color.accent },
});

/**
 * The usage bar: a strip that folds out from behind the composer with what a
 * person checks before the next send. How full the context is, what the
 * conversation has spent, how much of the account's limits is left, and which
 * account it runs on. Switched on from the model menu, the ring beside the
 * model pill, or Settings; a right-click (a long press on touch) hides it.
 * Context and spend open the same breakdown the model menu's "Conversation
 * usage" row does; limits open their reset times.
 */
export function UsageBar(props: UsageSummaryInput) {
  const viewer = useCurrentUser();
  const { usage } = props;
  const { fill, nearlyFull, tokens, limits, limitRows } = usageSummary(
    props,
    viewer,
  );

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={
          <div
            {...stylex.props(composerFlap.flap, styles.flap)}
            data-usage-bar
          />
        }
      >
        <div {...stylex.props(styles.row)}>
          <DetailsCell
            label="Context"
            usage={usage}
            ariaLabel={`Context ${fmtTokens(fill.tokens)} of ${fmtTokens(fill.limit)}`}
          >
            {fill.limit > 0 ? (
              <>
                <Track
                  pct={fill.frac * 100}
                  fill={nearlyFull ? fills.red : fills.accent}
                />
                <span {...stylex.props(styles.truncate)}>
                  {fmtTokens(fill.tokens)} / {fmtTokens(fill.limit)}
                </span>
                <span
                  {...stylex.props(styles.strong, nearlyFull && styles.red)}
                >
                  {Math.round(fill.frac * 100)}%
                </span>
              </>
            ) : (
              <span>{fmtTokens(fill.tokens)}</span>
            )}
          </DetailsCell>
          <DetailsCell
            label="Usage"
            usage={usage}
            ariaLabel={`Usage ${fmtUsd(usage.costUsd)}, ${fmtTokens(tokens)} tokens`}
          >
            <span {...stylex.props(styles.strong)}>
              {fmtUsd(usage.costUsd)}
            </span>
            <span {...stylex.props(styles.truncate)}>
              {fmtTokens(tokens)} tokens
            </span>
          </DetailsCell>
          {limits && (
            <div {...stylex.props(styles.slot)}>
              <LimitsCell rows={limitRows} />
            </div>
          )}
          {limits && (
            <div {...stylex.props(styles.slot)}>
              <div
                {...stylex.props(styles.cell)}
                title={limits.auto ? ACCOUNT_TITLE.auto : ACCOUNT_TITLE.pinned}
              >
                <span {...stylex.props(styles.cellLabel)}>Account</span>
                <span {...stylex.props(styles.cellValue)}>
                  <AccountValue account={limits.account} auto={limits.auto} />
                </span>
              </div>
            </div>
          )}
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Popup>
        <ContextMenu.Item onClick={() => setUsageBarPref(false)}>
          <IconEyeOff size={20} aria-hidden className={MENU_ICON} />
          Hide usage bar
        </ContextMenu.Item>
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );
}

/** A cell that opens the conversation's usage breakdown. */
function DetailsCell({
  label,
  usage,
  ariaLabel,
  children,
}: {
  label: string;
  usage: SessionUsage;
  ariaLabel: string;
  children: ReactNode;
}) {
  return (
    <div {...stylex.props(styles.slot)}>
      <Popover.Root>
        <Popover.Trigger
          openOnHover
          delay={200}
          closeDelay={100}
          aria-label={ariaLabel}
          render={<ListRow />}
        >
          <span {...stylex.props(styles.cellStack)}>
            <span {...stylex.props(styles.cellLabel)}>{label}</span>
            <span {...stylex.props(styles.cellValue)}>{children}</span>
          </span>
        </Popover.Trigger>
        <Popover.Popup
          side="top"
          align="start"
          xstyle={[styles.card, styles.usageCard]}
        >
          <UsageDetails usage={usage} />
        </Popover.Popup>
      </Popover.Root>
    </div>
  );
}

function LimitsCell({ rows }: { rows: LimitRow[] }) {
  if (rows.length === 0)
    return (
      <div
        {...stylex.props(styles.cell)}
        title="This account reports no limits"
      >
        <span {...stylex.props(styles.cellLabel)}>Limits</span>
        <span {...stylex.props(styles.cellValue)}>–</span>
      </div>
    );
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={200}
        closeDelay={100}
        render={<ListRow />}
        aria-label={`Limits ${rows
          .map((row) => `${row.long} ${row.limit.used}% used`)
          .join(", ")}`}
      >
        <span {...stylex.props(styles.cellStack)}>
          <span {...stylex.props(styles.cellLabel)}>Limits</span>
          <span {...stylex.props(styles.cellValue)}>
            {rows.map((row) => (
              <span key={row.name} {...stylex.props(styles.limit)}>
                <span {...stylex.props(styles.truncate)}>{row.name}</span>
                <span
                  {...stylex.props(styles.strong, limitTone(row.limit.used))}
                >
                  {row.limit.used}%
                </span>
              </span>
            ))}
          </span>
        </span>
      </Popover.Trigger>
      <Popover.Popup
        side="top"
        align="start"
        xstyle={[styles.card, styles.limitsCard]}
      >
        <div {...stylex.props(styles.cardTitle)}>Limits</div>
        <LimitRows rows={rows} />
      </Popover.Popup>
    </Popover.Root>
  );
}
