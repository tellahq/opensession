/**
 * Paths inside a Docs space, shared by the server and the editor.
 *
 * A space is a folder of Markdown files laid out like an Obsidian vault:
 * a page is `Name.md`, and its subpages and attachments live in the folder
 * `Name/` beside it (a "folder note"). A folder with no page of its own is a
 * plain folder. Paths are POSIX, relative to the space root, never absolute.
 */

/** Folders the tree never shows (Obsidian's own and git's). */
export const HIDDEN_DIRS = new Set([".git", ".obsidian", ".trash"]);
export const TRASH_DIR = ".trash";

export class DocsPathError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "DocsPathError";
  }
}

/**
 * A name a path component may not have: anything that starts with a dot.
 * Such a file or folder is hidden. The tree never lists it (nor does
 * Obsidian), so nothing in a space is reached through one: not a page to
 * open or save, not a place to move one to. That takes in git's and
 * Obsidian's own folders and the trash (`HIDDEN_DIRS`), and a page whose
 * folder would be one of them or leave the space (`pageFolder` strips
 * `.md`, so `...md` names `..`).
 */
function unsafeName(part: string): boolean {
  return part.startsWith(".");
}

/** Normalize a relative path, refusing anything that leaves the space. */
export function normalizeDocPath(input: string): string {
  const parts: string[] = [];
  for (const part of input.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) throw new DocsPathError("Path leaves the space.");
      parts.pop();
      continue;
    }
    if (unsafeName(part)) throw new DocsPathError("Path is not allowed.");
    parts.push(part);
  }
  if (!parts.length) throw new DocsPathError("Path is empty.");
  return parts.join("/");
}

export function isPagePath(path: string): boolean {
  return /\.md$/i.test(path);
}

/** A page Docs can open and save: Markdown, at a path `normalizeDocPath`
 *  keeps as it is, so never in the trash, in any other hidden folder, or
 *  hidden itself. */
export function isEditablePagePath(path: string): boolean {
  if (!isPagePath(path)) return false;
  try {
    return normalizeDocPath(path) === path;
  } catch {
    return false;
  }
}

export function basename(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? path : path.slice(index + 1);
}

export function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

export function joinPath(...parts: string[]): string {
  return parts.filter(Boolean).join("/");
}

/** "Plans/Q1.md" -> "Q1". */
export function pageTitle(path: string): string {
  return basename(path).replace(/\.md$/i, "");
}

/** The folder holding a page's subpages and files: "Plans/Q1.md" -> "Plans/Q1". */
export function pageFolder(path: string): string {
  return path.replace(/\.md$/i, "");
}

/** The page a path sits under, if its folder has a folder note. */
export function parentPagePath(path: string): string | null {
  const dir = dirname(path);
  return dir ? `${dir}.md` : null;
}

/** Characters that break links or file systems, replaced in titles. */
export function safeFileName(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "Untitled";
}

/** Resolve a link written in `fromPage` to a path in the space. */
export function resolveLink(fromPage: string, href: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#")) return null;
  const clean = href.split("#")[0].split("?")[0];
  if (!clean) return null;
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {}
  try {
    if (decoded.startsWith("/")) return normalizeDocPath(decoded);
    return normalizeDocPath(joinPath(dirname(fromPage), decoded));
  } catch {
    return null;
  }
}

/** A relative link from `fromPage` to `target`, encoded for Markdown. */
export function relativeLink(fromPage: string, target: string): string {
  const from = dirname(fromPage).split("/").filter(Boolean);
  const to = target.split("/");
  let common = 0;
  while (
    common < from.length &&
    common < to.length - 1 &&
    from[common] === to[common]
  )
    common++;
  const up = from.slice(common).map(() => "..");
  return [...up, ...to.slice(common)]
    .map((part) => encodeURIComponent(part).replace(/%2F/g, "/"))
    .join("/");
}

/** Spaces: the team's and one per person. */
export const TEAM_SPACE = "team";

export function personalSpace(login: string): string {
  return `user-${login
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, "-")}`;
}

export function isValidSpace(space: string): boolean {
  return space === TEAM_SPACE || /^user-[a-z0-9_.-]{1,64}$/.test(space);
}
