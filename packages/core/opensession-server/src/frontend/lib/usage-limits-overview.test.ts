import { describe, expect, test } from "bun:test";
import type { AccountLimit } from "./account-limits";
import type { ProviderAccountOption } from "./api";
import {
  modelLimitSummary,
  tightestProvider,
  usageLimitsOverview,
} from "./usage-limits-overview";

const NOW = Date.parse("2026-09-03T20:40:00Z");
const inHours = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

const account = (
  over: Partial<ProviderAccountOption> & Pick<ProviderAccountOption, "id">,
): ProviderAccountOption => ({
  name: over.id,
  provider: "claude",
  usable: true,
  ...over,
});

const week = (used: number, scope?: string): AccountLimit => {
  const limit: AccountLimit = {
    utilization: used,
    resetsAt: inHours(48),
    weekly: true,
  };
  if (scope) limit.scope = scope;
  return limit;
};

describe("usageLimitsOverview", () => {
  test("a provider's figure is its pool's mean weekly share left", () => {
    const [claude] = usageLimitsOverview(
      [
        account({ id: "a", limits: [week(40), week(5, "Fable")] }),
        account({ id: "b", limits: [week(80)] }),
      ],
      "kent",
      NOW,
    );
    // (60 + 20) / 2; the Fable cap stops one model, not the pool.
    expect(claude?.remaining).toBe(40);
    expect(claude?.accounts[0]?.rows.map((r) => r.scope)).toEqual([
      undefined,
      "Fable",
    ]);
  });

  test("only accounts the viewer can run on, their own first", () => {
    const [claude] = usageLimitsOverview(
      [
        account({ id: "pool", limits: [week(10)] }),
        account({ id: "theirs", owner: "someone", limits: [week(99)] }),
        account({ id: "mine", owner: "kent", limits: [week(0)] }),
      ],
      "kent",
      NOW,
    );
    expect(claude?.accounts.map((a) => a.accountId)).toEqual(["mine", "pool"]);
    expect(claude?.remaining).toBe(95);
  });

  test("a used-up account counts as empty; unknown usage is left out", () => {
    const [claude] = usageLimitsOverview(
      [
        account({ id: "out", usable: false, limits: [week(20)] }),
        account({ id: "fresh", limits: [week(0)] }),
        account({ id: "unknown" }),
      ],
      "kent",
      NOW,
    );
    expect(claude?.remaining).toBe(50);
  });

  test("providers without accounts are skipped, unknown ones read null", () => {
    const summaries = usageLimitsOverview(
      [
        account({ id: "c", limits: [week(95)] }),
        account({ id: "x", provider: "xai" }),
      ],
      "kent",
      NOW,
    );
    expect(summaries.map((s) => [s.label, s.remaining, s.tone])).toEqual([
      ["Claude", 5, "low"],
      ["xAI", null, "ok"],
    ]);
    expect(tightestProvider(summaries)?.provider).toBe("claude");
  });
});

describe("modelLimitSummary", () => {
  const accounts = [
    account({ id: "a", limits: [week(40), week(90, "Fable")] }),
    account({ id: "b", limits: [week(20), week(50, "Fable")] }),
    account({ id: "c", usable: false, limits: [week(100)] }),
  ];

  test("a model with its own weekly cap reads that cap", () => {
    // (10 + 50 + 0) / 3
    expect(
      modelLimitSummary(accounts, "kent", "claude", "claude-fable-4-8", NOW),
    ).toEqual({ remaining: 20, tone: "warn" });
  });

  test("another model reads the account-wide week", () => {
    // (60 + 80 + 0) / 3
    expect(
      modelLimitSummary(accounts, "kent", "claude", "claude-sonnet-5", NOW),
    ).toEqual({ remaining: 47, tone: "ok" });
  });

  test("no account of that provider: nothing to show", () => {
    expect(
      modelLimitSummary(accounts, "kent", "codex", "gpt-5.6", NOW),
    ).toBeUndefined();
  });
});
