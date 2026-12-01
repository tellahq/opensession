import { setUsageBarPref } from "../../lib/usage-bar-pref";
import { fmtTokens, fmtUsd } from "../../lib/usage-format";
import { usageSummary, type UsageSummaryInput } from "../../lib/usage-summary";
import { Button } from "../../ui/button";
import { PaletteIconButton } from "../../ui/palette-icon-button";
import * as stylex from "@stylexjs/stylex";
import { Popover } from "../../ui/popover";
import {
  color,
  leading,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { picker } from "../../lib/composer.stylex";
import { ContextRing } from "../UsageMeter";
import { useCurrentUser } from "../UserPicker";
import { ACCOUNT_TITLE, AccountValue, LimitRows } from "./UsageParts";

const styles = stylex.create({
  card: {
    width: picker.usageWidth,
    padding: space.s12,
    fontSize: text.label,
    lineHeight: leading.small,
  },
  rows: { display: "flex", flexDirection: "column", gap: space.s6 },
  row: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s16,
  },
  rowCentered: { alignItems: "center" },
  value: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontVariantNumeric: "tabular-nums",
  },
  dim: { color: color.dim },
  strong: { fontWeight: weight.medium, color: color.fg },
  red: { color: color.red },
  rule: {
    marginBlock: space.s10,
    height: stroke.hairline,
    backgroundColor: color.line,
  },
  show: { marginTop: space.s12, width: "100%" },
});

/**
 * The usage bar folded down to a small ring after the model pill, for when the bar
 * is hidden. The ring is the context fill; hover or tap opens the bar's
 * readouts as one compact card, with a way to bring the bar back.
 */
export function UsageRing({
  onOpenChange,
  ...input
}: UsageSummaryInput & { onOpenChange?: (open: boolean) => void }) {
  const viewer = useCurrentUser();
  const { fill, nearlyFull, tokens, limits, limitRows } = usageSummary(
    input,
    viewer,
  );
  const pct = Math.round(fill.frac * 100);

  return (
    <Popover.Root onOpenChange={(open) => onOpenChange?.(open)}>
      <Popover.Trigger
        openOnHover
        delay={200}
        closeDelay={100}
        aria-label={`Usage: context ${pct}% full, ${fmtUsd(input.usage.costUsd)} spent`}
        data-usage-ring
        // A quiet glance, not a control: smaller than the toolbar's icon
        // buttons and muted until the context is nearly full.
        render={<PaletteIconButton size="sm" />}
      >
        <ContextRing
          frac={fill.frac}
          tone={nearlyFull ? "red" : "faint"}
          size={12}
        />
      </Popover.Trigger>
      <Popover.Popup side="top" align="end" xstyle={[styles.card]}>
        <div {...stylex.props(styles.rows)}>
          {fill.limit > 0 && (
            <div {...stylex.props(styles.row)}>
              <span {...stylex.props(styles.dim)}>Context</span>
              <span {...stylex.props(styles.value)}>
                <span {...stylex.props(styles.dim)}>
                  {fmtTokens(fill.tokens)} / {fmtTokens(fill.limit)}
                </span>
                <span
                  {...stylex.props(styles.strong, nearlyFull && styles.red)}
                >
                  {pct}%
                </span>
              </span>
            </div>
          )}
          <div {...stylex.props(styles.row)}>
            <span {...stylex.props(styles.dim)}>Usage</span>
            <span {...stylex.props(styles.value)}>
              <span {...stylex.props(styles.dim)}>
                {fmtTokens(tokens)} tokens
              </span>
              <span {...stylex.props(styles.strong)}>
                {fmtUsd(input.usage.costUsd)}
              </span>
            </span>
          </div>
          {limits && (
            <div
              {...stylex.props(styles.row, styles.rowCentered)}
              title={limits.auto ? ACCOUNT_TITLE.auto : ACCOUNT_TITLE.pinned}
            >
              <span {...stylex.props(styles.dim)}>Account</span>
              <span {...stylex.props(styles.value)}>
                <AccountValue account={limits.account} auto={limits.auto} />
              </span>
            </div>
          )}
        </div>
        {limitRows.length > 0 && (
          <>
            <div {...stylex.props(styles.rule)} />
            <LimitRows rows={limitRows} />
          </>
        )}
        <Button
          variant="soft"
          size="md"
          xstyle={styles.show}
          onClick={() => setUsageBarPref(true)}
        >
          Show usage bar
        </Button>
      </Popover.Popup>
    </Popover.Root>
  );
}
