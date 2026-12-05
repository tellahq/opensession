/**
 * The blocks a page can hold, as the `/` menu and "Turn into" offer them.
 * Each knows how to insert itself at a range; the menus draw them.
 */

import type { CommandProps, Editor, Range } from "@tiptap/core";

export type BlockIcon =
  | "text"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "numbered"
  | "todo"
  | "toggle"
  | "quote"
  | "callout"
  | "divider"
  | "code"
  | "table"
  | "image"
  | "file"
  | "page"
  | "link"
  | "math"
  | "diagram";

export interface DocBlock {
  id: string;
  label: string;
  hint: string;
  icon: BlockIcon;
  group: "Basic" | "Media" | "Pages" | "Advanced";
  keywords: string[];
  /** Markdown shortcut shown beside it, if there is one. */
  shortcut?: string;
  /** Offered by "Turn into" for an existing text block. */
  turnInto?: boolean;
}

export const DOC_BLOCKS: DocBlock[] = [
  {
    id: "text",
    label: "Text",
    hint: "Plain text",
    icon: "text",
    group: "Basic",
    keywords: ["paragraph", "plain"],
    turnInto: true,
  },
  {
    id: "h1",
    label: "Heading 1",
    hint: "Big section heading",
    icon: "h1",
    group: "Basic",
    keywords: ["title", "h1"],
    shortcut: "#",
    turnInto: true,
  },
  {
    id: "h2",
    label: "Heading 2",
    hint: "Medium section heading",
    icon: "h2",
    group: "Basic",
    keywords: ["subtitle", "h2"],
    shortcut: "##",
    turnInto: true,
  },
  {
    id: "h3",
    label: "Heading 3",
    hint: "Small section heading",
    icon: "h3",
    group: "Basic",
    keywords: ["h3"],
    shortcut: "###",
    turnInto: true,
  },
  {
    id: "bullet",
    label: "Bulleted list",
    hint: "A simple list",
    icon: "bullet",
    group: "Basic",
    keywords: ["unordered", "ul", "-"],
    shortcut: "-",
    turnInto: true,
  },
  {
    id: "numbered",
    label: "Numbered list",
    hint: "A list with numbers",
    icon: "numbered",
    group: "Basic",
    keywords: ["ordered", "ol", "1."],
    shortcut: "1.",
    turnInto: true,
  },
  {
    id: "todo",
    label: "To-do list",
    hint: "Track tasks with checkboxes",
    icon: "todo",
    group: "Basic",
    keywords: ["task", "checkbox", "check"],
    shortcut: "[]",
    turnInto: true,
  },
  {
    id: "toggle",
    label: "Toggle",
    hint: "Hide content under a summary",
    icon: "toggle",
    group: "Basic",
    keywords: ["details", "collapse", "fold"],
  },
  {
    id: "quote",
    label: "Quote",
    hint: "Set a quote apart",
    icon: "quote",
    group: "Basic",
    keywords: ["blockquote"],
    shortcut: ">",
    turnInto: true,
  },
  {
    id: "callout",
    label: "Callout",
    hint: "Make a note stand out",
    icon: "callout",
    group: "Basic",
    keywords: ["note", "tip", "warning", "info", "alert"],
  },
  {
    id: "divider",
    label: "Divider",
    hint: "Separate sections",
    icon: "divider",
    group: "Basic",
    keywords: ["hr", "line", "rule", "separator"],
    shortcut: "---",
  },
  {
    id: "code",
    label: "Code",
    hint: "A code block",
    icon: "code",
    group: "Basic",
    keywords: ["snippet", "pre"],
    shortcut: "```",
    turnInto: true,
  },
  {
    id: "table",
    label: "Table",
    hint: "Rows and columns",
    icon: "table",
    group: "Basic",
    keywords: ["grid", "columns"],
  },
  {
    id: "image",
    label: "Image",
    hint: "Upload an image",
    icon: "image",
    group: "Media",
    keywords: ["picture", "photo", "screenshot", "png", "jpg"],
  },
  {
    id: "file",
    label: "File",
    hint: "Upload a file and link it",
    icon: "file",
    group: "Media",
    keywords: ["attachment", "upload", "pdf"],
  },
  {
    id: "subpage",
    label: "Page",
    hint: "Create a page inside this one",
    icon: "page",
    group: "Pages",
    keywords: ["subpage", "new", "child"],
  },
  {
    id: "link",
    label: "Link to page",
    hint: "Link another page",
    icon: "link",
    group: "Pages",
    keywords: ["mention", "wiki", "reference"],
    shortcut: "[[",
  },
  {
    id: "math",
    label: "Math",
    hint: "A LaTeX equation",
    icon: "math",
    group: "Advanced",
    keywords: ["latex", "equation", "formula", "katex"],
    shortcut: "$$",
  },
  {
    id: "diagram",
    label: "Diagram",
    hint: "A Mermaid diagram",
    icon: "diagram",
    group: "Advanced",
    keywords: ["mermaid", "flowchart", "chart", "graph"],
  },
];

export function filterBlocks(query: string): DocBlock[] {
  const q = query.trim().toLowerCase();
  if (!q) return DOC_BLOCKS;
  const scored = DOC_BLOCKS.map((block) => {
    const label = block.label.toLowerCase();
    let score = 0;
    if (label.startsWith(q)) score = 3;
    else if (label.includes(q)) score = 2;
    else if (block.keywords.some((k) => k.startsWith(q))) score = 1;
    return { block, score };
  }).filter((entry) => entry.score > 0);
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.block);
}

/** Hooks for blocks that need more than an editor command. */
export interface BlockActions {
  pickImage: (editor: Editor) => void;
  pickFile: (editor: Editor) => void;
  createSubpage: (editor: Editor) => void;
  editMath: (editor: Editor, pos: number) => void;
}

/** Turn the current text block into `id` (or insert it on an empty line). */
/** Lift the selection out of every list it sits in, and no further: a
 *  block in a callout, quote or toggle stays there. */
function outOfLists({ commands }: CommandProps): boolean {
  for (let depth = 0; depth < 12; depth++)
    if (
      !commands.liftListItem("listItem") &&
      !commands.liftListItem("taskItem")
    )
      break;
  return true;
}

export function applyBlock(
  editor: Editor,
  id: string,
  actions: BlockActions,
  range?: Range,
) {
  const chain = editor.chain().focus();
  if (range) chain.deleteRange(range);
  // A text block turns into another kind in place, inside whatever holds it
  // (a callout, a quote, a toggle). Only a list it leaves.
  switch (id) {
    case "text":
      chain.command(outOfLists).setParagraph().run();
      return;
    case "h1":
    case "h2":
    case "h3":
      chain
        .command(outOfLists)
        .setNode("heading", { level: Number(id.slice(1)) })
        .run();
      return;
    case "bullet":
      if (editor.isActive("bulletList")) chain.run();
      else if (editor.isActive("orderedList") || editor.isActive("taskList"))
        chain.toggleBulletList().run();
      else chain.setParagraph().toggleBulletList().run();
      return;
    case "numbered":
      if (editor.isActive("orderedList")) chain.run();
      else if (editor.isActive("bulletList") || editor.isActive("taskList"))
        chain.toggleOrderedList().run();
      else chain.setParagraph().toggleOrderedList().run();
      return;
    case "todo":
      if (editor.isActive("taskList")) chain.run();
      else if (editor.isActive("bulletList") || editor.isActive("orderedList"))
        chain.toggleTaskList().run();
      else chain.setParagraph().toggleTaskList().run();
      return;
    case "toggle":
      chain.setDetails().run();
      return;
    case "quote":
      chain.command(outOfLists).setParagraph().toggleBlockquote().run();
      return;
    case "callout":
      chain.wrapIn("callout", { kind: "note" }).run();
      return;
    case "divider":
      chain.setHorizontalRule().run();
      return;
    case "code":
      chain.command(outOfLists).toggleCodeBlock().run();
      return;
    case "table":
      chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      return;
    case "image":
      chain.run();
      actions.pickImage(editor);
      return;
    case "file":
      chain.run();
      actions.pickFile(editor);
      return;
    case "subpage":
      chain.run();
      actions.createSubpage(editor);
      return;
    case "link":
      chain.insertContent("[[").run();
      return;
    case "math": {
      chain.insertContent({ type: "blockMath", attrs: { latex: "" } }).run();
      const pos = editor.state.selection.from - 1;
      actions.editMath(editor, Math.max(0, pos));
      return;
    }
    case "diagram":
      chain
        .insertContent({
          type: "codeBlock",
          attrs: { language: "mermaid" },
          content: [
            {
              type: "text",
              text: "flowchart LR\n  Idea --> Draft --> Shipped",
            },
          ],
        })
        .run();
      return;
  }
}

/** Which block the selection is in, for the "Turn into" label. */
export function currentBlockId(editor: Editor): string {
  if (editor.isActive("heading", { level: 1 })) return "h1";
  if (editor.isActive("heading", { level: 2 })) return "h2";
  if (editor.isActive("heading", { level: 3 })) return "h3";
  if (editor.isActive("taskList")) return "todo";
  if (editor.isActive("bulletList")) return "bullet";
  if (editor.isActive("orderedList")) return "numbered";
  if (editor.isActive("codeBlock")) return "code";
  if (editor.isActive("blockquote")) return "quote";
  return "text";
}
