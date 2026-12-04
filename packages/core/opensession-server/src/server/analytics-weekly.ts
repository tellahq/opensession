/**
 * Weekly usage numbers (Library → Analytics → Weekly, and the roadmap's
 * usage_numbers tool): per week and per person, sessions and turns by mode,
 * automation runs and failures, PRs from sessions, failed turns per 100, and
 * model cost by provider and model.
 *
 * Everything here is composed from counts the server already keeps, through
 * the same readers as the daily Analytics view (analytics.ts):
 * - session metadata from the central catalog, for who started what in which
 *   mode;
 * - the audit-day rollups, computed by the analytics read worker, for turns
 *   and failed turns per session;
 * - the usage catalog (pi-usage.ts) for model requests and cost per session;
 * - `gh pr list` through the Analytics PR cache, attributed by head branch.
 * No session file or actor database is opened.
 */
import {
  activityOwner,
  cachedRollup,
  createPersonKeyer,
  fetchRepoPrs,
  loadSessionMeta,
  loadSlackSessionOwners,
  readDiskCache,
  utcDatesBetween,
  writeDiskCache,
  type ActivityOwner,
  type AnalyticsPr,
  type SessionMeta,
} from "./analytics";
import type { DayRollup } from "./analytics-rollup";
import { configuredRepos } from "./config";
import { piUsageForDates, type PiUsageDay } from "./pi-usage";
import {
  USAGE_APPS,
  emptyUsageCounts,
  failedPer100,
  modelProvider,
  weekStart,
  WEEKLY_USAGE_DEFAULT_WEEKS,
  WEEKLY_USAGE_MAX_WEEKS,
  type FailureReason,
  type UsageApp,
  type UsageAutomation,
  type UsageCounts,
  type UsageMode,
  type UsageModel,
  type UsageWeek,
  type WeeklyUsage,
} from "../shared/usage-weekly";

const DAY_MS = 86_400_000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The first Monday of a `weeks`-week window that ends in today's week. */
export function weeklyWindowStart(today: string, weeks: number): string {
  return addDays(weekStart(today), -7 * (weeks - 1));
}

export function usageMode(meta: SessionMeta | undefined): UsageMode {
  if (!meta) return "other";
  // An unset mode is a code session (sessions.ts reads it that way).
  if (!meta.mode || meta.mode === "code") return "code";
  return meta.mode === "ask" || meta.mode === "scratch" ? meta.mode : "other";
}

export interface WeeklyFoldInput {
  today: string;
  weeks: number;
  meta: Map<string, SessionMeta>;
  slackOwners: Map<string, string>;
  /** Audit-day rollups by date. A missing date counts as no turns. */
  rollups: Map<string, DayRollup>;
  /** Model usage by date. A missing date counts as unmeasured. */
  usage: Map<string, PiUsageDay>;
  prs: AnalyticsPr[];
}

interface PersonAcc {
  counts: UsageCounts;
  active: Set<string>;
  unattributed: boolean;
  places: Record<string, number>;
}

interface WeekAcc {
  week: string;
  to: string;
  totals: UsageCounts;
  active: Set<string>;
  people: Map<string, PersonAcc>;
  automations: Map<string, UsageAutomation & { active: Set<string> }>;
  runSessions: Map<string, string>;
  cancelled: number;
  failureReasons: Map<string, number>;
  places: Map<string, { opens: number; people: Set<string> }>;
  requests: number;
  totalTokens: number;
  unmeasuredDays: number;
  models: Map<string, UsageModel>;
}

type ResolvedOwner =
  | { kind: "person"; key: string; unattributed: boolean }
  | { kind: "automation"; key: string };

function appKey(app: string): UsageApp {
  return (USAGE_APPS as readonly string[]).includes(app)
    ? (app as UsageApp)
    : "api";
}

/** Fold already-read sources into weeks. Pure, for tests. */
export function foldWeeklyUsage(input: WeeklyFoldInput): WeeklyUsage {
  const { today, meta, slackOwners } = input;
  const weeks = Math.max(1, Math.min(WEEKLY_USAGE_MAX_WEEKS, input.weeks));
  const from = weeklyWindowStart(today, weeks);
  const personKey = createPersonKeyer();
  const owners = new Map<string, ResolvedOwner>();
  const ownerOf = (sessionId: string, runKind: string): ResolvedOwner => {
    let known = owners.get(sessionId);
    if (known) return known;
    const owner: ActivityOwner = activityOwner(
      meta,
      slackOwners,
      sessionId,
      runKind,
    );
    known =
      owner.kind === "automation"
        ? { kind: "automation", key: owner.name }
        : owner.kind === "person"
          ? {
              kind: "person",
              key: personKey(owner.name, owner.login),
              unattributed: false,
            }
          : { kind: "person", key: owner.name, unattributed: true };
    owners.set(sessionId, known);
    return known;
  };

  const accs = new Map<string, WeekAcc>();
  for (let w = 0; w < weeks; w++) {
    const week = addDays(from, 7 * w);
    const sunday = addDays(week, 6);
    accs.set(week, {
      week,
      to: sunday < today ? sunday : today,
      totals: emptyUsageCounts(),
      active: new Set(),
      people: new Map(),
      automations: new Map(),
      runSessions: new Map(),
      cancelled: 0,
      failureReasons: new Map(),
      places: new Map(),
      requests: 0,
      totalTokens: 0,
      unmeasuredDays: 0,
      models: new Map(),
    });
  }
  const weekOf = (date: string): WeekAcc | undefined =>
    date >= from && date <= today ? accs.get(weekStart(date)) : undefined;
  const personOf = (w: WeekAcc, key: string, unattributed: boolean) => {
    let p = w.people.get(key);
    if (!p)
      w.people.set(
        key,
        (p = {
          counts: emptyUsageCounts(),
          active: new Set(),
          unattributed,
          places: {},
        }),
      );
    return p;
  };
  const automationOf = (w: WeekAcc, name: string) => {
    let a = w.automations.get(name);
    if (!a)
      w.automations.set(
        name,
        (a = {
          name,
          runs: 0,
          failedRuns: 0,
          turns: 0,
          failedTurns: 0,
          costUsd: 0,
          active: new Set(),
        }),
      );
    return a;
  };

  /** The person row a prompt or place count belongs to, by its sender. */
  const senderPerson = (w: WeekAcc, sender: string) => {
    const [user = "", login = ""] = sender.split("\t");
    if (!user && !login) return undefined;
    return personOf(w, personKey(user || login, login), false);
  };

  // Sessions started, by the person or automation that started them.
  for (const m of meta.values()) {
    const w = weekOf(m.createdAt.slice(0, 10));
    if (!w) continue;
    const mode = usageMode(m);
    w.totals.sessionsStarted++;
    w.totals.sessionsByMode[mode]++;
    const owner = ownerOf(m.id, "");
    if (owner.kind === "automation") {
      automationOf(w, owner.key).runs++;
      w.runSessions.set(m.id, owner.key);
      continue;
    }
    const p = personOf(w, owner.key, owner.unattributed).counts;
    p.sessionsStarted++;
    p.sessionsByMode[mode]++;
  }

  // Turns, failures and cost, day by day.
  const sessionErrors = new Map<string, number>();
  for (const date of utcDatesBetween(from, today)) {
    const w = weekOf(date);
    if (!w) continue;
    const r = input.rollups.get(date);
    const u = input.usage.get(date);
    if (r) {
      w.cancelled += r.cancelled;
      w.totals.cancelledTurns += r.cancelledTurns || 0;
      w.totals.stuckTurns += r.stuckTurns || 0;
      for (const [reason, n] of Object.entries(r.failureReasons || {}))
        w.failureReasons.set(reason, (w.failureReasons.get(reason) || 0) + n);
      // Prompts and places name their sender directly.
      for (const [sender, byApp] of Object.entries(r.prompts || {})) {
        const p = senderPerson(w, sender);
        for (const [app, n] of Object.entries(byApp)) {
          const key = appKey(app);
          w.totals.messagesByApp[key] += n;
          if (p) p.counts.messagesByApp[key] += n;
        }
      }
      for (const [sender, byPlace] of Object.entries(r.places || {})) {
        const p = senderPerson(w, sender);
        for (const [place, n] of Object.entries(byPlace)) {
          let row = w.places.get(place);
          if (!row)
            w.places.set(place, (row = { opens: 0, people: new Set() }));
          row.opens += n;
          row.people.add(sender);
          if (p) p.places[place] = (p.places[place] || 0) + n;
        }
      }
    }
    if (!u || u.unmeasured) w.unmeasuredDays++;
    if (u) {
      w.requests += u.requests;
      w.totalTokens += u.totalTokens;
      w.totals.costUsd += u.costUsd;
      for (const m of u.byModel) {
        let row = w.models.get(m.model);
        if (!row)
          w.models.set(
            m.model,
            (row = {
              model: m.model,
              provider: modelProvider(m.model),
              requests: 0,
              totalTokens: 0,
              costUsd: 0,
            }),
          );
        row.requests += m.requests;
        row.totalTokens += m.input + m.output + m.cacheRead + m.cacheWrite;
        row.costUsd += m.costUsd;
      }
    }
    const ids = new Set([
      ...Object.keys(r?.bySession || {}),
      ...Object.keys(u?.bySession || {}),
    ]);
    for (const id of ids) {
      const s = r?.bySession[id];
      const turns = s?.turns || 0;
      const errors = s?.errors || 0;
      const cost = u?.bySession[id]?.costUsd || 0;
      const mode = usageMode(meta.get(id));
      if (errors) sessionErrors.set(id, (sessionErrors.get(id) || 0) + errors);
      w.totals.turns += turns;
      w.totals.turnsByMode[mode] += turns;
      w.totals.failedTurns += errors;
      if (turns) w.active.add(id);
      // A Slack thread's turns are the messages that started them.
      if (s?.kind === "slack") w.totals.messagesByApp.slack += turns;
      const owner = ownerOf(id, s?.kind || "prompt");
      if (owner.kind === "automation") {
        const a = automationOf(w, owner.key);
        a.turns += turns;
        a.failedTurns += errors;
        a.costUsd += cost;
        if (turns) a.active.add(id);
        continue;
      }
      const p = personOf(w, owner.key, owner.unattributed);
      p.counts.turns += turns;
      p.counts.turnsByMode[mode] += turns;
      p.counts.failedTurns += errors;
      p.counts.cancelledTurns += s?.cancelledTurns || 0;
      p.counts.stuckTurns += s?.stuckTurns || 0;
      if (s?.kind === "slack") p.counts.messagesByApp.slack += turns;
      p.counts.costUsd += cost;
      if (turns) p.active.add(id);
    }
  }

  // PRs, credited to whoever owns the code session on the PR's head branch.
  const branchSession = new Map<string, SessionMeta>();
  for (const m of meta.values()) {
    if (m.mode !== "code" || !m.branch) continue;
    const known = branchSession.get(m.branch);
    if (!known || m.createdAt < known.createdAt) branchSession.set(m.branch, m);
  }
  for (const pr of input.prs) {
    const m = branchSession.get(pr.headRefName);
    if (!m) continue;
    const owner = ownerOf(m.id, "");
    for (const [at, field] of [
      [pr.createdAt, "prsOpened"],
      [pr.mergedAt, "prsMerged"],
    ] as const) {
      const w = at ? weekOf(at.slice(0, 10)) : undefined;
      if (!w) continue;
      w.totals[field]++;
      if (owner.kind === "person")
        personOf(w, owner.key, owner.unattributed).counts[field]++;
    }
  }

  const weeksOut: UsageWeek[] = [...accs.values()].map((w) => {
    for (const [id, name] of w.runSessions)
      if (sessionErrors.get(id)) automationOf(w, name).failedRuns++;
    const people = [...w.people.entries()]
      .map(([name, p]) => ({
        name,
        ...p.counts,
        places: p.places,
        activeSessions: p.active.size,
        failedPer100: failedPer100(p.counts.failedTurns, p.counts.turns),
        costUsd: round2(p.counts.costUsd),
        ...(p.unattributed ? { unattributed: true as const } : {}),
      }))
      .filter(
        (p) =>
          p.sessionsStarted ||
          p.turns ||
          Object.keys(p.places).length ||
          USAGE_APPS.some((app) => p.messagesByApp[app]) ||
          p.prsOpened ||
          p.prsMerged ||
          p.costUsd,
      )
      .sort(
        (a, b) =>
          Number(!!a.unattributed) - Number(!!b.unattributed) ||
          b.turns - a.turns ||
          b.sessionsStarted - a.sessionsStarted ||
          a.name.localeCompare(b.name),
      );
    const automations = [...w.automations.values()]
      .map(({ active: _active, ...a }) => ({
        ...a,
        costUsd: round2(a.costUsd),
      }))
      .filter((a) => a.runs || a.turns)
      .sort((a, b) => b.runs - a.runs || b.turns - a.turns);
    const models = [...w.models.values()]
      .map((m) => ({ ...m, costUsd: round2(m.costUsd) }))
      .sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens);
    const providerMap = new Map<string, UsageWeek["providers"][number]>();
    for (const m of models) {
      const p = providerMap.get(m.provider) || {
        provider: m.provider,
        requests: 0,
        totalTokens: 0,
        costUsd: 0,
      };
      p.requests += m.requests;
      p.totalTokens += m.totalTokens;
      p.costUsd += m.costUsd;
      providerMap.set(m.provider, p);
    }
    return {
      week: w.week,
      to: w.to,
      partial: w.to < addDays(w.week, 6),
      totals: {
        ...w.totals,
        activeSessions: w.active.size,
        failedPer100: failedPer100(w.totals.failedTurns, w.totals.turns),
        costUsd: round2(w.totals.costUsd),
        activePeople: people.filter((p) => !p.unattributed).length,
        automationRuns: automations.reduce((n, a) => n + a.runs, 0),
        failedAutomationRuns: automations.reduce((n, a) => n + a.failedRuns, 0),
        cancelled: w.cancelled,
        failureReasons: [...w.failureReasons.entries()]
          .map(([reason, turns]) => ({
            reason: reason as FailureReason,
            turns,
          }))
          .sort((a, b) => b.turns - a.turns),
        requests: w.requests,
        totalTokens: w.totalTokens,
        unmeasuredDays: w.unmeasuredDays,
      },
      people,
      automations,
      places: [...w.places.entries()]
        .map(([place, row]) => ({
          place,
          opens: row.opens,
          people: row.people.size,
        }))
        .sort((a, b) => b.opens - a.opens || a.place.localeCompare(b.place)),
      providers: [...providerMap.values()]
        .map((p) => ({ ...p, costUsd: round2(p.costUsd) }))
        .sort((a, b) => b.costUsd - a.costUsd),
      models,
    };
  });
  return { generatedAt: new Date().toISOString(), weeks: weeksOut };
}

/** The 90-day Analytics preset's PR window, shared so this view's GitHub
 *  reads hit the cache the preset prewarm keeps warm. */
function prWindowStart(from: string, today: string): string {
  const preset = addDays(today, -89);
  return from >= preset ? preset : from;
}

export async function buildWeeklyUsage(weeks: number): Promise<WeeklyUsage> {
  const today = new Date().toISOString().slice(0, 10);
  const from = weeklyWindowStart(today, weeks);
  const dates = utcDatesBetween(from, today);
  const [meta, slackOwners] = await Promise.all([
    loadSessionMeta(),
    loadSlackSessionOwners(),
  ]);
  const rollups = new Map<string, DayRollup>();
  for (const date of dates) rollups.set(date, await cachedRollup(date));
  const usage = await piUsageForDates(dates);

  const codeRepos = new Set<string>();
  for (const m of meta.values())
    if (m.mode === "code" && m.branch && m.repo) codeRepos.add(m.repo);
  const repos = configuredRepos();
  const prFrom = prWindowStart(from, today);
  const prs = (
    await Promise.all(
      [...codeRepos].map((repoId) => {
        const ghRepo = repos[repoId]?.ghRepo;
        return ghRepo ? fetchRepoPrs(repoId, ghRepo, prFrom) : [];
      }),
    )
  ).flat();
  return foldWeeklyUsage({
    today,
    weeks,
    meta,
    slackOwners,
    rollups,
    usage,
    prs,
  });
}

// Served stale-while-revalidate like the daily summary: GitHub reads make a
// cold build slow, so a known summary returns at once while one rebuild runs.
const FRESH_MS = 5 * 60_000;
const STALE_SERVE_MS = 24 * 60 * 60_000;
const VERSION = 2;
const cache = new Map<number, { at: number; usage: WeeklyUsage }>();
const inflight = new Map<number, Promise<WeeklyUsage>>();

export function clampWeeks(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return WEEKLY_USAGE_DEFAULT_WEEKS;
  return Math.min(WEEKLY_USAGE_MAX_WEEKS, n);
}

export async function getWeeklyUsage(
  weeks = WEEKLY_USAGE_DEFAULT_WEEKS,
): Promise<WeeklyUsage> {
  weeks = clampWeeks(weeks);
  const diskName = `summary-weekly-v${VERSION}-${weeks}`;
  let cached = cache.get(weeks);
  if (!cached) {
    const disk = await readDiskCache<WeeklyUsage>(diskName);
    if (disk) cache.set(weeks, (cached = { at: disk.at, usage: disk.data }));
  }
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < FRESH_MS) return cached.usage;
  let build = inflight.get(weeks);
  if (!build) {
    build = buildWeeklyUsage(weeks)
      .then(async (usage) => {
        cache.set(weeks, { at: Date.now(), usage });
        await writeDiskCache(diskName, usage);
        return usage;
      })
      .finally(() => inflight.delete(weeks));
    inflight.set(weeks, build);
  }
  if (cached && age < STALE_SERVE_MS) {
    build.catch((e) => console.error("[analytics] weekly rebuild failed:", e));
    return cached.usage;
  }
  return build;
}
