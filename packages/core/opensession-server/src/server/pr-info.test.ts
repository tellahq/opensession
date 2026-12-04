import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { getConfigAsync } from "./config";
import { PR_DIFF_CACHE_LIMITS } from "./bounded-cache";
import {
  __prDiffCacheForTest,
  __withEmbeddableForTest,
  cachedPrDetailsForSession,
  ghApiErrorMessage,
  isNoPrError,
  knownPrNumberForBranch,
  latestWorkflowChecks,
  mergePrArgs,
  shortMergeError,
  notePrNumberForBranch,
  parseAutoMerge,
  parsePrFileLines,
  prApiErrorMessage,
  reconcilePrDetails,
  seedPrDiff,
  type PrDetails,
  prDetailsSnapshot,
  previewUnlockAllowed,
} from "./pr-info";
import type { UnifiedSession } from "./types";

describe("branch to PR number memo", () => {
  const repo = "tellahq/pr-info-memo-test";

  test("remembers an open PR and forgets it once it is not open", () => {
    notePrNumberForBranch(repo, "feature", 41, "OPEN");
    expect(knownPrNumberForBranch(repo, "feature")).toBe(41);
    notePrNumberForBranch(repo, "feature", 41, "MERGED");
    expect(knownPrNumberForBranch(repo, "feature")).toBeUndefined();
  });

  test("never memoizes a malformed number", () => {
    notePrNumberForBranch(repo, "odd", "41", "OPEN");
    expect(knownPrNumberForBranch(repo, "odd")).toBeUndefined();
  });

  test("keys by repository so a shared branch name cannot collide", () => {
    notePrNumberForBranch(repo, "shared", 7, "OPEN");
    expect(knownPrNumberForBranch("tellahq/other", "shared")).toBeUndefined();
  });
});

describe("isNoPrError", () => {
  test("only accepts GitHub's explicit no-PR response", () => {
    expect(isNoPrError('no pull requests found for branch "missing"')).toBe(
      true,
    );
    expect(
      isNoPrError("Could not resolve to a PullRequest with the number of 999"),
    ).toBe(true);
    expect(isNoPrError("Could not resolve host: api.github.com")).toBe(false);
    expect(
      isNoPrError(
        "Could not resolve to a Repository with the name 'owner/repo'",
      ),
    ).toBe(false);
  });
});

describe("prApiErrorMessage", () => {
  test("explains GitHub rate limits without exposing CLI output", () => {
    expect(
      prApiErrorMessage(
        "GraphQL: API rate limit already exceeded for user ID 123",
      ),
    ).toBe(
      "GitHub's API rate limit has been reached. Try again after it resets.",
    );
  });

  test("explains authentication failures", () => {
    expect(prApiErrorMessage("HTTP 401: Bad credentials")).toBe(
      "GitHub authentication failed. Check the GitHub connection.",
    );
  });

  test("keeps unknown upstream failures generic", () => {
    expect(prApiErrorMessage("stream error: INTERNAL_ERROR")).toBe(
      "GitHub's pull request API is unavailable right now.",
    );
  });
});

describe("latestWorkflowChecks", () => {
  test("keeps only the newest run of a workflow job", () => {
    const checks = latestWorkflowChecks([
      {
        name: "Deploy",
        workflowName: "Preview",
        status: "COMPLETED",
        conclusion: "FAILURE",
        startedAt: "2026-08-04T15:50:53Z",
      },
      {
        name: "Deploy",
        workflowName: "Preview",
        status: "COMPLETED",
        conclusion: "SUCCESS",
        startedAt: "2026-08-10T10:11:27Z",
      },
    ]);

    expect(checks).toHaveLength(1);
    expect(checks[0]?.conclusion).toBe("SUCCESS");
  });

  test("does not combine commit status contexts", () => {
    const checks = latestWorkflowChecks([
      { name: "Vercel", status: "COMPLETED", conclusion: "SUCCESS" },
      { name: "Vercel", status: "COMPLETED", conclusion: "SUCCESS" },
    ]);

    expect(checks).toHaveLength(2);
  });
});

describe("cached session PR details", () => {
  const session = {
    repo: "tella-fusion",
    branch: "feature",
    prNumber: 5016,
    prUrl: "https://github.com/tellahq/tella-fusion/pull/5016",
    prState: "MERGED",
    prTitle: "Merged feature",
    prAdditions: 10,
    prDeletions: 2,
    prs: [
      {
        repo: "tella-fusion",
        branch: "feature",
        source: "primary",
        number: 5016,
        url: "https://github.com/tellahq/tella-fusion/pull/5016",
        state: "MERGED",
        title: "Merged feature",
      },
      {
        repo: "shared-infra",
        branch: "infra-feature",
        source: "attached",
      },
    ],
  } as UnifiedSession;

  test("serves the known merged PR when the detail query is unavailable", () => {
    const fallback = cachedPrDetailsForSession(
      session,
      "tella-fusion",
      "feature",
    );

    expect(fallback?.state).toBe("MERGED");
    expect(fallback?.number).toBe(5016);
    expect(fallback?.headRefName).toBe("feature");
  });

  test("does not invent a PR for a bare attached branch", () => {
    expect(
      cachedPrDetailsForSession(session, "shared-infra", "infra-feature"),
    ).toBeNull();
  });

  test("keeps irreversible merged state over stale OPEN details", () => {
    const fallback = cachedPrDetailsForSession(
      session,
      "tella-fusion",
      "feature",
    )!;
    const stale = { ...fallback, state: "OPEN" } as PrDetails;

    expect(reconcilePrDetails(stale, fallback)?.state).toBe("MERGED");
    expect(reconcilePrDetails(stale, fallback)?.isDraft).toBe(false);
  });

  test("does not synthesize actionable details for an open PR", () => {
    expect(
      cachedPrDetailsForSession(
        { ...session, prState: "OPEN", prs: undefined } as UnifiedSession,
        "tella-fusion",
        "feature",
      ),
    ).toBeNull();
  });
});

describe("ghApiErrorMessage", () => {
  // Verbatim bodies from POST /pulls/{n}/reviews, whose stderr line is only
  // ever "gh: Unprocessable Entity (HTTP 422)".
  const bareStderr = "gh: Unprocessable Entity (HTTP 422)\n";

  test("recovers the reason gh drops, and says what to do about it", () => {
    expect(
      ghApiErrorMessage(
        '{"message":"Unprocessable Entity","errors":["Line could not be resolved"],"status":"422"}',
        bareStderr,
        "gh api failed",
      ),
    ).toBe(
      "Line could not be resolved. The comment no longer matches the PR's current diff. Reload the diff and add it again.",
    );
    expect(
      ghApiErrorMessage(
        '{"message":"Unprocessable Entity","errors":["Path could not be resolved"],"status":"422"}',
        bareStderr,
        "gh api failed",
      ),
    ).toContain("Path could not be resolved.");
  });

  test("keeps a message that carries information, and object-shaped errors", () => {
    expect(
      ghApiErrorMessage(
        '{"message":"Validation Failed","errors":[{"resource":"PullRequestReview","code":"custom","message":"Can not approve your own pull request"}]}',
        "gh: Validation Failed (HTTP 422)",
        "gh api failed",
      ),
    ).toBe("Validation Failed: Can not approve your own pull request");
  });

  test("falls back to stderr, then to the caller's fallback", () => {
    expect(
      ghApiErrorMessage(
        "not json",
        "gh: Not Found (HTTP 404)",
        "gh api failed",
      ),
    ).toBe("gh: Not Found (HTTP 404)");
    expect(ghApiErrorMessage("", "", "gh api failed")).toBe("gh api failed");
  });
});

describe("durable PR detail restart grace", () => {
  test("does not replay an expired rich refresh immediately after boot", async () => {
    const { shouldRefreshPrDetails } = await import("./pr-info");
    const now = 1_000_000;
    expect(shouldRefreshPrDetails(now - 6 * 60_000, now, now - 30_000)).toBe(
      false,
    );
    expect(
      shouldRefreshPrDetails(now - 6 * 60_000, now, now - 11 * 60_000),
    ).toBe(true);
  });

  test("keeps a still-fresh durable row fresh regardless of process age", async () => {
    const { shouldRefreshPrDetails } = await import("./pr-info");
    const now = 1_000_000;
    expect(shouldRefreshPrDetails(now - 60_000, now, 0)).toBe(false);
  });
});

describe("parsePrFileLines", () => {
  test("reads one file per line from paginated REST output", () => {
    expect(
      parsePrFileLines(
        '{"path":"a.rs","additions":3,"deletions":1}\n\n{"path":"b/c.rs","additions":0,"deletions":9}\n',
      ),
    ).toEqual([
      { path: "a.rs", additions: 3, deletions: 1 },
      { path: "b/c.rs", additions: 0, deletions: 9 },
    ]);
  });
});

describe("shortMergeError", () => {
  test("turns gh's branch policy refusal into one sentence", () => {
    expect(
      shortMergeError(
        "X Pull request acme/app#12 is not mergeable: the base branch policy prohibits the merge.\nTo have the pull request merged after all the requirements have been met, add the `--auto` flag.\nTo use administrator privileges to immediately merge the pull request, add the `--admin` flag.\n",
      ),
    ).toBe("Branch protection is blocking the merge.");
  });

  test("drops gh's flag advice from other refusals", () => {
    expect(
      shortMergeError(
        "X Pull request acme/app#12 is not mergeable: something new.\nTo merge anyway, add the `--admin` flag.",
      ),
    ).toBe("Pull request acme/app#12 is not mergeable: something new.");
    expect(shortMergeError("GraphQL: Head branch was modified")).toBe(
      "GraphQL: Head branch was modified",
    );
  });
});

describe("mergePrArgs", () => {
  const base = ["pr", "merge", "7", "--repo", "acme/app"];
  test("squash merges now by default", () => {
    expect(mergePrArgs(7, "acme/app", { method: "squash" })).toEqual([
      ...base,
      "--squash",
    ]);
  });
  test("auto-merge queues the squash, pinned to the head", () => {
    expect(
      mergePrArgs(7, "acme/app", {
        method: "squash",
        mode: "auto",
        headSha: "abc1234",
      }),
    ).toEqual([
      ...base,
      "--squash",
      "--auto",
      "--match-head-commit",
      "abc1234",
    ]);
  });
  test("force merge uses admin rights", () => {
    expect(
      mergePrArgs(7, "acme/app", { method: "squash", mode: "admin" }),
    ).toEqual([...base, "--squash", "--admin"]);
  });
  test("disabling auto-merge takes no method", () => {
    expect(
      mergePrArgs(7, "acme/app", { method: "squash", mode: "disable-auto" }),
    ).toEqual([...base, "--disable-auto"]);
  });
});

test("parseAutoMerge reads gh's autoMergeRequest", () => {
  expect(parseAutoMerge(null)).toBeNull();
  expect(
    parseAutoMerge({
      mergeMethod: "SQUASH",
      enabledBy: { login: "acme" },
      enabledAt: "2026-10-13T00:00:00Z",
    }),
  ).toEqual({
    method: "squash",
    enabledBy: "acme",
    enabledAt: "2026-10-13T00:00:00Z",
  });
});

describe("PR diff cache bound", () => {
  test("keeps only recent whole-PR patches resident", () => {
    const cache = __prDiffCacheForTest();
    cache.clear();
    const patch = "+line\n".repeat(200_000);
    // Each session branch with a reviewed PR used to keep its full patch for
    // the life of the process.
    for (let i = 0; i < 500; i++)
      seedPrDiff("acme/widgets", `session-${i}`, {
        number: i + 1,
        headRefOid: `head-${i}`,
        baseRefOid: "base",
        patch,
      });
    let chars = 0;
    for (const entry of cache.values()) chars += entry.data?.patch.length ?? 0;
    expect(cache.size).toBeLessThanOrEqual(PR_DIFF_CACHE_LIMITS.maxEntries);
    expect(chars).toBeLessThanOrEqual(PR_DIFF_CACHE_LIMITS.maxWeight);
    expect(cache.has("acme/widgets\u0000session-499")).toBe(true);
    cache.clear();
  });
});

describe("PR details snapshot", () => {
  test("keeps open PRs a week and ended PRs a day", () => {
    const now = Date.parse("2026-10-28T12:00:00Z");
    const hours = (n: number) => now - n * 3600_000;
    const entry = (state: string | null, ts: number) => ({
      data: state ? ({ state } as unknown as PrDetails) : null,
      ts,
    });
    const snapshot = prDetailsSnapshot(
      [
        ["open-old", entry("OPEN", hours(100))],
        ["open-expired", entry("OPEN", hours(24 * 8))],
        ["merged-recent", entry("MERGED", hours(2))],
        ["merged-old", entry("MERGED", hours(30))],
        ["closed-old", entry("CLOSED", hours(30))],
        ["none", entry(null, hours(30))],
      ],
      now,
    );
    expect(Object.keys(snapshot).sort()).toEqual([
      "merged-recent",
      "none",
      "open-old",
    ]);
  });
});

describe("preview embed probe", () => {
  const realFetch = globalThis.fetch;
  const realUiBase = process.env.OPENSESSION_UI_BASE;
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realUiBase === undefined) delete process.env.OPENSESSION_UI_BASE;
    else process.env.OPENSESSION_UI_BASE = realUiBase;
  });

  test("probes again once a building deploy turns ready", async () => {
    process.env.OPENSESSION_UI_BASE = "https://ui.example.test";
    const url = "https://preview-embed-probe.example.test";
    let deployed = false;
    globalThis.fetch = (async () =>
      deployed
        ? new Response(null, {
            status: 307,
            headers: {
              "content-security-policy":
                "frame-ancestors https://ui.example.test",
            },
          })
        : new Response(null, { status: 404 })) as unknown as typeof fetch;
    const details = (status: string) =>
      ({ staging: { status, url } }) as unknown as PrDetails;

    const building = await __withEmbeddableForTest(details("Building"));
    expect(building?.staging).toMatchObject({ embeddable: false, live: false });

    deployed = true;
    const ready = await __withEmbeddableForTest(details("Ready"));
    expect(ready?.staging).toMatchObject({ embeddable: true, live: true });
  });
});

describe("preview behind Vercel Deployment Protection", () => {
  const realFetch = globalThis.fetch;
  const realUiBase = process.env.OPENSESSION_UI_BASE;
  const realConfig = process.env.OPENSESSION_CONFIG;
  let dir = "";
  afterEach(async () => {
    globalThis.fetch = realFetch;
    if (realUiBase === undefined) delete process.env.OPENSESSION_UI_BASE;
    else process.env.OPENSESSION_UI_BASE = realUiBase;
    if (realConfig === undefined) delete process.env.OPENSESSION_CONFIG;
    else process.env.OPENSESSION_CONFIG = realConfig;
    await getConfigAsync();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  async function configure(github: Record<string, unknown>) {
    dir = mkdtempSync(join(tmpdir(), "opensession-preview-bypass-"));
    const config = join(dir, "config.json");
    writeFileSync(config, JSON.stringify({ integrations: { github } }));
    process.env.OPENSESSION_CONFIG = config;
    process.env.OPENSESSION_UI_BASE = "https://app.example.test";
    await getConfigAsync();
  }

  /** A protected deploy: the login redirect, or the page with the header. */
  function protectedDeploy(seen: Array<string | null>) {
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      const bypass =
        new Headers(init?.headers).get("x-vercel-protection-bypass") ?? null;
      seen.push(bypass);
      return bypass === "placeholder-secret"
        ? new Response(null, {
            status: 200,
            headers: {
              "content-security-policy":
                "frame-ancestors https://app.example.test",
            },
          })
        : new Response(null, {
            status: 302,
            headers: {
              location: "https://vercel.com/sso-api?url=x",
              "x-frame-options": "DENY",
            },
          });
    }) as unknown as typeof fetch;
  }

  const details = (url: string) =>
    ({ staging: { status: "Ready", url } }) as unknown as PrDetails;

  test("reads the CSP through the bypass secret and asks for an unlock", async () => {
    await configure({ previewBypassSecret: "placeholder-secret" });
    const seen: Array<string | null> = [];
    protectedDeploy(seen);
    const url = "https://preview-1.example.test";
    const served = await __withEmbeddableForTest(details(url));
    expect(served?.staging).toMatchObject({
      embeddable: true,
      live: true,
      unlock: true,
    });
    expect(seen).toEqual([null, "placeholder-secret"]);
    expect(previewUnlockAllowed(url)).toBe(true);
    expect(previewUnlockAllowed("https://other.example.test")).toBe(false);
  });

  test("never sends the secret to a host outside this app's site", async () => {
    await configure({ previewBypassSecret: "placeholder-secret" });
    const seen: Array<string | null> = [];
    protectedDeploy(seen);
    const url = "https://preview.elsewhere.test";
    const served = await __withEmbeddableForTest(details(url));
    expect(served?.staging).toMatchObject({ embeddable: false });
    expect(served?.staging?.unlock).toBeUndefined();
    expect(seen).toEqual([null]);
    expect(previewUnlockAllowed(url)).toBe(false);
  });

  test("without a secret the protected deploy stays an Open link", async () => {
    await configure({});
    const seen: Array<string | null> = [];
    protectedDeploy(seen);
    const url = "https://preview-2.example.test";
    const served = await __withEmbeddableForTest(details(url));
    expect(served?.staging).toMatchObject({ embeddable: false, live: true });
    expect(seen).toEqual([null]);
  });
});
