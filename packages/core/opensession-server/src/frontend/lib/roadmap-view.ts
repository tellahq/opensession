// View helpers for Library → Roadmap (components/Roadmap.tsx and
// components/roadmap/), kept apart so the component files stay
// component-only.

import {
  ideaDemand,
  type Idea,
  type InitiativeHealth,
  type Roadmap,
  type SignalSource,
} from "../../shared/roadmap";

export type RoadmapTab = "plan" | "ideas";

type BadgeTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info";

export const HEALTH_TONE: Record<InitiativeHealth, BadgeTone> = {
  "on-track": "success",
  "at-risk": "warning",
  "off-track": "danger",
};

export const SIGNAL_TONE: Record<SignalSource, BadgeTone> = {
  customer: "info",
  team: "neutral",
  agent: "accent",
  data: "success",
};

/** "1 ask", "4 asks". */
export function asksLabel(idea: Pick<Idea, "signals">): string {
  const n = ideaDemand(idea);
  return `${n} ask${n === 1 ? "" : "s"}`;
}

/** Markdown as one line of plain text, for a card's gist. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, " ")
    .replace(/[#>*_`~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ideasOf(roadmap: Roadmap, initiativeId: string): Idea[] {
  return roadmap.ideas.filter((idea) => idea.initiativeId === initiativeId);
}

/** Which kind of item an id names: initiatives and ideas share the panel. */
export function selectionKind(
  id: string | undefined,
): "initiative" | "idea" | null {
  if (!id) return null;
  if (id.startsWith("ini-")) return "initiative";
  if (id.startsWith("idea-")) return "idea";
  return null;
}

/** "Acme · 3d" for a signal's byline. */
export function sourcesLine(idea: Pick<Idea, "signals">): string {
  const sources = new Set(idea.signals.map((s) => s.source));
  return [...sources].map((s) => s[0]!.toUpperCase() + s.slice(1)).join(", ");
}
