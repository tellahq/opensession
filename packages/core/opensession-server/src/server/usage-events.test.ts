import { describe, expect, test } from "bun:test";
import { rollupAuditContents } from "./analytics-rollup";
import { appFromUserAgent, failureReason, isUsagePlace } from "./usage-events";

describe("usage events", () => {
  test("names the app from the user agent", () => {
    expect(
      appFromUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      ),
    ).toBe("web");
    expect(
      appFromUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("phone");
    expect(
      appFromUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) OpenSession/1.0 Chrome/140.0 Electron/38.0.0 Safari/537.36",
      ),
    ).toBe("mac");
    expect(appFromUserAgent("OS1/42 CFNetwork/3826.500.1 Darwin/25.0.0")).toBe(
      "ios",
    );
    expect(appFromUserAgent("curl/8.5.0")).toBe("api");
    expect(appFromUserAgent(undefined)).toBe("api");
  });

  test("sorts failure text into reasons", () => {
    expect(failureReason("429 Too Many Requests")).toBe("rate_limit");
    expect(failureReason("The model provider is overloaded")).toBe(
      "rate_limit",
    );
    expect(failureReason("invalid_grant: rule revoked")).toBe("auth");
    expect(failureReason("prompt is too long: 210000 tokens")).toBe("context");
    expect(failureReason("Turn timed out after 30 minutes")).toBe("timeout");
    expect(failureReason("fetch failed: ECONNRESET")).toBe("network");
    expect(failureReason("Sandbox could not be provisioned")).toBe("workspace");
    expect(failureReason("engine exited with code 137")).toBe("engine");
    expect(failureReason("Something odd")).toBe("other");
    expect(failureReason(null)).toBe("other");
  });

  test("accepts only short lowercase place keys", () => {
    expect(isUsagePlace("analytics")).toBe(true);
    expect(isUsagePlace("mcp-servers")).toBe(true);
    expect(isUsagePlace("Analytics")).toBe(false);
    expect(isUsagePlace("a".repeat(41))).toBe(false);
    expect(isUsagePlace(7)).toBe(false);
  });

  test("the rollup counts prompts, places, stops, stuck turns and reasons", () => {
    const line = (fields: Record<string, unknown>) =>
      JSON.stringify({ time: "2026-12-04T10:00:00.000Z", ...fields });
    const r = rollupAuditContents(
      "2026-12-04",
      [
        line({
          msg: "prompt_sent",
          session_id: "bks-a",
          user: "Alice",
          login: "alice",
          app: "web",
        }),
        line({
          msg: "prompt_sent",
          session_id: "bks-a",
          user: "Alice",
          login: "alice",
          app: "ios",
        }),
        line({
          msg: "place_opened",
          place: "roadmap",
          user: "Alice",
          login: "alice",
          app: "web",
        }),
        line({
          kind: "session_turn_metric",
          session_id: "bks-a",
          outcome: "ok",
          cancelled: true,
        }),
        line({
          kind: "session_turn_metric",
          session_id: "bks-a",
          outcome: "failed",
          cancelled: false,
          failure_reason: "timeout",
        }),
        line({
          kind: "session_turn_metric",
          session_id: "bks-a",
          outcome: "failed",
          cancelled: false,
          recovered: true,
          failure_reason: "auth",
        }),
        // Before turn-level counting: no cancelled flag.
        line({
          kind: "session_turn_metric",
          session_id: "bks-a",
          outcome: "ok",
        }),
      ].join("\n"),
    );
    expect(r.prompts).toEqual({ "Alice\talice": { web: 1, ios: 1 } });
    expect(r.places).toEqual({ "Alice\talice": { roadmap: 1 } });
    expect(r.turns).toBe(4);
    expect(r.detailedTurns).toBe(3);
    expect(r.cancelledTurns).toBe(1);
    expect(r.stuckTurns).toBe(2);
    expect(r.failureReasons).toEqual({ timeout: 1, auth: 1 });
    expect(r.bySession["bks-a"]).toMatchObject({
      turns: 4,
      errors: 2,
      cancelledTurns: 1,
      stuckTurns: 2,
    });
  });
});
