import * as stylex from "@stylexjs/stylex";
import { useState, type DragEvent } from "react";
import { z } from "zod";
import {
  basename,
  dirname,
  joinPath,
  pageFolder,
  safeFileName,
} from "../../../shared/docs/paths";
import type { DocsSpaceInfo, DocsTreeEntry } from "../../../shared/docs/types";
import {
  createDocsFolder,
  createDocsPage,
  deleteDocsEntry,
  moveDocsEntry,
  refreshDocs,
} from "../../lib/api/docs";
import { routePath } from "../../lib/app-route";
import {
  ancestorFolders,
  buildDocsTree,
  type DocsTreeNode,
} from "../../lib/docs-tree";
import {
  docsTreeRowStyles,
  DOCS_TREE_ADD,
  DOCS_TREE_CHEVRON,
  DOCS_TREE_GLYPH_SWAPPED,
  DOCS_TREE_OPTIONS,
} from "../../lib/docs-tree-classes";
import { docsScale, docsTreeRowMarker } from "../../lib/docs.stylex";
import { Button } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Menu, MENU_ICON } from "../../ui/menu";
import { toast } from "../../ui/toast";
import {
  color,
  corner,
  leading,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import {
  IconArrowUpRight,
  IconChevronDown,
  IconDotsHorizontal,
  IconFileText2,
  IconFolder,
  IconFolderPlus,
  IconLink,
  IconPencil,
  IconPlus,
  IconTrash,
} from "../icons";

const DRAG_TYPE = "application/x-opensession-doc";

const dragPayload = z.object({
  space: z.string(),
  path: z.string(),
  type: z.enum(["page", "folder"]),
});
type DragPayload = z.infer<typeof dragPayload>;

function openKey(space: string) {
  return `opensession-docs-open:${space}`;
}

function readOpen(space: string): Set<string> {
  try {
    return new Set(
      z
        .array(z.string())
        .catch([])
        .parse(JSON.parse(localStorage.getItem(openKey(space)) ?? "[]")),
    );
  } catch {
    return new Set();
  }
}

/**
 * The pages of one space as a tree: a page opens, its chevron shows the
 * pages inside, + adds one, ⋯ renames, moves or deletes it. Pages drag onto
 * other pages to nest, and onto the space to move to the top.
 */
export function DocsTree({
  space,
  spaces,
  entries,
  activePath,
  onOpen,
  emptyHint,
}: {
  space: string;
  spaces: DocsSpaceInfo[];
  entries: DocsTreeEntry[];
  activePath: string | null;
  onOpen: (space: string, path: string) => void;
  emptyHint?: string;
}) {
  const [open, setOpen] = useState<Set<string>>(() => readOpen(space));
  // The folders unfolded, remembered per space. The write is idempotent,
  // so a repeated updater call does no harm.
  const updateOpen = (update: (prev: Set<string>) => Set<string>) =>
    setOpen((prev) => {
      const next = update(prev);
      if (next !== prev)
        try {
          localStorage.setItem(openKey(space), JSON.stringify([...next]));
        } catch {}
      return next;
    });
  const unfold = (folder: string) =>
    updateOpen((prev) =>
      prev.has(folder) ? prev : new Set([...prev, folder]),
    );
  // When another page opens, its ancestors unfold so it is in view; they
  // can still be folded while it stays open.
  const [revealed, setRevealed] = useState<string | null>(null);
  if (activePath !== revealed) {
    setRevealed(activePath);
    const folders = activePath ? ancestorFolders(activePath) : [];
    if (folders.some((folder) => !open.has(folder)))
      setOpen(new Set([...open, ...folders]));
  }
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const tree = buildDocsTree(entries);

  const toggle = (folder: string) =>
    updateOpen((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });

  const addInside = async (node: DocsTreeNode | null) => {
    try {
      const page = await createDocsPage(space, {
        parent: node?.entry.type === "page" ? node.entry.path : null,
        folder: node?.entry.type === "folder" ? node.entry.path : null,
        title: "Untitled",
      });
      if (node) unfold(node.folder);
      refreshDocs(space);
      onOpen(space, page.path);
    } catch {
      toast("Could not create the page.", { variant: "error" });
    }
  };

  const addFolder = async (node: DocsTreeNode | null) => {
    try {
      await createDocsFolder(space, joinPath(node?.folder ?? "", "New folder"));
      if (node) unfold(node.folder);
      refreshDocs(space);
    } catch {
      toast("Could not create the folder.", { variant: "error" });
    }
  };

  const commitRename = async (node: DocsTreeNode) => {
    setRenaming(null);
    const name = safeFileName(draft);
    if (!draft.trim() || name === node.entry.title) return;
    const from = node.entry.path;
    const to = joinPath(
      dirname(from),
      node.entry.type === "page" ? `${name}.md` : name,
    );
    try {
      const moved = await moveDocsEntry(space, from, to);
      refreshDocs(space);
      if (activePath === from) onOpen(space, moved.path);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not rename.", {
        variant: "error",
      });
    }
  };

  const remove = (node: DocsTreeNode) => {
    confirm({
      title: `Delete ${node.entry.title}?`,
      description:
        node.children.length || node.entry.type === "folder"
          ? "It goes to the trash with everything inside it. You can restore it from there."
          : "It goes to the trash. You can restore it from there.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => {
        void deleteDocsEntry(space, node.entry.path)
          .then(() => refreshDocs(space))
          .catch(() => toast("Could not delete it.", { variant: "error" }));
      },
    });
  };

  const moveToSpace = async (node: DocsTreeNode, target: DocsSpaceInfo) => {
    try {
      const moved = await moveDocsEntry(space, node.entry.path, null, {
        toSpace: target.id,
      });
      refreshDocs();
      toast(`Moved to ${target.label}`);
      if (activePath === node.entry.path) onOpen(moved.space, moved.path);
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Could not move the page.",
        { variant: "error" },
      );
    }
  };

  const drop = async (payload: DragPayload, into: DocsTreeNode | null) => {
    setDropTarget(null);
    const folder = into ? into.folder : "";
    if (payload.space !== space) {
      if (payload.type !== "page") return;
      try {
        const moved = await moveDocsEntry(payload.space, payload.path, null, {
          toSpace: space,
          toFolder: folder || null,
        });
        refreshDocs();
        if (into) unfold(into.folder);
        if (activePath === payload.path) onOpen(moved.space, moved.path);
      } catch (error) {
        toast(
          error instanceof Error ? error.message : "Could not move the page.",
          { variant: "error" },
        );
      }
      return;
    }
    if (dirname(payload.path) === folder) return;
    const own =
      payload.type === "page" ? pageFolder(payload.path) : payload.path;
    if (
      into &&
      (into.entry.path === payload.path ||
        folder === own ||
        folder.startsWith(`${own}/`))
    )
      return;
    try {
      const moved = await moveDocsEntry(
        space,
        payload.path,
        joinPath(folder, basename(payload.path)),
      );
      refreshDocs(space);
      if (into) unfold(into.folder);
      if (activePath === payload.path) onOpen(space, moved.path);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not move it.", {
        variant: "error",
      });
    }
  };

  const readPayload = (event: DragEvent): DragPayload | null => {
    try {
      const parsed = dragPayload.safeParse(
        JSON.parse(event.dataTransfer.getData(DRAG_TYPE)),
      );
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  };

  const dropProps = (key: string, into: DocsTreeNode | null) => ({
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      if (dropTarget !== key) setDropTarget(key);
    },
    onDragLeave: (event: DragEvent) => {
      if (
        event.relatedTarget instanceof Node &&
        event.currentTarget.contains(event.relatedTarget)
      )
        return;
      if (dropTarget === key) setDropTarget(null);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const payload = readPayload(event);
      if (payload) void drop(payload, into);
      else setDropTarget(null);
    },
  });

  const renderNode = (node: DocsTreeNode, depth: number) => {
    const { entry } = node;
    const isOpen = open.has(node.folder);
    const hasChildren = node.children.length > 0;
    const active = entry.type === "page" && entry.path === activePath;
    const otherSpaces = spaces.filter((s) => s.id !== space);
    const indent = {
      paddingLeft: `calc(var(--sidebar-icon-left, 12px) - var(--sidebar-nav-x, 0px) + ${depth * 16}px)`,
    };
    return (
      <li key={entry.path} {...stylex.props(styles.item)}>
        <div
          {...stylex.props(
            styles.node,
            dropTarget === entry.path && styles.dropTarget,
            docsTreeRowMarker,
          )}
          {...dropProps(entry.path, node)}
        >
          {renaming === entry.path ? (
            <form
              {...stylex.props(styles.renameForm)}
              style={indent}
              onSubmit={(event) => {
                event.preventDefault();
                void commitRename(node);
              }}
            >
              <Input
                autoFocus
                size="sm"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => void commitRename(node)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setRenaming(null);
                }}
                aria-label="Name"
              />
            </form>
          ) : (
            <ListRow
              variant="bare"
              xstyle={docsTreeRowStyles(active)}
              style={indent}
              aria-current={active ? "page" : undefined}
              title={entry.title}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(
                  DRAG_TYPE,
                  JSON.stringify({ space, path: entry.path, type: entry.type }),
                );
                event.dataTransfer.setData("text/plain", entry.title);
                event.dataTransfer.effectAllowed = "move";
              }}
              onClick={() => {
                if (entry.type === "folder") toggle(node.folder);
                else onOpen(space, entry.path);
              }}
            >
              <span {...stylex.props(styles.glyphBox)}>
                <span
                  {...stylex.props(
                    styles.glyph,
                    (hasChildren || entry.type === "folder") &&
                      DOCS_TREE_GLYPH_SWAPPED,
                  )}
                >
                  {entry.icon ? (
                    <span aria-hidden {...stylex.props(styles.emoji)}>
                      {entry.icon}
                    </span>
                  ) : entry.type === "folder" ? (
                    <IconFolder size={20} />
                  ) : (
                    <IconFileText2 size={20} />
                  )}
                </span>
                {(hasChildren || entry.type === "folder") && (
                  <span
                    role="button"
                    tabIndex={-1}
                    aria-label={isOpen ? "Collapse" : "Expand"}
                    {...stylex.props(DOCS_TREE_CHEVRON)}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggle(node.folder);
                    }}
                  >
                    <IconChevronDown
                      size={20}
                      style={{ transform: isOpen ? "none" : "rotate(-90deg)" }}
                    />
                  </span>
                )}
              </span>
              <span {...stylex.props(styles.title)}>{entry.title}</span>
            </ListRow>
          )}
          {renaming !== entry.path && (
            <div {...stylex.props(styles.actions)}>
              <Menu.Root>
                <span {...stylex.props(DOCS_TREE_OPTIONS)}>
                  <Menu.Trigger
                    render={
                      <Button
                        variant="ghost"
                        size="xs"
                        icon={<IconDotsHorizontal size={20} />}
                        aria-label={`${entry.title} options`}
                      />
                    }
                  />
                </span>
                <Menu.Popup align="start" xstyle={styles.menu}>
                  <Menu.Item onClick={() => void addInside(node)}>
                    <IconPlus size={20} className={MENU_ICON} />
                    {entry.type === "folder"
                      ? "New page here"
                      : "Add a page inside"}
                  </Menu.Item>
                  {entry.type === "folder" && (
                    <Menu.Item onClick={() => void addFolder(node)}>
                      <IconFolderPlus size={20} className={MENU_ICON} />
                      New folder here
                    </Menu.Item>
                  )}
                  <Menu.Item
                    onClick={() => {
                      setDraft(entry.title);
                      setRenaming(entry.path);
                    }}
                  >
                    <IconPencil size={20} className={MENU_ICON} />
                    Rename
                  </Menu.Item>
                  {entry.type === "page" &&
                    otherSpaces.map((target) => (
                      <Menu.Item
                        key={target.id}
                        onClick={() => void moveToSpace(node, target)}
                      >
                        <IconArrowUpRight size={20} className={MENU_ICON} />
                        Move to {target.label}
                      </Menu.Item>
                    ))}
                  {entry.type === "page" && (
                    <Menu.Item
                      onClick={() => {
                        const url = `${location.origin}${routePath({ view: "docs", space, path: entry.path })}`;
                        void navigator.clipboard
                          .writeText(url)
                          .then(() => toast("Link copied"));
                      }}
                    >
                      <IconLink size={20} className={MENU_ICON} />
                      Copy link
                    </Menu.Item>
                  )}
                  <Menu.Separator />
                  <Menu.Item tone="danger" onClick={() => remove(node)}>
                    <IconTrash size={20} />
                    Delete
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Root>
              <span {...stylex.props(DOCS_TREE_ADD)}>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<IconPlus size={20} />}
                  aria-label={
                    entry.type === "folder"
                      ? `New page in ${entry.title}`
                      : `Add a page inside ${entry.title}`
                  }
                  onClick={() => void addInside(node)}
                />
              </span>
            </div>
          )}
        </div>
        {isOpen && hasChildren && (
          <ul {...stylex.props(styles.list)}>
            {node.children.map((child) => renderNode(child, depth + 1))}
          </ul>
        )}
        {isOpen && !hasChildren && entry.type === "page" && (
          <div
            {...stylex.props(styles.hint, styles.innerHint)}
            style={{
              paddingLeft: `calc(var(--sidebar-icon-left, 12px) - var(--sidebar-nav-x, 0px) + ${(depth + 1) * 16 + 30}px)`,
            }}
          >
            No pages inside
          </div>
        )}
      </li>
    );
  };

  return (
    <div
      {...stylex.props(styles.root, dropTarget === "" && styles.dropTarget)}
      {...dropProps("", null)}
    >
      {tree.length === 0 ? (
        <div {...stylex.props(styles.hint, styles.emptyHint)}>
          {emptyHint ?? "No pages yet"}
        </div>
      ) : (
        <ul {...stylex.props(styles.list, styles.rootList)}>
          {tree.map((node) => renderNode(node, 0))}
        </ul>
      )}
      {confirmDialog}
    </div>
  );
}

const styles = stylex.create({
  root: {
    minHeight: space.s24,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  list: { margin: 0, padding: 0 },
  rootList: {
    display: "flex",
    flexDirection: "column",
    gap: stroke.hairline,
  },
  item: { margin: 0, padding: 0, listStyleType: "none" },
  node: {
    position: "relative",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  dropTarget: { backgroundColor: color.selected },
  renameForm: { paddingBlock: space.s2 },
  glyphBox: {
    position: "relative",
    display: "inline-flex",
    width: docsScale.glyph,
    height: docsScale.glyph,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  glyph: { display: "inline-flex" },
  emoji: { fontSize: text.body, lineHeight: leading.none },
  title: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  actions: {
    position: "absolute",
    top: "50%",
    right: space.s4,
    display: "flex",
    translate: "0 -50%",
    alignItems: "center",
  },
  menu: { minWidth: docsScale.menuWide },
  hint: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  innerHint: { paddingBlock: space.s4 },
  emptyHint: { paddingInline: space.s16, paddingBlock: space.s6 },
});
