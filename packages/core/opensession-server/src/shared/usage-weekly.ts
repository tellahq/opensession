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

/** Where a message came from: an app a person typed in, or a Slack thread. */
export const USAGE_APPS = [
  "web",
  "phone",
  "mac",
  "ios",
  "slack",
  "api",
] as const;
export type UsageApp = (typeof USAGE_APPS)[number];

export const USAGE_APP_LABELS: Record<UsageApp, string> = {
  web: "Web",
  phone: "Phone web",
  mac: "Mac app",
  ios: "iPhone app",
  slack: "Slack",
  api: "API and terminal",
};

export const FAILURE_REASONS = [
  "rate_limit",
  "auth",
  "timeout",
  "context",
  "network",
  "workspace",
  "engine",
  "other",
] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

export const FAILURE_REASON_LABELS: Record<FailureReason, string> = {
  rate_limit: "Rate or usage limit",
  auth: "Sign-in or credential",
  timeout: "Timed out",
  context: "Conversation too long",
  network: "Network or provider down",
  workspace: "Workspace or sandbox",
  engine: "Engine crashed",
  other: "Other",
};

/** The day apps, failure reasons, stuck turns and places started being
 *  counted. Weeks before it show none of them. */
export const DETAIL_COUNTING_START = "2026-12-04";

const PLACE_LABELS: Record<string, string> = {
  sessions: "Sessions",
  channels: "Channels",
  team: "Team",
  support: "Support",
  desk: "Desk",
  library: "Library home",
  prs: "Pull requests",
  issues: "Issues",
  reports: "Reports",
  databases: "Databases",
  analytics: "Analytics",
  chartmogul: "ChartMogul",
  posthog: "PostHog",
  meetings: "Meetings",
  roadmap: "Roadmap",
  automations: "Automations",
  goals: "Goals",
  security: "Security",
  reviews: "Reviews",
  settings: "Settings",
};

export function placeLabel(place: string): string {
  if (PLACE_LABELS[place]) return PLACE_LABELS[place]!;
  const words = place.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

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
  /** Turns the person stopped. Counted from DETAIL_COUNTING_START. */
  cancelledTurns: number;
  /** Turns a timeout ended or a restart had to recover. Counted from
   *  DETAIL_COUNTING_START. */
  stuckTurns: number;
  /** Messages sent, by the app they came from (Slack: turns a Slack
   *  message started). Counted from DETAIL_COUNTING_START. */
  messagesByApp: Record<UsageApp, number>;
  /** Pull requests opened and merged from this owner's code sessions. */
  prsOpened: number;
  prsMerged: number;
  /** Model cost at API list price. Nothing is billed per token, so this is
   *  comparable value, not spend. */
  costUsd: number;
}

export interface UsagePerson extends UsageCounts {
  name: string;
  /** Places this person opened, by place key. */
  places: Record<string, number>;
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

export interface UsagePlace {
  place: string;
  opens: number;
  /** People who opened it at least once in the week. */
  people: number;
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
    /** Cancelled engine attempts, the stop count before turn-level
     *  counting. cancelledTurns is the exact figure from
     *  DETAIL_COUNTING_START on. */
    cancelled: number;
    /** Failed turns by reason, most common first. */
    failureReasons: Array<{ reason: FailureReason; turns: number }>;
    requests: number;
    totalTokens: number;
    /** Days whose model usage is no longer retained: cost reads low. */
    unmeasuredDays: number;
  };
  /** People first by turns; surface rows (Slack with no author) last. */
  people: UsagePerson[];
  automations: UsageAutomation[];
  /** Places opened, most opened first. */
  places: UsagePlace[];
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

export function emptyAppCounts(): Record<UsageApp, number> {
  return { web: 0, phone: 0, mac: 0, ios: 0, slack: 0, api: 0 };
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
    cancelledTurns: 0,
    stuckTurns: 0,
    messagesByApp: emptyAppCounts(),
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
  const apps = (m: Record<UsageApp, number>) =>
    USAGE_APPS.filter((k) => m[k] > 0)
      .map((k) => `${m[k]} ${USAGE_APP_LABELS[k]}`)
      .join(", ") || "none";
  const modes = (m: Record<UsageMode, number>) =>
    USAGE_MODES.filter((k) => m[k] > 0)
      .map((k) => `${m[k]} ${k}`)
      .join(", ") || "none";
  const who = opts.person?.trim().toLowerCase();
  const lines: string[] = [];
  for (const w of [...usage.weeks].reverse()) {
    const t = w.totals;
    const counted = w.to >= DETAIL_COUNTING_START;
    lines.push(
      `## Week of ${w.week}${w.partial ? ` (through ${w.to}, in progress)` : ""}`,
    );
    if (!who) {
      lines.push(
        `- People active: ${t.activePeople}`,
        `- Sessions started: ${t.sessionsStarted} (${modes(t.sessionsByMode)}); active: ${t.activeSessions}`,
        `- Turns: ${t.turns} (${modes(t.turnsByMode)}); failed: ${t.failedTurns} (${rate(t.failedPer100)} per 100); cancelled: ${counted ? t.cancelledTurns : `${t.cancelled} attempts`}; stuck: ${counted ? t.stuckTurns : "not counted"}`,
        `- Automation runs: ${t.automationRuns}, ${t.failedAutomationRuns} with a failed turn`,
        `- PRs from sessions: ${t.prsOpened} opened, ${t.prsMerged} merged`,
        `- Cost at list price: ${usd(t.costUsd)} over ${t.requests} model requests${t.unmeasuredDays ? ` (${t.unmeasuredDays} day(s) unmeasured)` : ""}`,
      );
      if (t.failureReasons.length)
        lines.push(
          `- Why turns failed: ${t.failureReasons.map((r) => `${FAILURE_REASON_LABELS[r.reason]} ${r.turns}`).join(", ")}`,
        );
      if (counted) lines.push(`- Messages by app: ${apps(t.messagesByApp)}`);
      if (w.places.length)
        lines.push(
          `- Places opened: ${w.places
            .slice(0, 10)
            .map(
              (p) => `${placeLabel(p.place)} ${p.opens} (${p.people} people)`,
            )
            .join(", ")}`,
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
        `- ${p.name}${p.unattributed ? " (no person recorded)" : ""}: ${p.sessionsStarted} sessions started (${modes(p.sessionsByMode)}), ${p.turns} turns, ${p.failedTurns} failed (${rate(p.failedPer100)} per 100)${counted ? `, ${p.stuckTurns} stuck, messages from ${apps(p.messagesByApp)}` : ""}, PRs ${p.prsOpened} opened / ${p.prsMerged} merged, ${usd(p.costUsd)}${
          Object.keys(p.places).length
            ? `, opened ${Object.entries(p.places)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([k, n]) => `${placeLabel(k)} ${n}`)
                .join(", ")}`
            : ""
        }`,
      );
    lines.push("");
  }
  lines.push(
    `Notes: weeks run Monday to Sunday, UTC. Cost is at API list price, not spend. A failed automation run is one with a failed turn. A stuck turn is one a timeout ended or a restart had to recover. Apps, failure reasons, stuck and cancelled turns, and places opened are counted from ${DETAIL_COUNTING_START}.`,
  );
  return lines.join("\n");
}
