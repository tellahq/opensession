import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { UnifiedSession } from "../../lib/types";
import { ThreadCardSummary } from "./ThreadCards";
import { stepLabel } from "./useThreadActivity";

function thread(overrides: Partial<UnifiedSession> = {}): UnifiedSession {
  return {
    id: "review-thread",
    source: "opensession",
    startedBy: null,
    branch: null,
    worktreeDir: null,
    title: "Review changes",
    lastActivity: "2026-11-17T10:00:00Z",
    createdAt: "2026-11-17T09:00:00Z",
    isRunning: false,
    mode: "ask",
    ...overrides,
  };
}

const render = (
  overrides: Partial<UnifiedSession> = {},
  activity: string | null = null,
) =>
  renderToStaticMarkup(
    <ThreadCardSummary thread={thread(overrides)} activity={activity} />,
  );

describe("thread cards under a turn", () => {
  test("shows the title and one outcome instead of Idle and Answered", () => {
    const html = render();
    expect(html).toContain("Review changes");
    expect(html).toContain("Answered");
    expect(html).not.toContain("Idle");
  });

  test("working appears once and respects reduced motion", () => {
    const html = render({ isRunning: true });
    expect(html.match(/\bWorking/g)).toHaveLength(1);
    expect(html).toContain("thread-classes__threadStyles.dotWorking");
  });

  test("a working thread says which step it is on", () => {
    const html = render({ isRunning: true }, "Editing checkout.ts");
    expect(html).toContain("Working");
    expect(html).toContain("Editing checkout.ts");
  });

  test("a settled thread drops a stale step", () => {
    const html = render({}, "Editing checkout.ts");
    expect(html).toContain("Answered");
    expect(html).not.toContain("Editing checkout.ts");
  });

  test("preserves blockers and failure status", () => {
    const waiting = render({ waitingForInput: true });
    expect(waiting).toContain("Waiting for an answer");
    expect(waiting).toContain("ThreadCards__styles.blocked");
    expect(
      render({
        lastRunError: {
          message: "The check failed",
          at: "2026-11-17T10:00:00Z",
        },
      }),
    ).toContain("Run failed");
  });

  test("keeps pull request readiness without repeating a generic state", () => {
    const html = render({ prState: "OPEN", prNumber: 42 });
    expect(html).toContain("#42 open");
    expect(html).not.toContain("Ready to ship");
  });

  test("keeps a merged outcome without an extra Shipped label", () => {
    const html = render({ prState: "MERGED", prNumber: 42 });
    expect(html).toContain("Merged #42");
    expect(html).not.toContain("Shipped");
  });

  test("a goal between rounds says so, with a target instead of a robot", () => {
    const html = render({ goalId: "goal-1", mode: "code" });
    expect(html).toContain("Goal, between rounds");
    expect(html).not.toContain("Idle");
  });
});

describe("a working thread's step", () => {
  test("names an MCP call instead of dumping its arguments", () => {
    expect(
      stepLabel("mcp__opensession-keychain__run_with_credential", {
        service: "acme-preview",
        kind: "api",
        host: "preview.example.test",
      }),
    ).toBe("Run with credential");
    expect(
      stepLabel("mcp_call", {
        name: "opensession-keychain_run_with_credential",
        arguments: { service: "acme-preview" },
      }),
    ).toBe("Run with credential");
  });

  test("says what a file or command step does", () => {
    expect(stepLabel("Read", { file_path: "/repo/src/upload.ts" })).toBe(
      "Reading upload.ts",
    );
    expect(stepLabel("edit", { path: "src/a/b.tsx" })).toBe("Editing b.tsx");
    expect(stepLabel("Bash", { command: "git status --short" })).toBe(
      "Running a command",
    );
    expect(
      stepLabel("Bash", { command: "bun test", description: "Run the tests" }),
    ).toBe("Run the tests");
    expect(stepLabel("Grep", { pattern: "retry" })).toBe("Searching the code");
    expect(
      stepLabel("WebFetch", { url: "https://www.example.test/docs" }),
    ).toBe("Reading example.test");
  });
});
