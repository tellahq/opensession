/**
 * Weekly usage numbers: per week (Monday to Sunday, UTC) and per person,
 * what Open Session was used for, where turns failed, and what it cost.
 * Built by src/server/analytics-weekly.ts from counts the server already
 * keeps; shown in Library → Analytics → Weekly and read by agents through
 * the roadmap's usage_numbers tool.
 */

export const USAGE_MODES = ["code", "ask", "scratch", "other"] as const;
/** A session's mode; "other" is work with no Open Session record behind it
 *  (a Slack thread, a session since removed). */
export type UsageMode = (typeof USAGE_MODES)[number];

export const USAGE_MODE_LABELS: Record<UsageMode, string> = {
  code: "Code",
  ask: "Ask",
  scratch: "Scratch",
  other: "Other",
};

export interface UsageCounts {
  /** Sessions this owner started in the week. */
  sessionsStarted: number;
  sessionsByMode: Record<UsageMode, number>;
  /** Sessions with at least one turn in the week. */
  activeSessions: number;
  turns: number;
  turnsByMode: Record<UsageMode, number>;
  failedTurns: number;
  /** Failed turns per 100 turns; null with no turns. */
  failedPer100: number | null;
  /** Pull requests opened and merged from this owner's code sessions. */
  prsOpened: number;
  prsMerged: number;
  /** Model cost at API list price. Nothing is billed per token, so this is
   *  comparable value, not spend. */
  costUsd: number;
}

export interface UsagePerson extends UsageCounts {
  name: string;
  /** Work that names no person (a Slack thread with no known author). */
  unattributed?: boolean;
}

export interface UsageAutomation {
  name: string;
  /** Sessions the automation started in the week. */
  runs: number;
  /** Of those runs, the ones with a failed turn. */
  failedRuns: number;
  turns: number;
  failedTurns: number;
  costUsd: number;
}

export interface UsageModel {
  model: string;
  /** Model maker, read from the model name: Anthropic, OpenAI, Google, … */
  provider: string;
  requests: number;
  totalTokens: number;
  costUsd: number;
}

export interface UsageProvider {
  provider: string;
  requests: number;
  totalTokens: number;
  costUsd: number;
}

export interface UsageWeek {
  /** The week's Monday (UTC). */
  week: string;
  /** Its last counted day: Sunday, or today for the current week. */
  to: string;
  partial: boolean;
  totals: UsageCounts & {
    activePeople: number;
    automationRuns: number;
    failedAutomationRuns: number;
    /** Cancelled engine attempts. Close to cancelled turns, not equal. */
    cancelled: number;
    requests: number;
    totalTokens: number;
    /** Days whose model usage is no longer retained: cost reads low. */
    unmeasuredDays: number;
  };
  /** People first by turns; surface rows (Slack with no author) last. */
  people: UsagePerson[];
  automations: UsageAutomation[];
  providers: UsageProvider[];
  models: UsageModel[];
}

export interface WeeklyUsage {
  generatedAt: string;
  /** Oldest first. */
  weeks: UsageWeek[];
}

export const WEEKLY_USAGE_DEFAULT_WEEKS = 8;
export const WEEKLY_USAGE_MAX_WEEKS = 26;

export function emptyModeCounts(): Record<UsageMode, number> {
  return { code: 0, ask: 0, scratch: 0, other: 0 };
}

export function emptyUsageCounts(): UsageCounts {
  return {
    sessionsStarted: 0,
    sessionsByMode: emptyModeCounts(),
    activeSessions: 0,
    turns: 0,
    turnsByMode: emptyModeCounts(),
    failedTurns: 0,
    failedPer100: null,
    prsOpened: 0,
    prsMerged: 0,
    costUsd: 0,
  };
}

export function failedPer100(failed: number, turns: number): number | null {
  return turns > 0 ? Math.round((1000 * failed) / turns) / 10 : null;
}

/** The Monday (UTC) of the week a date falls in. */
export function weekStart(date: string): string {
  const t = new Date(`${date}T00:00:00Z`);
  const back = (t.getUTCDay() + 6) % 7;
  return new Date(t.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/** Who makes a model, from its name. Pi runs every model, so the provider
 *  is the split that tells engines apart. */
export function modelProvider(model: string): string {
  const m = model.toLowerCase();
  if (/claude|opus|sonnet|haiku/.test(m)) return "Anthropic";
  if (/^(gpt|o\d|codex|chatgpt)|codex/.test(m)) return "OpenAI";
  if (/gemini|gemma/.test(m)) return "Google";
  if (/grok/.test(m)) return "xAI";
  if (/deepseek/.test(m)) return "DeepSeek";
  if (/kimi|moonshot/.test(m)) return "Moonshot";
  if (/glm|zai|z-ai/.test(m)) return "Zhipu";
  if (/qwen/.test(m)) return "Alibaba";
  if (/mistral|codestral|devstral/.test(m)) return "Mistral";
  return "Other";
}

/** A short plain-text summary of the newest weeks, for agents and the
 *  roadmap's weekly update. */
export function renderWeeklyUsage(
  usage: WeeklyUsage,
  opts: { person?: string; peopleLimit?: number } = {},
): string {
  const usd = (n: number) => `$${n.toFixed(n >= 100 ? 0 : 2)}`;
  const rate = (n: number | null) => (n === null ? "–" : `${n}`);
  const modes = (m: Record<UsageMode, number>) =>
    USAGE_MODES.filter((k) => m[k] > 0)
      .map((k) => `${m[k]} ${k}`)
      .join(", ") || "none";
  const who = opts.person?.trim().toLowerCase();
  const lines: string[] = [];
  for (const w of [...usage.weeks].reverse()) {
    const t = w.totals;
    lines.push(
      `## Week of ${w.week}${w.partial ? ` (through ${w.to}, in progress)` : ""}`,
    );
    if (!who) {
      lines.push(
        `- People active: ${t.activePeople}`,
        `- Sessions started: ${t.sessionsStarted} (${modes(t.sessionsByMode)}); active: ${t.activeSessions}`,
        `- Turns: ${t.turns} (${modes(t.turnsByMode)}); failed: ${t.failedTurns} (${rate(t.failedPer100)} per 100); cancelled attempts: ${t.cancelled}`,
        `- Automation runs: ${t.automationRuns}, ${t.failedAutomationRuns} with a failed turn`,
        `- PRs from sessions: ${t.prsOpened} opened, ${t.prsMerged} merged`,
        `- Cost at list price: ${usd(t.costUsd)} over ${t.requests} model requests${t.unmeasuredDays ? ` (${t.unmeasuredDays} day(s) unmeasured)` : ""}`,
      );
      if (w.providers.length)
        lines.push(
          `- By provider: ${w.providers.map((p) => `${p.provider} ${usd(p.costUsd)}`).join(", ")}`,
        );
      if (w.models.length)
        lines.push(
          `- Top models: ${w.models
            .slice(0, 5)
            .map((m) => `${m.model} ${usd(m.costUsd)} (${m.requests} req)`)
            .join(", ")}`,
        );
      const failing = w.automations.filter((a) => a.failedRuns > 0).slice(0, 5);
      if (failing.length)
        lines.push(
          `- Automations with failed runs: ${failing.map((a) => `${a.name} ${a.failedRuns}/${a.runs}`).join(", ")}`,
        );
    }
    const people = w.people.filter((p) => !who || p.name.toLowerCase() === who);
    if (who && !people.length) lines.push("- No activity.");
    for (const p of people.slice(0, opts.peopleLimit ?? 12))
      lines.push(
        `- ${p.name}${p.unattributed ? " (no person recorded)" : ""}: ${p.sessionsStarted} sessions started (${modes(p.sessionsByMode)}), ${p.turns} turns, ${p.failedTurns} failed (${rate(p.failedPer100)} per 100), PRs ${p.prsOpened} opened / ${p.prsMerged} merged, ${usd(p.costUsd)}`,
      );
    lines.push("");
  }
  lines.push(
    "Notes: weeks run Monday to Sunday, UTC. Cost is at API list price, not spend. A failed automation run is one with a failed turn. Clients, failure reasons and places opened are not counted yet.",
  );
  return lines.join("\n");
}
