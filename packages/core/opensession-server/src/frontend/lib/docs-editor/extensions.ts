/**
 * The editor's extension list: the shared page model (shared/docs/schema.ts)
 * with node views, menus, placeholders, co-editing and file handling on top.
 */

import { Extension, type AnyExtension, type Editor } from "@tiptap/core";
import type { LinkRequests } from "./link-requests";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import FileHandler from "@tiptap/extension-file-handler";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";
import { Placeholder } from "@tiptap/extensions";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import {
  Callout,
  DocCodeBlock,
  DocImage,
  RawBlock,
  WikiLink,
  docsSchemaExtensions,
} from "../../../shared/docs/schema";
import { parseMarkdown } from "../../../shared/docs/markdown";
import { CalloutView } from "../../components/docs/nodes/CalloutView";
import { CodeBlockView } from "../../components/docs/nodes/CodeBlockView";
import { ImageView } from "../../components/docs/nodes/ImageView";
import { RawBlockView } from "../../components/docs/nodes/RawBlockView";
import { WikiLinkView } from "../../components/docs/nodes/WikiLinkView";
import { caretInk, type DocsCollabProvider } from "../docs-collab";
import { caretUser } from "./attrs";
import {
  filterBlocks,
  applyBlock,
  type BlockActions,
  type DocBlock,
} from "./blocks";
import { suggestionExtension, type SuggestionStore } from "./suggestion";

export interface PageLinkItem {
  kind: "page" | "create";
  title: string;
  /** Path in the space, for an existing page. */
  path?: string;
  icon?: string | null;
  /** What goes between the brackets. */
  target: string;
}

export interface DocEditorOptions {
  provider: DocsCollabProvider;
  user: { name: string; color: string };
  slash: SuggestionStore<DocBlock>;
  pageLinks: SuggestionStore<PageLinkItem>;
  findPages: (query: string) => Promise<PageLinkItem[]>;
  createLinkedPage: (title: string) => Promise<PageLinkItem | null>;
  actions: BlockActions;
  uploadFiles: (editor: Editor, files: File[], pos?: number) => void;
  linkRequests: LinkRequests;
}

const IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "image/avif",
];

/** Looks like Markdown someone pasted as plain text. */
const MARKDOWN_HINT =
  /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```|\|.+\|)|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|\[\[[^\]]+\]\]/;

/** Paste Markdown text as blocks, like typing it would produce. */
const MarkdownPaste = Extension.create({
  name: "markdownPaste",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey("markdownPaste"),
        props: {
          handlePaste(view, event) {
            const data = event.clipboardData;
            if (!data) return false;
            const html = data.getData("text/html");
            const text = data.getData("text/plain");
            // Rich text from another app or this editor pastes as is;
            // VS Code's HTML is only colours around plain source.
            const fromCode = data.types.includes("vscode-editor-data");
            if ((html && !fromCode) || !text || !MARKDOWN_HINT.test(text))
              return false;
            if (editor.isActive("codeBlock")) return false;
            const parsed = parseMarkdown(text);
            const content = parsed.doc.content ?? [];
            if (!content.length) return false;
            editor.chain().focus().insertContent(content).run();
            void view;
            return true;
          },
        },
      }),
    ];
  },
});

/** Cmd/Ctrl+S does nothing harmful: pages save themselves. */
const SaveShortcut = Extension.create({
  name: "saveShortcut",
  addKeyboardShortcuts() {
    return { "Mod-s": () => true };
  },
});

/** Cmd/Ctrl+K links the selection (or edits the link at the caret), as in
 *  every editor: the format toolbar opens its link field. */
function linkShortcut(requests: LinkRequests) {
  return Extension.create({
    name: "linkShortcut",
    addKeyboardShortcuts() {
      return {
        "Mod-k": ({ editor }) => {
          if (editor.state.selection.empty && !editor.isActive("link"))
            return false;
          requests.request();
          return true;
        },
      };
    },
  });
}

export function docEditorExtensions(options: DocEditorOptions): AnyExtension[] {
  const overrides = {
    image: DocImage.extend({
      addNodeView: () => ReactNodeViewRenderer(ImageView),
    }),
    codeBlock: DocCodeBlock.extend({
      addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
    }),
    callout: Callout.extend({
      addNodeView: () => ReactNodeViewRenderer(CalloutView),
    }),
    rawBlock: RawBlock.extend({
      addNodeView: () => ReactNodeViewRenderer(RawBlockView),
    }),
    wikiLink: WikiLink.extend({
      addNodeView: () => ReactNodeViewRenderer(WikiLinkView),
    }),
    blockMath: BlockMath.configure({
      katexOptions: { output: "mathml", throwOnError: false },
      onClick: (_node, pos) => {
        const editor = currentEditor;
        if (editor) options.actions.editMath(editor, pos);
      },
    }),
    inlineMath: InlineMath.configure({
      katexOptions: { output: "mathml", throwOnError: false },
      onClick: (_node, pos) => {
        const editor = currentEditor;
        if (editor) options.actions.editMath(editor, pos);
      },
    }),
  };
  let currentEditor: Editor | null = null;
  const Track = Extension.create({
    name: "trackEditor",
    onCreate() {
      currentEditor = this.editor;
    },
    onDestroy() {
      currentEditor = null;
    },
  });

  return [
    ...docsSchemaExtensions(overrides),
    Track,
    Placeholder.configure({
      includeChildren: false,
      showOnlyCurrent: true,
      placeholder: ({ node, editor }) => {
        if (node.type.name === "heading") return `Heading ${node.attrs.level}`;
        if (node.type.name === "detailsSummary") return "Toggle";
        if (node.type.name !== "paragraph") return "";
        if (editor.isEmpty) return "Write something, or type / for blocks";
        return "Type / for blocks";
      },
    }),
    Collaboration.configure({
      document: options.provider.doc,
      field: "default",
    }),
    CollaborationCaret.configure({
      provider: options.provider,
      user: options.user,
      render: (raw) => {
        const user = caretUser.parse(raw);
        const caret = document.createElement("span");
        caret.className = "docs-caret";
        caret.style.setProperty("--caret", caretInk(user.color));
        const label = document.createElement("span");
        label.className = "docs-caret-label";
        label.textContent = user.name;
        caret.append(label);
        return caret;
      },
      selectionRender: (raw) => ({
        class: "docs-caret-selection",
        style: `--caret: ${caretInk(caretUser.parse(raw).color)}`,
        nodeName: "span",
      }),
    }),
    FileHandler.configure({
      allowedMimeTypes: IMAGE_TYPES,
      onPaste: (editor, files) => options.uploadFiles(editor, files),
      onDrop: (editor, files, pos) => options.uploadFiles(editor, files, pos),
    }),
    MarkdownPaste,
    SaveShortcut,
    linkShortcut(options.linkRequests),
    suggestionExtension<DocBlock>({
      name: "slashMenu",
      char: "/",
      store: options.slash,
      items: (query) => filterBlocks(query),
      run: (editor, range, block) =>
        applyBlock(editor, block.id, options.actions, range),
    }),
    suggestionExtension<PageLinkItem>({
      name: "pageLinkMenu",
      char: "[[",
      allowSpaces: true,
      store: options.pageLinks,
      items: (query) => options.findPages(query),
      run: (editor, range, item) => {
        const insert = (target: string) =>
          editor
            .chain()
            .focus()
            .deleteRange({
              from: range.from,
              to: Math.min(
                editor.state.doc.content.size,
                range.to + (closingBrackets(editor, range.to) ? 2 : 0),
              ),
            })
            .insertContent([
              { type: "wikiLink", attrs: { target, label: null } },
              { type: "text", text: " " },
            ])
            .run();
        if (item.kind === "create") {
          void options.createLinkedPage(item.title).then((created) => {
            if (created) insert(created.target);
          });
          return;
        }
        insert(item.target);
      },
    }),
  ];
}

/** Whether the user already typed the closing `]]` after the query. */
function closingBrackets(editor: Editor, pos: number): boolean {
  return (
    editor.state.doc.textBetween(
      pos,
      Math.min(editor.state.doc.content.size, pos + 2),
    ) === "]]"
  );
}
