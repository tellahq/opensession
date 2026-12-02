/**
 * The company roadmap, shared by the server store (server/roadmap.ts), its
 * agent tools (agents/slack/roadmap-tools.ts) and the Library page
 * (frontend/components/Roadmap.tsx).
 *
 * Three layers, each feeding the next:
 * - Direction: a few lines on where the company is going. Every interactive
 *   session reads it, so an agent can judge what matters.
 * - Initiatives: the bets, placed on Now, Next or Later (or Done), each with
 *   a health, progress updates and the sessions and pull requests doing it.
 * - Ideas: candidate improvements with the evidence behind them (customer
 *   asks, teammates, agents, data). Agents file them while they work; a
 *   repeated ask lands on the same idea, so demand adds up. A person plans an
 *   idea into an initiative or dismisses it.
 */

export const ROADMAP_HORIZONS = ["now", "next", "later", "done"] as const;
export type RoadmapHorizon = (typeof ROADMAP_HORIZONS)[number];

export const HORIZON_LABELS: Record<RoadmapHorizon, string> = {
  now: "Now",
  next: "Next",
  later: "Later",
  done: "Done",
};

export const INITIATIVE_HEALTHS = ["on-track", "at-risk", "off-track"] as const;
export type InitiativeHealth = (typeof INITIATIVE_HEALTHS)[number];

export const HEALTH_LABELS: Record<InitiativeHealth, string> = {
  "on-track": "On track",
  "at-risk": "At risk",
  "off-track": "Off track",
};

export const IDEA_STATUSES = ["new", "planned", "dismissed"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  new: "New",
  planned: "Planned",
  dismissed: "Dismissed",
};

export const SIGNAL_SOURCES = ["customer", "team", "agent", "data"] as const;
export type SignalSource = (typeof SIGNAL_SOURCES)[number];

export const SIGNAL_SOURCE_LABELS: Record<SignalSource, string> = {
  customer: "Customer",
  team: "Team",
  agent: "Agent",
  data: "Data",
};

export interface RoadmapDirection {
  /** Markdown. Empty until someone writes it. */
  text: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** Work attached to an initiative: a session, a pull request or any link. */
export interface RoadmapLink {
  id: string;
  kind: "session" | "pr" | "url";
  /** A session id for `session`, a URL otherwise. */
  ref: string;
  title?: string;
  addedAt: string;
  addedBy?: string;
}

export interface RoadmapUpdate {
  id: string;
  at: string;
  by?: string;
  text: string;
  /** The health this update set, when it set one. */
  health?: InitiativeHealth;
}

export interface Initiative {
  id: string;
  title: string;
  /** Markdown: what it is and why it matters. */
  summary: string;
  horizon: RoadmapHorizon;
  health?: InitiativeHealth;
  /** Free text: "Q1 2027", "Before the March launch". */
  target?: string;
  owner?: string;
  links: RoadmapLink[];
  /** Newest last. */
  updates: RoadmapUpdate[];
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  completedAt?: string;
}

/** One piece of evidence behind an idea. */
export interface RoadmapSignal {
  id: string;
  at: string;
  source: SignalSource;
  /** The ask in the words it came in, or what the data shows. */
  text: string;
  /** Who asked: a customer or company, a teammate. */
  who?: string;
  /** Where it came from: a ticket, a Slack thread, a chart. */
  url?: string;
  /** The session that filed it. */
  sessionId?: string;
  by?: string;
}

export interface Idea {
  id: string;
  title: string;
  /** The problem behind the ask, in a sentence or two. */
  problem?: string;
  status: IdeaStatus;
  /** Set once planned into an initiative. */
  initiativeId?: string;
  /** Newest last. */
  signals: RoadmapSignal[];
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface Roadmap {
  direction: RoadmapDirection;
  initiatives: Initiative[];
  ideas: Idea[];
}

export const EMPTY_ROADMAP: Roadmap = {
  direction: { text: "" },
  initiatives: [],
  ideas: [],
};

/** How many asks stand behind an idea: one per distinct asker, plus every
 *  signal without a name. */
export function ideaDemand(idea: Pick<Idea, "signals">): number {
  const named = new Set<string>();
  let anonymous = 0;
  for (const signal of idea.signals) {
    const who = signal.who?.trim().toLowerCase();
    if (who) named.add(who);
    else anonymous++;
  }
  return named.size + anonymous;
}

/** Ideas most asked for first, then the most recently asked. */
export function rankIdeas<T extends Pick<Idea, "signals" | "updatedAt">>(
  ideas: T[],
): T[] {
  return [...ideas].sort(
    (a, b) =>
      ideaDemand(b) - ideaDemand(a) ||
      (lastSignalAt(b) ?? b.updatedAt).localeCompare(
        lastSignalAt(a) ?? a.updatedAt,
      ),
  );
}

export function lastSignalAt(idea: Pick<Idea, "signals">): string | undefined {
  return idea.signals[idea.signals.length - 1]?.at;
}

/** Two titles for the same idea, whatever the case and punctuation. */
export function sameIdeaTitle(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return norm(a) === norm(b) && norm(a) !== "";
}

export function initiativesIn(
  roadmap: Pick<Roadmap, "initiatives">,
  horizon: RoadmapHorizon,
): Initiative[] {
  return roadmap.initiatives.filter((i) => i.horizon === horizon);
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

const CONTEXT_DIRECTION_CHARS = 900;
const CONTEXT_TITLES_PER_HORIZON = 8;

/**
 * The roadmap as a short note for an agent's context: the direction and the
 * initiatives on Now and Next, one line each. Empty while there is neither
 * a direction nor an initiative, so an instance without a roadmap adds
 * nothing to any prompt.
 */
export function roadmapContextNote(roadmap: Roadmap): string {
  const direction = roadmap.direction.text.trim();
  const line = (horizon: RoadmapHorizon) => {
    const items = initiativesIn(roadmap, horizon);
    if (!items.length) return null;
    const shown = items.slice(0, CONTEXT_TITLES_PER_HORIZON).map((i) => {
      const notes = [
        i.health && i.health !== "on-track" ? HEALTH_LABELS[i.health] : null,
        i.target ? i.target : null,
      ].filter(Boolean);
      return `${clip(i.title, 80)}${notes.length ? ` (${notes.join(", ")})` : ""}`;
    });
    const more = items.length - shown.length;
    return `${HORIZON_LABELS[horizon]}: ${shown.join(" · ")}${more > 0 ? ` · ${more} more` : ""}`;
  };
  const plan = [line("now"), line("next")].filter(Boolean);
  if (!direction && !plan.length) return "";
  return [
    "Company roadmap (Library → Roadmap). Weigh your work against it. The opensession-roadmap tools read the full roadmap, and file customer wishes and product ideas you come across as ideas.",
    direction ? `Direction: ${clip(direction, CONTEXT_DIRECTION_CHARS)}` : null,
    ...plan,
  ]
    .filter(Boolean)
    .join("\n");
}

function attr(value: string): string {
  return value.replace(/"/g, "'").replace(/\s+/g, " ").trim();
}

/** The opening prompt of a session that works on an initiative. */
export function initiativeSessionPrompt(
  initiative: Pick<
    Initiative,
    "id" | "title" | "summary" | "target" | "updates"
  >,
  ideas: Pick<Idea, "title" | "problem" | "signals">[] = [],
): string {
  const latest = initiative.updates[initiative.updates.length - 1];
  return [
    `Work on the roadmap initiative "${initiative.title}". Start by linking this session to it (opensession-roadmap link_work, initiative ${initiative.id}), then find the most useful next step and do it. Post a progress update on the initiative when you finish.`,
    "",
    `<roadmap-initiative id="${initiative.id}" title="${attr(initiative.title)}"${initiative.target ? ` target="${attr(initiative.target)}"` : ""}>`,
    initiative.summary.trim() || "(No summary yet.)",
    latest ? `\nLatest update: ${latest.text.trim()}` : null,
    ideas.length
      ? `\nIdeas planned into it:\n${ideas
          .map(
            (idea) =>
              `- ${idea.title}${idea.problem ? `: ${clip(idea.problem, 200)}` : ""} (${ideaDemand(idea)} ask${ideaDemand(idea) === 1 ? "" : "s"})`,
          )
          .join("\n")}`
      : null,
    "</roadmap-initiative>",
  ]
    .filter((part) => part !== null)
    .join("\n");
}

/** The opening prompt of a session that works on one idea. */
export function ideaSessionPrompt(
  idea: Pick<Idea, "id" | "title" | "problem" | "signals">,
): string {
  const signals = idea.signals.slice(-8);
  return [
    `Work on this product idea from the roadmap: ${idea.title}. Read the evidence, check how the product handles it today, and propose or build the smallest change that answers it.`,
    "",
    `<roadmap-idea id="${idea.id}" title="${attr(idea.title)}">`,
    idea.problem?.trim() || null,
    signals.length
      ? `Evidence:\n${signals
          .map(
            (s) =>
              `- ${SIGNAL_SOURCE_LABELS[s.source]}${s.who ? ` (${s.who})` : ""}: ${clip(s.text, 300)}${s.url ? ` ${s.url}` : ""}`,
          )
          .join("\n")}`
      : null,
    "</roadmap-idea>",
  ]
    .filter((part) => part !== null)
    .join("\n");
}

/** The prompt of a scout session: gather evidence and file ideas. */
export const ROADMAP_SCOUT_PROMPT = [
  "Find ideas for the company roadmap.",
  "",
  "1. Read the roadmap first (opensession-roadmap get_roadmap) so you know the direction and what is already planned or asked for.",
  "2. Gather evidence from what you can reach: support tickets and customer conversations, Slack channels where people ask for things, open issues, revenue and churn data, papercuts and failed or long sessions, and the product's own code where something is clearly missing or rough.",
  "3. File each distinct wish or improvement with suggest_idea: a short title, the problem behind it, and the evidence in the words it came in, with who asked and a link. When it matches an idea that already exists, pass that idea's id so the ask adds to its demand instead of making a duplicate.",
  "4. Finish with a short summary: the ideas you filed or added to, the strongest signals, and which initiatives they bear on.",
].join("\n");

/** The prompt of a session that drafts the direction with the person. */
export const ROADMAP_DIRECTION_PROMPT = [
  "Help me write the company direction for our roadmap: a few short paragraphs on where we are going, who we serve, and what we will and won't focus on this year.",
  "",
  "Read what you can reach first (the roadmap, the product's repositories and docs, recent customer conversations and revenue data), then propose a draft. Save it with opensession-roadmap set_direction once I agree.",
].join("\n");
