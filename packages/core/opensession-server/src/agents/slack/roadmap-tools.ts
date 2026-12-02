/**
 * opensession-roadmap: the company roadmap for agents (store in
 * src/server/roadmap.ts, page in Library → Roadmap). Read the direction,
 * initiatives and ideas; file customer wishes and product ideas with their
 * evidence; link work and post progress on initiatives.
 *
 * Interactive-only, like the other opensession-* servers that write shared
 * state: a person is driving the turn. Automation runs never carry it, so
 * untrusted ticket text cannot rewrite the company's plan.
 */

import { z } from "zod";
import { createSdkMcpServer, tool } from "../../server/inprocess-mcp";
import {
  createInitiative,
  getRoadmap,
  linkWork,
  postInitiativeUpdate,
  setDirection,
  suggestIdea,
  updateIdea,
  updateInitiative,
} from "../../server/roadmap";
import {
  HEALTH_LABELS,
  HORIZON_LABELS,
  IDEA_STATUS_LABELS,
  INITIATIVE_HEALTHS,
  IDEA_STATUSES,
  ROADMAP_HORIZONS,
  SIGNAL_SOURCES,
  SIGNAL_SOURCE_LABELS,
  ideaDemand,
  initiativesIn,
  rankIdeas,
  type Idea,
  type Initiative,
  type Roadmap,
} from "../../shared/roadmap";

export interface RoadmapToolContext {
  /** The session the tools run in: the default for link_work and the
   *  provenance of every idea it files. */
  sessionId?: string;
  /** Who is driving, for attribution. */
  user?: string;
}

function text(s: string) {
  return { content: [{ type: "text" as const, text: s }] };
}

function fail(e: unknown) {
  return text(`Error: ${e instanceof Error ? e.message : String(e)}`);
}

function clip(s: string, max: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function asks(idea: Idea): string {
  const n = ideaDemand(idea);
  return `${n} ask${n === 1 ? "" : "s"}`;
}

function initiativeLine(i: Initiative, roadmap: Roadmap): string {
  const ideas = roadmap.ideas.filter((idea) => idea.initiativeId === i.id);
  const meta = [
    i.health ? HEALTH_LABELS[i.health] : null,
    i.target ?? null,
    i.owner ? `owner ${i.owner}` : null,
    ideas.length
      ? `${ideas.length} idea${ideas.length === 1 ? "" : "s"}`
      : null,
    i.links.length ? `${i.links.length} linked` : null,
  ].filter(Boolean);
  const latest = i.updates[i.updates.length - 1];
  return [
    `- [${i.id}] ${i.title}${meta.length ? ` (${meta.join(", ")})` : ""}`,
    i.summary ? `  ${clip(i.summary, 240)}` : null,
    latest
      ? `  Latest update ${latest.at.slice(0, 10)}: ${clip(latest.text, 200)}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
}

function ideaLine(idea: Idea, roadmap: Roadmap): string {
  const plannedIn = idea.initiativeId
    ? roadmap.initiatives.find((i) => i.id === idea.initiativeId)?.title
    : undefined;
  const last = idea.signals[idea.signals.length - 1];
  return [
    `- [${idea.id}] ${idea.title} (${asks(idea)}, ${IDEA_STATUS_LABELS[idea.status]}${plannedIn ? ` in "${plannedIn}"` : ""})`,
    idea.problem ? `  ${clip(idea.problem, 200)}` : null,
    last
      ? `  Latest: ${SIGNAL_SOURCE_LABELS[last.source]}${last.who ? ` (${last.who})` : ""}: ${clip(last.text, 200)}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export function renderRoadmap(roadmap: Roadmap, ideaLimit = 15): string {
  const parts: string[] = [];
  parts.push(
    `## Direction\n${roadmap.direction.text.trim() || "(Not written yet. Ask the person whether to draft one with set_direction.)"}`,
  );
  for (const horizon of ROADMAP_HORIZONS) {
    const items = initiativesIn(roadmap, horizon);
    if (horizon === "done") {
      if (items.length)
        parts.push(
          `## Done\n${items
            .slice(-10)
            .map((i) => `- [${i.id}] ${i.title}`)
            .join("\n")}`,
        );
      continue;
    }
    parts.push(
      `## ${HORIZON_LABELS[horizon]}\n${items.length ? items.map((i) => initiativeLine(i, roadmap)).join("\n") : "(none)"}`,
    );
  }
  const open = rankIdeas(roadmap.ideas.filter((i) => i.status === "new"));
  parts.push(
    `## Ideas not yet planned (${open.length}, most asked first)\n${
      open.length
        ? open
            .slice(0, ideaLimit)
            .map((idea) => ideaLine(idea, roadmap))
            .join("\n") +
          (open.length > ideaLimit
            ? `\n…${open.length - ideaLimit} more (list_ideas)`
            : "")
        : "(none)"
    }`,
  );
  return parts.join("\n\n");
}

export function createRoadmapMcpServer(ctx: RoadmapToolContext) {
  const by = ctx.user || undefined;
  const tools = [
    tool(
      "get_roadmap",
      "Read the company roadmap: the direction (where the company is going), the initiatives on Now, Next and Later with health and latest progress, and the most-asked ideas not yet planned. Read it before judging what matters, proposing product work or filing ideas.",
      {},
      async () => text(renderRoadmap(await getRoadmap())),
    ),
    tool(
      "get_initiative",
      "One initiative in full: summary, every progress update, linked sessions and pull requests, and the ideas planned into it with their evidence.",
      { initiative_id: z.string().describe("The initiative id (ini-…).") },
      async (args: { initiative_id: string }) => {
        const roadmap = await getRoadmap();
        const i = roadmap.initiatives.find((x) => x.id === args.initiative_id);
        if (!i) return text(`No initiative "${args.initiative_id}".`);
        const ideas = roadmap.ideas.filter(
          (idea) => idea.initiativeId === i.id,
        );
        return text(
          [
            `# ${i.title} [${i.id}]`,
            `${HORIZON_LABELS[i.horizon]}${i.health ? ` · ${HEALTH_LABELS[i.health]}` : ""}${i.target ? ` · ${i.target}` : ""}${i.owner ? ` · owner ${i.owner}` : ""}`,
            i.summary || "(No summary.)",
            `## Updates\n${i.updates.length ? i.updates.map((u) => `- ${u.at.slice(0, 10)}${u.by ? ` ${u.by}` : ""}${u.health ? ` [${HEALTH_LABELS[u.health]}]` : ""}: ${u.text}`).join("\n") : "(none)"}`,
            `## Linked work\n${i.links.length ? i.links.map((l) => `- ${l.kind}: ${l.title ? `${l.title} ` : ""}${l.ref}`).join("\n") : "(none)"}`,
            `## Ideas\n${ideas.length ? ideas.map((idea) => ideaLine(idea, roadmap)).join("\n") : "(none)"}`,
          ].join("\n\n"),
        );
      },
    ),
    tool(
      "list_ideas",
      "List roadmap ideas, most asked first. Check here before suggest_idea so a repeated ask adds to the idea that exists.",
      {
        status: z
          .enum(["new", "planned", "dismissed", "all"])
          .optional()
          .describe("Default new (not yet planned)."),
        query: z
          .string()
          .optional()
          .describe(
            "Only ideas whose title, problem or evidence mention this.",
          ),
        limit: z.number().optional().describe("Default 30, max 200."),
      },
      async (args: { status?: string; query?: string; limit?: number }) => {
        const roadmap = await getRoadmap();
        const status = args.status || "new";
        const q = args.query?.trim().toLowerCase();
        const ideas = rankIdeas(
          roadmap.ideas.filter(
            (idea) =>
              (status === "all" || idea.status === status) &&
              (!q ||
                [
                  idea.title,
                  idea.problem ?? "",
                  ...idea.signals.map((s) => s.text),
                ]
                  .join(" ")
                  .toLowerCase()
                  .includes(q)),
          ),
        ).slice(0, Math.min(200, Math.max(1, args.limit || 30)));
        return text(
          ideas.length
            ? ideas.map((idea) => ideaLine(idea, roadmap)).join("\n")
            : "No ideas match.",
        );
      },
    ),
    tool(
      "suggest_idea",
      "File a customer wish or product idea on the roadmap, with the evidence behind it. Use it whenever you come across one: a customer asking for something in a ticket or call, a teammate's request in Slack, a gap or rough edge you noticed in the product, a pattern in the data. When the idea already exists (list_ideas), pass its idea_id so this evidence adds to its demand. One idea per call.",
      {
        title: z
          .string()
          .optional()
          .describe(
            "Short, outcome-shaped title: 'Export recordings as GIF'. Needed unless idea_id is given.",
          ),
        problem: z
          .string()
          .optional()
          .describe("The problem behind the ask, in a sentence or two."),
        idea_id: z
          .string()
          .optional()
          .describe("An existing idea (idea-…) this evidence belongs to."),
        source: z
          .enum(SIGNAL_SOURCES)
          .describe(
            "customer: a customer asked; team: a teammate asked; agent: you noticed it; data: metrics or logs show it.",
          ),
        evidence: z
          .string()
          .describe(
            "The ask in the words it came in (quote it), or what you saw.",
          ),
        who: z
          .string()
          .optional()
          .describe("Who asked: the customer or company, or the teammate."),
        url: z
          .string()
          .optional()
          .describe("Where it came from: a ticket, thread, issue or chart."),
      },
      async (args: {
        title?: string;
        problem?: string;
        idea_id?: string;
        source: string;
        evidence: string;
        who?: string;
        url?: string;
      }) => {
        try {
          const { idea, merged } = await suggestIdea(
            {
              title: args.title,
              problem: args.problem,
              ideaId: args.idea_id,
              signal: {
                source: args.source,
                text: args.evidence,
                who: args.who,
                url: args.url,
                sessionId: ctx.sessionId,
              },
            },
            by,
          );
          return text(
            merged
              ? `Added the evidence to "${idea.title}" [${idea.id}], now ${asks(idea)}.`
              : `Filed "${idea.title}" [${idea.id}].`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "update_idea",
      "Change an idea: plan it into an initiative, dismiss it, reopen it, or fix its title or problem. Only when the person asks.",
      {
        idea_id: z.string(),
        title: z.string().optional(),
        problem: z.string().optional(),
        status: z.enum(IDEA_STATUSES).optional(),
        initiative_id: z
          .string()
          .optional()
          .describe("Plan the idea into this initiative (ini-…)."),
      },
      async (args: {
        idea_id: string;
        title?: string;
        problem?: string;
        status?: string;
        initiative_id?: string;
      }) => {
        try {
          const idea = await updateIdea(
            args.idea_id,
            {
              title: args.title,
              problem: args.problem,
              status: args.status,
              initiativeId: args.initiative_id,
            },
            by,
          );
          return text(
            `Updated "${idea.title}" (${IDEA_STATUS_LABELS[idea.status]}).`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "link_work",
      "Attach work to an initiative: this session by default, or a pull request or other URL. Do it when a session works on an initiative, so the roadmap shows what is moving it.",
      {
        initiative_id: z.string(),
        url: z
          .string()
          .optional()
          .describe(
            "A pull request or other http(s) link. Omit to link this session.",
          ),
        title: z.string().optional().describe("What the work is, briefly."),
      },
      async (args: { initiative_id: string; url?: string; title?: string }) => {
        try {
          const link = await linkWork(
            args.initiative_id,
            args.url
              ? { url: args.url, title: args.title }
              : { sessionId: ctx.sessionId, title: args.title },
            by,
          );
          return text(`Linked ${link.kind} to the initiative.`);
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "post_initiative_update",
      "Post a progress update on an initiative: what moved, what is next, what is blocked. Optionally set its health.",
      {
        initiative_id: z.string(),
        text: z.string().describe("The update, a few short sentences."),
        health: z.enum(INITIATIVE_HEALTHS).optional(),
      },
      async (args: {
        initiative_id: string;
        text: string;
        health?: string;
      }) => {
        try {
          await postInitiativeUpdate(
            args.initiative_id,
            { text: args.text, health: args.health },
            by,
          );
          return text("Posted.");
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "create_initiative",
      "Add an initiative to the roadmap. Only when the person asks for it or agrees to it.",
      {
        title: z.string(),
        summary: z
          .string()
          .optional()
          .describe(
            "Markdown: what it is, why it matters, how we know it worked.",
          ),
        horizon: z.enum(ROADMAP_HORIZONS).optional().describe("Default next."),
        target: z.string().optional().describe("Free text: 'Q1 2027'."),
        owner: z.string().optional(),
      },
      async (args: {
        title: string;
        summary?: string;
        horizon?: string;
        target?: string;
        owner?: string;
      }) => {
        try {
          const i = await createInitiative(args, by);
          return text(
            `Created "${i.title}" [${i.id}] on ${HORIZON_LABELS[i.horizon]}.`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "update_initiative",
      "Change an initiative: title, summary, horizon (now, next, later, done), health, target or owner. Only when the person asks for it or agrees to it.",
      {
        initiative_id: z.string(),
        title: z.string().optional(),
        summary: z.string().optional(),
        horizon: z.enum(ROADMAP_HORIZONS).optional(),
        health: z.enum(INITIATIVE_HEALTHS).optional(),
        target: z.string().optional(),
        owner: z.string().optional(),
      },
      async (args: {
        initiative_id: string;
        title?: string;
        summary?: string;
        horizon?: string;
        health?: string;
        target?: string;
        owner?: string;
      }) => {
        try {
          const { initiative_id, ...patch } = args;
          const i = await updateInitiative(initiative_id, patch, by);
          return text(`Updated "${i.title}" (${HORIZON_LABELS[i.horizon]}).`);
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "set_direction",
      "Replace the company direction: a few short paragraphs (Markdown) on where the company is going. Every session reads it. Only with the person's agreement on the exact text.",
      { text: z.string() },
      async (args: { text: string }) => {
        try {
          await setDirection(args.text, by);
          return text("Saved the direction.");
        } catch (e) {
          return fail(e);
        }
      },
    ),
  ];
  return createSdkMcpServer({
    name: "opensession-roadmap",
    version: "1.0.0",
    tools,
  });
}
