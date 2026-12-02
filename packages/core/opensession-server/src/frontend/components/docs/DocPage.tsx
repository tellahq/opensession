import type { Editor } from "@tiptap/core";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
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
import { docsScale } from "../../lib/docs.stylex";
import { docsStyles } from "../../lib/docs-styles";
import { childEntries, docsBreadcrumb } from "../../lib/docs-tree";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { Menu, MENU_ICON } from "../../ui/menu";
import { ListRow } from "../../ui/list-row";
import { EmptyState } from "../../ui/state";
import { sx } from "../../ui/sx";
import { toast } from "../../ui/toast";
import {
  color,
  controlHeight,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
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

  // The parent's callback changes identity with every render; the
  // listener below reads the latest one without re-subscribing.
  const onMoved = useEffectEvent((space: string, next: string) =>
    onReplacePath(space, next),
  );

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
      provider.on("moved", (next) => onMoved(provider.space, next)),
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
      <div {...stylex.props(styles.gone)}>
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
    <div {...stylex.props(styles.root)}>
      {isPhone ? (
        phoneActionsEl &&
        createPortal(
          <div {...stylex.props(styles.phoneActions)}>
            {viewers.length > 0 && (
              <div
                {...stylex.props(styles.viewers)}
                aria-label={`${viewers.length} others on this page`}
              >
                {viewers.slice(0, 4).map((viewer) => (
                  <Tooltip
                    key={viewer.clientId}
                    label={`${viewer.name} is here`}
                  >
                    <span
                      {...stylex.props(styles.viewer)}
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
              <Menu.Popup align="end" xstyle={styles.menuWide}>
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
        <header {...stylex.props(styles.header)}>
          <nav aria-label="Page location" {...stylex.props(styles.crumbs)}>
            <Button variant="ghost" size="sm" onClick={onOpenHome}>
              {spaceInfo?.label ?? (space === TEAM_SPACE ? "Team" : "Private")}
            </Button>
            {crumbs.map((crumb) => (
              <span key={crumb.path} {...stylex.props(styles.crumb)}>
                <IconChevronRight
                  size={16}
                  dense
                  {...stylex.props(styles.crumbChevron)}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={crumb.type === "folder"}
                  onClick={() => onOpenPage(space, crumb.path)}
                >
                  <span {...stylex.props(styles.truncate)}>
                    {crumb.icon ? `${crumb.icon} ${crumb.title}` : crumb.title}
                  </span>
                </Button>
              </span>
            ))}
            <IconChevronRight
              size={16}
              dense
              {...stylex.props(styles.crumbChevron)}
            />
            <span {...stylex.props(styles.crumbCurrent)}>
              {icon ? `${icon} ${title}` : title}
            </span>
          </nav>
          {state && <span {...stylex.props(styles.state)}>{state}</span>}
          {viewers.length > 0 && (
            <div
              {...stylex.props(styles.viewers)}
              aria-label={`${viewers.length} others on this page`}
            >
              {viewers.slice(0, 4).map((viewer) => (
                <Tooltip key={viewer.clientId} label={`${viewer.name} is here`}>
                  <span
                    {...stylex.props(styles.viewer)}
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
            <Menu.Popup align="end" xstyle={styles.menuWide}>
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
        // The outline finds the page's scroller by `data-page-scroll`.
        data-page-scroll
        {...stylex.props(styles.scroll)}
      >
        <div {...stylex.props(docsStyles.column, styles.column)}>
          <div {...stylex.props(styles.iconRow)}>
            {icon ? (
              <EmojiPicker
                side="bottom"
                align="start"
                tooltip="Change icon"
                onPick={(entry) => setIcon(entry.char)}
                trigger={
                  <Button variant="ghost" size="xl" aria-label="Change icon">
                    <span {...stylex.props(styles.icon)}>{icon}</span>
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
            // `docs-title` is the hook for the empty title's placeholder
            // (styles/blocks/docs-editor.css).
            {...sx(styles.title, "docs-title")}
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
              {...stylex.props(styles.editor, !synced && styles.editorHidden)}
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
            <section {...stylex.props(styles.inside)}>
              <h2 {...stylex.props(styles.sectionLabel)}>Pages inside</h2>
              <ul {...stylex.props(styles.list)}>
                {children.map((child) => (
                  <li key={child.path} {...stylex.props(styles.item)}>
                    <ListRow
                      align="center"
                      disabled={child.type !== "page"}
                      onClick={() => onOpenPage(space, child.path)}
                    >
                      <span {...stylex.props(styles.childGlyph)}>
                        {child.icon ?? <IconFileText2 size={20} />}
                      </span>
                      <span {...stylex.props(styles.childTitle)}>
                        {child.title}
                      </span>
                    </ListRow>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!backlinks.data?.length && (
            <section {...stylex.props(styles.linked)}>
              <h2 {...stylex.props(styles.sectionLabel)}>Linked from</h2>
              <ul {...stylex.props(styles.list)}>
                {backlinks.data.map((hit) => (
                  <li key={hit.path} {...stylex.props(styles.item)}>
                    <ListRow onClick={() => onOpenPage(space, hit.path)}>
                      <span {...stylex.props(styles.hit)}>
                        <span {...stylex.props(styles.hitTitle)}>
                          {hit.icon ? `${hit.icon} ${hit.title}` : hit.title}
                        </span>
                        {hit.snippet && (
                          <span {...stylex.props(styles.hitSnippet)}>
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

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  gone: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  root: {
    position: "relative",
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  phoneActions: { display: "flex", alignItems: "center", gap: space.s4 },
  viewers: { display: "flex", flexShrink: 0 },
  /** Each face overlaps the one before it; its ring colour is the viewer's
   *  own, set inline. */
  viewer: {
    borderRadius: radius.pill,
    padding: geometry.hairline,
    marginLeft: {
      default: null,
      ":not(:first-child)": `calc(-1 * ${space.s6})`,
    },
  },
  menuWide: { minWidth: docsScale.menuWide },
  header: {
    display: "flex",
    height: controlHeight.xl,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s12,
  },
  crumbs: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s2,
    fontSize: text.label,
    color: color.dim,
  },
  crumb: { display: "flex", minWidth: 0, alignItems: "center", gap: space.s2 },
  crumbChevron: { flexShrink: 0, color: color.faint },
  truncate,
  crumbCurrent: { ...truncate, paddingInline: space.s4, color: color.fg },
  state: { flexShrink: 0, fontSize: text.meta, color: color.faint },
  scroll: {
    position: "relative",
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
  },
  column: {
    paddingTop: { default: space.s48, [media.phone]: space.s24 },
    paddingBottom: docsScale.pageFoot,
  },
  iconRow: {
    marginLeft: `calc(-1 * ${space.s8})`,
    marginBottom: space.s8,
    display: "flex",
    alignItems: "flex-end",
    gap: space.s8,
  },
  icon: { fontSize: text.pageTitle, lineHeight: leading.none },
  title: {
    margin: 0,
    marginBottom: space.s24,
    fontSize: text.pageTitle,
    lineHeight: leading.tight,
    fontWeight: weight.title,
    color: color.fg,
    outline: "none",
  },
  editor: {
    opacity: 1,
    transitionProperty: "opacity",
    transitionDuration: motion.standard,
    transitionTimingFunction: motion.ease,
  },
  editorHidden: { opacity: 0 },
  inside: { marginTop: space.s48 },
  linked: { marginTop: space.s40 },
  sectionLabel: {
    margin: 0,
    marginBottom: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
  /** Outdented so the rows' content lines up with the heading above. */
  list: {
    margin: 0,
    marginInline: `calc(-1 * ${space.s12})`,
    display: "flex",
    listStyle: "none",
    flexDirection: "column",
    padding: 0,
  },
  item: { margin: 0, padding: 0 },
  childGlyph: {
    display: "inline-flex",
    width: space.s20,
    justifyContent: "center",
    color: color.faint,
  },
  childTitle: {
    ...truncate,
    minWidth: 0,
    flex: 1,
    fontSize: text.label,
    color: color.fg,
  },
  hit: { display: "flex", minWidth: 0, flex: 1, flexDirection: "column" },
  hitTitle: { fontSize: text.label, color: color.fg },
  hitSnippet: {
    display: "-webkit-box",
    overflow: "hidden",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.meta,
    color: color.faint,
  },
});
