// The Board: each of your live sessions as a tile whose shape follows where
// the agent is, so a glance says what needs you and what is done without
// reading a transcript. Four shapes:
//
//   ask      a question only you can answer, with its answers as buttons
//   working  the agent's plan (or its last few steps) and what you asked
//   result   what it did, in one line, with the media it showed and its PR
//   failed   the run stopped on an error you have to deal with
//
// Everything here is pure: the page loads the desk state and each session's
// thread (server session-thread.ts) and this turns them into tiles.

import type { ToolFamily } from "@tellahq/opensession-protocol/tool-presentation";
import type { PlanItem } from "@tellahq/opensession-protocol/todo-plan";
import type { SessionThread } from "./api";
import type { DeskBoardItem, DeskBoardState } from "./desk";
import type { TranscriptEntry, UnifiedSession } from "./types";
import { workSummaryTitle } from "./work-summary";

export type TileBucket = "waiting" | "review" | "running";

export interface TileOption {
  label: string;
  /** The agent marked it "(Recommended)"; the mark itself is cut. */
  recommended: boolean;
}

export interface TileMedia {
  kind: "image" | "video";
  /** A ready `/media?path=` (or http) src. */
  src: string;
}

export interface TilePr {
  number: number;
  url?: string;
  state?: string;
  additions?: number;
  deletions?: number;
  checks?: { passed: number; failed: number; pending: number };
}

interface TileBase {
  id: string;
  /** The session's title: on an ask or a result it is the small line under
   *  the headline, on a working tile it is the heading. */
  title: string;
  repo?: string;
  at: string;
  /** What you last asked, one line. */
  ask?: string;
}

export type AgentTile =
  | (TileBase & {
      kind: "ask";
      question: string;
      /** What it did before asking, when the question closes its answer. */
      context?: string;
      options: TileOption[];
      /** Its answers can be sent from the tile: one question, from the run's
       *  own card. Otherwise the tile sends you to the session. */
      answerable: boolean;
      /** Asked in its answer rather than on a card: a reply answers it. */
      prose?: boolean;
      questionId?: string;
    })
  | (TileBase & {
      kind: "working";
      plan?: PlanItem[];
      /** What it is doing right now ("Editing router.ts"). */
      now?: string;
      /** The turn's work so far, one sentence ("Read 4 files, ran 2
       *  commands"). */
      work?: string;
      since?: string;
    })
  | (TileBase & {
      kind: "result";
      headline: string;
      detail?: string;
      media: TileMedia[];
      pr?: TilePr;
    })
  | (TileBase & { kind: "failed"; error: string });

/** Pictures a result tile shows in its strip. */
export const TILE_MEDIA = 4;
/** Longest headline before it is cut at a word. */
const HEADLINE_MAX = 140;
const DETAIL_MAX = 180;
const ASK_MAX = 90;

const RECOMMENDED_RE = /\s*\((?:recommended|suggested)\)\s*$/i;

/** One answer as a button: "(Recommended)" becomes the filled one. */
export function tileOption(label: string): TileOption {
  const recommended = RECOMMENDED_RE.test(label);
  return {
    label: recommended ? label.replace(RECOMMENDED_RE, "") : label,
    recommended,
  };
}

/** Cut at a word, with an ellipsis, when longer than `max`. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

/**
 * Markdown as plain prose: no code blocks, tables, media lines, headings'
 * hashes, emphasis, link targets or list markers. Line breaks inside a
 * paragraph become spaces; paragraphs stay apart.
 */
export function plainProse(markdown: string): string[] {
  const withoutBlocks = markdown
    .replace(/```[\s\S]*?(```|$)/g, "\n\n")
    .replace(/^\s*OPENSESSION_[A-Z_]+:.*$/gm, "")
    .replace(/^\s*(?:before|after):\s*\/media\?path=\S+\s*$/gim, "");
  const paragraphs: string[] = [];
  for (const block of withoutBlocks.split(/\n\s*\n/)) {
    const lines = block
      .split("\n")
      .filter((line) => !/^\s*\|/.test(line))
      .filter((line) => !/^\s*(?:[-*_]\s*){3,}$/.test(line))
      .filter((line) => !/^\s*>\s*\[!/.test(line))
      .map((line) =>
        line
          .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
          .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
          .replace(/^\s*#{1,6}\s+/, "")
          .replace(/^\s*>\s?/, "")
          .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
          .replace(/(\*\*|__)(.+?)\1/g, "$2")
          .replace(/(^|[^\w*])[*_](\S(?:.*?\S)?)[*_](?=[^\w*]|$)/g, "$1$2")
          .replace(/`([^`]+)`/g, "$1")
          .trim(),
      )
      .filter(Boolean);
    if (lines.length) paragraphs.push(lines.join(" ").replace(/\s+/g, " "));
  }
  return paragraphs;
}

/** Sentences of a paragraph, not split inside "e.g." or a version number. */
function sentences(paragraph: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?](?=\s+["'(\[]?[A-Z0-9])/g;
  for (const m of paragraph.matchAll(re)) {
    const end = m.index + 1;
    const before = paragraph.slice(start, end);
    if (/\b(?:e\.g|i\.e|vs|etc|approx)\.$/i.test(before)) continue;
    out.push(before.trim());
    start = end;
  }
  const rest = paragraph.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/**
 * What the agent said it did, as a headline and an optional second line: the
 * first sentence of its last message, then the next one. Replies here lead
 * with the outcome, so the first sentence is the result, not a preamble.
 */
export function outcomeLines(markdown: string): {
  headline: string;
  detail?: string;
} {
  const paragraphs = plainProse(markdown);
  const first = paragraphs[0];
  if (!first) return { headline: "" };
  const [lead = first, next] = sentences(first);
  const detail = next ?? paragraphs[1];
  const headline = clip(
    lead.replace(/^[^\p{L}\p{N}"'(]+/u, "").replace(/:$/, "."),
    HEADLINE_MAX,
  );
  return detail
    ? { headline, detail: clip(sentences(detail)[0] ?? detail, DETAIL_MAX) }
    : { headline };
}

/**
 * The question an answer ends on ("Want me to open a PR?"), when its last
 * paragraph closes with one: the agent stopped to ask, so the tile asks too.
 */
export function closingQuestion(markdown: string): string | undefined {
  const last = plainProse(markdown).at(-1);
  if (!last?.endsWith("?")) return undefined;
  const sentence = sentences(last).at(-1);
  return sentence ? clip(sentence, HEADLINE_MAX) : undefined;
}

/** A message reduced to one quiet line ("You: Map the Alps"). */
export function oneLine(markdown: string, max = ASK_MAX): string {
  const paragraphs = plainProse(markdown);
  return clip(paragraphs.join(" "), max);
}

/** The latest message of a kind in a thread's latest turn. */
function lastOf(
  entries: readonly TranscriptEntry[],
  type: "user" | "assistant",
): TranscriptEntry | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type === type && entry.content.trim()) return entry;
  }
  return undefined;
}

/** The pictures and videos a result tile shows, most deliberate first: the
 *  walkthrough's demo and after shots, then what the agent showed in its
 *  messages. */
export function tileMedia(
  session: Pick<UnifiedSession, "walkthrough"> | undefined,
  shown: { images?: readonly string[]; videos?: readonly string[] } | undefined,
): TileMedia[] {
  const media: TileMedia[] = [];
  const seen = new Set<string>();
  const add = (kind: TileMedia["kind"], src: string | undefined) => {
    if (!src || seen.has(src)) return;
    seen.add(src);
    media.push({ kind, src });
  };
  const local = (path: string) =>
    path.startsWith("/media?") || /^https?:/.test(path)
      ? path
      : `/media?path=${encodeURIComponent(path)}`;
  const walkthrough = session?.walkthrough;
  if (walkthrough?.video) add("video", local(walkthrough.video));
  for (const shot of walkthrough?.shots ?? []) {
    const path = shot.after ?? shot.before;
    if (path) add("image", local(path));
  }
  for (const src of shown?.videos ?? []) add("video", src);
  for (const src of shown?.images ?? []) add("image", src);
  return media.slice(0, TILE_MEDIA);
}

const STEP_VERB: Partial<Record<ToolFamily, string>> = {
  run: "Running",
  file: "Reading",
  edit: "Editing",
  find: "Searching",
  web: "Browsing",
  agent: "Delegating",
  skill: "Using",
};

/**
 * A tool call as the step a working tile names: a verb for what kind of work
 * it is, then its object, a file by its name alone ("Editing router.ts").
 */
export function stepLabel(family: ToolFamily, detail: string): string {
  if (family === "checklist") return "Updating the plan";
  const object = /^[^\s]*\/[^\s]+$/.test(detail)
    ? detail.slice(detail.lastIndexOf("/") + 1) || detail
    : detail;
  const verb = STEP_VERB[family];
  return verb && object ? `${verb} ${object}` : object;
}

const KIND_RANK: Record<AgentTile["kind"], number> = {
  ask: 0,
  failed: 1,
  result: 2,
  working: 3,
};

/** Questions first, then failures, results and what still runs; the order
 *  within each kind is kept. */
export function byUrgency<T extends { tile: AgentTile }>(tiles: T[]): T[] {
  return tiles
    .map((entry, i) => ({ entry, i }))
    .sort(
      (a, b) =>
        KIND_RANK[a.entry.tile.kind] - KIND_RANK[b.entry.tile.kind] ||
        a.i - b.i,
    )
    .map(({ entry }) => entry);
}

/**
 * What the run is doing now: its latest tool call as its row label
 * (`summarize`, "Editing checkout.ts"), or undefined before the first one.
 */
export function currentStep(
  entries: readonly TranscriptEntry[],
  summarize: (entry: TranscriptEntry) => string,
): string | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type !== "tool_use") continue;
    const label = summarize(entry).trim();
    if (label) return clip(label, ASK_MAX);
  }
  return undefined;
}

function prOf(
  item: DeskBoardItem,
  session: UnifiedSession | undefined,
): TilePr | undefined {
  const number = item.pr?.number ?? session?.prNumber;
  if (!number) return undefined;
  return {
    number,
    url: item.pr?.url ?? session?.prUrl,
    state: item.pr?.state ?? session?.prState,
    ...(session?.prAdditions !== undefined
      ? { additions: session.prAdditions, deletions: session.prDeletions }
      : {}),
    ...(item.pr?.checks ? { checks: item.pr.checks } : {}),
  };
}

/**
 * One session as a tile. `thread` is absent until its conversation has
 * loaded; the tile still takes its shape from what the list knows.
 */
export function agentTile({
  item,
  bucket,
  session,
  thread,
  summarize,
}: {
  item: DeskBoardItem;
  bucket: TileBucket;
  session?: UnifiedSession;
  thread?: SessionThread;
  summarize: (entry: TranscriptEntry) => string;
}): AgentTile {
  const entries = thread?.entries ?? [];
  const lastAsk = lastOf(entries, "user") ?? thread?.first ?? undefined;
  const base: TileBase = {
    id: item.sessionId,
    title: item.title,
    ...(item.repo ? { repo: item.repo } : {}),
    at: item.lastActivity,
    ...(lastAsk ? { ask: oneLine(lastAsk.content) } : {}),
  };
  const answer = lastOf(entries, "assistant");

  if (bucket === "waiting") {
    const question = item.question;
    if (question)
      return {
        ...base,
        kind: "ask",
        question: question.text,
        options: (question.options ?? []).map(tileOption),
        answerable:
          question.kind !== "human" &&
          !!question.questionId &&
          (question.options?.length ?? 0) > 0,
        ...(question.questionId ? { questionId: question.questionId } : {}),
      };
    // Blocked with no card: the agent's last words are the question.
    return {
      ...base,
      kind: "ask",
      question: answer
        ? outcomeLines(answer.content).headline
        : "Waiting for you",
      options: [],
      answerable: false,
    };
  }

  if (bucket === "running") {
    const now = currentStep(entries, summarize);
    const work = workSummaryTitle(entries);
    return {
      ...base,
      kind: "working",
      ...(thread?.plan?.length ? { plan: thread.plan } : {}),
      ...(now ? { now } : {}),
      ...(work ? { work } : {}),
      ...(session?.runStartedAt ? { since: session.runStartedAt } : {}),
    };
  }

  if (session?.lastRunError)
    return { ...base, kind: "failed", error: session.lastRunError.message };

  const lines = answer ? outcomeLines(answer.content) : { headline: "" };
  const asked = answer && closingQuestion(answer.content);
  if (asked)
    return {
      ...base,
      kind: "ask",
      question: asked,
      ...(lines.headline && lines.headline !== asked
        ? { context: lines.headline }
        : {}),
      options: [],
      answerable: false,
      prose: true,
    };
  const pr = prOf(item, session);
  return {
    ...base,
    kind: "result",
    headline: lines.headline || item.title,
    ...(lines.detail ? { detail: lines.detail } : {}),
    media: tileMedia(session, thread?.shown ?? answer),
    ...(pr ? { pr } : {}),
  };
}

/** The board's order: questions, then finished work, then what still runs,
 *  each newest first as the desk state already sends them. */
export function boardItems(
  state: DeskBoardState,
): Array<{ item: DeskBoardItem; bucket: TileBucket }> {
  return [
    ...state.waiting.map((item) => ({ item, bucket: "waiting" as const })),
    ...state.review.map((item) => ({ item, bucket: "review" as const })),
    ...state.running.map((item) => ({ item, bucket: "running" as const })),
  ];
}

/** How many columns fit: one per `min` pixels, at most `max`. */
export function columnCount(width: number, min = 320, max = 3): number {
  return Math.max(1, Math.min(max, Math.floor(width / min)));
}

/**
 * Deal tiles into columns left to right, so reading order runs across the
 * top row first and the most urgent tiles stay at the top of the board.
 */
export function dealColumns<T>(items: readonly T[], columns: number): T[][] {
  const out: T[][] = Array.from({ length: Math.max(1, columns) }, () => []);
  items.forEach((item, i) => out[i % out.length]!.push(item));
  return out;
}
