/**
 * opensession-roadmap: the company roadmap for agents (store in
 * src/server/roadmap.ts, page in Library → Roadmap). Read the company and
 * product directions, initiatives and ideas; file customer wishes and
 * product ideas with their evidence; link work and post progress on
 * initiatives.
 *
 * Every item belongs to the company level or one product. A product is
 * named by id or name; without one, a new idea or initiative goes to the
 * product whose repository this session works in, when there is exactly
 * one.
 *
 * Interactive sessions get every tool. An automation gets it only when a
 * person names it in the automation's MCP allowlist, and then only the
 * reads (usage_numbers included), suggest_idea, link_work and
 * post_initiative_update
 * (AUTOMATION_ROADMAP_TOOLS): a weekly run can keep the plan current from
 * meetings and shipped work, but never rewrite a direction, add or move an
 * initiative, or edit a product.
 */

import { z } from "zod";
import { createSdkMcpServer, tool } from "../../server/inprocess-mcp";
import {
  getMeetingNote,
  listAllMeetingNotes,
} from "../../server/meeting-notes";
import {
  createInitiative,
  createProduct,
  getRoadmap,
  linkWork,
  postInitiativeUpdate,
  setDirection,
  suggestIdea,
  updateIdea,
  updateInitiative,
  updateProduct,
} from "../../server/roadmap";
import {
  COMPANY_LABEL,
  HEALTH_LABELS,
  HORIZON_LABELS,
  IDEA_STATUS_LABELS,
  INITIATIVE_HEALTHS,
  IDEA_STATUSES,
  ROADMAP_HORIZONS,
  SIGNAL_SOURCES,
  SIGNAL_SOURCE_LABELS,
  ideaDemand,
  inScope,
  productName,
  productsForRepos,
  rankIdeas,
  resolveProduct,
  type Idea,
  type Initiative,
  type ProductScope,
  type Roadmap,
} from "../../shared/roadmap";

export interface RoadmapToolContext {
  /** The session the tools run in: the default for link_work and the
   *  provenance of every idea it files. */
  sessionId?: string;
  /** Who is driving, for attribution. */
  user?: string;
  /** The registered repositories this session works in (none for a scratch
   *  session), for the default product. Resolved per call. */
  repos?: () => Promise<string[]> | string[];
  /** Set for an automation run: its name, for attribution, and the run
   *  gets AUTOMATION_ROADMAP_TOOLS only. */
  automation?: string;
}

/** What an automation that a person opted in may call: read the plan and
 *  the meetings, file evidence, link work and post progress. */
export const AUTOMATION_ROADMAP_TOOLS: ReadonlySet<string> = new Set([
  "get_roadmap",
  "get_initiative",
  "list_ideas",
  "usage_numbers",
  "recent_meetings",
  "get_meeting_notes",
  "suggest_idea",
  "link_work",
  "post_initiative_update",
]);

function day(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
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

const PRODUCT_ARG = z
  .string()
  .optional()
  .describe(
    'A product id or name, or "company" for the level above every product. Defaults to the product of this session\'s repository.',
  );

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

function ideaLine(idea: Idea, roadmap: Roadmap, showProduct: boolean): string {
  const plannedIn = idea.initiativeId
    ? roadmap.initiatives.find((i) => i.id === idea.initiativeId)?.title
    : undefined;
  const last = idea.signals[idea.signals.length - 1];
  return [
    `- [${idea.id}] ${idea.title} (${showProduct ? `${productName(roadmap, idea.product)}, ` : ""}${asks(idea)}, ${IDEA_STATUS_LABELS[idea.status]}${plannedIn ? ` in "${plannedIn}"` : ""})`,
    idea.problem ? `  ${clip(idea.problem, 200)}` : null,
    last
      ? `  Latest: ${SIGNAL_SOURCE_LABELS[last.source]}${last.who ? ` (${last.who})` : ""}: ${clip(last.text, 200)}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** One level's plan: its direction, then its initiatives by horizon. */
function renderLevel(
  roadmap: Roadmap,
  title: string,
  direction: string,
  items: Initiative[],
): string {
  const parts = [
    `# ${title}`,
    `Direction: ${direction.trim() || "(not written yet)"}`,
  ];
  for (const horizon of ROADMAP_HORIZONS) {
    const here = items.filter((i) => i.horizon === horizon);
    if (horizon === "done") {
      if (here.length)
        parts.push(
          `## Done\n${here
            .slice(-10)
            .map((i) => `- [${i.id}] ${i.title}`)
            .join("\n")}`,
        );
      continue;
    }
    parts.push(
      `## ${HORIZON_LABELS[horizon]}\n${here.length ? here.map((i) => initiativeLine(i, roadmap)).join("\n") : "(none)"}`,
    );
  }
  return parts.join("\n");
}

export function renderRoadmap(
  roadmap: Roadmap,
  scope: ProductScope = "all",
  ideaLimit = 15,
  here: string[] = [],
): string {
  const parts: string[] = [];
  if (roadmap.products.length)
    parts.push(
      `Products: ${roadmap.products
        .map(
          (p) =>
            `${p.name} [${p.id}]${p.repos.length ? ` (repos ${p.repos.join(", ")})` : ""}`,
        )
        .join(
          "; ",
        )}.${here.length ? ` This session works on ${here.join(", ")}.` : ""}`,
    );
  if (scope === "all" || scope === "company")
    parts.push(
      renderLevel(
        roadmap,
        roadmap.products.length ? COMPANY_LABEL : "Roadmap",
        roadmap.direction.text ||
          "(Not written yet. Ask the person whether to draft one with set_direction.)",
        roadmap.initiatives.filter((i) => !i.product),
      ),
    );
  for (const product of roadmap.products) {
    if (scope !== "all" && scope !== product.id) continue;
    if (scope === product.id)
      parts.push(
        `Company direction: ${roadmap.direction.text.trim() || "(not written yet)"}`,
      );
    parts.push(
      renderLevel(
        roadmap,
        product.name,
        product.direction.text,
        roadmap.initiatives.filter((i) => i.product === product.id),
      ),
    );
  }
  const open = rankIdeas(
    roadmap.ideas.filter((i) => i.status === "new" && inScope(i, scope)),
  );
  parts.push(
    `# Ideas not yet planned (${open.length}, most asked first)\n${
      open.length
        ? open
            .slice(0, ideaLimit)
            .map((idea) => ideaLine(idea, roadmap, scope === "all"))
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
  const by = ctx.automation
    ? `${ctx.automation} (automation)`
    : ctx.user || undefined;
  const sessionProducts = async (roadmap: Roadmap) =>
    productsForRepos(roadmap, (await ctx.repos?.()) ?? []);

  /** A scope from a tool's `product` argument: the named one, or "all". */
  const scopeOf = (roadmap: Roadmap, ref?: string): ProductScope => {
    const want = ref?.trim().toLowerCase();
    if (!want || want === "all") return "all";
    return resolveProduct(roadmap, ref)?.id ?? "company";
  };

  /** The product a new item goes to: the named one, else this session's
   *  when it works on exactly one. Undefined is the company level. */
  const productFor = async (
    roadmap: Roadmap,
    ref?: string,
  ): Promise<string | undefined> => {
    if (ref?.trim()) return resolveProduct(roadmap, ref)?.id;
    const mine = await sessionProducts(roadmap);
    return mine.length === 1 ? mine[0]!.id : undefined;
  };

  const tools = [
    tool(
      "get_roadmap",
      "Read the company roadmap: the products and the repositories each covers, the company direction and each product's, the initiatives on Now, Next and Later with health and latest progress, and the most-asked ideas not yet planned. Read it before judging what matters, proposing product work or filing ideas.",
      {
        product: z
          .string()
          .optional()
          .describe(
            'Only this product (id or name) with the company direction, or "company" for the level above the products. Omit for everything.',
          ),
      },
      async (args: { product?: string }) => {
        try {
          const roadmap = await getRoadmap();
          const mine = (await sessionProducts(roadmap)).map((p) => p.name);
          return text(
            renderRoadmap(roadmap, scopeOf(roadmap, args.product), 15, mine),
          );
        } catch (e) {
          return fail(e);
        }
      },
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
            `${productName(roadmap, i.product)} · ${HORIZON_LABELS[i.horizon]}${i.health ? ` · ${HEALTH_LABELS[i.health]}` : ""}${i.target ? ` · ${i.target}` : ""}${i.owner ? ` · owner ${i.owner}` : ""}`,
            i.summary || "(No summary.)",
            `## Updates\n${i.updates.length ? i.updates.map((u) => `- ${u.at.slice(0, 10)}${u.by ? ` ${u.by}` : ""}${u.health ? ` [${HEALTH_LABELS[u.health]}]` : ""}: ${u.text}`).join("\n") : "(none)"}`,
            `## Linked work\n${i.links.length ? i.links.map((l) => `- ${l.kind}: ${l.title ? `${l.title} ` : ""}${l.ref}`).join("\n") : "(none)"}`,
            `## Ideas\n${ideas.length ? ideas.map((idea) => ideaLine(idea, roadmap, false)).join("\n") : "(none)"}`,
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
        product: z
          .string()
          .optional()
          .describe(
            'Only this product (id or name), or "company". Omit for every product.',
          ),
        query: z
          .string()
          .optional()
          .describe(
            "Only ideas whose title, problem or evidence mention this.",
          ),
        limit: z.number().optional().describe("Default 30, max 200."),
      },
      async (args: {
        status?: string;
        product?: string;
        query?: string;
        limit?: number;
      }) => {
        try {
          const roadmap = await getRoadmap();
          const scope = scopeOf(roadmap, args.product);
          const status = args.status || "new";
          const q = args.query?.trim().toLowerCase();
          const ideas = rankIdeas(
            roadmap.ideas.filter(
              (idea) =>
                inScope(idea, scope) &&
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
              ? ideas
                  .map((idea) => ideaLine(idea, roadmap, scope === "all"))
                  .join("\n")
              : "No ideas match.",
          );
        } catch (e) {
          return fail(e);
        }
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
        product: PRODUCT_ARG.describe(
          'The product the ask is about (id or name), or "company" when it spans them. Defaults to the product of this session\'s repository; pass it when the ask is about another product, as a support ticket often is.',
        ),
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
        product?: string;
        idea_id?: string;
        source: string;
        evidence: string;
        who?: string;
        url?: string;
      }) => {
        try {
          const roadmap = await getRoadmap();
          const product = await productFor(roadmap, args.product);
          const { idea, merged } = await suggestIdea(
            {
              title: args.title,
              problem: args.problem,
              product: product ?? "company",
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
              : `Filed "${idea.title}" [${idea.id}] under ${productName(roadmap, idea.product)}.`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "update_idea",
      "Change an idea: plan it into an initiative, dismiss it, reopen it, move it to another product, or fix its title or problem. Only when the person asks.",
      {
        idea_id: z.string(),
        title: z.string().optional(),
        problem: z.string().optional(),
        status: z.enum(IDEA_STATUSES).optional(),
        product: z
          .string()
          .optional()
          .describe('Move it to this product (id or name), or "company".'),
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
        product?: string;
        initiative_id?: string;
      }) => {
        try {
          const idea = await updateIdea(
            args.idea_id,
            {
              title: args.title,
              problem: args.problem,
              status: args.status,
              product: args.product,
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
      "usage_numbers",
      "Open Session's usage numbers per week (Monday to Sunday, UTC), newest first: people active, sessions started and turns by mode (code, ask, scratch), failed turns per 100, stuck and cancelled turns, why turns failed, messages by app (web, phone, Mac, iPhone, Slack), places people opened (Library pages, Channels, Meetings, Roadmap, Desk), automation runs and how many failed, PRs opened and merged from sessions, and model cost at list price by provider and model, plus the same per person. Cite these in a weekly roadmap update or when judging whether a change helped.",
      {
        weeks: z
          .number()
          .optional()
          .describe(
            "How many weeks back, this one included. Default 4, max 26.",
          ),
        person: z
          .string()
          .optional()
          .describe("Only this person's rows (first name, as listed)."),
      },
      async (args: { weeks?: number; person?: string }) => {
        try {
          const { getWeeklyUsage } =
            await import("../../server/analytics-weekly");
          const { renderWeeklyUsage, WEEKLY_USAGE_DEFAULT_WEEKS } =
            await import("../../shared/usage-weekly");
          const weeks = Math.max(1, Math.min(26, Math.floor(args.weeks || 4)));
          // Read the page's own window when it covers the ask, so the tool
          // and the page share one cached build.
          const usage = await getWeeklyUsage(
            Math.max(weeks, WEEKLY_USAGE_DEFAULT_WEEKS),
          );
          return text(
            renderWeeklyUsage(
              { ...usage, weeks: usage.weeks.slice(-weeks) },
              { person: args.person },
            ),
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "recent_meetings",
      "List the team's recent meeting and huddle notes, newest first: date, title, where it ran, who was there, and the gist. Read one with get_meeting_notes. Decisions and plans made in meetings are what keeps the roadmap current.",
      {
        days: z
          .number()
          .optional()
          .describe("How far back to look. Default 7, max 60."),
        limit: z.number().optional().describe("Default 30, max 100."),
      },
      async (args: { days?: number; limit?: number }) => {
        try {
          const days = Math.min(60, Math.max(1, args.days || 7));
          const since = Date.now() - days * 86_400_000;
          const notes = (await listAllMeetingNotes())
            .filter((n) => n.endedAt >= since)
            .slice(0, Math.min(100, Math.max(1, args.limit || 30)));
          return text(
            notes.length
              ? notes
                  .map(
                    (n) =>
                      `- [${n.id}] ${day(n.startedAt)} ${n.title} (${n.place}${n.attendees.length ? `; ${n.attendees.join(", ")}` : ""})${n.gist ? `\n  ${clip(n.gist, 200)}` : ""}`,
                  )
                  .join("\n")
              : `No meeting notes in the last ${days} days.`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "get_meeting_notes",
      "One meeting's notes: the summary with its decisions and action items. Not the transcript.",
      { meeting_id: z.string().describe("The id from recent_meetings.") },
      async (args: { meeting_id: string }) => {
        try {
          const note = await getMeetingNote(args.meeting_id);
          if (!note) return text(`No meeting notes "${args.meeting_id}".`);
          return text(
            [
              `# ${note.title}`,
              `${day(note.startedAt)} · ${note.place}${note.attendees.length ? ` · ${note.attendees.join(", ")}` : ""}${note.source ? ` · ${note.source.url}` : ""}`,
              note.summary.trim() || "(No summary.)",
            ].join("\n\n"),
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
        product: PRODUCT_ARG,
        horizon: z.enum(ROADMAP_HORIZONS).optional().describe("Default next."),
        target: z.string().optional().describe("Free text: 'Q1 2027'."),
        owner: z.string().optional(),
      },
      async (args: {
        title: string;
        summary?: string;
        product?: string;
        horizon?: string;
        target?: string;
        owner?: string;
      }) => {
        try {
          const roadmap = await getRoadmap();
          const product = await productFor(roadmap, args.product);
          const i = await createInitiative({ ...args, product }, by);
          return text(
            `Created "${i.title}" [${i.id}] on ${HORIZON_LABELS[i.horizon]} under ${productName(roadmap, i.product)}.`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "update_initiative",
      "Change an initiative: title, summary, product, horizon (now, next, later, done), health, target or owner. Only when the person asks for it or agrees to it.",
      {
        initiative_id: z.string(),
        title: z.string().optional(),
        summary: z.string().optional(),
        product: z
          .string()
          .optional()
          .describe('Move it to this product (id or name), or "company".'),
        horizon: z.enum(ROADMAP_HORIZONS).optional(),
        health: z.enum(INITIATIVE_HEALTHS).optional(),
        target: z.string().optional(),
        owner: z.string().optional(),
      },
      async (args: {
        initiative_id: string;
        title?: string;
        summary?: string;
        product?: string;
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
      "Replace a direction: the company's, or one product's. A few short paragraphs (Markdown) on where it is going. Every session reads the company direction, and sessions in a product's repositories read that product's. Only with the person's agreement on the exact text.",
      {
        text: z.string(),
        product: z
          .string()
          .optional()
          .describe(
            "A product id or name for that product's direction. Omit (or company) for the company direction.",
          ),
      },
      async (args: { text: string; product?: string }) => {
        try {
          await setDirection(args.text, by, args.product);
          return text("Saved the direction.");
        } catch (e) {
          return fail(e);
        }
      },
    ),
    tool(
      "save_product",
      "Add a product to the roadmap, or change one: its name and the registered repositories that belong to it (sessions in those repositories read its plan). Only when the person asks.",
      {
        product: z
          .string()
          .optional()
          .describe("An existing product's id or name. Omit to add one."),
        name: z.string().optional().describe("Needed when adding."),
        repos: z
          .array(z.string())
          .optional()
          .describe("Registered repository ids; replaces the list."),
      },
      async (args: { product?: string; name?: string; repos?: string[] }) => {
        try {
          const roadmap = await getRoadmap();
          const existing = args.product
            ? resolveProduct(roadmap, args.product)
            : undefined;
          if (args.product && !existing)
            return text('"company" is not a product.');
          const saved = existing
            ? await updateProduct(
                existing.id,
                { name: args.name, repos: args.repos },
                by,
              )
            : await createProduct({ name: args.name, repos: args.repos }, by);
          return text(
            `Saved ${saved.name} [${saved.id}]${saved.repos.length ? ` with ${saved.repos.join(", ")}` : " with no repositories yet"}.`,
          );
        } catch (e) {
          return fail(e);
        }
      },
    ),
  ];
  return createSdkMcpServer({
    name: "opensession-roadmap",
    version: "1.0.0",
    tools: ctx.automation
      ? tools.filter((t) => AUTOMATION_ROADMAP_TOOLS.has(t.name))
      : tools,
  });
}
