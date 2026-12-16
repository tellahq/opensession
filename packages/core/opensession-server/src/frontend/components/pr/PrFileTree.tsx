import { FileTree, useFileTree } from "@pierre/trees/react";
import * as stylex from "@stylexjs/stylex";
import { wsSummary } from "../../lib/workspace-summary-classes";
import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { DiffFileGroup, PrFile } from "../../lib/types";
import {
  filesInFolder,
  filterReviewFiles,
  reviewFileDecoration,
  syncReviewTreeSelection,
} from "../../lib/pr-file-navigator";
import {
  bulkReviewChanges,
  groupReviewProgress,
} from "../../lib/review-groups";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Menu } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import {
  popupScrollClasses,
  popupSurfaceClasses,
} from "../../ui/popup-classes";
import {
  IconCheck,
  IconChevronRight,
  IconDotsHorizontal,
  IconSidebarLeft,
  IconSidebarRight,
} from "../icons";
import { focusStyles } from "../../ui/focus-styles";
import { REVIEW_TREE_CSS } from "../../lib/pr-file-tree-styles";
import { trackPointerDrag } from "../../lib/pointer-drag";
import { prScale } from "../../lib/prs.stylex";
import { appBodyMarker } from "../../ui/markers.stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";

const WIDTH_KEY = "opensession-pr-file-tree-width";
const DEFAULT_WIDTH = 300;
const MIN_WIDTH = 180;
const MAX_WIDTH = 480;
const MIN_DIFF_WIDTH = 180;

function allDirectories(paths: string[]): string[] {
  const directories = new Set<string>();
  for (const path of paths) {
    const parts = path.split("/");
    for (let index = 1; index < parts.length; index += 1) {
      directories.add(parts.slice(0, index).join("/"));
    }
  }
  return [...directories];
}

function initialWidth(): number {
  if (typeof localStorage === "undefined") return DEFAULT_WIDTH;
  try {
    const stored = localStorage.getItem(WIDTH_KEY);
    const width = stored === null ? DEFAULT_WIDTH : Number(stored);
    return Number.isFinite(width)
      ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width))
      : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

export function PrFileTree({
  files,
  mode,
  showFileStats,
  onOpenFile,
  activeFile,
  reviewedFiles,
  changedFiles,
  onSetReviewed,
  groups,
  leftoverTitle,
  removedFiles,
  layout = "sidebar",
  side = "left",
  onCollapse,
}: {
  files: PrFile[];
  mode: "flat" | "tree";
  showFileStats: boolean;
  onOpenFile: (path: string) => void;
  activeFile?: string | null;
  reviewedFiles?: ReadonlySet<string>;
  /** Reviewed earlier, changed by later commits. */
  changedFiles?: ReadonlySet<string>;
  /** Mark or unmark many files at once (groups, folders, bulk actions). */
  onSetReviewed?: (paths: string[], reviewed: boolean) => void;
  /** Show files in these groups, each with its own review progress. */
  groups?: readonly DiffFileGroup[];
  /** Title for files no group claimed. */
  leftoverTitle?: string;
  /** Files an earlier head of this review had that the latest commits removed. */
  removedFiles?: readonly string[];
  /** Mount inside the parent's responsive sheet; onOpenFile can also close it. */
  layout?: "sidebar" | "sheet";
  /** Which edge of the diff the sidebar sits on; the resize handle faces the diff. */
  side?: "left" | "right";
  /** Offer a button that hides the sidebar entirely. */
  onCollapse?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [unreviewedOnly, setUnreviewedOnly] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const canBulk = !!onSetReviewed && reviewedFiles !== undefined;
  const visibleFiles = filterReviewFiles(
    files,
    query,
    unreviewedOnly,
    reviewedFiles,
  );
  const paths = visibleFiles.map((file) => file.path);
  const pathSet = new Set(paths);
  const [width, setWidth] = useState(initialWidth);
  const [availableWidth, setAvailableWidth] = useState(
    MAX_WIDTH + MIN_DIFF_WIDTH,
  );
  const navigationRef = useRef({
    onOpenFile,
    pathSet,
    reviewedFiles,
    changedFiles,
  });
  const syncingSelection = useRef(false);
  const rootRef = useRef<HTMLElement | null>(null);
  const stopResizeRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    navigationRef.current = {
      onOpenFile,
      pathSet,
      reviewedFiles,
      changedFiles,
    };
  });
  const { model } = useFileTree({
    paths,
    initialExpandedPaths: allDirectories(paths),
    flattenEmptyDirectories: true,
    unsafeCSS: REVIEW_TREE_CSS,
    itemHeight: layout === "sheet" ? 44 : undefined,
    composition: {
      contextMenu: { triggerMode: "right-click", buttonVisibility: "always" },
    },
    renderRowDecoration: ({ item }) =>
      item.kind === "file"
        ? reviewFileDecoration(
            item.path,
            navigationRef.current.reviewedFiles,
            navigationRef.current.changedFiles,
          )
        : null,
    onSelectionChange: (selection) => {
      const path = selection[0] ? String(selection[0]) : null;
      const current = navigationRef.current;
      if (!syncingSelection.current && path && current.pathSet.has(path)) {
        current.onOpenFile(path);
      }
    },
  });

  const pathsKey = paths.join("\0");
  const syncPaths = useEffectEvent(() => {
    syncingSelection.current = true;
    try {
      model.resetPaths(paths, { initialExpandedPaths: allDirectories(paths) });
    } catch (error) {
      syncingSelection.current = false;
      throw error;
    }
    syncingSelection.current = false;
  });
  useEffect(() => {
    syncPaths();
  }, [model, pathsKey]);

  useEffect(() => {
    // Programmatic selection must not jump the diff or close a phone sheet.
    syncingSelection.current = true;
    try {
      syncReviewTreeSelection(model, activeFile);
    } catch (error) {
      syncingSelection.current = false;
      throw error;
    }
    syncingSelection.current = false;
  }, [model, activeFile, pathsKey]);

  useEffect(() => {
    // Pierre owns a separate render root; refresh decorations without rebuilding
    // its model, discarding expanded directories, or changing keyboard focus.
    if (model.getFileTreeContainer()) model.render({});
  }, [model, reviewedFiles, changedFiles, mode]);

  useEffect(
    () => () => {
      stopResizeRef.current?.();
      document.body.classList.remove("resizing-pr-file-tree");
    },
    [],
  );

  useEffect(() => {
    const parent = rootRef.current?.parentElement;
    if (!parent || typeof ResizeObserver === "undefined") return;
    const update = () =>
      setAvailableWidth(parent.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  const maxWidth = Math.max(
    MIN_WIDTH,
    Math.min(MAX_WIDTH, availableWidth - MIN_DIFF_WIDTH),
  );
  const renderedWidth = Math.min(width, maxWidth);
  const clampWidth = (next: number) =>
    Math.min(maxWidth, Math.max(MIN_WIDTH, next));
  const commitWidth = (next: number) => {
    const clamped = clampWidth(next);
    setWidth(clamped);
    try {
      localStorage.setItem(WIDTH_KEY, String(clamped));
    } catch {}
  };

  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const root = rootRef.current;
    if (!root) return;
    stopResizeRef.current?.();
    const startX = event.clientX;
    const startWidth = root.getBoundingClientRect().width;
    document.body.classList.add("resizing-pr-file-tree");
    const cleanup = () => {
      document.body.classList.remove("resizing-pr-file-tree");
      stopResizeRef.current = null;
    };
    stopResizeRef.current = trackPointerDrag({
      move: (moveEvent) => {
        const delta = moveEvent.clientX - startX;
        root.style.width = `${clampWidth(startWidth + (side === "right" ? -delta : delta))}px`;
      },
      end: () => {
        commitWidth(root.getBoundingClientRect().width);
        cleanup();
      },
      cancel: () => {
        root.style.width = `${renderedWidth}px`;
        cleanup();
      },
    });
  }

  const fileByPath = new Map(files.map((file) => [file.path, file]));
  const groupProgress = groups?.length
    ? groupReviewProgress(
        groups,
        paths,
        reviewedFiles,
        changedFiles,
        leftoverTitle,
      )
    : null;
  const bulk = (
    targets: readonly string[],
    action: "mark" | "reset" | "invert",
  ) => {
    if (!onSetReviewed || !reviewedFiles) return;
    const { mark, unmark } = bulkReviewChanges(targets, reviewedFiles, action);
    if (mark.length) onSetReviewed(mark, true);
    if (unmark.length) onSetReviewed(unmark, false);
  };
  const renderRow = (file: PrFile) => {
    const slash = file.path.lastIndexOf("/");
    const dir = slash >= 0 ? file.path.slice(0, slash + 1) : "";
    const base = slash >= 0 ? file.path.slice(slash + 1) : file.path;
    const decoration = reviewFileDecoration(
      file.path,
      reviewedFiles,
      changedFiles,
    );
    return (
      <ListRow
        key={file.path}
        aria-current={activeFile === file.path ? "location" : undefined}
        variant="bare"
        {...stylex.props(styles.row, styles.fileRow, focusStyles.ringInset)}
        title={file.path}
        onClick={() => onOpenFile(file.path)}
      >
        <span {...stylex.props(styles.fileName)}>
          <span {...stylex.props(styles.base)}>{base}</span>
          {dir && <span {...stylex.props(styles.dir)}>{dir}</span>}
        </span>
        {decoration && (
          <span
            {...stylex.props(styles.decoration)}
            aria-label={decoration.title}
            title={decoration.title}
          >
            {decoration.text}
          </span>
        )}
        {showFileStats && (
          <span {...stylex.props(styles.stats)}>
            {file.additions > 0 && (
              <span {...stylex.props(styles.green)}>+{file.additions}</span>
            )}
            {file.deletions > 0 && (
              <span {...stylex.props(styles.red)}>−{file.deletions}</span>
            )}
          </span>
        )}
      </ListRow>
    );
  };

  return (
    <aside
      ref={rootRef}
      aria-label="Changed files"
      {...stylex.props(
        styles.root,
        layout === "sheet"
          ? styles.sheet
          : [
              wsSummary.surface,
              styles.surface,
              styles.floating,
              side === "right" ? styles.floatingRight : styles.floatingLeft,
            ],
      )}
      style={
        layout === "sheet"
          ? undefined
          : {
              width: renderedWidth,
              maxWidth: `calc(100% - ${MIN_DIFF_WIDTH}px)`,
            }
      }
    >
      {layout === "sidebar" && (
        <div {...stylex.props(styles.head)}>
          <span {...stylex.props(styles.headTitle)}>Changed files</span>
          <span {...stylex.props(styles.headCount)}>
            {visibleFiles.length === files.length
              ? files.length
              : `${visibleFiles.length} / ${files.length}`}
          </span>
          {onCollapse && (
            <Tooltip label="Hide changed files">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Hide changed files"
                icon={
                  side === "right" ? (
                    <IconSidebarRight size={20} />
                  ) : (
                    <IconSidebarLeft size={20} />
                  )
                }
                xstyle={styles.pullEnd}
                onClick={onCollapse}
              />
            </Tooltip>
          )}
        </div>
      )}
      <div {...stylex.props(styles.tools)}>
        <Input
          type="search"
          aria-label="Search filenames or paths"
          placeholder="Search files…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div {...stylex.props(styles.toolRow)}>
          <Button
            variant="ghost"
            size="sm"
            disabled={reviewedFiles === undefined}
            aria-pressed={unreviewedOnly}
            onClick={() => setUnreviewedOnly((value) => !value)}
          >
            Unreviewed
          </Button>
          {canBulk && (
            <Menu.Root>
              <Tooltip label="Review progress">
                <Menu.Trigger
                  render={
                    <Button
                      variant="ghost"
                      size="sm"
                      xstyle={styles.end}
                      aria-label="Review progress"
                      icon={<IconDotsHorizontal size={20} />}
                    />
                  }
                />
              </Tooltip>
              <Menu.Popup align="end">
                {(
                  [
                    ["mark", "Mark all as reviewed"],
                    ["reset", "Reset review state"],
                    ["invert", "Invert review state"],
                  ] as const
                ).map(([action, label]) => (
                  <Menu.Item
                    key={action}
                    onClick={() =>
                      bulk(
                        files.map((file) => file.path),
                        action,
                      )
                    }
                  >
                    {label}
                  </Menu.Item>
                ))}
              </Menu.Popup>
            </Menu.Root>
          )}
        </div>
      </div>
      <div {...stylex.props(styles.scroller)}>
        {files.length === 0 ? (
          <p {...stylex.props(styles.empty)}>No files to review</p>
        ) : visibleFiles.length === 0 ? (
          <p role="status" {...stylex.props(styles.empty)}>
            {unreviewedOnly && !query.trim()
              ? "All files reviewed"
              : "No matching files"}
          </p>
        ) : groupProgress ? (
          <div {...stylex.props(styles.list, styles.wide)}>
            {groupProgress.map((group) => {
              const collapsed = collapsedGroups.has(group.title);
              const done = group.reviewed === group.files.length;
              return (
                <section key={group.title} {...stylex.props(styles.list)}>
                  <div {...stylex.props(styles.groupHead)}>
                    <ListRow
                      aria-expanded={!collapsed}
                      variant="bare"
                      {...stylex.props(
                        styles.row,
                        styles.groupRow,
                        focusStyles.ringInset,
                      )}
                      onClick={() =>
                        setCollapsedGroups((prev) => {
                          const next = new Set(prev);
                          if (next.has(group.title)) next.delete(group.title);
                          else next.add(group.title);
                          return next;
                        })
                      }
                    >
                      <IconChevronRight
                        size={20}
                        {...stylex.props(
                          styles.chevron,
                          !collapsed && styles.turned,
                        )}
                      />
                      <span {...stylex.props(styles.truncate)}>
                        {group.title}
                      </span>
                    </ListRow>
                    {reviewedFiles && (
                      <span
                        {...stylex.props(
                          styles.progress,
                          done ? styles.green : styles.faint,
                        )}
                        aria-label={`${group.reviewed} of ${group.files.length} files reviewed`}
                      >
                        {group.reviewed}/{group.files.length}
                      </span>
                    )}
                    {canBulk && (
                      <Tooltip
                        label={
                          done
                            ? "Mark group as not reviewed"
                            : "Mark group as reviewed"
                        }
                      >
                        <Button
                          variant="quiet"
                          size="sm"
                          xstyle={styles.keep}
                          iconTone="full"
                          aria-label={
                            done
                              ? `Mark ${group.title} as not reviewed`
                              : `Mark ${group.title} as reviewed`
                          }
                          icon={
                            // A reviewed group's check is green, the same
                            // mark the file rows show.
                            <IconCheck
                              size={20}
                              {...stylex.props(done && styles.green)}
                            />
                          }
                          onClick={() => onSetReviewed!(group.files, !done)}
                        />
                      </Tooltip>
                    )}
                  </div>
                  {!collapsed &&
                    group.files.map((path) => renderRow(fileByPath.get(path)!))}
                </section>
              );
            })}
          </div>
        ) : mode === "tree" ? (
          <FileTree
            model={model}
            renderContextMenu={
              canBulk
                ? (item, context) => {
                    const targets =
                      item.kind === "directory"
                        ? filesInFolder(paths, String(item.path))
                        : [String(item.path)];
                    const allReviewed =
                      targets.length > 0 &&
                      targets.every((path) => reviewedFiles?.has(path));
                    const noun = item.kind === "directory" ? "folder" : "file";
                    return (
                      <div
                        className={popupSurfaceClasses}
                        role="menu"
                        aria-label={`Review ${item.name}`}
                      >
                        <div className={popupScrollClasses}>
                          <ListRow
                            role="menuitem"
                            align="center"
                            disabled={!targets.length}
                            onClick={() => {
                              onSetReviewed!(targets, !allReviewed);
                              context.close();
                            }}
                          >
                            {allReviewed
                              ? `Mark ${noun} as not reviewed`
                              : `Mark ${noun} as reviewed`}
                          </ListRow>
                        </div>
                      </div>
                    );
                  }
                : undefined
            }
            className={stylex.props(styles.tree).className}
          />
        ) : (
          <div {...stylex.props(styles.list, styles.wide)}>
            {visibleFiles.map(renderRow)}
          </div>
        )}
        {removedFiles && removedFiles.length > 0 && (
          <section
            {...stylex.props(styles.list, styles.removed)}
            aria-label="No longer in this diff"
          >
            <h3 {...stylex.props(styles.removedTitle)}>
              No longer in this diff
            </h3>
            {removedFiles.map((path) => (
              <span
                key={path}
                {...stylex.props(styles.truncate, styles.removedPath)}
                title={`${path} was removed from this diff by later commits`}
              >
                {path}
              </span>
            ))}
          </section>
        )}
      </div>
      {layout === "sidebar" && (
        <div
          role="separator"
          aria-label="Resize changed files"
          aria-orientation="vertical"
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={maxWidth}
          aria-valuenow={Math.round(renderedWidth)}
          tabIndex={0}
          {...stylex.props(
            styles.resizer,
            side === "right" ? styles.resizerLeft : styles.resizerRight,
          )}
          onPointerDown={startResize}
          onDoubleClick={() => commitWidth(DEFAULT_WIDTH)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            commitWidth(
              renderedWidth +
                ((event.key === "ArrowRight") === (side === "left") ? 16 : -16),
            );
          }}
        />
      )}
    </aside>
  );
}
/** The new layout runs Review edge to edge: the tree is a plain column split
 *  from the diff by a hairline, not a floating glass card. */
// (StyleX compiles `stylex.when.ancestor` only inline, so each key below
// spells out the new-layout condition.)

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  /** The progress menu sits at the toolbar's far end. */
  end: { marginInlineStart: "auto" },
  root: {
    display: "flex",
    minHeight: 0,
    flexShrink: 0,
    flexDirection: "column",
  },
  sheet: { position: "relative", height: "100%", width: "100%" },
  /** The workspace summary card's glass (WS_SUMMARY_SURFACE in
   *  lib/workspace-summary-classes), so the two floating cards beside the
   *  review canvas read as one family. The new layout drops it. */
  /** The summary card's surface (wsSummary.surface) until the new layout,
   *  which runs the tree as a plain column. Each value restates the card's
   *  own default, since a later style replaces a property whole. */
  surface: {
    borderRadius: {
      default: radius.card,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    backgroundColor: {
      default: color.popupGlass,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.page,
    },
    backdropFilter: {
      default: "var(--popup-blur)",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
    boxShadow: {
      default: shadow.ringSm,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
  },

  floating: {
    position: "sticky",
    top: prScale.fileTreeTopVar,
    alignSelf: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        "stretch",
    },
    marginTop: {
      default: prScale.fileTreeGapVar,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    marginBottom: {
      default: space.s8,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    maxHeight: {
      default: prScale.fileTreeMaxHeight,
      [media.desktop]: {
        default: prScale.fileTreeMaxHeightDesktop,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
      },
    },
    borderStyle: "solid",
    borderWidth: 0,
    borderColor: color.divider,
  },
  floatingLeft: {
    marginLeft: {
      default: space.s8,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderRightWidth: {
      default: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        stroke.hairline,
    },
  },
  floatingRight: {
    marginRight: {
      default: space.s8,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderLeftWidth: {
      default: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        stroke.hairline,
    },
  },
  head: {
    display: "flex",
    height: controlHeight.touch,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s12,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  headTitle: { minWidth: 0, flex: 1, ...truncate },
  headCount: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  pullEnd: { marginInlineEnd: prScale.pullEnd },
  tools: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    gap: space.s8,
    paddingInline: space.s12,
    paddingBottom: space.s8,
  },
  toolRow: { display: "flex", alignItems: "center", gap: space.s4 },
  scroller: {
    minHeight: 0,
    flex: 1,
    overflow: "auto",
    paddingInline: space.s4,
    paddingBlock: space.s6,
  },
  empty: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s12,
    fontSize: text.label,
    color: color.faint,
  },
  list: { display: "flex", flexDirection: "column", gap: space.s2 },
  /** Long flat filenames stay whole; the scroller scrolls sideways. */
  wide: { minWidth: "100%", width: "max-content" },
  /** ListRow's plain row, one line and 32px tall at every width (the tree
   *  is dense on a phone too). */
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    textAlign: "left",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([aria-current])": color.selected,
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  fileRow: {
    minHeight: controlHeight.md,
    gap: space.s8,
    fontSize: text.label,
    color: { default: color.dim, ":is([aria-current])": color.fg },
  },
  fileName: { display: "flex", flex: 1, whiteSpace: "nowrap" },
  base: { fontWeight: weight.medium, color: color.fg },
  dir: { marginLeft: space.s4, color: color.faint },
  decoration: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  stats: {
    display: "flex",
    flexShrink: 0,
    gap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  green: { color: color.green },
  red: { color: color.red },
  faint: { color: color.faint },
  keep: { flexShrink: 0 },
  groupHead: {
    display: "flex",
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    alignItems: "center",
    gap: space.s4,
    paddingRight: space.s4,
  },
  groupRow: {
    minHeight: controlHeight.md,
    minWidth: 0,
    flex: 1,
    gap: space.s6,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  chevron: {
    flexShrink: 0,
    color: color.faint,
    transitionProperty: "transform, translate, scale, rotate",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  turned: { rotate: "90deg" },
  truncate: { minWidth: 0, ...truncate },
  progress: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  /** Pierre's tree, themed through its override properties. */
  tree: {
    display: "block",
    height: "100%",
    colorScheme: "dark",
    "--trees-accent-override": color.accent,
    "--trees-bg-override": color.transparent,
    "--trees-border-color-override": color.divider,
    "--trees-fg-muted-override": color.faint,
    "--trees-fg-override": color.dim,
    "--trees-focus-ring-color-override": color.accent,
    "--trees-selected-bg-override": color.selected,
    "--trees-selected-fg-override": color.fg,
  },
  removed: {
    marginTop: space.s8,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
    paddingTop: space.s8,
  },
  removedTitle: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  removedPath: {
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.label,
    color: color.faint,
    textDecorationLine: "line-through",
  },
  /** The resize edge: an 8px grip whose 1px line lights while hovered,
   *  focused, or dragged (`resizing-pr-file-tree` on the body). */
  resizer: {
    position: "absolute",
    insetBlock: 0,
    zIndex: layer.sticky,
    width: space.s8,
    cursor: "col-resize",
    touchAction: "none",
    outline: { default: null, ":focus-visible": "none" },
    "::after": {
      content: '""',
      position: "absolute",
      insetBlock: space.s4,
      left: space.s4,
      width: geometry.hairline,
      backgroundColor: color.transparent,
      transitionProperty: "background-color",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
    ":hover::after": {
      backgroundColor: {
        default: color.transparent,
        [media.hover]: color.accent,
      },
    },
    ":focus-visible::after": { backgroundColor: color.accent },
    ":is(body.resizing-pr-file-tree *)::after": {
      backgroundColor: color.accent,
    },
  },
  resizerLeft: { left: prScale.resizerHang },
  resizerRight: { right: prScale.resizerHang },
});
