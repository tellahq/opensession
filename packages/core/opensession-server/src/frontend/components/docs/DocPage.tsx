import type { Editor } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  frontmatterValue,
  setFrontmatterValue,
} from "../../../shared/docs/markdown";
import {
  awarenessUser,
  editorMarkdown,
  stringAttr,
} from "../../lib/docs-editor/attrs";
import {
  dirname,
  joinPath,
  pageTitle,
  safeFileName,
  TEAM_SPACE,
} from "../../../shared/docs/paths";
import type { DocsSpaceInfo, DocsTreeEntry } from "../../../shared/docs/types";
import {
  createDocsPage,
  deleteDocsEntry,
  moveDocsEntry,
  refreshDocs,
  useDocsBacklinks,
} from "../../lib/api/docs";
import {
  caretColor,
  caretInk,
  DocsCollabProvider,
  type CollabStatus,
} from "../../lib/docs-collab";
import { DOCS_COLUMN } from "../../lib/docs-classes";
import { childEntries, docsBreadcrumb } from "../../lib/docs-tree";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { useConfirm } from "../../ui/confirm";
import { Menu, MENU_ICON } from "../../ui/menu";
import { ListRow } from "../../ui/list-row";
import { EmptyState } from "../../ui/state";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { EmojiPicker } from "../channels/EmojiPicker";
import {
  IconArrowUpRight,
  IconChevronRight,
  IconCopy,
  IconDotsHorizontal,
  IconDownload,
  IconFileText2,
  IconHistory,
  IconLink,
  IconPlus,
  IconSmile,
  IconSparkle,
  IconTrash,
} from "../icons";
import { UserAvatar } from "../UserAvatar";
import { DocEditor } from "./DocEditor";
import { DocHistoryDialog } from "./DocHistoryDialog";
import { DocOutline } from "./DocOutline";

interface Viewer {
  clientId: number;
  name: string;
  color: string;
}

function statusLabel(status: CollabStatus, unsaved: boolean): string | null {
  if (status === "connecting") return "Connecting";
  if (status === "offline") return "Offline, changes will sync";
  return unsaved ? "Saving" : null;
}

/** One Docs page: its header, title, icon and live editor. */
export function DocPage({
  space,
  path,
  spaces,
  entries,
  userName,
  onOpenPage,
  onOpenHome,
  onReplacePath,
  phoneActionsEl,
  onAskAgent,
}: {
  space: string;
  path: string;
  spaces: DocsSpaceInfo[];
  entries: DocsTreeEntry[];
  userName: string;
  onOpenPage: (space: string, path: string) => void;
  onOpenHome: () => void;
  onReplacePath: (space: string, path: string) => void;
  /** The app's top bar slot on a phone, where the page's actions go. */
  phoneActionsEl?: HTMLElement | null;
  /** Start a session with a prompt about this page. */
  onAskAgent: (prompt: string) => void;
}) {
  const isPhone = useIsPhone();
  const [provider, setProvider] = useState<DocsCollabProvider | null>(null);
  const [generation, setGeneration] = useState(0);
  const [status, setStatus] = useState<CollabStatus>("connecting");
  const [unsaved, setUnsaved] = useState(false);
  const [synced, setSynced] = useState(false);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [frontmatter, setFrontmatter] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [confirm, confirmDialog] = useConfirm();
  const user = {
    name: userName || "You",
    color: caretColor(userName || "You"),
  };

  // One live connection per page. A rename moves the page under it and keeps
  // the connection: the old effect's release waits a tick, and the next run
  // claims the provider back when it still names the page on screen. Only a
  // different page, a reset or leaving Docs closes it.
  const live = useRef<{
    provider: DocsCollabProvider;
    generation: number;
    release: number;
  } | null>(null);
  useEffect(() => {
    const current = live.current;
    let mine: DocsCollabProvider;
    if (
      current &&
      !current.provider.closed &&
      current.generation === generation &&
      current.provider.space === space &&
      current.provider.path === path
    ) {
      window.clearTimeout(current.release);
      mine = current.provider;
    } else {
      if (current) {
        window.clearTimeout(current.release);
        current.provider.destroy();
      }
      mine = new DocsCollabProvider(space, path);
      live.current = { provider: mine, generation, release: 0 };
      setProvider(mine);
      setGone(null);
      setSynced(false);
    }
    return () => {
      const entry = live.current;
      if (entry?.provider !== mine) return;
      entry.release = window.setTimeout(() => {
        if (live.current !== entry) return;
        live.current = null;
        mine.destroy();
      }, 0);
    };
  }, [space, path, generation]);

  // The page's callbacks change identity with every parent render; the
  // listeners below read them here instead of re-subscribing.
  const replaceRef = useRef(onReplacePath);
  useEffect(() => {
    replaceRef.current = onReplacePath;
  }, [onReplacePath]);

  useEffect(() => {
    if (!provider) return;
    const meta = provider.doc.getMap("meta");
    const readMeta = () => {
      const value = meta.get("frontmatter");
      setFrontmatter(stringAttr.parse(value ?? null));
    };
    readMeta();
    meta.observe(readMeta);
    const readViewers = () => {
      const list: Viewer[] = [];
      provider.awareness.getStates().forEach((state, clientId) => {
        const who = awarenessUser.parse(state);
        if (clientId === provider.doc.clientID || !who?.name) return;
        list.push({ clientId, name: who.name, color: caretInk(who.color) });
      });
      setViewers(list);
    };
    provider.awareness.on("change", readViewers);
    const tick = () => setUnsaved(provider.unsaved);
    provider.doc.on("update", tick);
    const offs = [
      provider.on("status", (next) => {
        setStatus(next);
        if (next === "synced") setSynced(true);
      }),
      provider.on("saved", () => setUnsaved(false)),
      provider.on("moved", (next) => replaceRef.current(provider.space, next)),
      provider.on("removed", () =>
        setGone("This page was moved to the trash."),
      ),
      provider.on("error", (message) => setGone(message)),
      provider.on("reset", () => setGeneration((n) => n + 1)),
    ];
    setStatus(provider.status);
    if (provider.status === "synced") setSynced(true);
    return () => {
      meta.unobserve(readMeta);
      provider.awareness.off("change", readViewers);
      provider.doc.off("update", tick);
      for (const off of offs) off();
    };
  }, [provider]);

  const title = pageTitle(provider?.path ?? path);
  const icon = frontmatterValue(frontmatter, "icon");
  const spaceInfo = spaces.find((s) => s.id === space);
  const crumbs = docsBreadcrumb(entries, path);
  const children = childEntries(entries, path);
  const backlinks = useDocsBacklinks(space, path);

  useEffect(() => {
    if (titleRef.current && document.activeElement !== titleRef.current)
      titleRef.current.textContent = title;
  }, [title]);

  // A new page starts with its title selected, ready to be named.
  useEffect(() => {
    if (!synced || title !== "Untitled" || !titleRef.current) return;
    const el = titleRef.current;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  }, [synced, title]);

  const setIcon = (next: string | null) => {
    if (!provider) return;
    provider.doc
      .getMap("meta")
      .set("frontmatter", setFrontmatterValue(frontmatter, "icon", next));
    refreshDocs(space);
  };

  const commitTitle = async () => {
    const el = titleRef.current;
    if (!el || !provider) return;
    const wanted = safeFileName(el.textContent ?? "");
    if (!el.textContent?.trim() || wanted === title) {
      el.textContent = title;
      return;
    }
    const from = provider.path;
    const to = joinPath(dirname(from), `${wanted}.md`);
    try {
      const moved = await moveDocsEntry(space, from, to);
      provider.renamed(moved.path);
      el.textContent = pageTitle(moved.path);
      refreshDocs(space);
      onReplacePath(space, moved.path);
    } catch (error) {
      el.textContent = title;
      toast(
        error instanceof Error ? error.message : "Could not rename the page.",
        { variant: "error" },
      );
    }
  };

  const copyMarkdown = () => {
    if (!editor) return;
    const markdown = editorMarkdown(editor, frontmatter);
    void navigator.clipboard
      .writeText(markdown)
      .then(() => toast("Markdown copied"));
  };

  const download = () => {
    if (!editor) return;
    const markdown = editorMarkdown(editor, frontmatter);
    const url = URL.createObjectURL(
      new Blob([markdown], { type: "text/markdown" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const addSubpage = async () => {
    try {
      const page = await createDocsPage(space, {
        parent: provider?.path ?? path,
        title: "Untitled",
      });
      refreshDocs(space);
      onOpenPage(space, page.path);
    } catch {
      toast("Could not create the page.", { variant: "error" });
    }
  };

  const otherSpace = spaces.find((s) => s.id !== space);
  const moveToOtherSpace = async () => {
    if (!otherSpace || !provider) return;
    try {
      const moved = await moveDocsEntry(space, provider.path, null, {
        toSpace: otherSpace.id,
      });
      refreshDocs();
      toast(`Moved to ${otherSpace.label}`);
      onReplacePath(moved.space, moved.path);
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Could not move the page.",
        { variant: "error" },
      );
    }
  };

  const remove = () => {
    confirm({
      title: `Delete ${title}?`,
      description: children.length
        ? "The page and the pages inside it go to the trash. You can restore them from there."
        : "The page goes to the trash. You can restore it from there.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => {
        if (!provider) return;
        void deleteDocsEntry(space, provider.path)
          .then(() => {
            refreshDocs(space);
            onOpenHome();
          })
          .catch(() =>
            toast("Could not delete the page.", { variant: "error" }),
          );
      },
    });
  };

  const askAgent = () => {
    const where = `${spaceInfo?.label ?? space} space, ${provider?.path ?? path}`;
    onAskAgent(`About the Docs page "${title}" (${where}): `);
  };

  const copyLink = () => {
    void navigator.clipboard
      .writeText(window.location.href)
      .then(() => toast("Link copied"));
  };

  const state = statusLabel(status, unsaved);

  if (gone)
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState
          title="This page is not available"
          action={
            <Button size="sm" onClick={onOpenHome}>
              Go to Docs
            </Button>
          }
        >
          {gone}
        </EmptyState>
      </div>
    );

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-bg">
      {isPhone ? (
        phoneActionsEl &&
        createPortal(
          <div className="flex items-center gap-1">
            {viewers.length > 0 && (
              <div
                className="flex shrink-0 -space-x-1.5"
                aria-label={`${viewers.length} others on this page`}
              >
                {viewers.slice(0, 4).map((viewer) => (
                  <Tooltip
                    key={viewer.clientId}
                    label={`${viewer.name} is here`}
                  >
                    <span
                      className="rounded-full p-px"
                      style={{ boxShadow: `0 0 0 1.5px ${viewer.color}` }}
                    >
                      <UserAvatar name={viewer.name} size={22} edge={false} />
                    </span>
                  </Tooltip>
                ))}
              </div>
            )}
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="md"
                    icon={<IconDotsHorizontal size={22} />}
                    aria-label="Page options"
                  />
                }
              />
              <Menu.Popup align="end" className="min-w-menu-wide">
                <Menu.Item onClick={askAgent}>
                  <IconSparkle size={20} className={MENU_ICON} />
                  Ask an agent
                </Menu.Item>
                <Menu.Item onClick={() => void addSubpage()}>
                  <IconPlus size={20} className={MENU_ICON} />
                  Add a page inside
                </Menu.Item>
                {otherSpace && (
                  <Menu.Item onClick={() => void moveToOtherSpace()}>
                    <IconArrowUpRight size={20} className={MENU_ICON} />
                    Move to {otherSpace.label}
                  </Menu.Item>
                )}
                <Menu.Separator />
                <Menu.Item onClick={copyLink}>
                  <IconLink size={20} className={MENU_ICON} />
                  Copy link
                </Menu.Item>
                <Menu.Item onClick={copyMarkdown}>
                  <IconCopy size={20} className={MENU_ICON} />
                  Copy as Markdown
                </Menu.Item>
                <Menu.Item onClick={download}>
                  <IconDownload size={20} className={MENU_ICON} />
                  Download .md
                </Menu.Item>
                {icon && (
                  <Menu.Item onClick={() => setIcon(null)}>
                    <IconSmile size={20} className={MENU_ICON} />
                    Remove icon
                  </Menu.Item>
                )}
                <Menu.Item onClick={() => setHistoryOpen(true)}>
                  <IconHistory size={20} className={MENU_ICON} />
                  Version history
                </Menu.Item>
                <Menu.Separator />
                <Menu.Item tone="danger" onClick={remove}>
                  <IconTrash size={20} />
                  Delete
                </Menu.Item>
              </Menu.Popup>
            </Menu.Root>
          </div>,
          phoneActionsEl,
        )
      ) : (
        <header className="flex h-10 shrink-0 items-center gap-2 px-3">
          <nav
            aria-label="Page location"
            className="flex min-w-0 flex-1 items-center gap-0.5 text-label text-dim"
          >
            <Button variant="ghost" size="sm" onClick={onOpenHome}>
              {spaceInfo?.label ?? (space === TEAM_SPACE ? "Team" : "Private")}
            </Button>
            {crumbs.map((crumb) => (
              <span
                key={crumb.path}
                className="flex min-w-0 items-center gap-0.5"
              >
                <IconChevronRight
                  size={16}
                  dense
                  className="shrink-0 text-faint"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={crumb.type === "folder"}
                  onClick={() => onOpenPage(space, crumb.path)}
                >
                  <span className="truncate">
                    {crumb.icon ? `${crumb.icon} ${crumb.title}` : crumb.title}
                  </span>
                </Button>
              </span>
            ))}
            <IconChevronRight size={16} dense className="shrink-0 text-faint" />
            <span className="truncate px-1 text-fg">
              {icon ? `${icon} ${title}` : title}
            </span>
          </nav>
          {state && (
            <span className="shrink-0 text-meta text-faint">{state}</span>
          )}
          {viewers.length > 0 && (
            <div
              className="flex shrink-0 -space-x-1.5"
              aria-label={`${viewers.length} others on this page`}
            >
              {viewers.slice(0, 4).map((viewer) => (
                <Tooltip key={viewer.clientId} label={`${viewer.name} is here`}>
                  <span
                    className="rounded-full p-px"
                    style={{ boxShadow: `0 0 0 1.5px ${viewer.color}` }}
                  >
                    <UserAvatar name={viewer.name} size={22} edge={false} />
                  </span>
                </Tooltip>
              ))}
            </div>
          )}
          <Tooltip label="Copy link">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconLink size={20} />}
              aria-label="Copy link"
              onClick={copyLink}
            />
          </Tooltip>
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<IconDotsHorizontal size={20} />}
                  aria-label="Page options"
                />
              }
            />
            <Menu.Popup align="end" className="min-w-menu-wide">
              <Menu.Item onClick={askAgent}>
                <IconSparkle size={20} className={MENU_ICON} />
                Ask an agent
              </Menu.Item>
              <Menu.Item onClick={() => void addSubpage()}>
                <IconPlus size={20} className={MENU_ICON} />
                Add a page inside
              </Menu.Item>
              {otherSpace && (
                <Menu.Item onClick={() => void moveToOtherSpace()}>
                  <IconArrowUpRight size={20} className={MENU_ICON} />
                  Move to {otherSpace.label}
                </Menu.Item>
              )}
              <Menu.Separator />
              <Menu.Item onClick={copyLink}>
                <IconLink size={20} className={MENU_ICON} />
                Copy link
              </Menu.Item>
              <Menu.Item onClick={copyMarkdown}>
                <IconCopy size={20} className={MENU_ICON} />
                Copy as Markdown
              </Menu.Item>
              <Menu.Item onClick={download}>
                <IconDownload size={20} className={MENU_ICON} />
                Download .md
              </Menu.Item>
              {icon && (
                <Menu.Item onClick={() => setIcon(null)}>
                  <IconSmile size={20} className={MENU_ICON} />
                  Remove icon
                </Menu.Item>
              )}
              <Menu.Item onClick={() => setHistoryOpen(true)}>
                <IconHistory size={20} className={MENU_ICON} />
                Version history
              </Menu.Item>
              <Menu.Separator />
              <Menu.Item tone="danger" onClick={remove}>
                <IconTrash size={20} />
                Delete
              </Menu.Item>
            </Menu.Popup>
          </Menu.Root>
        </header>
      )}
      <div
        data-page-scroll
        className="docs-scroll relative min-h-0 flex-1 overflow-y-auto"
      >
        <div className={cn(DOCS_COLUMN, "pt-12 pb-[40vh] phone:pt-6")}>
          <div className="-ml-2 mb-2 flex items-end gap-2">
            {icon ? (
              <EmojiPicker
                side="bottom"
                align="start"
                tooltip="Change icon"
                onPick={(entry) => setIcon(entry.char)}
                trigger={
                  <Button variant="ghost" size="xl" aria-label="Change icon">
                    <span className="text-page-title leading-none">{icon}</span>
                  </Button>
                }
              />
            ) : (
              <EmojiPicker
                side="bottom"
                align="start"
                onPick={(entry) => setIcon(entry.char)}
                trigger={
                  <Button
                    variant="ghost"
                    size="md"
                    icon={<IconSmile size={20} />}
                  >
                    Add icon
                  </Button>
                }
              />
            )}
          </div>
          <h1
            ref={titleRef}
            contentEditable="plaintext-only"
            suppressContentEditableWarning
            role="textbox"
            aria-label="Page title"
            spellCheck={false}
            data-placeholder="Untitled"
            className="docs-title m-0 mb-6 text-page-title leading-tight font-title text-fg outline-none"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void commitTitle();
                editor?.commands.focus("start");
              } else if (event.key === "Escape") {
                event.preventDefault();
                if (titleRef.current) titleRef.current.textContent = title;
                titleRef.current?.blur();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                editor?.commands.focus("start");
              }
            }}
            onBlur={() => void commitTitle()}
            onPaste={(event) => {
              event.preventDefault();
              document.execCommand(
                "insertText",
                false,
                event.clipboardData.getData("text/plain").replace(/\s+/g, " "),
              );
            }}
          >
            {title}
          </h1>
          {provider && (
            <div
              className={cn(
                "transition-opacity duration-standard",
                synced ? "opacity-100" : "opacity-0",
              )}
            >
              <DocEditor
                key={`${provider.space}:${generation}`}
                provider={provider}
                space={space}
                entries={entries}
                user={user}
                onOpenPage={onOpenPage}
                onEditorReady={setEditor}
              />
            </div>
          )}
          {children.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-2 text-label font-medium text-faint">
                Pages inside
              </h2>
              <ul className="-mx-3 m-0 flex list-none flex-col p-0">
                {children.map((child) => (
                  <li key={child.path} className="m-0 p-0">
                    <ListRow
                      align="center"
                      disabled={child.type !== "page"}
                      onClick={() => onOpenPage(space, child.path)}
                    >
                      <span className="inline-flex w-5 justify-center text-faint">
                        {child.icon ?? <IconFileText2 size={20} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-label text-fg">
                        {child.title}
                      </span>
                    </ListRow>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!backlinks.data?.length && (
            <section className="mt-10">
              <h2 className="mb-2 text-label font-medium text-faint">
                Linked from
              </h2>
              <ul className="-mx-3 m-0 flex list-none flex-col p-0">
                {backlinks.data.map((hit) => (
                  <li key={hit.path} className="m-0 p-0">
                    <ListRow onClick={() => onOpenPage(space, hit.path)}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-label text-fg">
                          {hit.icon ? `${hit.icon} ${hit.title}` : hit.title}
                        </span>
                        {hit.snippet && (
                          <span className="line-clamp-2 text-meta text-faint">
                            {hit.snippet}
                          </span>
                        )}
                      </span>
                    </ListRow>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {!isPhone && editor && <DocOutline editor={editor} />}
      <DocHistoryDialog
        open={historyOpen}
        space={space}
        path={provider?.path ?? path}
        onClose={() => setHistoryOpen(false)}
      />
      {confirmDialog}
    </div>
  );
}
