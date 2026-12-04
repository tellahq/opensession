/**
 * Docs pages an agent made or changed in a session, with the
 * `opensession-docs` server's `create_page` and `write_page` tools. A client
 * shows each one under the turn that wrote it as the live page, so a person
 * can edit what the agent wrote without leaving the conversation.
 *
 * The tool result is the agent's text, so the reference rides in its first
 * sentence rather than in a separate payload: the server writes it with
 * `docsPageResultLine`, and clients read it back with `docsPagesFromResult`.
 */

import {
  canonicalToolName,
  parseMcpTool,
  unwrapMcpDispatcher,
} from "./tool-presentation";

export const DOCS_SERVER = "opensession-docs";
const DOCS_PAGE_TOOLS = new Set(["create_page", "write_page"]);

/** A page in a Docs space: `space` is `team` or `user-<login>`, `path` the
 *  page's file in it, e.g. `Roadmap/Q1 plan.md`. `version` is the space's
 *  commit that holds the write: with it a client finds the same page after
 *  it moved, and never a new page made later at the old path. Results
 *  written before versions carry none. */
export interface DocsPageReference {
  space: string;
  path: string;
  version?: string;
}

/**
 * A page's path as the end of its link, each part encoded. The usual `.md`
 * drops away (`Roadmap/Q1 plan`); any other spelling of it (`Plan.MD`), or
 * a name that would still end in one without it (`Notes.md.md`), stays, so
 * `docsPathFromLink` gives back the exact file.
 */
export function docsLinkTail(path: string): string {
  const stem = path.endsWith(".md") ? path.slice(0, -3) : null;
  const shown = stem !== null && !/\.md$/i.test(stem) ? stem : path;
  return shown.split("/").map(encodeURIComponent).join("/");
}

/** The page file a link's tail names: the inverse of `docsLinkTail`. */
export function docsPathFromLink(tail: string): string {
  const path = tail.split("/").map(decodeURIComponent).join("/");
  return /\.md$/i.test(path) ? path : `${path}.md`;
}

/** Root-relative link a person opens the page at, as the app writes them. */
export function docsPageLink(space: string, path: string): string {
  return `/docs/${encodeURIComponent(space)}/${docsLinkTail(path)}`;
}

/** The sentence a page tool's result starts with. */
export function docsPageResultLine(
  verb: "Created" | "Saved",
  space: string,
  path: string,
  version?: string,
): string {
  const at = version ? ` (version ${version.slice(0, 12)})` : "";
  return `${verb} ${space}:${path}${at}. People open it at ${docsPageLink(space, path)}.`;
}

/**
 * Whether a tool call can carry a page reference: a page tool itself, or a
 * dispatcher (`mcp_call`, codemode) that may have called one.
 */
export function mayBeDocsPageTool(
  rawName: string,
  rawInput?: unknown,
): boolean {
  const { toolName } = unwrapMcpDispatcher(rawName, rawInput);
  const mcp = parseMcpTool(toolName);
  if (mcp?.server === DOCS_SERVER && DOCS_PAGE_TOOLS.has(mcp.tool)) return true;
  if (canonicalToolName(toolName) === "Codemode" || mcp?.tool === "codemode")
    return true;
  return toolName.toLowerCase() === "mcp_call" || mcp?.tool === "mcp_call";
}

// A line that starts with the sentence docsPageResultLine writes. The space
// is a bare id; the path runs to the `.md` (in any case) before the
// optional version and ". People open it at".
const RESULT_LINE_RE =
  /(?:^|\n)(?:Created|Saved) ([A-Za-z0-9_-]+):([^\n]+?\.[mM][dD])(?: \(version ([0-9a-f]{7,64})\))?\. People open it at \/docs\//g;

/** Most pages one result can name: a script may write several. */
const MAX_PAGES_PER_RESULT = 12;

/** The pages a tool result says were created or saved, in order, once each. */
export function docsPagesFromResult(
  content: string | undefined,
): DocsPageReference[] {
  const out: DocsPageReference[] = [];
  if (!content) return out;
  const seen = new Set<string>();
  for (const match of content.matchAll(RESULT_LINE_RE)) {
    const [, space, path, version] = match;
    if (!space || !path || path.split("/").some((part) => part === ".."))
      continue;
    const key = `${space}:${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(version ? { space, path, version } : { space, path });
    if (out.length >= MAX_PAGES_PER_RESULT) break;
  }
  return out;
}
