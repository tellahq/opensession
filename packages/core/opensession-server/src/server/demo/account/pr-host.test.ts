import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demoGit } from "./git";
import { demoHostRepo, demoOrigin, demoPrHost, writeDemoPrs } from "./pr-host";

const repo = "acme-app";
const host = demoHostRepo(repo);
const names = ["OPENSESSION_STATE_DIR", "OPENSESSION_SESSIONS_DIR"] as const;
const before = names.map((name) => process.env[name]);
let root = "";
let work = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "demo-prs-"));
  process.env.OPENSESSION_STATE_DIR = root;
  process.env.OPENSESSION_SESSIONS_DIR = join(root, "sessions");
});

afterAll(async () => {
  names.forEach((name, i) => {
    if (before[i] === undefined) delete process.env[name];
    else process.env[name] = before[i];
  });
  await rm(root, { recursive: true, force: true });
});

async function push(file: string, subject: string): Promise<void> {
  await writeFile(join(work, file), `${subject}\n`);
  await demoGit(work, ["add", "."]);
  await demoGit(work, ["commit", "-qm", subject]);
  await demoGit(work, ["push", "-q", "origin", "HEAD"]);
}

/** A fresh origin with `main`, and a checkout on a branch of its own. */
async function start(branch: string): Promise<void> {
  const origin = demoOrigin(repo);
  await rm(origin, { recursive: true, force: true });
  await mkdir(origin, { recursive: true });
  await demoGit(origin, ["init", "-q", "--bare", "-b", "main"]);
  work = await mkdtemp(join(root, "work-"));
  await demoGit(work, ["init", "-q", "-b", "main"]);
  await demoGit(work, ["remote", "add", "origin", origin]);
  await push("README.md", "Start");
  await demoGit(work, ["switch", "-qc", branch]);
  await writeDemoPrs([]);
}

test("work pushed after a merge gets a pull request of its own", async () => {
  await start("hints");
  await push("hint.md", "Add a hint");
  const first = await demoPrHost.getPrDetails("hints", host);
  expect(first).toMatchObject({ state: "OPEN", title: "Add a hint" });
  expect(
    await demoPrHost.mergePr("hints", { method: "squash" }, host),
  ).toMatchObject({ merged: true });
  // Nothing new was pushed: the merged one stays the branch's.
  expect(await demoPrHost.getPrDetails("hints", host)).toMatchObject({
    number: first!.number,
    state: "MERGED",
  });

  await push("follow-up.md", "Say it shorter");
  const second = await demoPrHost.getPrDetails("hints", host);
  expect(second).toMatchObject({ state: "OPEN", title: "Say it shorter" });
  expect(second!.number).toBeGreaterThan(first!.number);
  expect(second!.body).not.toContain("Add a hint");
  expect(
    await demoPrHost.mergePr("hints", { method: "squash" }, host),
  ).toMatchObject({ merged: true });
});

test("work pushed after a close gets one too, and the closed one keeps its head", async () => {
  await start("draft");
  await push("one.md", "First try");
  const first = await demoPrHost.getPrDetails("draft", host);
  await demoPrHost.closePr("draft", host);
  expect(await demoPrHost.getPrDetails("draft", host)).toMatchObject({
    number: first!.number,
    state: "CLOSED",
  });

  await push("two.md", "Second try");
  const second = await demoPrHost.getPrDetails("draft", host);
  expect(second!.state).toBe("OPEN");
  const closed = (await demoPrHost.listRecentPrs(host, { limit: 5 }))!.find(
    (pr) => pr.number === first!.number,
  );
  expect(closed!.headRefOid).toBe(first!.headRefOid);
});

test("a demo account never builds without a state folder of its own", async () => {
  const { buildDemoAccount } = await import("./seed");
  const state = process.env.OPENSESSION_STATE_DIR;
  delete process.env.OPENSESSION_STATE_DIR;
  const files = await readdir(root);
  try {
    await expect(buildDemoAccount()).rejects.toThrow("OPENSESSION_STATE_DIR");
  } finally {
    process.env.OPENSESSION_STATE_DIR = state;
  }
  expect(await readdir(root)).toEqual(files);
});
