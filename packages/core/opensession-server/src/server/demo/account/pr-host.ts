/**
 * Pull requests for a demo account, kept beside its repositories. Git does
 * the real work on the demo's own bare origin: what changed, which commits,
 * whether it still merges and the merge itself. Only what GitHub would hold
 * (the description, reviews, comments, checks) lives in `prs.json`.
 *
 * Pushing a branch opens its pull request, so an agent needs no GitHub login
 * and nothing in a demo ever reaches the network.
 */

import { mkdir, readFile, rename, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { sessionsDir, stateDir } from "../../paths";
import type { GithubCredential } from "../../github-auth";
import type { BulkPr, PrHost } from "../../pr-host";
import type {
  MutationPrMeta,
  PrCheck,
  PrCommit,
  PrDetails,
  PrDiffData,
  PrFile,
  PrReviewer,
} from "../../pr-contract";
import type { DemoCheck, DemoPullRequest } from "./dataset";
import { demoGit } from "./git";

/** Where the demo keeps its repositories and pull requests. */
export function demoRoot(): string {
  return join(sessionsDir(), "demo");
}

export function demoOrigin(repoId: string): string {
  return join(demoRoot(), "origins", `${repoId}.git`);
}

/** The owner/name a demo repo goes by in every pull request surface. */
export function demoHostRepo(repoId: string): string {
  return `demo/${repoId}`;
}

const repoIdOf = (hostRepo: string) => hostRepo.replace(/^demo\//, "");

export interface DemoPrRecord {
  repo: string;
  branch: string;
  number: number;
  title: string;
  body: string;
  author: string;
  state: "OPEN" | "MERGED" | "CLOSED";
  isDraft?: boolean;
  createdAt: string;
  updatedAt: string;
  reviewers: PrReviewer[];
  comments: {
    author: string;
    body: string;
    createdAt: string;
    path?: string;
    line?: number;
  }[];
  checks: DemoCheck[];
  /** The head the checks above ran on, and when that head was pushed. */
  checkedHead?: string;
  pushedAt?: string;
  /** Both sides at the merge, so a landed change still shows its diff. */
  merge?: { base: string; head: string; commit: string };
}

const storePath = () => join(demoRoot(), "prs.json");

async function load(): Promise<DemoPrRecord[]> {
  try {
    return JSON.parse(await readFile(storePath(), "utf-8")) as DemoPrRecord[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
    return [];
  }
}

async function save(records: DemoPrRecord[]): Promise<void> {
  await mkdir(dirname(storePath()), { recursive: true });
  const temp = `${storePath()}.${crypto.randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(records, null, 2)}\n`);
  await rename(temp, storePath());
}

let lane: Promise<unknown> = Promise.resolve();

/** One reader-writer at a time, so two changes never lose each other. */
function change<T>(work: (records: DemoPrRecord[]) => Promise<T>): Promise<T> {
  const next = lane
    .catch(() => {})
    .then(async () => {
      const records = await load();
      const result = await work(records);
      await save(records);
      return result;
    });
  lane = next;
  return next;
}

export function demoPrRecord(input: {
  repo: string;
  branch: string;
  author: string;
  pr: DemoPullRequest;
  now: number;
  ago: number;
}): DemoPrRecord {
  const { pr, now } = input;
  const at = (minutes: number) => new Date(now - minutes * 60_000);
  const oldest = Math.max(
    input.ago + 30,
    ...(pr.comments ?? []).map((comment) => (comment.ago ?? 0) + 10),
  );
  return {
    repo: input.repo,
    branch: input.branch,
    number: pr.number,
    title: pr.title,
    body: pr.body,
    author: login(input.author),
    state: "OPEN",
    createdAt: at(oldest).toISOString(),
    updatedAt: at(input.ago).toISOString(),
    reviewers: (pr.reviewers ?? []).map((reviewer) => ({
      login: login(reviewer.by),
      state: reviewer.state,
    })),
    comments: [
      ...(pr.comments ?? []).map((comment) => ({
        author: login(comment.by),
        body: comment.body,
        createdAt: at(comment.ago ?? input.ago).toISOString(),
        ...(comment.path ? { path: comment.path, line: comment.line } : {}),
      })),
      ...(pr.review?.findings ?? []).map((finding) => ({
        author: DEMO_REVIEWER,
        body: `**${finding.title}**\n\n${finding.detail}`,
        createdAt: at(input.ago).toISOString(),
        path: finding.path,
        line: finding.line,
      })),
    ],
    checks: pr.checks ?? [],
  };
}

/** Who the automated review comments as. */
export const DEMO_REVIEWER = "open-session";

/** A demo person's login: the name, lowercased, as the roster has it. */
export function login(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

export async function writeDemoPrs(records: DemoPrRecord[]): Promise<void> {
  await save(records);
}

/** The automated reviews a dataset comes with, for the review catalog. */
export async function publishDemoReviews(
  sessions: { repo?: string; branch?: string; pr?: DemoPullRequest }[],
): Promise<void> {
  const { publishPrReview } = await import("../../pr-review-catalog");
  const { prKey } = await import("../../../agents/github/constants");
  for (const { repo, branch, pr } of sessions) {
    if (!pr?.review || !repo || !branch) continue;
    const sha = (await heads(repo)).get(branch) ?? "";
    const now = new Date().toISOString();
    const key = prKey(pr.number, demoHostRepo(repo));
    const state = {
      prNumber: pr.number,
      headRef: branch,
      reviewedShas: [sha],
      lastReviewedSha: sha,
      updatedAt: now,
      lastReview: {
        verdict: pr.review.findings.length ? "comment" : "approve",
        confidence: pr.review.score,
        findings: pr.review.findings.length,
        blocking: 0,
        sha,
        at: now,
      },
    };
    // The list reads the agent's file, the pull request itself the catalog.
    await mkdir(stateDir("github"), { recursive: true });
    await writeFile(
      join(stateDir("github"), `${key}.json`),
      JSON.stringify(state),
    );
    await publishPrReview(key, state);
  }
}

async function heads(repo: string): Promise<Map<string, string>> {
  const out = await demoGit(demoOrigin(repo), [
    "for-each-ref",
    "--format=%(refname:short)%09%(objectname)",
    "refs/heads",
  ]);
  return new Map(
    out
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t") as [string, string]),
  );
}

const DEFAULT_CHECKS = ["Typecheck", "Unit tests", "Lint"];
/** How long a fresh push's checks take, one after the other. */
const CHECK_SECONDS = [8, 19, 5];

/**
 * Brings the records up to date with what was pushed: a new branch gets its
 * pull request, a new head on an open one starts its checks again, and work
 * pushed after a merged or closed one gets the next.
 */
async function sync(repo: string): Promise<DemoPrRecord[]> {
  const branches = await heads(repo);
  const main = branches.get("main");
  const moved: string[] = [];
  const found = await change(async (records) => {
    const mine = records.filter((record) => record.repo === repo);
    for (const [branch, head] of branches) {
      if (branch === "main") continue;
      const known = mine
        .filter((record) => record.branch === branch)
        .sort(openFirst)[0];
      if (known?.state === "OPEN" && known.checkedHead !== head) {
        const first = !known.checkedHead;
        known.checkedHead = head;
        if (!first) {
          moved.push(branch);
          const now = new Date().toISOString();
          known.pushedAt = now;
          known.updatedAt = now;
          known.checks = (
            known.checks.length
              ? known.checks.map((check) => check.name)
              : DEFAULT_CHECKS
          ).map((name, i) => ({
            name,
            state: "running",
            seconds: CHECK_SECONDS[i] ?? 12,
          }));
        }
        continue;
      }
      const landed = known?.merge?.head;
      if (!main || (known && head === (landed ?? known.checkedHead))) continue;
      const log = await demoGit(demoOrigin(repo), [
        "log",
        "--reverse",
        "--format=%an%x09%s",
        head,
        "^main",
        // A squash leaves these off main, but they have landed.
        ...(landed ? [`^${landed}`] : []),
      ]);
      const commits = log.split("\n").filter(Boolean);
      if (!commits.length) continue;
      const [author, ...subject] = commits[0]!.split("\t");
      const now = new Date().toISOString();
      records.push({
        repo,
        branch,
        number: Math.max(100, ...records.map((record) => record.number)) + 1,
        title: subject.join("\t") || branch,
        body: `## Summary\n\n${commits
          .map((line) => `- ${line.split("\t").slice(1).join("\t")}`)
          .join("\n")}`,
        author: login(author || "demo"),
        state: "OPEN",
        createdAt: now,
        updatedAt: now,
        reviewers: [],
        comments: [],
        checks: DEFAULT_CHECKS.map((name, i) => ({
          name,
          state: "running",
          seconds: CHECK_SECONDS[i]!,
        })),
        checkedHead: head,
        pushedAt: now,
      });
      moved.push(branch);
    }
    return records.filter((record) => record.repo === repo);
  });
  if (moved.length) announce(moved);
  return found;
}

/** GitHub tells the server about a push with a webhook. This does it for a
 *  demo: now, and again when the push's checks are done. */
function announce(branches: string[]): void {
  const tell = async () => {
    const [{ refreshPrCache }, { publishSessionRowsForBranch }] =
      await Promise.all([
        import("../../pr-cache"),
        import("../../session-cache"),
      ]);
    await refreshPrCache();
    for (const branch of branches) await publishSessionRowsForBranch(branch);
  };
  const seconds = CHECK_SECONDS.reduce((sum, one) => sum + one, 2);
  for (const wait of [0, seconds * 1000])
    setTimeout(() => {
      tell().catch((error) => console.error("[demo] pull request:", error));
    }, wait).unref?.();
}

/** The checks as they stand now: a pushed head's finish one by one. */
export function demoChecks(
  record: Pick<DemoPrRecord, "checks" | "pushedAt" | "updatedAt">,
  now = Date.now(),
): PrCheck[] {
  const started = Date.parse(record.pushedAt ?? record.updatedAt);
  let done = started;
  return record.checks.map((check) => {
    const seconds = check.seconds ?? 12;
    const from = record.pushedAt ? done : started - seconds * 1000;
    done = from + seconds * 1000;
    const running =
      check.state === "running" && (!record.pushedAt || now < done);
    return {
      name: check.name,
      status: running ? "IN_PROGRESS" : "COMPLETED",
      conclusion: running
        ? ""
        : check.state === "failed"
          ? "FAILURE"
          : "SUCCESS",
      workflowName: "CI",
      startedAt: new Date(from).toISOString(),
      ...(running ? {} : { completedAt: new Date(done).toISOString() }),
    };
  });
}

async function sides(
  record: DemoPrRecord,
): Promise<{ base: string; head: string } | null> {
  if (record.merge) return record.merge;
  const origin = demoOrigin(record.repo);
  // A closed one stays as it was, whatever the branch does next.
  const head =
    (record.state === "CLOSED" && record.checkedHead) ||
    (await heads(record.repo)).get(record.branch);
  if (!head) return null;
  const base = (await demoGit(origin, ["merge-base", "main", head])).trim();
  return { base, head };
}

async function files(
  record: DemoPrRecord,
  range: { base: string; head: string },
): Promise<PrFile[]> {
  const out = await demoGit(demoOrigin(record.repo), [
    "diff",
    "--numstat",
    range.base,
    range.head,
  ]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [added, removed, ...path] = line.split("\t");
      return {
        path: path.join("\t"),
        additions: Number(added) || 0,
        deletions: Number(removed) || 0,
      };
    });
}

async function mergesCleanly(
  repo: string,
  head: string,
): Promise<{ tree: string } | null> {
  try {
    const out = await demoGit(demoOrigin(repo), [
      "merge-tree",
      "--write-tree",
      "main",
      head,
    ]);
    return { tree: out.split("\n")[0]!.trim() };
  } catch {
    return null;
  }
}

/** Puts the branch on main as one commit, or null when it conflicts. */
async function squash(
  record: Pick<DemoPrRecord, "repo" | "title" | "number">,
  head: string,
  opts: { by: string; at?: number },
): Promise<string | null> {
  const merged = await mergesCleanly(record.repo, head);
  if (!merged) return null;
  const origin = demoOrigin(record.repo);
  const main = (await demoGit(origin, ["rev-parse", "main"])).trim();
  const commit = (
    await demoGit(
      origin,
      [
        "commit-tree",
        merged.tree,
        "-p",
        main,
        "-m",
        `${record.title} (#${record.number})`,
      ],
      opts,
    )
  ).trim();
  await demoGit(origin, ["update-ref", "refs/heads/main", commit, main]);
  return commit;
}

/** A seeded pull request that had already landed: lands it for real. */
export async function landDemoPr(record: DemoPrRecord): Promise<void> {
  const range = await sides(record);
  const commit =
    range &&
    (await squash(record, range.head, {
      by: record.author,
      at: Date.parse(record.updatedAt),
    }));
  if (!range || !commit)
    throw new Error(`Pull request ${record.number} does not merge`);
  record.state = "MERGED";
  record.merge = { ...range, commit };
}

function decision(reviewers: PrReviewer[]): string {
  if (reviewers.some((reviewer) => reviewer.state === "CHANGES_REQUESTED"))
    return "CHANGES_REQUESTED";
  if (reviewers.some((reviewer) => reviewer.state === "APPROVED"))
    return "APPROVED";
  return reviewers.length ? "REVIEW_REQUIRED" : "";
}

const urlOf = (record: DemoPrRecord) =>
  `https://github.com/${demoHostRepo(record.repo)}/pull/${record.number}`;

const openFirst = (a: DemoPrRecord, b: DemoPrRecord) =>
  Number(b.state === "OPEN") - Number(a.state === "OPEN") ||
  b.number - a.number;

async function find(
  branch: string,
  hostRepo: string,
): Promise<DemoPrRecord | null> {
  const records = await sync(repoIdOf(hostRepo));
  return (
    records.filter((record) => record.branch === branch).sort(openFirst)[0] ??
    null
  );
}

async function details(
  branch: string,
  hostRepo: string,
): Promise<PrDetails | null> {
  const record = await find(branch, hostRepo);
  const range = record && (await sides(record));
  if (!record || !range) return null;
  const origin = demoOrigin(record.repo);
  const [changed, log, clean] = await Promise.all([
    files(record, range),
    demoGit(origin, [
      "log",
      "--format=%H%x1f%an%x1f%aI%x1f%s%x1f%b%x1e",
      `${range.base}..${range.head}`,
    ]),
    record.state === "OPEN" ? mergesCleanly(record.repo, range.head) : null,
  ]);
  const commits = log
    .split("\x1e")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part): PrCommit => {
      const [oid, author, date, subject, body] = part.split("\x1f");
      return {
        oid: oid!,
        author: login(author ?? ""),
        authoredDate: date,
        messageHeadline: subject ?? "",
        ...(body?.trim() ? { messageBody: body.trim() } : {}),
      };
    })
    .reverse();
  return {
    number: record.number,
    title: record.title,
    url: urlOf(record),
    state: record.state,
    isDraft: !!record.isDraft,
    baseRefName: "main",
    headRefName: record.branch,
    headRefOid: range.head,
    ...(record.merge ? { mergeCommitOid: record.merge.commit } : {}),
    additions: changed.reduce((sum, file) => sum + file.additions, 0),
    deletions: changed.reduce((sum, file) => sum + file.deletions, 0),
    changedFiles: changed.length,
    reviewDecision: decision(record.reviewers),
    author: record.author,
    body: record.body,
    checks: demoChecks(record),
    comments: record.comments.map(({ path, line, ...comment }) => ({
      ...comment,
      ...(path ? { path, line } : {}),
    })),
    commits,
    files: changed,
    reviewers: record.reviewers,
    mergeable:
      record.state !== "OPEN" ? "UNKNOWN" : clean ? "MERGEABLE" : "CONFLICTING",
    mergeStateStatus: clean ? "CLEAN" : "DIRTY",
    staging: null,
  };
}

async function bulk(record: DemoPrRecord): Promise<BulkPr | null> {
  const range = await sides(record);
  if (!range) return null;
  const changed = await files(record, range);
  return {
    headRefName: record.branch,
    headRefOid: range.head,
    url: urlOf(record),
    state: record.state,
    number: record.number,
    title: record.title,
    isDraft: !!record.isDraft,
    additions: changed.reduce((sum, file) => sum + file.additions, 0),
    deletions: changed.reduce((sum, file) => sum + file.deletions, 0),
    changedFiles: changed.length,
    reviewDecision: decision(record.reviewers),
    author: { login: record.author },
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    reviewRequests: record.reviewers
      .filter((reviewer) => reviewer.state === "PENDING")
      .map((reviewer) => ({ login: reviewer.login })),
    latestReviews: record.reviewers
      .filter((reviewer) => reviewer.state !== "PENDING")
      .map((reviewer) => ({
        state: reviewer.state,
        author: { login: reviewer.login },
      })),
    mergeable:
      record.state === "OPEN" && !(await mergesCleanly(record.repo, range.head))
        ? "CONFLICTING"
        : "MERGEABLE",
    body: record.body,
  };
}

/** Changes one pull request, or says there is none. */
async function edit(
  branch: string,
  hostRepo: string,
  apply: (record: DemoPrRecord) => void,
): Promise<DemoPrRecord | { error: string }> {
  const found = await find(branch, hostRepo);
  if (!found) return { error: "No pull request found for this branch" };
  return change(async (records) => {
    const record = records.find(
      (one) => one.repo === found.repo && one.number === found.number,
    )!;
    apply(record);
    record.updatedAt = new Date().toISOString();
    return record;
  });
}

let actor = "demo";

/** Whose name reviews, comments and merges made in the app carry. */
export function setDemoActor(name: string): void {
  actor = login(name);
}

/** Stands in for a GitHub sign-in: it names the person and carries nothing. */
export function demoCredential(): GithubCredential {
  return { kind: "user", principal: `user:${actor}`, env: {} };
}

/** The review route signs the body for GitHub's shared account; a demo
 *  records the person directly, so it drops that line. */
const withoutSignature = (body: string) =>
  body
    .replace(/^\*\*[^*\n]+\*\*(?: via [^\n]*:\n\n|: )/, "")
    .replace(/^Review by \*\*[^*\n]+\*\* via [^\n]*\.$/, "")
    .trim();

export const demoPrHost: PrHost = {
  capabilities: {
    checks: true,
    reviewers: true,
    viewedState: false,
    stacks: false,
    reviewComments: true,
    prCreate: false,
    images: false,
    commitNotes: false,
  },
  getPrDetails: details,
  getPrDetailsFresh: details,
  async getPrDiff(branch, hostRepo): Promise<PrDiffData | null> {
    const record = await find(branch, hostRepo);
    const range = record && (await sides(record));
    if (!record || !range) return null;
    return {
      number: record.number,
      baseRefOid: range.base,
      headRefOid: range.head,
      patch: await demoGit(demoOrigin(record.repo), [
        "diff",
        range.base,
        range.head,
      ]),
    };
  },
  async prMetaForBranch(branch, hostRepo): Promise<MutationPrMeta | null> {
    const record = await find(branch, hostRepo);
    const range = record && (await sides(record));
    if (!record || !range) return null;
    return {
      number: record.number,
      headRefOid: range.head,
      state: record.state,
      isDraft: !!record.isDraft,
      url: urlOf(record),
    };
  },
  async postPrComment(branch, input, hostRepo) {
    const result = await edit(branch, hostRepo, (record) =>
      record.comments.push({
        author: actor,
        body: withoutSignature(input.body),
        createdAt: new Date().toISOString(),
        ...(input.path ? { path: input.path, line: input.line } : {}),
      }),
    );
    return "error" in result ? result : { ok: true, url: urlOf(result) };
  },
  async submitPrReview(branch, input, hostRepo) {
    const result = await edit(branch, hostRepo, (record) => {
      const createdAt = new Date().toISOString();
      for (const comment of input.comments)
        record.comments.push({
          author: actor,
          body: withoutSignature(comment.body),
          createdAt,
          path: comment.path,
          line: comment.line,
        });
      const words = withoutSignature(input.body ?? "");
      if (words)
        record.comments.push({ author: actor, body: words, createdAt });
      record.reviewers = [
        ...record.reviewers.filter((reviewer) => reviewer.login !== actor),
        {
          login: actor,
          state:
            input.event === "APPROVE"
              ? "APPROVED"
              : input.event === "REQUEST_CHANGES"
                ? "CHANGES_REQUESTED"
                : "COMMENTED",
        },
      ];
    });
    return "error" in result ? result : { ok: true, url: urlOf(result) };
  },
  async mergePr(branch, opts, hostRepo) {
    const record = await find(branch, hostRepo);
    if (!record || record.state !== "OPEN")
      return { error: "There is no open pull request on this branch" };
    const range = await sides(record);
    if (!range) return { error: "The branch is gone" };
    if (opts.headSha && opts.headSha !== range.head)
      return { error: "The branch moved on. Look at it again, then merge." };
    if (demoChecks(record).some((check) => check.conclusion === "FAILURE"))
      return { error: "A check failed on this pull request" };
    const commit = await squash(record, range.head, { by: actor });
    if (!commit)
      return { error: "This branch has conflicts with main. Merge main in." };
    await edit(branch, hostRepo, (one) => {
      one.state = "MERGED";
      one.merge = { ...range, commit };
    });
    return { ok: true, merged: true, url: urlOf(record) };
  },
  async closePr(branch, hostRepo) {
    const result = await edit(branch, hostRepo, (record) => {
      record.state = "CLOSED";
    });
    return "error" in result
      ? result
      : { ok: true, number: result.number, url: urlOf(result) };
  },
  async markPrReady(branch, hostRepo) {
    const result = await edit(branch, hostRepo, (record) => {
      record.isDraft = false;
    });
    return "error" in result
      ? result
      : { ok: true, number: result.number, url: urlOf(result) };
  },
  async editPrReviewers(branch, opts, hostRepo) {
    const result = await edit(branch, hostRepo, (record) => {
      if (opts.remove)
        record.reviewers = record.reviewers.filter(
          (reviewer) => reviewer.login !== login(opts.remove!),
        );
      if (
        opts.add &&
        !record.reviewers.some((one) => one.login === login(opts.add!))
      )
        record.reviewers.push({ login: login(opts.add), state: "PENDING" });
    });
    return "error" in result ? result : { ok: true };
  },
  async updatePrBody(branch, mutate, hostRepo) {
    const result = await edit(branch, hostRepo, (record) => {
      record.body = mutate(record.body);
    });
    return "error" in result
      ? result
      : { ok: true, number: result.number, url: urlOf(result) };
  },
  invalidatePrInfo() {},
  async listOpenPrs(hostRepo) {
    const records = await sync(repoIdOf(hostRepo));
    const rows = await Promise.all(
      records.filter((record) => record.state === "OPEN").map(bulk),
    );
    return rows.filter((row): row is BulkPr => !!row);
  },
  async listRecentPrs(hostRepo, { limit }) {
    const records = (await sync(repoIdOf(hostRepo)))
      .filter((record) => record.state !== "OPEN")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
    const rows = await Promise.all(records.map(bulk));
    return rows.filter((row): row is BulkPr => !!row);
  },
  async changedSince() {
    return { changed: true };
  },
  async checkSummaries(hostRepo, numbers) {
    const records = await sync(repoIdOf(hostRepo));
    const out = new Map();
    for (const record of records) {
      if (!numbers.includes(record.number)) continue;
      const checks = demoChecks(record);
      const count = (test: (check: PrCheck) => boolean) =>
        checks.filter(test).length;
      out.set(record.number, {
        headRefOid: record.checkedHead ?? "",
        checks: {
          total: checks.length,
          passed: count((check) => check.conclusion === "SUCCESS"),
          failed: count((check) => check.conclusion === "FAILURE"),
          pending: count((check) => check.status !== "COMPLETED"),
        },
      });
    }
    return out;
  },
};
