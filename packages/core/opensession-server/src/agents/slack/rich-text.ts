// Slack rich_text blocks to the web's RichTextBlock list. Two steps: the ids
// a message names (people, channels, user groups) are collected so the
// caller can look them up, then the blocks convert with those names.
import type {
  RichInline,
  RichStyle,
  RichTextBlock,
} from "../../shared/slack-richtext";

export interface RichTextNames {
  users: ReadonlyMap<string, string>;
  channels: ReadonlyMap<string, string>;
  /** User group handles, from the message's own text when Slack wrote
   *  them there (`<!subteam^ID|@design>`). */
  groups: ReadonlyMap<string, string>;
  /** Workspace emoji images by name. */
  custom: ReadonlyMap<string, string>;
  /** A standard emoji's character by name, for one without `unicode`. */
  standard?: (name: string) => string | undefined;
}

/** Whether a message's blocks are only rich text, which this draws. */
export function isRichTextOnly(blocks: unknown): blocks is any[] {
  return (
    Array.isArray(blocks) &&
    blocks.length > 0 &&
    blocks.every((b: any) => b?.type === "rich_text")
  );
}

/** The people, channels and user groups a message's blocks name. */
export function richTextIds(blocks: readonly any[]): {
  users: string[];
  channels: string[];
  groups: string[];
} {
  const users = new Set<string>();
  const channels = new Set<string>();
  const groups = new Set<string>();
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (node.type === "user" && typeof node.user_id === "string")
      users.add(node.user_id);
    if (node.type === "channel" && typeof node.channel_id === "string")
      channels.add(node.channel_id);
    if (node.type === "usergroup" && typeof node.usergroup_id === "string")
      groups.add(node.usergroup_id);
    if (Array.isArray(node.elements)) node.elements.forEach(walk);
  };
  blocks.forEach(walk);
  return { users: [...users], channels: [...channels], groups: [...groups] };
}

/** User group handles and channel names Slack spelled out in the text. */
export function namesInText(text: unknown): {
  groups: Map<string, string>;
  channels: Map<string, string>;
} {
  const groups = new Map<string, string>();
  const channels = new Map<string, string>();
  if (typeof text !== "string") return { groups, channels };
  for (const m of text.matchAll(/<!subteam\^([A-Z0-9]+)\|@?([^>]+)>/g))
    groups.set(m[1]!, `@${m[2]}`);
  for (const m of text.matchAll(/<#([A-Z0-9]+)\|([^>]+)>/g))
    channels.set(m[1]!, m[2]!);
  return { groups, channels };
}

function style(raw: any): RichStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: RichStyle = {};
  if (raw.bold) out.bold = true;
  if (raw.italic) out.italic = true;
  if (raw.strike) out.strike = true;
  if (raw.code) out.code = true;
  if (raw.underline) out.underline = true;
  return Object.keys(out).length ? out : undefined;
}

function unicodeChar(unicode: unknown): string | undefined {
  if (typeof unicode !== "string" || !unicode) return undefined;
  const points = unicode.split("-").map((hex) => Number.parseInt(hex, 16));
  if (points.some((p) => !Number.isFinite(p))) return undefined;
  return String.fromCodePoint(...points);
}

function inline(el: any, names: RichTextNames): RichInline | null {
  switch (el?.type) {
    case "text": {
      if (typeof el.text !== "string" || !el.text) return null;
      const out: RichInline = { type: "text", text: el.text };
      const s = style(el.style);
      if (s) out.style = s;
      return out;
    }
    case "link": {
      if (typeof el.url !== "string") return null;
      const out: RichInline = {
        type: "link",
        url: el.url,
        text: typeof el.text === "string" && el.text ? el.text : el.url,
      };
      const s = style(el.style);
      if (s) out.style = s;
      return out;
    }
    case "user":
      return {
        type: "user",
        id: el.user_id,
        name: names.users.get(el.user_id) ?? "someone",
      };
    case "channel":
      return {
        type: "channel",
        id: el.channel_id,
        name: names.channels.get(el.channel_id) ?? "private-channel",
      };
    case "broadcast":
      return { type: "broadcast", range: String(el.range || "here") };
    case "usergroup":
      return {
        type: "usergroup",
        name: names.groups.get(el.usergroup_id) ?? "@group",
      };
    case "emoji": {
      const name = String(el.name || "");
      const char = unicodeChar(el.unicode) ?? names.standard?.(name);
      if (char) return { type: "emoji", name, char };
      const url = names.custom.get(name);
      if (url) return { type: "emoji", name, url };
      return { type: "text", text: `:${name}:` };
    }
    case "date": {
      const ts = Number(el.timestamp);
      if (!Number.isFinite(ts)) return null;
      const out: RichInline = { type: "date", ts };
      if (typeof el.fallback === "string" && el.fallback)
        out.fallback = el.fallback;
      return out;
    }
    case "color":
      return typeof el.value === "string"
        ? { type: "text", text: el.value }
        : null;
    default:
      return typeof el?.text === "string" && el.text
        ? { type: "text", text: el.text }
        : null;
  }
}

function inlines(elements: unknown, names: RichTextNames): RichInline[] {
  if (!Array.isArray(elements)) return [];
  const out: RichInline[] = [];
  for (const el of elements) {
    const next = inline(el, names);
    if (next) out.push(next);
  }
  return out;
}

/** Drop the line breaks Slack leaves at a block's end; the block ends the
 *  line already. */
function trimEnd(runs: RichInline[]): RichInline[] {
  const last = runs.at(-1);
  if (last?.type !== "text") return runs;
  const text = last.text.replace(/\n+$/, "");
  if (text === last.text) return runs;
  return text ? [...runs.slice(0, -1), { ...last, text }] : runs.slice(0, -1);
}

/** Every rich_text block of a message, as one list of blocks. */
export function richTextBlocks(
  blocks: readonly any[],
  names: RichTextNames,
): RichTextBlock[] {
  const out: RichTextBlock[] = [];
  for (const block of blocks) {
    for (const el of block?.elements ?? []) {
      if (el?.type === "rich_text_section") {
        const runs = trimEnd(inlines(el.elements, names));
        if (runs.length) out.push({ type: "section", inlines: runs });
      } else if (el?.type === "rich_text_quote") {
        out.push({
          type: "quote",
          inlines: trimEnd(inlines(el.elements, names)),
        });
      } else if (el?.type === "rich_text_preformatted") {
        const text = inlines(el.elements, names)
          .map((run) =>
            run.type === "text" || run.type === "link"
              ? run.text
              : run.type === "emoji"
                ? (run.char ?? `:${run.name}:`)
                : "",
          )
          .join("")
          .replace(/\n+$/, "");
        out.push({ type: "code", text });
      } else if (el?.type === "rich_text_list") {
        out.push({
          type: "list",
          style: el.style === "ordered" ? "ordered" : "bullet",
          indent: Math.max(0, Math.min(8, Number(el.indent) || 0)),
          offset: Math.max(0, Number(el.offset) || 0),
          items: (el.elements ?? []).map((item: any) =>
            trimEnd(inlines(item?.elements, names)),
          ),
        });
      }
    }
  }
  return out;
}
