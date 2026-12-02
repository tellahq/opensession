// View helpers for Library → Roadmap (components/Roadmap.tsx and
// components/roadmap/), kept apart so the component files stay
// component-only.

import { z } from "zod";
import {
  COMPANY_LABEL,
  ideaDemand,
  inScope,
  productName,
  type Idea,
  type InitiativeHealth,
  type ProductScope,
  type Roadmap,
  type RoadmapProduct,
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

/** The roadmap as one scope sees it: every initiative and idea, the company
 *  level's, or one product's. Directions and products stay whole. */
export function scopedRoadmap(roadmap: Roadmap, scope: ProductScope): Roadmap {
  if (scope === "all") return roadmap;
  return {
    ...roadmap,
    initiatives: roadmap.initiatives.filter((i) => inScope(i, scope)),
    ideas: roadmap.ideas.filter((i) => inScope(i, scope)),
  };
}

export function scopeLabel(roadmap: Roadmap, scope: ProductScope): string {
  if (scope === "all") return "All products";
  if (scope === "company") return COMPANY_LABEL;
  return productName(roadmap, scope);
}

/** The product a scope names, if it names one. */
export function scopeProduct(
  roadmap: Roadmap,
  scope: ProductScope,
): RoadmapProduct | undefined {
  return roadmap.products.find((p) => p.id === scope);
}

const SCOPE_KEY = "opensession-roadmap-scope";

/** The product picked last in this browser; All until one is. */
export function readRoadmapScope(): ProductScope {
  try {
    return localStorage.getItem(SCOPE_KEY) || "all";
  } catch {
    return "all";
  }
}

const HEADER_KEY = "opensession-roadmap-header";

/**
 * What the page header showed last time it had the roadmap: the product
 * menu's label and the count of new ideas on the Ideas tab. While the
 * roadmap loads the header draws the same words, so the menu does not pop in
 * and push the Plan/Ideas switch along, and the switch does not widen when
 * the count arrives.
 */
export interface RoadmapHeaderMemo {
  scopeLabel: string;
  newIdeas: number;
}

const storedHeaderMemo = z.object({
  scope: z.string(),
  scopeLabel: z.string(),
  newIdeas: z.number().int().nonnegative(),
});

export function readRoadmapHeaderMemo(scope: ProductScope): RoadmapHeaderMemo {
  const fallback = {
    scopeLabel: scope === "company" ? COMPANY_LABEL : "All products",
    newIdeas: 0,
  };
  try {
    const parsed = storedHeaderMemo.safeParse(
      JSON.parse(localStorage.getItem(HEADER_KEY) || "null"),
    );
    if (parsed.success && parsed.data.scope === scope)
      return {
        scopeLabel: parsed.data.scopeLabel,
        newIdeas: parsed.data.newIdeas,
      };
  } catch {
    // Unreadable: the scope's own name stands in.
  }
  return fallback;
}

export function saveRoadmapHeaderMemo(
  scope: ProductScope,
  memo: RoadmapHeaderMemo,
): void {
  try {
    localStorage.setItem(HEADER_KEY, JSON.stringify({ scope, ...memo }));
  } catch {
    // Private mode: the next load falls back to the scope's own name.
  }
}

export function saveRoadmapScope(scope: ProductScope): void {
  try {
    if (scope === "all") localStorage.removeItem(SCOPE_KEY);
    else localStorage.setItem(SCOPE_KEY, scope);
  } catch {
    // Private mode: the pick lasts for this page only.
  }
}
