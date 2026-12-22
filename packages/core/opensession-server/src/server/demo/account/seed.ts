/**
 * Builds a demo account's state from its dataset: repositories with a bare
 * origin each, a worktree and commits per session, transcripts, pull
 * requests, projects, saved files, canvases, pins and the roster. Runs once
 * (a marker, written last, says so) before the gateway lists anything.
 */

import { access, cp, mkdir, readFile, rm, writeFile } from "fs/promises";
import { basename, dirname, join } from "path";
import { sessionsDir, stateDir } from "../../paths";
import { configPath, publishConfigSnapshot } from "../../config";
import { writeCanvas } from "../../canvas";
import { ensureScratchDir } from "../../worktree";
import type { NativeSessionFile } from "../../types";
import { writeDemoAgentConfig, demoModelId } from "./agent";
import {
  demoDatasetDir,
  demoProjectId,
  demoSessionId,
  loadDemoDataset,
  resolveDemoText,
  type DemoDataset,
  type DemoSession,
} from "./dataset";
import { demoGit } from "./git";
import {
  demoHostRepo,
  demoOrigin,
  demoPrRecord,
  demoRoot,
  landDemoPr,
  publishDemoReviews,
  login,
  setDemoActor,
  writeDemoPrs,
  type DemoPrRecord,
} from "./pr-host";
import { demoEntryTimes, demoTranscriptLines } from "./transcript";

const markerPath = () => join(demoRoot(), "account.json");
const recordsPath = () => join(demoRoot(), "records.json");
const repoDir = (id: string) => join(demoRoot(), "repos", id);
const transcriptPath = (id: string) =>
  join(demoRoot(), "transcripts", `${id}.jsonl`);
const worktreesDir = () => join(demoRoot(), "worktrees");
export const demoMediaDir = () => join(demoRoot(), "media");

function worktreeDir(session: DemoSession): string {
  return join(worktreesDir(), `${session.repo}-${session.branch}`);
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

async function write(path: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

const writeJson = (path: string, value: unknown) =>
  write(path, `${JSON.stringify(value, null, 2)}\n`);

/** One repository: a bare origin holding main, and a checkout of it. */
async function buildRepo(
  repo: DemoDataset["repos"][number],
  now: number,
): Promise<void> {
  const origin = demoOrigin(repo.id);
  const dir = repoDir(repo.id);
  await mkdir(origin, { recursive: true });
  await demoGit(origin, ["init", "-q", "--bare", "-b", "main"]);
  await mkdir(dir, { recursive: true });
  await demoGit(dir, ["init", "-q", "-b", "main"]);
  for (const [path, text] of Object.entries(repo.files))
    await write(join(dir, path), text);
  for (const path of Object.keys(repo.files))
    if (path.startsWith("scripts/") && repo.files[path]!.startsWith("#!"))
      await demoGit(dir, ["update-index", "--add", "--chmod=+x", path]);
  await demoGit(dir, ["add", "-A"]);
  for (const path of Object.keys(repo.files))
    if (path.startsWith("scripts/") && repo.files[path]!.startsWith("#!"))
      await demoGit(dir, ["update-index", "--chmod=+x", path]);
  await demoGit(dir, ["commit", "-q", "-m", "Start of the demo repository"], {
    at: now - 60 * 86_400_000,
  });
  await demoGit(dir, ["reset", "-q", "--hard"]);
  await demoGit(dir, ["remote", "add", "origin", origin]);
  await demoGit(dir, ["push", "-q", "-u", "origin", "main"]);
}

/** A session's worktree on its own branch, with the commits it made. */
async function buildWorktree(session: DemoSession, now: number): Promise<void> {
  const dir = worktreeDir(session);
  await mkdir(dirname(dir), { recursive: true });
  await demoGit(repoDir(session.repo!), [
    "worktree",
    "add",
    "-q",
    "-b",
    session.branch!,
    dir,
    "origin/main",
    "--no-track",
  ]);
  const commits = session.commits ?? [];
  for (const [index, commit] of commits.entries()) {
    for (const file of commit.files) {
      if (file.content === null) await rm(join(dir, file.path));
      else await write(join(dir, file.path), file.content);
    }
    await demoGit(dir, ["add", "-A"]);
    await demoGit(dir, ["commit", "-q", "-m", commit.message], {
      by: commit.by ?? session.by,
      at: now - (session.ago + (commits.length - index) * 25) * 60_000,
    });
  }
  if (session.pr)
    await demoGit(dir, ["push", "-q", "-u", "origin", session.branch!]);
}

/** The commit a shipped session put on main, recorded as its direct ship. */
async function shipSession(session: DemoSession, now: number) {
  const dir = worktreeDir(session);
  const at = new Date(now - session.ago * 60_000).toISOString();
  await demoGit(dir, ["fetch", "-q", "origin"]);
  const previousSha = (await demoGit(dir, ["rev-parse", "origin/main"])).trim();
  await demoGit(dir, ["rebase", "-q", "origin/main"], { by: session.by });
  await demoGit(dir, ["push", "-q", "origin", "HEAD:refs/heads/main"]);
  const sha = (await demoGit(dir, ["rev-parse", "HEAD"])).trim();
  const commits = (
    await demoGit(dir, ["rev-list", "--reverse", `${previousSha}..HEAD`])
  )
    .split("\n")
    .filter(Boolean);
  return {
    repo: session.repo!,
    branch: session.branch!,
    target: "main",
    sha,
    previousSha,
    commits,
    pushedAt: at,
    shippedAt: at,
  };
}

async function writeConfig(data: DemoDataset): Promise<void> {
  const path = configPath();
  const current = await readFile(path, "utf-8")
    .then((text) => JSON.parse(text) as Record<string, unknown>)
    .catch(() => ({}) as Record<string, unknown>);
  const next = {
    ...current,
    onboardingCompleted: true,
    paths: {
      ...(current.paths as object | undefined),
      worktreesDir: worktreesDir(),
      reposDir: join(demoRoot(), "repos"),
    },
    repos: Object.fromEntries(
      data.repos.map((repo) => [
        repo.id,
        {
          label: repo.label ?? repo.id,
          ...(repo.description ? { description: repo.description } : {}),
          repo: repoDir(repo.id),
          wtPrefix: repo.id,
          defaultBranch: "main",
          ghRepo: demoHostRepo(repo.id),
          publicationMode: "direct",
          public: false,
          ...(repo.default ? { default: true } : {}),
        },
      ]),
    ),
    identity: {
      ...(current.identity as object | undefined),
      team: [
        ...data.people.filter((person) => person.name === data.me),
        ...data.people.filter((person) => person.name !== data.me),
      ].map((person) => ({
        name: person.name,
        email: `${login(person.name)}@demo.invalid`,
        github: login(person.name),
        aliases: [login(person.name)],
      })),
    },
  };
  await writeJson(path, next);
  publishConfigSnapshot(path, JSON.stringify(next));
}

export interface DemoSeedResult {
  created: boolean;
  /** The catalogs do not hold this account yet (seedDemoAccountRecords). */
  needsRecords: boolean;
  sessions: number;
}

/** Files only: safe before the catalogs are open. */
export async function buildDemoAccount(
  now = Date.now(),
): Promise<DemoSeedResult> {
  // This replaces the configuration, so it never runs on the default state
  // folder: that is where a real server keeps its own.
  if (!process.env.OPENSESSION_STATE_DIR)
    throw new Error(
      "A demo account needs OPENSESSION_STATE_DIR: it writes its own configuration there and must never replace a real one",
    );
  const seeded = await exists(markerPath());
  const raw = await loadDemoDataset();
  // Every start: the server may answer on another port than last time.
  await writeDemoAgentConfig(raw);
  setDemoActor(raw.me);
  if (seeded)
    return {
      created: false,
      needsRecords: !(await exists(recordsPath())),
      sessions: raw.sessions.length,
    };
  const source = demoDatasetDir()!;
  // A half-built demo from an interrupted first start is worth nothing.
  await rm(demoRoot(), { recursive: true, force: true });
  await mkdir(demoRoot(), { recursive: true });
  await cp(join(source, "media"), demoMediaDir(), {
    recursive: true,
    force: true,
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  const data = resolveDemoText(raw, demoMediaDir());

  await writeConfig(data);
  await Promise.all(data.repos.map((repo) => buildRepo(repo, now)));

  const prs: DemoPrRecord[] = [];
  const images = new Map<string, string>();
  for (const session of data.sessions)
    for (const entry of session.transcript)
      if ("user" in entry)
        for (const path of entry.images ?? [])
          images.set(path, (await readFile(path)).toString("base64"));

  for (const session of data.sessions) {
    const id = demoSessionId(session.id);
    const code = !!(session.repo && session.branch) && !session.archived;
    if (code) await buildWorktree(session, now);
    const ship =
      code && session.shipped && session.commits?.length
        ? await shipSession(session, now)
        : null;
    if (session.pr && code) {
      const record = demoPrRecord({
        repo: session.repo!,
        branch: session.branch!,
        author: session.by,
        pr: session.pr,
        now,
        ago: session.ago,
      });
      if (session.pr.merged) await landDemoPr(record);
      prs.push(record);
    }
    const times = demoEntryTimes(session, now);
    const last = new Date(now - session.ago * 60_000).toISOString();
    const file: Partial<NativeSessionFile> = {
      id,
      title: session.title,
      createdBy: session.by,
      startedBy: session.by,
      createdAt: times.length ? new Date(times[0]!).toISOString() : last,
      lastActivity: last,
      mode: session.coordinator ? "scratch" : "code",
      model: demoModelId(data),
      branch: session.branch ?? "",
      worktreeDir: session.coordinator
        ? await ensureScratchDir(
            session.project ? demoProjectId(session.project) : id,
          )
        : code
          ? worktreeDir(session)
          : "",
      ...(session.repo && !session.coordinator ? { repo: session.repo } : {}),
      ...(session.project
        ? { workspaceId: demoProjectId(session.project) }
        : {}),
      ...(session.coordinator ? { coordinator: true } : {}),
      ...(ship ? { directShips: [ship] } : {}),
    } as Partial<NativeSessionFile>;
    await writeJson(join(sessionsDir(), `${id}.json`), file);
    const lines = demoTranscriptLines(session, {
      now,
      model: demoModelId(data),
      images,
    });
    await write(
      transcriptPath(session.id),
      lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
    );
    for (const [path, asset] of Object.entries(session.assets ?? {}))
      await write(
        join(stateDir("assets"), id, path),
        asset.file
          ? await readFile(join(demoMediaDir(), basename(asset.file)))
          : (asset.text ?? ""),
      );
    if (session.canvas)
      await writeCanvas(id, { rev: 1, document: session.canvas });
  }
  await writeDemoPrs(prs);
  await writeJson(markerPath(), {
    version: data.version,
    createdAt: new Date(now).toISOString(),
  });
  return { created: true, needsRecords: true, sessions: data.sessions.length };
}

/**
 * What lives in the catalogs rather than in files. Idempotent, and marked
 * when it is all in, so a start that was interrupted finishes it.
 */
export async function seedDemoAccountRecords(): Promise<void> {
  const data = await loadDemoDataset();
  // History goes into the store itself. With no engine session behind it, the
  // first new message simply starts one.
  const { importLegacyTranscript } = await import("../../actor-transcript");
  const { parseTranscriptAsync } = await import("../../jsonl-parser");
  for (const session of data.sessions)
    if (session.transcript.length)
      await importLegacyTranscript(
        demoSessionId(session.id),
        await parseTranscriptAsync(transcriptPath(session.id)),
        "demo",
        null,
      );
  await rm(join(demoRoot(), "transcripts"), { recursive: true, force: true });
  const { addWorkspaceCollaborator, createWorkspace, getWorkspace } =
    await import("../../workspaces");
  for (const project of data.projects ?? []) {
    const id = demoProjectId(project.id);
    if (await getWorkspace(id)) continue;
    const owner = project.createdBy ?? data.me;
    await createWorkspace({
      id,
      name: project.name,
      createdBy: owner,
      sidebarProject: true,
      ...(project.repo ? { repo: project.repo } : {}),
      ...(project.color ? { color: project.color } : {}),
      ...(project.goal ? { goal: project.goal } : {}),
    });
    for (const member of project.members ?? [])
      if (member !== owner) await addWorkspaceCollaborator(id, member, owner);
  }
  if (data.pins?.length) {
    const { getPins, setPins } = await import("../../pins");
    if (!(await getPins(data.me)).length)
      await setPins(data.me, data.pins.map(demoSessionId));
  }
  await publishDemoReviews(data.sessions);
  // The registry is in memory by now, so archiving goes through it.
  const { isArchivedId, setArchived, warmArchiveRegistry } =
    await import("../../archive");
  await warmArchiveRegistry();
  for (const session of data.sessions) {
    const id = demoSessionId(session.id);
    if (session.archived && !isArchivedId(id)) await setArchived(id, true);
  }
  const { setProfileImage } = await import("../../user-profiles");
  for (const person of data.people) {
    if (!person.image) continue;
    await setProfileImage(
      person.name,
      await readFile(join(demoMediaDir(), person.image)),
      "image/png",
    );
  }
  await writeJson(recordsPath(), { at: new Date().toISOString() });
}
