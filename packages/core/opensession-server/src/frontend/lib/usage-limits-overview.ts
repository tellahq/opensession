/**
 * The minibar's usage tile: what the subscriptions you can run on have left
 * this week, one line per provider, the accounts behind it one hop away.
 *
 * A provider's figure is its pool's capacity left: the mean of each account's
 * weekly share left, because routing rotates through the accounts and the
 * pool runs dry together. A scoped cap (Claude's Fable week) is listed on its
 * account but left out of the provider figure, since it stops one model only.
 *
 * The minibar's ring follows one model, the one new sessions start on: most
 * people run nearly everything on it, so its pool is the number that decides
 * their week. That figure does count the model's own cap.
 */
import type { ProviderAccountOption } from "./api";
import {
  accountAvailableTo,
  lowestRemaining,
  remainingTone,
  rowsForModel,
  weeklyRemainingRows,
  type WeeklyRemainingRow,
} from "./account-limits";
import { providerAccountLabel } from "./provider-account";

export type LimitProvider = ProviderAccountOption["provider"];

/** Names as the Settings accounts page heads its groups. */
export const LIMIT_PROVIDER_LABEL: Record<LimitProvider, string> = {
  claude: "Claude",
  codex: "OpenAI",
  xai: "xAI",
};

/** One account under a provider: its weekly share left, or none known. */
export interface AccountLimitLine {
  accountId: string;
  label: string;
  /** The viewer's own subscription rather than a shared-pool one. */
  yours: boolean;
  owner?: string;
  usable: boolean;
  /** Each weekly budget the account reports, the account-wide one first. */
  rows: WeeklyRemainingRow[];
}

export interface ProviderLimitSummary {
  provider: LimitProvider;
  label: string;
  /** Whole percent the pool has left, or null when no account reports one. */
  remaining: number | null;
  tone: WeeklyRemainingRow["tone"];
  accounts: AccountLimitLine[];
}

/** The account-wide weekly row, or its first scoped one when that is all
 *  the provider reports (a Codex bucket carries a label). */
function headline(rows: WeeklyRemainingRow[]): WeeklyRemainingRow | undefined {
  return rows.find((row) => !row.scope) ?? rows[0];
}

export function usageLimitsOverview(
  accounts: ProviderAccountOption[],
  viewer: string,
  now = Date.now(),
): ProviderLimitSummary[] {
  const rows = weeklyRemainingRows(accounts, viewer, now);
  const out: ProviderLimitSummary[] = [];
  for (const provider of ["claude", "codex", "xai"] as const) {
    const mine = accounts.filter(
      (a) => a.provider === provider && accountAvailableTo(a, viewer),
    );
    if (mine.length === 0) continue;
    const lines: AccountLimitLine[] = mine.map((a) => {
      const own = rows.filter((row) => row.accountId === a.id);
      const line: AccountLimitLine = {
        accountId: a.id,
        label: providerAccountLabel(a),
        yours: !!a.owner,
        usable: a.usable,
        rows: [
          ...own.filter((row) => !row.scope),
          ...own.filter((row) => row.scope),
        ],
      };
      if (a.owner) line.owner = a.owner;
      return line;
    });
    // Yours first, as routing spends them first.
    lines.sort((a, b) => Number(b.yours) - Number(a.yours));
    const known = lines
      .map((line) => (line.usable ? headline(line.rows)?.remaining : 0))
      .filter((n): n is number => n !== undefined);
    const remaining =
      known.length > 0
        ? Math.round(known.reduce((sum, n) => sum + n, 0) / known.length)
        : null;
    out.push({
      provider,
      label: LIMIT_PROVIDER_LABEL[provider],
      remaining,
      tone: remaining === null ? "ok" : remainingTone(remaining),
      accounts: lines,
    });
  }
  return out;
}

/** The tile's glance: the provider with the least left. */
export function tightestProvider(
  summaries: ProviderLimitSummary[],
): ProviderLimitSummary | undefined {
  let tightest: ProviderLimitSummary | undefined;
  for (const s of summaries) {
    if (s.remaining === null) continue;
    if (!tightest || s.remaining < tightest.remaining!) tightest = s;
  }
  return tightest;
}

export interface ModelLimitSummary {
  /** Whole percent the model's pool has left this week. */
  remaining: number;
  tone: WeeklyRemainingRow["tone"];
}

/**
 * What `model`'s pool has left this week: the mean, over the accounts of
 * `provider` the viewer can run on, of the limit that stops that model on
 * each (its scoped cap when it has one, as the model menu reads it). A
 * used-up account counts as empty; one with unknown usage is left out.
 */
export function modelLimitSummary(
  accounts: ProviderAccountOption[],
  viewer: string,
  provider: LimitProvider,
  model: string,
  now = Date.now(),
): ModelLimitSummary | undefined {
  const rows = weeklyRemainingRows(accounts, viewer, now);
  const known: number[] = [];
  for (const a of accounts) {
    if (a.provider !== provider || !accountAvailableTo(a, viewer)) continue;
    const row = lowestRemaining(
      rowsForModel(
        rows.filter((r) => r.accountId === a.id),
        model,
      ),
    );
    if (row) known.push(a.usable ? row.remaining : 0);
    else if (!a.usable) known.push(0);
  }
  if (known.length === 0) return undefined;
  const remaining = Math.round(
    known.reduce((sum, n) => sum + n, 0) / known.length,
  );
  return { remaining, tone: remainingTone(remaining) };
}
