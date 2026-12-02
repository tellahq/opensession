// What the composer draws under its text while you type: the draft is still
// plain Slack markup in the textarea, and this splits it into runs styled
// like the message it will become (bold, strike, code, quotes, mentions),
// with the markers themselves faded. Every character of the draft appears
// exactly once, in order, so the styled layer lines up with the caret.

export type HighlightKind =
  | "plain"
  | "marker"
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "mention"
  | "quote";

export interface HighlightRun {
  text: string;
  kind: HighlightKind;
}

const WRAPS = new Map<string, HighlightKind>([
  ["*", "bold"],
  ["_", "italic"],
  ["~", "strike"],
  ["`", "code"],
]);

// A wrapped run opens after a space or punctuation and closes before one,
// as Slack reads it; a mention is "@" or "#" and a name.
const INLINE =
  /(^|[\s(["'])(?:([*_~`])([^\s*_~`](?:[^\n]*?[^\s])?)\2(?=$|[\s.,!?;:)\]"'])|([@#][\w.-]+))/g;

function inline(line: string, base: HighlightKind): HighlightRun[] {
  const runs: HighlightRun[] = [];
  let at = 0;
  const push = (text: string, kind: HighlightKind) => {
    if (text) runs.push({ text, kind });
  };
  for (const match of line.matchAll(INLINE)) {
    const start = match.index + match[1]!.length;
    push(line.slice(at, start), base);
    const marker = match[2];
    if (marker) {
      push(marker, "marker");
      push(match[3]!, WRAPS.get(marker)!);
      push(marker, "marker");
    } else push(match[4]!, "mention");
    at = match.index + match[0].length;
  }
  push(line.slice(at), base);
  return runs;
}

/** The draft as styled runs, newlines kept in the runs. */
export function highlightRuns(draft: string): HighlightRun[] {
  const runs: HighlightRun[] = [];
  let fenced = false;
  draft.split("\n").forEach((line, index) => {
    if (index > 0) runs.push({ text: "\n", kind: fenced ? "code" : "plain" });
    if (line.trimStart().startsWith("```")) {
      runs.push({ text: line, kind: "marker" });
      fenced = !fenced;
      return;
    }
    if (fenced) {
      if (line) runs.push({ text: line, kind: "code" });
      return;
    }
    const quote = /^(&gt;|>) ?/.exec(line);
    if (quote) {
      runs.push({ text: quote[0], kind: "marker" });
      runs.push(...inline(line.slice(quote[0].length), "quote"));
      return;
    }
    runs.push(...inline(line, "plain"));
  });
  return runs;
}
