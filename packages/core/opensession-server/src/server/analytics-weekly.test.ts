import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { TeamMember } from "./config";
import { __setIdentitiesForTest } from "./shared/user-mappings";
import type { AnalyticsPr, SessionMeta } from "./analytics";
import {
  emptyReviewAgg,
  emptyTokens,
  type DayRollup,
  type SessionAgg,
} from "./analytics-rollup";
import { emptyDay, type PiUsageDay } from "./pi-usage";
import { foldWeeklyUsage, weeklyWindowStart } from "./analytics-weekly";
import {
  modelProvider,
  renderWeeklyUsage,
  weekStart,
} from "../shared/usage-weekly";

const TEAM: TeamMember[] = [
  { name: "Alice Example", email: "alice@example.com", aliases: ["alice"] },
  { name: "Bob Example", email: "bob@example.com", aliases: ["bob"] },
];

function session(
  id: string,
  patch: Partial<SessionMeta> & { createdAt: string },
): SessionMeta {
  return {
    id,
    createdBy: "Alice",
    createdByLogin: "",
    mode: "code",
    model: "",
    branch: "",
    repo: null,
    automationName: null,
    goalId: null,
    parentSessionId: null,
    isReview: false,
    ...patch,
  };
}

function rollup(
  date: string,
  bySession: Record<string, Partial<SessionAgg>>,
  cancelled = 0,
): DayRollup {
  const rows: Record<string, SessionAgg> = {};
  let turns = 0;
  let errors = 0;
  for (const [id, s] of Object.entries(bySession)) {
    rows[id] = {
      kind: "prompt",
      turns: 0,
      output: 0,
      tokens: 0,
      costUsd: 0,
      errors: 0,
      ...s,
    };
    turns += rows[id]!.turns;
    errors += rows[id]!.errors;
  }
  return {
    date,
    turns,
    errors,
    cancelled,
    durationMs: 0,
    oneshots: 0,
    tokens: emptyTokens(),
    costUsd: 0,
    costedTurns: 0,
    legacyUsageTurns: 0,
    byModel: {},
    unknownModel: {},
    bySession: rows,
    review: emptyReviewAgg(),
  };
}

function usage(
  models: Array<{ model: string; costUsd: number; requests: number }>,
  bySession: Record<string, number>,
): PiUsageDay {
  const day = emptyDay();
  day.byModel = models.map((m) => ({
    ...m,
    input: 10,
    output: 5,
    cacheRead: 0,
    cacheWrite: 0,
  }));
  day.bySession = Object.fromEntries(
    Object.entries(bySession).map(([id, costUsd]) => [
      id,
      { requests: 1, output: 5, costUsd },
    ]),
  );
  day.costUsd = models.reduce((n, m) => n + m.costUsd, 0);
  day.requests = models.reduce((n, m) => n + m.requests, 0);
  day.totalTokens = models.length * 15;
  return day;
}

describe("weekly usage", () => {
  let restore: (() => void) | undefined;
  beforeAll(() => {
    restore = __setIdentitiesForTest(TEAM);
  });
  afterAll(() => restore?.());

  test("weeks start on Monday, UTC", () => {
    // 2026-12-04 is a Friday.
    expect(weekStart("2026-12-04")).toBe("2026-11-30");
    expect(weekStart("2026-11-30")).toBe("2026-11-30");
    expect(weekStart("2026-12-06")).toBe("2026-11-30");
    expect(weeklyWindowStart("2026-12-04", 2)).toBe("2026-11-23");
  });

  test("names the provider from the model", () => {
    expect(modelProvider("claude-opus-4-5")).toBe("Anthropic");
    expect(modelProvider("gpt-5.1-codex")).toBe("OpenAI");
    expect(modelProvider("gemini-3-pro")).toBe("Google");
    expect(modelProvider("mystery-1")).toBe("Other");
  });

  test("folds sessions, turns, failures, automations, PRs and cost per week", () => {
    const meta = new Map<string, SessionMeta>([
      [
        "bks-a1",
        session("bks-a1", {
          createdAt: "2026-11-24T09:00:00Z",
          branch: "alice-fix",
        }),
      ],
      [
        "bks-a2",
        session("bks-a2", { createdAt: "2026-12-01T09:00:00Z", mode: "ask" }),
      ],
      [
        "bks-b1",
        session("bks-b1", {
          createdAt: "2026-12-02T09:00:00Z",
          createdBy: "bob",
          mode: "scratch",
        }),
      ],
      [
        "bks-auto1",
        session("bks-auto1", {
          createdAt: "2026-12-02T03:00:00Z",
          createdBy: "Nightly (automation)",
          automationName: "Nightly",
        }),
      ],
      [
        "bks-auto2",
        session("bks-auto2", {
          createdAt: "2026-12-03T03:00:00Z",
          createdBy: "Nightly (automation)",
          automationName: "Nightly",
        }),
      ],
    ]);
    const rollups = new Map<string, DayRollup>([
      ["2026-11-24", rollup("2026-11-24", { "bks-a1": { turns: 4 } })],
      [
        "2026-12-02",
        rollup(
          "2026-12-02",
          {
            "bks-a1": { turns: 2, errors: 1 },
            "bks-a2": { turns: 3 },
            "bks-b1": { turns: 5 },
            "bks-auto1": { turns: 2, errors: 2, kind: "automation" },
            "slack-C1-1": { turns: 1, kind: "slack" },
          },
          1,
        ),
      ],
      [
        "2026-12-03",
        {
          ...rollup("2026-12-03", {
            "bks-auto2": { turns: 1, kind: "automation" },
            "bks-b1": { turns: 0, stuckTurns: 1, cancelledTurns: 1 },
          }),
          cancelledTurns: 1,
          stuckTurns: 1,
          failureReasons: { timeout: 2, auth: 3 },
          prompts: {
            "Alice\t": { web: 2, ios: 1 },
            "bob\t": { phone: 4 },
          },
          places: {
            "Alice\t": { roadmap: 2, analytics: 1 },
            "bob\t": { roadmap: 1 },
          },
        },
      ],
    ]);
    const usageDays = new Map<string, PiUsageDay>([
      [
        "2026-12-02",
        usage(
          [
            { model: "claude-opus-4-5", costUsd: 3, requests: 10 },
            { model: "gpt-5.1", costUsd: 1, requests: 4 },
          ],
          { "bks-a1": 1.5, "bks-b1": 2, "bks-auto1": 0.5 },
        ),
      ],
    ]);
    const prs: AnalyticsPr[] = [
      {
        repo: "acme",
        number: 7,
        title: "Fix",
        url: "https://example.test/pr/7",
        state: "MERGED",
        createdAt: "2026-11-25T10:00:00Z",
        mergedAt: "2026-12-01T10:00:00Z",
        headRefName: "alice-fix",
        byOpensession: false,
      },
      {
        repo: "acme",
        number: 8,
        title: "Other",
        url: "https://example.test/pr/8",
        state: "OPEN",
        createdAt: "2026-12-01T10:00:00Z",
        mergedAt: null,
        headRefName: "someone-else",
        byOpensession: false,
      },
    ];
    const result = foldWeeklyUsage({
      today: "2026-12-04",
      weeks: 2,
      meta,
      slackOwners: new Map(),
      rollups,
      usage: usageDays,
      prs,
    });
    expect(result.weeks.map((w) => [w.week, w.to, w.partial])).toEqual([
      ["2026-11-23", "2026-11-29", false],
      ["2026-11-30", "2026-12-04", true],
    ]);
    const [last, current] = result.weeks;
    expect(last!.totals.turns).toBe(4);
    expect(last!.totals.prsOpened).toBe(1);
    expect(last!.totals.prsMerged).toBe(0);
    expect(last!.people.map((p) => [p.name, p.sessionsStarted])).toEqual([
      ["Alice", 1],
    ]);
    expect(last!.totals.unmeasuredDays).toBe(7);

    const t = current!.totals;
    expect(t.sessionsStarted).toBe(4);
    expect(t.sessionsByMode).toEqual({ code: 2, ask: 1, scratch: 1, other: 0 });
    expect(t.turns).toBe(14);
    expect(t.turnsByMode).toEqual({ code: 5, ask: 3, scratch: 5, other: 1 });
    expect(t.failedTurns).toBe(3);
    expect(t.failedPer100).toBe(21.4);
    expect(t.cancelled).toBe(1);
    expect(t.automationRuns).toBe(2);
    expect(t.failedAutomationRuns).toBe(1);
    expect(t.prsMerged).toBe(1);
    expect(t.costUsd).toBe(4);
    expect(t.activePeople).toBe(2);

    const alice = current!.people.find((p) => p.name === "Alice")!;
    expect(alice).toMatchObject({
      sessionsStarted: 1,
      turns: 5,
      failedTurns: 1,
      failedPer100: 20,
      prsMerged: 1,
      costUsd: 1.5,
    });
    expect(current!.people.find((p) => p.name === "Bob")).toMatchObject({
      sessionsByMode: { code: 0, ask: 0, scratch: 1, other: 0 },
      costUsd: 2,
    });
    // A Slack thread with no known author is kept, last, and not a person.
    expect(current!.people.at(-1)).toMatchObject({
      name: "Slack",
      unattributed: true,
      turns: 1,
    });
    expect(current!.automations).toEqual([
      {
        name: "Nightly",
        runs: 2,
        failedRuns: 1,
        turns: 3,
        failedTurns: 2,
        costUsd: 0.5,
      },
    ]);
    expect(current!.providers.map((p) => [p.provider, p.costUsd])).toEqual([
      ["Anthropic", 3],
      ["OpenAI", 1],
    ]);

    expect(t.cancelledTurns).toBe(1);
    expect(t.stuckTurns).toBe(1);
    expect(t.failureReasons).toEqual([
      { reason: "auth", turns: 3 },
      { reason: "timeout", turns: 2 },
    ]);
    expect(t.messagesByApp).toEqual({
      web: 2,
      phone: 4,
      mac: 0,
      ios: 1,
      slack: 1,
      api: 0,
    });
    expect(current!.places).toEqual([
      { place: "roadmap", opens: 3, people: 2 },
      { place: "analytics", opens: 1, people: 1 },
    ]);
    expect(alice.places).toEqual({ roadmap: 2, analytics: 1 });
    expect(alice.messagesByApp.web).toBe(2);
    expect(current!.people.find((p) => p.name === "Bob")).toMatchObject({
      stuckTurns: 1,
      cancelledTurns: 1,
      messagesByApp: { phone: 4 },
    });

    const textOut = renderWeeklyUsage(result);
    expect(textOut.indexOf("Week of 2026-11-30")).toBeLessThan(
      textOut.indexOf("Week of 2026-11-23"),
    );
    expect(textOut).toContain("Automation runs: 2, 1 with a failed turn");
    expect(textOut).toContain("Why turns failed: Sign-in or credential 3");
    expect(textOut).toContain("Places opened: Roadmap 3 (2 people)");
    expect(renderWeeklyUsage(result, { person: "bob" })).toContain(
      "Bob: 1 sessions started (1 scratch)",
    );
  });
});
