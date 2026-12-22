/**
 * A demo account: one folder of made-up content that a real server boots
 * from. `OPENSESSION_DEMO=1` with `OPENSESSION_DEMO_DATASET=<folder>` seeds it
 * instead of the built-in fixtures, and everything after that is the ordinary
 * product: real repositories and worktrees, real transcripts, real runs.
 *
 * The folder holds `demo.json` (this shape) and a `media/` directory. Text in
 * the dataset may say `{{media}}/shot.png` for a file there and
 * `{{session:uploads}}` for the id of another session in the set.
 */

import { readFile } from "fs/promises";
import { join } from "path";
import type { CanvasDocument } from "../../canvas";

export interface DemoPerson {
  /** First name; also the login pull requests and reviews carry. */
  name: string;
  /** A picture under `media/`. */
  image?: string;
}

export interface DemoRepo {
  id: string;
  label?: string;
  default?: boolean;
  description?: string;
  /** Path to text, committed on the default branch. */
  files: Record<string, string>;
}

export interface DemoProject {
  id: string;
  name: string;
  color?: string;
  repo?: string;
  createdBy?: string;
  members?: string[];
  goal?: string;
}

export interface DemoQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string }[];
}

/** One thing in a session's transcript, oldest first. */
export type DemoEntry = { ago?: number; seconds?: number } & (
  | { user: string; by?: string; images?: string[] }
  | { text: string }
  | { tool: string; input: unknown; output?: string; error?: boolean }
  | { know: string; detail: string }
  | { asked: DemoQuestion; answer: string }
  | { compacted: string }
);

export interface DemoFileChange {
  path: string;
  /** The file's text on the branch; null deletes it. */
  content: string | null;
}

export interface DemoCheck {
  name: string;
  state: "passed" | "failed" | "running";
  seconds?: number;
}

export interface DemoPullRequest {
  number: number;
  title: string;
  body: string;
  merged?: boolean;
  reviewers?: {
    by: string;
    state: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "PENDING";
  }[];
  comments?: {
    by: string;
    body: string;
    ago?: number;
    path?: string;
    line?: number;
  }[];
  checks?: DemoCheck[];
  /** The automated review: a score out of five and what it found. */
  review?: {
    score: number;
    findings: { title: string; detail: string; path: string; line: number }[];
  };
}

export interface DemoSession {
  id: string;
  title: string;
  by: string;
  repo?: string;
  project?: string;
  branch?: string;
  /** Minutes since the last thing happened. */
  ago: number;
  archived?: boolean;
  /** Its own change is on the default branch already. */
  shipped?: boolean;
  /** Hands work to other sessions: a project's home chat. */
  coordinator?: boolean;
  /** Teammates who have it open while the demo runs. */
  here?: string[];
  /** The one of them who is writing a message. */
  typing?: string;
  /** Commits on the branch, oldest first. */
  commits?: { message: string; by?: string; files: DemoFileChange[] }[];
  pr?: DemoPullRequest;
  transcript: DemoEntry[];
  /** Files the session saved, by path in its assets. */
  assets?: Record<string, { file?: string; text?: string }>;
  canvas?: CanvasDocument;
  /** What `me` would likely say next. */
  suggestion?: string;
  /** A question still open. Answering it starts a real turn. */
  ask?: DemoQuestion;
  /** Sent when the demo starts, so the session is really working. */
  run?: { prompt: string; by?: string };
}

/** What the scripted agent does for a message that matches. */
export interface DemoScript {
  /** Case-insensitive pattern tested on the message. */
  match: string;
  steps: DemoStep[];
}

export type DemoStep =
  | { say: string }
  | { bash: string; description?: string }
  | { read: string }
  | { write: string; content: string }
  | { edit: string; find: string; replace: string }
  /** A session tool, by its full name. `refused` ends the turn when the
   *  person said no or never answered. */
  | { call: string; input: Record<string, unknown>; refused?: string }
  /** The model answers with an error the first `times` times. */
  | { fail: string; status: number; times: number };

export interface DemoDataset {
  version: number;
  /** Whose account it is. */
  me: string;
  people: DemoPerson[];
  repos: DemoRepo[];
  projects?: DemoProject[];
  sessions: DemoSession[];
  /** Session ids pinned for `me`. */
  pins?: string[];
  scripts?: DemoScript[];
  /** Said after a scripted answer: where to get a real one. */
  realModel?: string;
}

/** The folder this demo boots from, or null for the built-in fixtures. */
export function demoDatasetDir(): string | null {
  if (process.env.OPENSESSION_DEMO !== "1") return null;
  return process.env.OPENSESSION_DEMO_DATASET?.trim() || null;
}

const cache: { dir?: string; data?: Promise<DemoDataset> } = {};

export function loadDemoDataset(): Promise<DemoDataset> {
  const dir = demoDatasetDir();
  if (!dir) throw new Error("No demo dataset is configured");
  if (cache.dir !== dir || !cache.data) {
    cache.dir = dir;
    cache.data = readFile(join(dir, "demo.json"), "utf-8").then((text) =>
      parseDemoDataset(JSON.parse(text)),
    );
  }
  return cache.data;
}

const ID = /^[a-z0-9][a-z0-9-]*$/;

/** Fails loudly on a mistake in the content, naming where it is. */
export function parseDemoDataset(value: unknown): DemoDataset {
  const data = value as DemoDataset;
  if (!data || typeof data !== "object" || !Array.isArray(data.sessions))
    throw new Error("demo.json is not a demo dataset");
  const names = new Set(data.people?.map((person) => person.name));
  if (!names.has(data.me))
    throw new Error(`demo.json: "${data.me}" is not one of its people`);
  const repos = new Set(data.repos?.map((repo) => repo.id));
  const projects = new Set((data.projects ?? []).map((project) => project.id));
  const seen = new Set<string>();
  for (const session of data.sessions) {
    const at = `demo.json session "${session.id}"`;
    if (!ID.test(session.id)) throw new Error(`${at}: bad id`);
    if (seen.has(session.id)) throw new Error(`${at}: listed twice`);
    seen.add(session.id);
    if (!names.has(session.by))
      throw new Error(`${at}: unknown person "${session.by}"`);
    if (session.repo && !repos.has(session.repo))
      throw new Error(`${at}: unknown repo "${session.repo}"`);
    if (session.project && !projects.has(session.project))
      throw new Error(`${at}: unknown project "${session.project}"`);
    for (const name of session.here ?? [])
      if (!names.has(name)) throw new Error(`${at}: unknown person "${name}"`);
    if (session.commits?.length && !(session.repo && session.branch))
      throw new Error(`${at}: commits need a repo and a branch`);
    if (session.pr && !session.commits?.length)
      throw new Error(`${at}: a pull request needs commits`);
  }
  return data;
}

export function demoSessionId(id: string): string {
  return `bks-demo-${id}`;
}

export function demoProjectId(id: string): string {
  return `ws-demo-${id}`;
}

/** Resolves `{{media}}` and `{{session:x}}` anywhere in a JSON value. */
export function resolveDemoText<T>(value: T, mediaDir: string): T {
  if (typeof value === "string")
    return value
      .replaceAll("{{media}}", mediaDir)
      .replace(/\{\{session:([a-z0-9-]+)\}\}/g, (_, id: string) =>
        demoSessionId(id),
      ) as T;
  if (Array.isArray(value))
    return value.map((item) => resolveDemoText(item, mediaDir)) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        resolveDemoText(item, mediaDir),
      ]),
    ) as T;
  return value;
}
