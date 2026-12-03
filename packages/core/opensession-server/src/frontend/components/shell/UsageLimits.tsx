import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  fetchModels,
  fetchProviderAccounts,
  type ProviderAccountOption,
} from "../../lib/api";
import { useNavigation } from "../../hooks/useNavigation";
import { useDefaultModelPreference } from "../../hooks/useDefaultModelPreference";
import { baseModelId } from "../../lib/model-engine";
import { preferredNewSessionModel } from "../../lib/new-session-model";
import {
  modelLimitSummary,
  tightestProvider,
  usageLimitsOverview,
  type AccountLimitLine,
  type ProviderLimitSummary,
} from "../../lib/usage-limits-overview";
import { accountOwnerLabel } from "../../lib/provider-account";
import type { WeeklyRemainingRow } from "../../lib/account-limits";
import { Button } from "../../ui/button";
import { Menu, MENU_ICON } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import { color, space, text } from "../../ui/tokens.stylex";
import { BrandMark } from "../BrandTile";
import { IconPeople } from "../icons";
import { ContextRing, type ContextRingTone } from "../UsageMeter";
import { useCurrentUser } from "../UserPicker";
import { UserAvatar } from "../UserAvatar";

const styles = stylex.create({
  mark: { flexShrink: 0, color: color.fg },
  ok: { color: color.dim },
  warn: { color: color.yellow },
  low: { color: color.red },
  faint: { color: color.faint },
  numeric: { fontVariantNumeric: "tabular-nums" },
  stack: {
    display: "flex",
    minWidth: 0,
    flexGrow: 1,
    flexDirection: "column",
    gap: space.s2,
  },
  name: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  note: { fontSize: text.label, color: color.faint },
  tall: { paddingBlock: space.s6 },
  hint: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    fontSize: text.label,
    color: color.faint,
  },
});

const TONE: Record<WeeklyRemainingRow["tone"], stylex.StyleXStyles> = {
  ok: styles.ok,
  warn: styles.warn,
  low: styles.low,
};

/**
 * The subscription accounts this person can run on, loaded when the shell
 * mounts and again whenever the usage menu opens, so the numbers are as fresh
 * as the server's last poll.
 */
function useLimitAccounts() {
  const [accounts, setAccounts] = useState<ProviderAccountOption[] | null>(
    null,
  );
  const load = () => {
    fetchProviderAccounts().then(setAccounts, () => setAccounts([]));
  };
  useEffect(load, []);
  return { accounts, reload: load };
}

function Remaining({
  remaining,
  tone,
}: {
  remaining: number | null;
  tone: WeeklyRemainingRow["tone"];
}) {
  return (
    <Menu.Shortcut
      xstyle={[styles.numeric, remaining === null ? styles.faint : TONE[tone]]}
    >
      {remaining === null ? "–" : `${remaining}% left`}
    </Menu.Shortcut>
  );
}

/** One account in a provider's submenu: its weekly budgets, each a row. */
function AccountRows({
  line,
  onManage,
}: {
  line: AccountLimitLine;
  onManage: () => void;
}) {
  const glyph = line.owner ? (
    <UserAvatar
      name={accountOwnerLabel(line.owner) ?? line.owner}
      size={20}
      edge={false}
      title="Yours"
    />
  ) : (
    <IconPeople size={20} className={MENU_ICON} aria-label="Shared" />
  );
  if (line.rows.length === 0)
    return (
      <Menu.Item onClick={onManage} xstyle={styles.tall}>
        {glyph}
        <span {...stylex.props(styles.stack)}>
          <span {...stylex.props(styles.name)}>{line.label}</span>
          <span {...stylex.props(styles.note)}>
            {line.usable ? "Usage unknown" : "Used up"}
          </span>
        </span>
        <Remaining remaining={line.usable ? null : 0} tone="low" />
      </Menu.Item>
    );
  return (
    <>
      {line.rows.map((row) => {
        const remaining = line.usable ? row.remaining : 0;
        return (
          <Menu.Item
            key={row.scope ?? ""}
            onClick={onManage}
            title={row.resetTitle}
            xstyle={styles.tall}
          >
            {glyph}
            <span {...stylex.props(styles.stack)}>
              <span {...stylex.props(styles.name)}>
                {line.label}
                {row.scope && (
                  <span {...stylex.props(styles.faint)}> · {row.scope}</span>
                )}
              </span>
              <span {...stylex.props(styles.note)}>
                {!line.usable
                  ? "Used up"
                  : row.day === "now"
                    ? "Resets now"
                    : row.day
                      ? `Resets ${row.day}`
                      : "Weekly"}
              </span>
            </span>
            <Remaining
              remaining={remaining}
              tone={line.usable ? row.tone : "low"}
            />
          </Menu.Item>
        );
      })}
    </>
  );
}

/**
 * Each provider as a row with its pool's weekly share left, opening onto the
 * accounts behind it. Shared by the minibar's usage menu and the phone's
 * organization menu, which carries it in place of the minibar.
 */
function UsageLimitsItems({
  accounts,
}: {
  accounts: ProviderAccountOption[] | null;
}) {
  const viewer = useCurrentUser();
  const navigation = useNavigation();
  const manage = () => navigation.openSettings("providers");
  if (accounts === null)
    return <p {...stylex.props(styles.hint)}>Loading usage</p>;
  const summaries = usageLimitsOverview(accounts, viewer);
  if (summaries.length === 0)
    return <p {...stylex.props(styles.hint)}>No subscriptions connected</p>;
  return (
    <>
      {summaries.map((summary) => (
        <ProviderRow
          key={summary.provider}
          summary={summary}
          onManage={manage}
        />
      ))}
    </>
  );
}

function ProviderRow({
  summary,
  onManage,
}: {
  summary: ProviderLimitSummary;
  onManage: () => void;
}) {
  const count = summary.accounts.length;
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger
        title={`${count} ${count === 1 ? "account" : "accounts"}, the share of this week's limits left across them`}
      >
        <BrandMark
          name={summary.provider}
          size={20}
          className={stylex.props(styles.mark).className}
        />
        <Menu.Label>{summary.label}</Menu.Label>
        <Remaining remaining={summary.remaining} tone={summary.tone} />
        <Menu.SubmenuArrow />
      </Menu.SubmenuTrigger>
      <Menu.Popup>
        <Menu.Group>
          <Menu.GroupLabel>
            {summary.label} · {count} {count === 1 ? "account" : "accounts"}
          </Menu.GroupLabel>
          {summary.accounts.map((line) => (
            <AccountRows key={line.accountId} line={line} onManage={onManage} />
          ))}
        </Menu.Group>
      </Menu.Popup>
    </Menu.SubmenuRoot>
  );
}

/** The ring's ink: quiet until a provider runs short. */
const RING_TONE: Record<WeeklyRemainingRow["tone"], ContextRingTone> = {
  ok: "dim",
  warn: "yellow",
  low: "red",
};

/**
 * The model new sessions start on: this person's default when the catalog
 * still offers it, else the instance's. Undefined until the catalog loads.
 */
function useStartingModel() {
  const [catalog, setCatalog] = useState<Awaited<
    ReturnType<typeof fetchModels>
  > | null>(null);
  const { preferredDefaultModel } = useDefaultModelPreference();
  useEffect(() => {
    fetchModels().then(setCatalog, () => {});
  }, []);
  if (!catalog) return undefined;
  const id =
    preferredNewSessionModel({
      models: catalog.models,
      default: catalog.default,
      modelPref: preferredDefaultModel,
    }) || catalog.default;
  return catalog.models.find((m) => m.id === baseModelId(id));
}

/**
 * The minibar's usage tile, above the organization: a ring filled as far as
 * the pool of your default model has spent its week (or, for a model no
 * subscription serves, the tightest provider), opening onto every provider
 * you can run on. The composer carries no limits glance of its own; the model
 * menu still shows the account a conversation runs on.
 */
export function UsageLimitsTile() {
  const { accounts, reload } = useLimitAccounts();
  const navigation = useNavigation();
  const viewer = useCurrentUser();
  const model = useStartingModel();
  const forModel =
    model?.accountProvider && accounts
      ? modelLimitSummary(accounts, viewer, model.accountProvider, model.id)
      : undefined;
  const tightest = forModel
    ? undefined
    : tightestProvider(usageLimitsOverview(accounts ?? [], viewer));
  const glance = forModel ?? tightest;
  const left = glance?.remaining ?? null;
  const subject = forModel ? model!.label : tightest?.label;
  const label =
    left === null
      ? "Usage limits"
      : `Usage limits, ${subject} ${left}% left this week`;
  return (
    <Menu.Root onOpenChange={(open) => open && reload()}>
      <Tooltip
        label={left === null ? "Usage limits" : `${subject} · ${left}% left`}
        side="right"
      >
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="xl"
              icon={
                <ContextRing
                  frac={left === null ? 0 : (100 - left) / 100}
                  tone={RING_TONE[glance?.tone ?? "ok"]}
                  size={20}
                />
              }
              aria-label={label}
            />
          }
        />
      </Tooltip>
      <Menu.Popup side="right" align="end">
        {forModel && model && (
          <>
            <Menu.Group>
              <Menu.GroupLabel>Your default model</Menu.GroupLabel>
              <Menu.Item
                onClick={() => navigation.openSettings("preferences")}
                title="Change it in Preferences"
              >
                <BrandMark
                  name={model.accountProvider!}
                  size={20}
                  className={stylex.props(styles.mark).className}
                />
                <Menu.Label>{model.label}</Menu.Label>
                <Remaining
                  remaining={forModel.remaining}
                  tone={forModel.tone}
                />
              </Menu.Item>
            </Menu.Group>
            <Menu.Separator />
          </>
        )}
        <Menu.Group>
          <Menu.GroupLabel>Left this week</Menu.GroupLabel>
          <UsageLimitsItems accounts={accounts} />
        </Menu.Group>
        <Menu.Separator />
        <Menu.Item onClick={() => navigation.openSettings("providers")}>
          <Menu.Label>Manage accounts</Menu.Label>
        </Menu.Item>
      </Menu.Popup>
    </Menu.Root>
  );
}

/** The phone's organization menu: the same rows, under their own label. */
export function UsageLimitsMenuGroup() {
  const { accounts } = useLimitAccounts();
  return (
    <Menu.Group>
      <Menu.GroupLabel>Left this week</Menu.GroupLabel>
      <UsageLimitsItems accounts={accounts} />
    </Menu.Group>
  );
}
