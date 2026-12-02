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
  docsTreeRow,
  DOCS_TREE_ACTION,
  DOCS_TREE_ADD,
  DOCS_TREE_CHEVRON,
} from "../../lib/docs-tree-classes";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { useConfirm } from "../../ui/confirm";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Menu, MENU_ICON } from "../../ui/menu";
import { toast } from "../../ui/toast";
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
      <li key={entry.path} className="m-0 list-none p-0">
        <div
          className={cn(
            "group/doc relative rounded-control",
            dropTarget === entry.path && "bg-selected",
          )}
          {...dropProps(entry.path, node)}
        >
          {renaming === entry.path ? (
            <form
              className="py-0.5"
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
              className={docsTreeRow(active)}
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
              <span className="relative inline-flex size-5.5 shrink-0 items-center justify-center text-faint">
                <span
                  className={cn(
                    "inline-flex",
                    (hasChildren || entry.type === "folder") &&
                      "group-hover/doc:invisible",
                  )}
                >
                  {entry.icon ? (
                    <span aria-hidden className="text-body leading-none">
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
                    className={DOCS_TREE_CHEVRON}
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
              <span className="min-w-0 flex-1 truncate">{entry.title}</span>
            </ListRow>
          )}
          {renaming !== entry.path && (
            <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center">
              <Menu.Root>
                <Menu.Trigger
                  render={
                    <Button
                      variant="ghost"
                      size="xs"
                      icon={<IconDotsHorizontal size={20} />}
                      aria-label={`${entry.title} options`}
                      className={DOCS_TREE_ACTION}
                    />
                  }
                />
                <Menu.Popup align="start" className="min-w-menu-wide">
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
              <Button
                variant="ghost"
                size="xs"
                icon={<IconPlus size={20} />}
                aria-label={
                  entry.type === "folder"
                    ? `New page in ${entry.title}`
                    : `Add a page inside ${entry.title}`
                }
                className={DOCS_TREE_ADD}
                onClick={() => void addInside(node)}
              />
            </div>
          )}
        </div>
        {isOpen && hasChildren && (
          <ul className="m-0 p-0">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </ul>
        )}
        {isOpen && !hasChildren && entry.type === "page" && (
          <div
            className="py-1 text-meta text-faint"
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
      className={cn(
        "min-h-6 rounded-control",
        dropTarget === "" && "bg-selected",
      )}
      {...dropProps("", null)}
    >
      {tree.length === 0 ? (
        <div className="px-4 py-1.5 text-meta text-faint">
          {emptyHint ?? "No pages yet"}
        </div>
      ) : (
        <ul className="m-0 flex flex-col gap-px p-0">
          {tree.map((node) => renderNode(node, 0))}
        </ul>
      )}
      {confirmDialog}
    </div>
  );
}
