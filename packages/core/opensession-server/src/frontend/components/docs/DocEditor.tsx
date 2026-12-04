import { DOCS_EDITOR_CLASS } from "../../lib/docs-editor/editor-styles";
import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import * as stylex from "@stylexjs/stylex";
import { useRef, useState } from "react";
import { useSWRConfig } from "swr";
import type { DocsTreeEntry } from "../../../shared/docs/types";
import { pageTitle, resolveLink } from "../../../shared/docs/paths";
import {
  createDocsPage,
  docsFileUrl,
  docsKeys,
  refreshDocs,
  resolveDocsLink,
  searchDocs,
  uploadDocsFile,
} from "../../lib/api/docs";
import type { DocsCollabProvider } from "../../lib/docs-collab";
import type { BlockActions, DocBlock } from "../../lib/docs-editor/blocks";
import { DocContext, type DocPageContext } from "../../lib/docs-editor/context";
import {
  docEditorExtensions,
  type PageLinkItem,
} from "../../lib/docs-editor/extensions";
import { linkAt, pinPosition } from "../../lib/docs-editor/pins";
import {
  cancelSource,
  followSource,
  saveSource,
} from "../../lib/docs-editor/source-edit";
import { createSuggestionStore } from "../../lib/docs-editor/suggestion";
import { toast, dismissToast } from "../../ui/toast";
import { IconFileText2, IconPlus } from "../icons";
import { BlockGlyph } from "./BlockGlyph";
import { BlockHandle } from "./BlockHandle";
import { FormatBubble } from "./FormatBubble";
import { createLinkRequests } from "../../lib/docs-editor/link-requests";
import { SourceEditDialog } from "./SourceEditDialog";
import { SuggestPopup } from "./SuggestPopup";
import { TableBubble } from "./TableBubble";
import {
  color,
  corner,
  font,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";

/** The open source dialog. Its block is followed in the editor's state
 *  (`followSource`): others may move, change or delete it meanwhile. */
interface SourceEdit {
  kind: "math" | "raw";
  initial: string;
  /** A save found the block changed or gone: nothing was written. */
  lost?: boolean;
}

function pickFiles(accept: string, onPick: (files: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = true;
  input.onchange = () => onPick([...(input.files ?? [])]);
  input.click();
}

/** Wiki target for a page: its name when unique in the space, else its path. */
function wikiTarget(entries: DocsTreeEntry[], path: string): string {
  const title = pageTitle(path).toLowerCase();
  const same = entries.filter(
    (e) => e.type === "page" && pageTitle(e.path).toLowerCase() === title,
  );
  return same.length <= 1 ? pageTitle(path) : path.replace(/\.md$/i, "");
}

/**
 * A page's body: the Tiptap editor bound to the page's live Yjs document,
 * with the `/` menu, the `[[` page picker, the selection toolbar, block
 * handles and file uploads.
 */
export function DocEditor({
  provider,
  space,
  entries,
  user,
  onOpenPage,
  onEditorReady,
  blockHandles = true,
}: {
  provider: DocsCollabProvider;
  space: string;
  entries: DocsTreeEntry[];
  user: { name: string; color: string };
  onOpenPage: (space: string, path: string) => void;
  onEditorReady?: (editor: Editor | null) => void;
  /** The + and grip left of each block. A page has the gutter for them; a
   *  card in a conversation does not, and keeps `/` for adding blocks. */
  blockHandles?: boolean;
}) {
  const [slash] = useState(() => createSuggestionStore<DocBlock>());
  const [pageLinks] = useState(() => createSuggestionStore<PageLinkItem>());
  const [linkRequests] = useState(createLinkRequests);
  const [sourceEdit, setSourceEdit] = useState<SourceEdit | null>(null);
  // The `[[` picker runs in the editor, made once per page: it reads the
  // space's latest pages from the cache, not the first render's.
  const { cache } = useSWRConfig();
  const targetFor = (path: string) => {
    const latest: DocsTreeEntry[] | undefined = cache.get(
      docsKeys.tree(space),
    )?.data;
    return wikiTarget(latest ?? entries, path);
  };
  const searchFailed = useRef(false);
  const resolveCache = useRef(new Map<string, Promise<string | null>>());

  const pagePath = () => provider.path;

  const uploadFiles = (editor: Editor, files: File[], pos?: number) => {
    // Where the files go: where they were dropped, or where the cursor
    // is now. Kept with the text there, since an upload takes a while and
    // the page, and the cursor, move on meanwhile.
    const place = pinPosition(editor.state, pos ?? editor.state.selection.from);
    for (const file of files) {
      const id = toast(`Uploading ${file.name || "image"}`, { ongoing: true });
      void uploadDocsFile(space, pagePath(), file)
        .then(({ link }) => {
          dismissToast(id);
          const image = file.type.startsWith("image/");
          const node = image
            ? {
                type: "image",
                attrs: { src: link, alt: file.name.replace(/\.[^.]+$/, "") },
              }
            : {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: file.name,
                    marks: [{ type: "link", attrs: { href: link } }],
                  },
                ],
              };
          if (editor.isDestroyed) return;
          const at = place(editor.state);
          if (at === null) {
            // Its place is gone (the block was deleted). Nothing else on
            // the page is touched, and the file is there to link.
            toast(
              `Uploaded ${file.name || "the file"}, but its place on the page is gone.`,
              {
                action: {
                  label: "Copy link",
                  onClick: () => void navigator.clipboard.writeText(link),
                },
              },
            );
            return;
          }
          // The cursor follows only when it is still waiting there.
          const { selection } = editor.state;
          editor
            .chain()
            .focus()
            .insertContentAt(at, node, {
              updateSelection: selection.empty && selection.from === at,
            })
            .run();
        })
        .catch((error: Error) => {
          dismissToast(id);
          toast(error instanceof Error ? error.message : "Upload failed.", {
            variant: "error",
          });
        });
    }
  };

  const actions: BlockActions = {
    pickImage: (editor) =>
      pickFiles("image/*", (files) => uploadFiles(editor, files)),
    pickFile: (editor) =>
      pickFiles("*/*", (files) => uploadFiles(editor, files)),
    createSubpage: (editor) => {
      // The link goes where the cursor is now, wherever that is once the
      // page is made, and nowhere if that line is gone by then.
      const place = pinPosition(editor.state, editor.state.selection.from);
      void createDocsPage(space, { parent: pagePath(), title: "Untitled" })
        .then((page) => {
          if (!editor.isDestroyed) {
            const at = place(editor.state);
            const linked =
              at === null
                ? null
                : linkAt(editor.state, at, page.path.replace(/\.md$/i, ""));
            if (linked) editor.view.dispatch(linked);
          }
          refreshDocs(space);
          onOpenPage(space, page.path);
        })
        .catch(() => toast("Could not create the page.", { variant: "error" }));
    },
    editMath: (editor, pos) => {
      const node = editor.state.doc.nodeAt(pos);
      if (
        !node ||
        (node.type.name !== "blockMath" && node.type.name !== "inlineMath")
      )
        return;
      const followed = followSource(editor.state, pos);
      if (!followed) return;
      editor.view.dispatch(followed);
      setSourceEdit({ kind: "math", initial: String(node.attrs.latex ?? "") });
    },
  };

  const findPages = async (query: string): Promise<PageLinkItem[]> => {
    const hits = await searchDocs(query, { space, limit: 8 }).then(
      (found) => {
        searchFailed.current = false;
        return found;
      },
      () => {
        // Say so once, not on every keystroke while it stays down.
        if (!searchFailed.current)
          toast("Could not search pages.", { variant: "error" });
        searchFailed.current = true;
        return [];
      },
    );
    const items: PageLinkItem[] = hits
      .filter((hit) => hit.path !== pagePath())
      .map((hit) => ({
        kind: "page" as const,
        title: hit.title,
        path: hit.path,
        icon: hit.icon,
        target: targetFor(hit.path),
      }));
    const title = query.trim();
    if (
      title &&
      !items.some((item) => item.title.toLowerCase() === title.toLowerCase())
    )
      items.push({ kind: "create", title, target: title });
    return items;
  };

  const createLinkedPage = async (
    title: string,
  ): Promise<PageLinkItem | null> => {
    try {
      const page = await createDocsPage(space, { parent: pagePath(), title });
      refreshDocs(space);
      return {
        kind: "page",
        title: page.title,
        path: page.path,
        target: page.path.replace(/\.md$/i, ""),
      };
    } catch {
      toast("Could not create the page.", { variant: "error" });
      return null;
    }
  };

  const editor = useEditor(
    {
      extensions: docEditorExtensions({
        provider,
        user,
        slash,
        pageLinks,
        findPages,
        createLinkedPage,
        actions,
        uploadFiles,
        linkRequests,
      }),
      editorProps: {
        attributes: {
          class: DOCS_EDITOR_CLASS,
          spellcheck: "true",
        },
        handleClickOn: (_view, _pos, _node, _nodePos, event) => {
          const anchor =
            event.target instanceof Element
              ? event.target.closest("a[href]")
              : null;
          if (!anchor || !(event.metaKey || event.ctrlKey)) return false;
          openLink(anchor.getAttribute("href") ?? "");
          return true;
        },
      },
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      onCreate: ({ editor: created }) => onEditorReady?.(created),
      onDestroy: () => onEditorReady?.(null),
    },
    [provider],
  );

  const openLink = (href: string) => {
    if (!href) return;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      window.open(href, "_blank", "noopener,noreferrer");
      return;
    }
    const resolved = resolveLink(pagePath(), href);
    if (!resolved) return;
    if (/\.md$/i.test(resolved)) onOpenPage(space, resolved);
    else
      window.open(
        docsFileUrl(space, resolved),
        "_blank",
        "noopener,noreferrer",
      );
  };

  const context: DocPageContext = {
    space,
    path: provider.path,
    entries,
    openPage: onOpenPage,
    resolveWiki: (target) => {
      const key = `${provider.path}\u0000${target}`;
      let pending = resolveCache.current.get(key);
      if (!pending) {
        pending = resolveDocsLink(space, target, provider.path);
        resolveCache.current.set(key, pending);
        // A failed lookup is not an answer: the next one asks again.
        pending.catch(() => resolveCache.current.delete(key));
        // Pages come and go: forget answers after a while.
        setTimeout(() => resolveCache.current.delete(key), 30_000);
      }
      return pending;
    },
    editMath: (pos) => editor && actions.editMath(editor, pos),
    editRaw: (pos, source) => {
      const followed = editor && followSource(editor.state, pos);
      if (!followed) return;
      editor.view.dispatch(followed);
      setSourceEdit({ kind: "raw", initial: source });
    },
  };

  const saveEdit = (value: string) => {
    if (!sourceEdit || !editor) return;
    const saved = saveSource(editor.state, sourceEdit.kind, value);
    if (!saved) {
      // The dialog stays open, so what was typed can still be copied.
      setSourceEdit({ ...sourceEdit, lost: true });
      return;
    }
    setSourceEdit(null);
    editor.view.dispatch(saved);
    editor.commands.focus();
  };

  return (
    <DocContext.Provider value={context}>
      {/* `docs-editor-root` is the hook styles/blocks/docs-editor.css positions. */}
      <EditorContent editor={editor} {...stylex.props(styles.content)} />
      {editor && (
        <>
          <FormatBubble
            editor={editor}
            actions={actions}
            linkRequests={linkRequests}
            onOpenLink={openLink}
          />
          <TableBubble editor={editor} />
          {blockHandles && <BlockHandle editor={editor} actions={actions} />}
        </>
      )}
      <SuggestPopup
        store={slash}
        label="Blocks"
        groupOf={(block) => block.group}
        empty="No blocks match"
        renderItem={(block) => (
          <>
            <span {...stylex.props(styles.tile)}>
              <BlockGlyph icon={block.icon} />
            </span>
            <span {...stylex.props(styles.itemText)}>
              <span {...stylex.props(styles.itemLabel)}>{block.label}</span>
              <span {...stylex.props(styles.itemHint)}>{block.hint}</span>
            </span>
            {block.shortcut && (
              <span {...stylex.props(styles.shortcut)}>{block.shortcut}</span>
            )}
          </>
        )}
      />
      <SuggestPopup
        store={pageLinks}
        label="Pages"
        empty="Type to find a page"
        renderItem={(item) => (
          <>
            <span {...stylex.props(styles.tile)}>
              {item.kind === "create" ? (
                <IconPlus size={20} />
              ) : item.icon ? (
                <span aria-hidden>{item.icon}</span>
              ) : (
                <IconFileText2 size={20} />
              )}
            </span>
            <span {...stylex.props(styles.itemText)}>
              <span {...stylex.props(styles.itemLabel)}>
                {item.kind === "create"
                  ? `New page “${item.title}”`
                  : item.title}
              </span>
              {item.path && item.path.includes("/") && (
                <span {...stylex.props(styles.itemHint)}>
                  {item.path.replace(/\.md$/i, "")}
                </span>
              )}
            </span>
          </>
        )}
      />
      <SourceEditDialog
        open={!!sourceEdit}
        title={sourceEdit?.kind === "math" ? "Equation" : "Markdown"}
        description={
          sourceEdit?.kind === "math"
            ? "Write it in LaTeX."
            : "This block is kept exactly as written in the file."
        }
        initial={sourceEdit?.initial ?? ""}
        placeholder={sourceEdit?.kind === "math" ? "e = mc^2" : undefined}
        error={
          sourceEdit?.lost
            ? "This block was changed or removed while you were editing, so it was not saved."
            : undefined
        }
        onSave={saveEdit}
        onClose={() => {
          if (editor) editor.view.dispatch(cancelSource(editor.state));
          setSourceEdit(null);
        }}
      />
    </DocContext.Provider>
  );
}

const truncate = {
  display: "block",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  /** The editor's box: the block handle and toolbars place against it. */
  content: { position: "relative" },
  /** The glyph tile at the start of a suggestion row. */
  tile: {
    display: "flex",
    width: space.s32,
    height: space.s32,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  itemText: { minWidth: 0, flex: 1 },
  itemLabel: { ...truncate, fontSize: text.label, color: color.fg },
  itemHint: { ...truncate, fontSize: text.meta, color: color.faint },
  shortcut: {
    flexShrink: 0,
    fontFamily: font.mono,
    fontSize: text.meta,
    color: color.faint,
  },
});
