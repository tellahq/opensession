// A Slack message's rich_text blocks as the web renders them: what Slack's
// own client draws (lists with nesting, quotes, code blocks, styled runs,
// mentions, channel links and dates), with every id already turned into a
// name by the server.

export interface RichStyle {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  underline?: boolean;
}

export type RichInline =
  | { type: "text"; text: string; style?: RichStyle }
  | { type: "link"; url: string; text: string; style?: RichStyle }
  | { type: "user"; id: string; name: string }
  | { type: "channel"; id: string; name: string }
  | { type: "broadcast"; range: string }
  | { type: "usergroup"; name: string }
  | { type: "emoji"; name: string; char?: string; url?: string }
  /** A date Slack shows in the reader's own time; `fallback` is the
   *  author's wording when there is one. */
  | { type: "date"; ts: number; fallback?: string };

export type RichTextBlock =
  | { type: "section"; inlines: RichInline[] }
  | { type: "quote"; inlines: RichInline[] }
  | { type: "code"; text: string }
  | {
      type: "list";
      style: "bullet" | "ordered";
      /** Nesting depth, 0 at the margin. */
      indent: number;
      /** An ordered list that continues: its first number is offset + 1. */
      offset: number;
      items: RichInline[][];
    };

/** The plain words of some inlines, for a code block or a copy. */
export function richPlainText(inlines: readonly RichInline[]): string {
  return inlines
    .map((inline) =>
      inline.type === "text" || inline.type === "link"
        ? inline.text
        : inline.type === "user"
          ? `@${inline.name}`
          : inline.type === "channel"
            ? `#${inline.name}`
            : inline.type === "broadcast"
              ? `@${inline.range}`
              : inline.type === "usergroup"
                ? inline.name
                : inline.type === "emoji"
                  ? (inline.char ?? `:${inline.name}:`)
                  : (inline.fallback ?? ""),
    )
    .join("");
}
