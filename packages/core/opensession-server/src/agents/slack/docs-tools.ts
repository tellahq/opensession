/**
 * opensession-docs: the Docs pages people write in the app (Library → Docs),
 * for an agent to find, read and write. A page is a Markdown file in a space's
 * git repository (src/server/docs/service.ts); a write commits it under the
 * session's author and reaches anyone with the page open right away, through
 * the same worker the editor talks to.
 *
 * Interactive runs only (interactive-mcp.ts), and the team space only: a
 * shared session's turn can come from anyone in it and its transcript is
 * shared, so nobody's private pages are in reach. Automations get none, so
 * untrusted ticket text can never rewrite the team's pages.
 */

import {
  docsPageLink as pageLink,
  docsPageResultLine,
} from "@tellahq/opensession-protocol/docs-page";
import { z } from "zod";
import { createSdkMcpServer, tool } from "../../server/inprocess-mcp";
import { docs } from "../../server/docs/client";
import {
  isPagePath,
  normalizeDocPath,
  TEAM_SPACE,
} from "../../shared/docs/paths";
import type { DocsAuthor } from "../../shared/docs/types";

export interface DocsToolContext {
  sessionId?: string;
  /** The driver's display name, the author of what this run writes. */
  user?: string;
}

function text(s: string) {
  return { content: [{ type: "text" as const, text: s }] };
}

function errorMessage(error: Error | string): string {
  return error instanceof Error ? error.message : error;
}

/** A page path as an agent wrote it (`Roadmap`, `./Plans/Q1.md`), in the
 *  service's own spelling. */
export function docsPagePath(path: string): string {
  const clean = path.trim().replace(/^\/+/, "");
  const withExt = /\.md$/i.test(clean) ? clean : `${clean}.md`;
  // The service's own spelling (`./Roadmap.md` is `Roadmap.md`), so a
  // read and a write of one page share the merge base they key on.
  let canonical: string;
  try {
    canonical = normalizeDocPath(withExt);
  } catch {
    throw new Error(`"${path}" is not a page path.`);
  }
  if (!isPagePath(canonical)) throw new Error(`"${path}" is not a page path.`);
  return canonical;
}

/** What an agent last read of a page: the commit that held it, or its
 *  text when no commit did yet. */
interface PageRead {
  version?: string;
  markdown?: string;
}

const READ_SESSIONS = 500;
const READ_PAGES = 200;

/**
 * What each session's agent last read of each page, so its write merges
 * with what people typed since and never lands on another page. Kept per
 * session here, not in the server object: a run that reaches these tools
 * through the runner gets a new server for every call. The least recently
 * used session, and page, go first.
 */
const sessionReads = new Map<string, Map<string, PageRead>>();

function readsOf(sessionId: string): Map<string, PageRead> {
  const reads = sessionReads.get(sessionId) ?? new Map<string, PageRead>();
  sessionReads.delete(sessionId);
  sessionReads.set(sessionId, reads);
  for (const oldest of sessionReads.keys()) {
    if (sessionReads.size <= READ_SESSIONS) break;
    sessionReads.delete(oldest);
  }
  return reads;
}

function remember(
  reads: Map<string, PageRead>,
  key: string,
  page: { markdown: string; version?: string },
) {
  reads.delete(key);
  reads.set(
    key,
    page.version ? { version: page.version } : { markdown: page.markdown },
  );
  for (const oldest of reads.keys()) {
    if (reads.size <= READ_PAGES) break;
    reads.delete(oldest);
  }
}

export function createDocsMcpServer(ctx: DocsToolContext) {
  const spaces = [TEAM_SPACE];
  const author: DocsAuthor = { name: ctx.user || "Agent" };
  const spaceNames = `"${TEAM_SPACE}" (the team's pages)`;

  const spaceArg = z
    .string()
    .optional()
    .describe(`The space: ${spaceNames}. Defaults to "${TEAM_SPACE}".`);
  const pickSpace = (space: string | undefined): string => {
    const id = space?.trim() || TEAM_SPACE;
    if (!spaces.includes(id))
      throw new Error(`No space "${id}". Use ${spaceNames}.`);
    return id;
  };

  // A server made outside a session keeps its reads to itself.
  const own = new Map<string, PageRead>();
  const lastRead = () => (ctx.sessionId ? readsOf(ctx.sessionId) : own);
  const readKey = (space: string, path: string) => `${space}:${path}`;

  const tools = [
    tool(
      "list_pages",
      `List every page and folder in a Docs space as paths. A page's subpages live in the folder with its name ("Roadmap.md" and "Roadmap/Q1.md").`,
      { space: spaceArg },
      async (args: { space?: string }) => {
        try {
          const space = pickSpace(args.space);
          const entries = await docs.call("tree", space);
          if (!entries.length)
            return text(`The ${space} space has no pages yet.`);
          const lines = entries.map((entry) =>
            entry.type === "folder"
              ? `${entry.path}/`
              : `${entry.path}${entry.icon ? ` ${entry.icon}` : ""}`,
          );
          return text(
            `${entries.length} entries in ${space}:\n${lines.join("\n")}`,
          );
        } catch (error) {
          return text(
            `Failed to list pages: ${errorMessage(error instanceof Error ? error : String(error))}`,
          );
        }
      },
    ),
    tool(
      "search_pages",
      "Search page titles and text in the team space. Returns paths with a snippet, best match first.",
      {
        query: z.string().describe("Words to look for."),
        space: z
          .string()
          .optional()
          .describe(`Limit to one space: ${spaceNames}.`),
      },
      async (args: { query: string; space?: string }) => {
        try {
          const where = args.space ? [pickSpace(args.space)] : spaces;
          const hits = await docs.call("search", where, args.query, 20);
          if (!hits.length) return text(`No pages match "${args.query}".`);
          return text(
            hits
              .map(
                (hit) =>
                  `${hit.space}:${hit.path}${hit.snippet ? `\n  ${hit.snippet}` : ""}`,
              )
              .join("\n"),
          );
        } catch (error) {
          return text(
            `Search failed: ${errorMessage(error instanceof Error ? error : String(error))}`,
          );
        }
      },
    ),
    tool(
      "read_page",
      "Read a page as Markdown, frontmatter included. Links to other pages are relative Markdown links or [[wiki links]].",
      {
        space: spaceArg,
        path: z
          .string()
          .describe(
            'The page path, e.g. "Roadmap.md" or "Roadmap/Q1 plan.md".',
          ),
      },
      async (args: { space?: string; path: string }) => {
        try {
          const space = pickSpace(args.space);
          const page = await docs.call(
            "read",
            space,
            docsPagePath(args.path),
            true,
          );
          remember(lastRead(), readKey(space, page.path), page);
          return text(
            `${space}:${page.path} (${pageLink(space, page.path)})\n\n${page.markdown}`,
          );
        } catch (error) {
          return text(
            `Failed to read the page: ${errorMessage(error instanceof Error ? error : String(error))}`,
          );
        }
      },
    ),
    tool(
      "write_page",
      "Replace a page's whole Markdown. Read the page first, in this session, and keep what you are not changing, frontmatter included: people may be editing it, and they see the new text as soon as it is written. A write to a page you have not read fails. To make a new page at an exact path instead, pass create: true; that fails when a page is already there. What people changed since your read is merged in; if they changed the same lines, or the page was moved or deleted, the write fails and you read again. Each write is one version in the page's history.",
      {
        space: spaceArg,
        path: z
          .string()
          .describe(
            'The page path, e.g. "Roadmap.md". Folders are created as needed.',
          ),
        markdown: z.string().describe("The page's full new Markdown."),
        summary: z
          .string()
          .optional()
          .describe('One line for the version history, e.g. "Add Q2 goals".'),
        create: z
          .boolean()
          .optional()
          .describe(
            "Make a new page at this path. Fails when a page is already there.",
          ),
      },
      async (args: {
        space?: string;
        path: string;
        markdown: string;
        summary?: string;
        create?: boolean;
      }) => {
        try {
          const space = pickSpace(args.space);
          const path = docsPagePath(args.path);
          const read = args.create
            ? undefined
            : lastRead().get(readKey(space, path));
          // A write is checked against the page as this run read it.
          // With no read kept (never read, or read before a restart),
          // nothing says which page the text was meant for: the one at
          // the path may be another, and an empty path may be where the
          // page was deleted. Only an asked-for new page goes ahead.
          if (!read && !args.create)
            return text(
              "Failed to write the page: you have not read it in this session. Read it first, then write. To make a new page at this path, pass create: true.",
            );
          const page = read
            ? await docs.call(
                "writePage",
                space,
                path,
                args.markdown,
                author,
                args.summary,
                read.markdown,
                read.version,
              )
            : await docs.call(
                "createAt",
                space,
                path,
                args.markdown,
                author,
                args.summary,
              );
          // The next write merges against what this run has now seen, so
          // when people's edits were merged in, show the page as saved.
          remember(lastRead(), readKey(space, page.path), page);
          // The app shows the page under the turn from this line
          // (docsPagesFromResult), so it stays first.
          const saved = docsPageResultLine(
            "Saved",
            space,
            page.path,
            page.version,
          );
          if (page.markdown === args.markdown) return text(saved);
          return text(
            `${saved}\n\nPeople changed the page since you read it, and their changes were kept. It now reads:\n\n${page.markdown}`,
          );
        } catch (error) {
          return text(
            `Failed to write the page: ${errorMessage(error instanceof Error ? error : String(error))}`,
          );
        }
      },
    ),
    tool(
      "create_page",
      "Create a new page with a title, optionally inside another page (as its subpage). The title becomes the file name; an existing name gets a number.",
      {
        space: spaceArg,
        title: z.string().describe("The page title."),
        parent: z
          .string()
          .optional()
          .describe('The page to put it inside, e.g. "Roadmap.md".'),
        markdown: z.string().optional().describe("The page's Markdown body."),
      },
      async (args: {
        space?: string;
        title: string;
        parent?: string;
        markdown?: string;
      }) => {
        try {
          const space = pickSpace(args.space);
          const page = await docs.call(
            "createPage",
            space,
            {
              title: args.title,
              parent: args.parent ? docsPagePath(args.parent) : null,
              markdown: args.markdown,
            },
            author,
          );
          // The agent knows this page as it made it: a later write is
          // checked and merged against that, as after a read.
          remember(lastRead(), readKey(space, page.path), page);
          return text(
            docsPageResultLine("Created", space, page.path, page.version),
          );
        } catch (error) {
          return text(
            `Failed to create the page: ${errorMessage(error instanceof Error ? error : String(error))}`,
          );
        }
      },
    ),
  ];

  return createSdkMcpServer({ name: "opensession-docs", tools });
}
