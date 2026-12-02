/**
 * Slack's own huddle notes, read as a meeting note. When a huddle with AI
 * notes ends, Slack posts a `huddle_thread` message in the channel with a
 * canvas attached ("Huddle AI notes & transcript: <date> in #channel"). The
 * canvas downloads as HTML: an `h1` title, an intro paragraph, then `h2`
 * sections (Attendees, Summary, Action items) of nested lists, with people
 * and channels as `<control><a>@U…</a></control>` mentions.
 *
 * This turns that HTML into the Markdown a meeting note keeps. It is a plain
 * tag walk, not a DOM: the canvas markup is small and regular, and anything
 * unexpected simply comes through as text.
 */

export interface HuddleCanvas {
  /** The notes as Markdown: the gist, then the canvas's own sections. */
  summary: string;
  /** What the call was about, from the intro ("… discussed X and Y."). */
  gist: string;
  /** The first topic in the summary, short enough for a title. */
  topic: string | null;
  /** Slack user ids in the Attendees section, in order. */
  attendees: string[];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decode(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code =
        name[1] === "x" || name[1] === "X"
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** `:headphones:` and friends: Slack's emoji, dropped from the notes. */
const EMOJI = /:[a-z_+-][a-z0-9_+-]*:/gi;

function clean(text: string): string {
  return text
    .replace(EMOJI, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

interface Block {
  kind: "heading" | "paragraph" | "item";
  depth: number;
  text: string;
}

/** The canvas as a flat run of headings, paragraphs and list items. */
function blocks(
  html: string,
  mention: (id: string) => string,
): { title: string; blocks: Block[]; ids: string[][] } {
  const out: Block[] = [];
  const ids: string[][] = [];
  let title = "";
  // Written inside the closures below, so TypeScript cannot narrow it.
  let current = null as Block | null;
  let currentIds: string[] = [];
  let inTitle = false;
  let depth = 0;
  const flush = () => {
    if (current) {
      current.text = clean(current.text);
      if (current.text) {
        out.push(current);
        ids.push(currentIds);
      }
    }
    current = null;
    currentIds = [];
  };
  const open = (kind: Block["kind"]) => {
    flush();
    current = { kind, depth, text: "" };
  };
  const tag = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>|([^<]+)/gi;
  for (const m of html.matchAll(tag)) {
    const [, closing, rawName, text] = m;
    if (text !== undefined) {
      const value = decode(text);
      if (inTitle) title += value;
      else if (current) {
        const ref = value.trim().match(/^([@#])([A-Z][A-Z0-9]+)$/);
        if (ref) {
          if (ref[1] === "@") currentIds.push(ref[2]!);
          current.text += mention(value.trim());
        } else current.text += value;
      }
      continue;
    }
    const name = rawName!.toLowerCase();
    if (name === "h1") {
      inTitle = !closing;
      continue;
    }
    if (/^h[2-6]$/.test(name)) {
      if (closing) flush();
      else open("heading");
    } else if (name === "p") {
      if (closing) flush();
      else open("paragraph");
    } else if (name === "ul" || name === "ol") {
      flush();
      depth = Math.max(0, depth + (closing ? -1 : 1));
    } else if (name === "li") {
      if (closing) flush();
      else open("item");
    } else if ((name === "b" || name === "strong") && current) {
      current.text += "**";
    } else if ((name === "i" || name === "em") && current) {
      current.text += "_";
    }
  }
  flush();
  return { title: clean(decode(title)), blocks: out, ids };
}

/** Read a huddle canvas. `mention` names `@U…` and `#C…` references. */
export function readHuddleCanvas(
  html: string,
  mention: (ref: string) => string,
): HuddleCanvas {
  const parsed = blocks(html, mention);
  const lines: string[] = [];
  const attendees: string[] = [];
  let gist = "";
  let topic: string | null = null;
  let section = "";
  parsed.blocks.forEach((block, index) => {
    if (block.kind === "heading") {
      section = block.text.toLowerCase();
      // The people are listed on the note itself, not in its text.
      if (section === "attendees") return;
      lines.push("", `**${block.text}**`);
      return;
    }
    if (section === "attendees") {
      attendees.push(...parsed.ids[index]!);
      return;
    }
    if (block.kind === "paragraph") {
      let text = block.text
        .replace(/\s*View huddle in channel\s*$/i, "")
        .replace(/^AI took notes for this huddle from [^.]*\.\s*/i, "")
        .trim();
      if (!text) return;
      if (!section && !gist) {
        gist = text;
        // Fall back to the people named in the intro.
        if (!attendees.length) attendees.push(...parsed.ids[index]!);
      }
      lines.push(text, "");
      return;
    }
    if (section === "summary" && block.depth === 1 && !topic)
      topic = block.text.replace(/\*\*|_/g, "").slice(0, 80);
    lines.push(`${"  ".repeat(Math.max(0, block.depth - 1))}- ${block.text}`);
  });
  return {
    summary: lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    gist,
    topic,
    attendees: [...new Set(attendees)],
  };
}
