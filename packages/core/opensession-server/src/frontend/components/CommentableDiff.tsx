import React, {
  startTransition,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { markdownStyles } from "../lib/markdown-classes";
import * as stylex from "@stylexjs/stylex";
import { a11y } from "../ui/visually-hidden";
import { parsePatchFiles } from "@pierre/diffs";
import { EditProvider, FileDiff } from "@pierre/diffs/react";
import type {
  SelectedLineRange,
  FileDiffMetadata,
  DiffLineAnnotation,
  DiffsEditor,
  FileDiffLoadedFiles,
} from "@pierre/diffs";
import type { Editor, EditorOptions } from "@pierre/diffs/edit";
import type { PrReviewThread } from "../lib/api/prs";
import type {
  CommentableDiffOptions,
  DiffImageSrcs,
  PendingComment,
} from "../lib/commentable-diff";
import {
  usePendingComments,
  type CommentDraftTextStore,
  type PendingCommentMetadata,
} from "../hooks/usePendingComments";
import { renderPrCommentMarkdown } from "../lib/markdown";
import { stripHtmlComments } from "../lib/pr-prompts";
import {
  IconArrowUpRight,
  IconArrowUpToLine,
  IconCheckCircle,
  IconChevronRight,
  IconCopy,
  IconDotsHorizontal,
  IconEye,
  IconEyeFilled,
  IconFile,
  IconLink,
  IconPencil,
  IconUndo,
} from "./icons";
import { copyToClipboard } from "../lib/share-link";
import {
  applyDiffDefaults,
  applyViewedCollapse,
  rememberDiffExpansion,
  rememberedDiffExpansion,
  setDiffFileOpen,
} from "../lib/diff-expansion";
import { diffFilesFromNewText } from "../lib/diff-expand";
import { noAutofill } from "../lib/composer-autofill";
import { Tooltip } from "../ui/tooltip";
import { Button } from "../ui/button";
import { Textarea } from "../ui/input";
import { ListRow } from "../ui/list-row";
import { Dot } from "../ui/status";
import { useResolvedTheme } from "./CodeHighlight";
import { Spinner } from "../ui/spinner";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { Menu, MENU_ICON } from "../ui/menu";
import { useConfirm } from "../ui/confirm";
import { toast } from "../ui/toast";
import { errorMessage } from "../lib/error-message";
import { useStickyEdges } from "../hooks/useStickyEdges";
import { useDiffScrollMemory } from "../hooks/useDiffScrollMemory";
import { UserAvatar } from "./UserAvatar";
import { ExtBadge, fileExt } from "./lang-marks";
import { cn } from "../ui/cn";
import { SELECTABLE } from "../ui/dialog-styles";
import { useIsPhone } from "../hooks/useIsPhone";
import { PhoneDiffCommentComposer } from "./PhoneDiffCommentComposer";
import {
  diffSurfaceStyle,
  DIFF_SCROLLBAR_CSS,
  FLAT_SEPARATOR_CSS,
  diffAppearanceOptions,
} from "../lib/commentable-diff-appearance";
import { ensureDiffLanguages } from "../lib/diff-languages";
import { useDiffHighlighterReady } from "../lib/diff-highlighter";
import { focusStyles } from "../ui/focus-styles";
import { reviewRow } from "../lib/review-row";
import {
  diffHeaderMarker,
  diffQuery,
  reviewColor,
  reviewFont,
  reviewSize,
} from "../lib/review.stylex";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

/* The +/− counts (`styles.add`, `styles.del`). DiffPanel's summary strip
   carries the same pair, and the two must read alike.

   Review joins each filename and its code in one inset well. Sidebar Changes
   keeps its sticky filename and code as separate surfaces; there the filename
   row's canvas fill masks passing code, and the row draws its own edge only
   while pinned. Flush files fill the panel's width: a square filename row
   lined up with the panel's toolbar, its code directly under it, and a
   hairline between files. */

let editModulePromise: Promise<typeof import("@pierre/diffs/edit")> | null =
  null;
function loadEditModule() {
  if (!editModulePromise) editModulePromise = import("@pierre/diffs/edit");
  return editModulePromise;
}

interface Props {
  patch: string;
  options: CommentableDiffOptions;
}

type Meta = { kind: "draft" } | PendingCommentMetadata;

// `theme`/`themeType` are applied per-row from the app's resolved appearance
// (see FileDiffRow) so the diff isn't pinned dark in light mode.
const BASE_OPTIONS = {
  diffStyle: "unified" as const,
  // Our own collapsible row owns the file header (name + stats + caret), so
  // suppress @pierre/diffs' built-in one to avoid a double header.
  disableFileHeader: true,
  // `overflow` is set per row from the caller's wrap preference.
  enableLineSelection: true,
  // Each click on an "unmodified lines" row reveals this many, like GitHub.
  expansionLineCount: 20,
};

/** Parse the patch and keep only the files the visible order names, given as
 *  the paths joined by NUL. */
function parseFileDiffs(
  patch: string,
  visibleFileOrderKey: string | undefined,
): FileDiffMetadata[] {
  try {
    const parsed = parsePatchFiles(patch).flatMap((p) => p.files);
    if (visibleFileOrderKey === undefined) return parsed;
    const visibleFileOrder = visibleFileOrderKey
      ? visibleFileOrderKey.split("\0")
      : [];
    const order = new Map(visibleFileOrder.map((path, index) => [path, index]));
    return parsed
      .filter((file) => order.has(file.name))
      .sort((a, b) => order.get(a.name)! - order.get(b.name)!);
  } catch {
    return [];
  }
}

/** Per-file +/- counts, summed from the parsed hunks. */
function fileStats(file: FileDiffMetadata) {
  let add = 0;
  let del = 0;
  for (const h of file.hunks) {
    add += h.additionLines;
    del += h.deletionLines;
  }
  return { add, del };
}

// Stable empty-annotations reference so files with no comments keep prop identity
// across re-renders (lets the memoized row bail out instead of re-parsing).
const NO_ANNOTATIONS: DiffLineAnnotation<Meta>[] = [];

const NO_VIEWED: ReadonlySet<string> = new Set();

/* Mounting a FileDiff parses and highlights that file on the main thread, so a
   surface that opens many at once — the review canvas expands every file, and
   "Expand all" is one click anywhere — commits one long, uninterruptible task.
   Admit them a couple per frame instead: the top of the diff paints straight
   away and the rest arrive under it, with the thread free in between for
   scrolling, clicking and the caret. The budget only ever gates a batch that
   opened together; once it has caught up with what is open, expanding one more
   file mounts it in the same commit as the click, as before. */
const MOUNT_FIRST_BATCH = 2;
const MOUNT_PER_FRAME = 4;

// The viewed set spans the whole PR while a guide section renders a subset,
// so count intersections rather than trusting `viewed.size`.
function countViewed(
  viewed: ReadonlySet<string>,
  files: FileDiffMetadata[],
): number {
  return files.reduce((n, f) => n + (viewed.has(f.name) ? 1 : 0), 0);
}

/**
 * Renders a multi-file patch with @pierre/diffs, one FileDiff per file so
 * line selections carry their file context. Selecting lines opens an inline
 * comment form (the diffs annotation framework); submit is delegated to the
 * parent (session feedback or GitHub PR comment).
 *
 * Perf: the comment-draft text lives in the inline `CommentForm` (local state),
 * NOT here — so typing re-renders only the open form, not every FileDiff. Each
 * row is memoized with stable props (annotations, onSelect, renderAnnotation),
 * so a selection change re-renders at most the two files it touches.
 */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;

export function CommentableDiff({ patch, options }: Props) {
  ensureDiffLanguages();
  const {
    defaultExpandedFiles = 0,
    expansionKey,
    allowExpandAll = true,
    controlsTarget,
    showViewedProgress = true,
    submitLabel,
    placeholder,
    disabled,
    disabledHint,
    onSubmit,
    pendingComments,
    onRemovePending,
    reviewThreads,
    commentRepo,
    onDiscard,
    imageSrcs,
    groups,
    groupsLoading,
    groupsSource = "ai",
    showGroupsStatus = true,
    diffStyle = "unified",
    wrapLines = false,
    structuralHighlighting = true,
    showFileStats = true,
    codeTheme = "system",
    visibleFileOrder,
    fileActions,
    stickyFileHeaders = false,
    flush = false,
    viewedFiles,
    changedFiles,
    onToggleViewed,
    editFile,
  } = options;
  const isPhone = useIsPhone();
  const resolvedTheme = useResolvedTheme();
  const theme = codeTheme === "system" ? resolvedTheme : codeTheme;
  const surfaceStyle = diffSurfaceStyle(theme, resolvedTheme);
  const highlighterReady = useDiffHighlighterReady(theme);
  // Parse once per patch and visible order, not once per render: a fresh parse
  // hands every FileDiff a new object, and FileDiff then redraws the whole
  // file, which on a phone throws the reader's scroll position. The compiler
  // cannot memoize this (the result feeds hook state below), and callers
  // rebuild the order array every render, so key it on the joined paths.
  const visibleFileOrderKey = visibleFileOrder?.join("\0");
  const [parsed, setParsed] = useState(() => ({
    patch,
    orderKey: visibleFileOrderKey,
    files: parseFileDiffs(patch, visibleFileOrderKey),
  }));
  let current = parsed;
  if (parsed.patch !== patch || parsed.orderKey !== visibleFileOrderKey) {
    current = {
      patch,
      orderKey: visibleFileOrderKey,
      files: parseFileDiffs(patch, visibleFileOrderKey),
    };
    setParsed(current);
  }
  const files = current.files;

  // GitHub-backed "Viewed" checkboxes: hidden until the parent's fetch lands.
  const viewedEnabled = !!onToggleViewed && viewedFiles !== undefined;
  const viewed = viewedFiles ?? NO_VIEWED;
  const stats = files.map(fileStats);

  // Files render collapsed by default (just the header row): mounting a
  // FileDiff parses + highlights on the main thread, so a large change would
  // otherwise block the tab. Open state is keyed by path, not position, so a
  // polled patch or a reordered list keeps what the reader opened and closed,
  // and `expansionKey` carries it across remounts.
  const expansionFiles = files.map((file, index) => ({
    name: file.name,
    lines: stats[index].add + stats[index].del,
  }));
  const [expansion, setExpansion] = useState(() =>
    applyDiffDefaults(
      rememberedDiffExpansion(expansionKey),
      expansionFiles,
      defaultExpandedFiles,
    ),
  );
  const expanded = expansion.open;
  const collapsedGroups = expansion.collapsedGroups;
  const fileNamesKey = files.map((file) => file.name).join("\0");
  const applyDefaults = useEffectEvent(() => {
    setExpansion((prev) =>
      applyDiffDefaults(prev, expansionFiles, defaultExpandedFiles),
    );
  });
  useEffect(() => {
    applyDefaults();
  }, [fileNamesKey, defaultExpandedFiles]);
  useEffect(() => {
    rememberDiffExpansion(expansionKey, expansion);
  }, [expansionKey, expansion]);
  // How many of the currently-open files may mount their FileDiff. Grows a
  // batch per frame until it covers them all (see MOUNT_FIRST_BATCH).
  const [mountBudget, setMountBudget] = useState(MOUNT_FIRST_BATCH);
  const setFileOpen = (name: string, open: boolean) =>
    setExpansion((prev) => setDiffFileOpen(prev, name, open));
  const toggle = (name: string) =>
    setExpansion((prev) => setDiffFileOpen(prev, name, !prev.open.has(name)));
  const allOpen =
    files.length > 0 && files.every((file) => expanded.has(file.name));
  const toggleAll = () => {
    setExpansion((prev) => {
      const open = new Set(prev.open);
      if (allOpen) {
        for (const file of files) open.delete(file.name);
        return { ...prev, open };
      }
      for (const file of files) open.add(file.name);
      return { ...prev, open, collapsedGroups: new Set() };
    });
  };
  const toggleGroup = (title: string) =>
    setExpansion((prev) => {
      const collapsed = new Set(prev.collapsedGroups);
      if (collapsed.has(title)) collapsed.delete(title);
      else collapsed.add(title);
      return { ...prev, collapsedGroups: collapsed };
    });

  const groupedFiles = (() => {
    if (!groups?.length) return null;
    const byPath = new Map(files.map((file, index) => [file.name, index]));
    const used = new Set<number>();
    const resolved = groups.flatMap((group) => {
      const indices = group.files.flatMap((path) => {
        const index = byPath.get(path);
        if (index === undefined || used.has(index)) return [];
        used.add(index);
        return [index];
      });
      return indices.length ? [{ ...group, indices }] : [];
    });
    const remaining = files.flatMap((_, index) =>
      used.has(index) ? [] : [index],
    );
    if (remaining.length)
      resolved.push({ title: "Other", files: [], indices: remaining });
    return resolved.length >= 2 ? resolved : null;
  })();

  // Discard is destructive and irreversible, so the file menu's Discard asks
  // first. `discarding` disables that row while the request runs.
  const [confirm, confirmDialog] = useConfirm();
  const [discarding, setDiscarding] = useState<string | null>(null);
  const discardFile = async (file: FileDiffMetadata) => {
    if (!onDiscard) return;
    setDiscarding(file.name);
    await (async () => {
      await onDiscard(file.name, file.prevName);
    })().finally(async () => {
      setDiscarding(null);
    });
  };
  const askDiscard = (file: FileDiffMetadata, base: string) =>
    confirm({
      title: `Discard changes to ${base}?`,
      description: "The file goes back to how it was. This can’t be undone.",
      confirmLabel: "Discard",
      destructive: true,
      onConfirm: () => void discardFile(file),
    });

  const [stickyRoot, setStickyRoot] = useState<HTMLDivElement | null>(null);
  useStickyEdges(stickyRoot, stickyFileHeaders);
  useDiffScrollMemory(stickyRoot, expansionKey);

  const copyMenuValue = (value: string, message: string) => {
    copyToClipboard(value, () => toast(message));
  };
  const copyFileContents = async (file: FileDiffMetadata) => {
    const loadContents = fileActions?.loadContents;
    if (!loadContents) return;
    await (async () => {
      const contents = await loadContents(file);
      if (contents == null)
        throw new Error("File is not available at this revision");
      copyMenuValue(contents, "File contents copied");
    })().catch(async (error) => {
      toast(errorMessage(error, "Couldn’t copy file contents"));
    });
  };

  // Collapse already-viewed files once GitHub's viewed state arrives (it
  // loads async, after the diff renders). Applied once per file so it never
  // fights a reader who re-expands a viewed file.
  const collapseViewed = useEffectEvent(() => {
    if (viewedFiles === undefined) return;
    setExpansion((prev) =>
      applyViewedCollapse(prev, expansionFiles, viewedFiles),
    );
  });
  useEffect(() => {
    collapseViewed();
  }, [viewedFiles, fileNamesKey]);

  const toggleViewed = (file: FileDiffMetadata) => {
    if (!onToggleViewed) return;
    const wasViewed = viewed.has(file.name);
    onToggleViewed(file.name, !wasViewed);
    // Marking viewed collapses the file (done reading it); unmarking reopens.
    setFileOpen(file.name, wasViewed);
  };

  // ---- Edit mode (@pierre/diffs edit) ------------------------------------
  // One file edits at a time. The editor engine is lazy-loaded on first use
  // (it's a full code editor; review-only surfaces never pay for it). The
  // active Editor instance is captured by the EditProvider factory so Save can
  // read the full edited text.
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const editModuleRef = useRef<typeof import("@pierre/diffs/edit") | null>(
    null,
  );
  const editorRef = useRef<Editor<Meta> | null>(null);

  const startEdit = async (file: FileDiffMetadata) => {
    if (!editModuleRef.current) editModuleRef.current = await loadEditModule();
    setEditError(null);
    setEditingPath(file.name);
    setFileOpen(file.name, true);
  };

  const cancelEdit = () => {
    editorRef.current = null;
    setEditingPath(null);
    setEditError(null);
  };

  const saveEdit = async () => {
    const editor = editorRef.current;
    if (!editor || !editingPath || !editFile || savingEdit) return;
    setSavingEdit(true);
    setEditError(null);
    await (async () => {
      await editFile.save(editingPath, editor.getText());
      editorRef.current = null;
      setEditingPath(null);
    })()
      .catch(async (error) => {
        setEditError(errorMessage(error, "Failed to save"));
      })
      .finally(async () => {
        setSavingEdit(false);
      });
  };

  const createEditor = (options: EditorOptions<Meta>) => {
    const editor = new editModuleRef.current!.Editor<Meta>(options);
    editorRef.current = editor;
    return editor;
  };

  // Full-contents loader for the file being edited: the editor needs whole
  // files, while a patch only carries hunks (saving hunk-only text would
  // truncate the file on disk).
  const loadDiffFiles = async (
    fd: FileDiffMetadata,
  ): Promise<FileDiffLoadedFiles> => {
    if (!editFile) throw new Error("Not editable");
    const [oldText, newText] = await Promise.all([
      editFile.load(fd, "base"),
      editFile.load(fd, "new"),
    ]);
    const newFile = { name: fd.name, contents: newText ?? "" };
    if (oldText == null) return { oldFile: null, newFile };
    return {
      oldFile: { name: fd.prevName || fd.name, contents: oldText },
      newFile,
    };
  };

  // Read-only loader behind the "unmodified lines" rows: fetches the new side
  // once and rebuilds the old side from the patch, so a reader can expand
  // context like on GitHub. A live worktree wins over the provider copy so a
  // file hydrated here is still the worktree's text if the reader then edits
  // it; a mismatch fails the expand instead of showing or saving other text.
  const loadNewText = editFile
    ? (fd: FileDiffMetadata) => editFile.load(fd, "new")
    : fileActions?.loadContents;
  const loadContextFiles = loadNewText
    ? async (fd: FileDiffMetadata): Promise<FileDiffLoadedFiles> => {
        const text = await loadNewText(fd);
        if (text == null) throw new Error(`${fd.name} is not available`);
        return diffFilesFromNewText(fd, text);
      }
    : undefined;

  const {
    annotationsByFile: pendingByFile,
    closeDraft,
    confirmation,
    draft,
    draftRef,
    draftText,
    handleSelect,
    reviewMode,
    submitDraft,
  } = usePendingComments({
    comments: pendingComments,
    submitLabel,
    onSubmit,
  });

  const renderPending = (comment: PendingComment): React.ReactNode => {
    const lineLabel =
      comment.startLine === comment.endLine
        ? `line ${comment.startLine}`
        : `lines ${comment.startLine}–${comment.endLine}`;
    return (
      <div
        {...stylex.props(styles.card, styles.pending)}
        onClick={(e) => e.stopPropagation()}
      >
        <div {...stylex.props(styles.pendingHead)}>
          <span {...stylex.props(styles.meta)}>
            {comment.path} · {lineLabel}
            {comment.side === "deletions" ? " (removed)" : ""}
          </span>
          {onRemovePending && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRemovePending(comment.id)}
              title="Remove this pending comment"
            >
              Remove
            </Button>
          )}
        </div>
        <div {...stylex.props(styles.pendingText)}>{comment.text}</div>
      </div>
    );
  };

  // Stable across draft/text changes (reads the current draft from the ref), so
  // memoized rows keep their prop identity while the user selects and types.
  const renderAnnotation = (
    annotation: DiffLineAnnotation<Meta>,
  ): React.ReactNode => {
    if (annotation.metadata?.kind === "pending") {
      return renderPending(annotation.metadata.comment);
    }
    const d = draftRef.current;
    if (!d) return null;
    const lineLabel =
      d.range.start === d.range.end
        ? `line ${d.range.start}`
        : `lines ${Math.min(d.range.start, d.range.end)}–${Math.max(d.range.start, d.range.end)}`;
    const targetLabel = `${d.path} · ${lineLabel}${d.range.side === "deletions" ? " (removed)" : ""}`;
    return (
      <CommentForm
        targetLabel={targetLabel}
        disabled={disabled}
        disabledHint={disabledHint}
        placeholder={placeholder}
        submitLabel={submitLabel}
        textStore={draftText}
        onCancel={closeDraft}
        onSubmit={submitDraft}
      />
    );
  };

  const resolvedByFile = (() => {
    const byPath = new Map<string, PrReviewThread[]>();
    for (const thread of reviewThreads || []) {
      if (!thread.isResolved || !thread.path) continue;
      const threads = byPath.get(thread.path) || [];
      threads.push(thread);
      byPath.set(thread.path, threads);
    }
    return byPath;
  })();

  // A file is open when the reader expanded it, or when something inside it
  // has to stay on screen: a comment being written, comments already added, an
  // edit session (collapsing would unmount the editor mid-edit).
  const isOpenAt = (file: FileDiffMetadata, index: number) =>
    expanded.has(file.name) ||
    draft?.fileIndex === index ||
    (pendingByFile.get(file.name)?.length ?? 0) > 0 ||
    editingPath === file.name;
  // Open files in reading order, so the staged budget admits them top-down.
  const mountRank = new Map<number, number>();
  files.forEach((file, index) => {
    if (isOpenAt(file, index)) mountRank.set(index, mountRank.size);
  });

  useEffect(() => {
    if (mountBudget >= mountRank.size) return;
    // A frame apart, and as a transition, so a click or a scroll lands before
    // the next batch of files rather than behind it.
    const frame = requestAnimationFrame(() =>
      startTransition(() => setMountBudget((n) => n + MOUNT_PER_FRAME)),
    );
    return () => cancelAnimationFrame(frame);
  }, [mountBudget, mountRank.size]);

  if (files.length === 0) {
    return <EmptyState>Nothing to display</EmptyState>;
  }
  // An open file draws nothing until the highlighter is attached, then its
  // body lands at full height and pushes every file under it down. Hold the
  // list back until then so it arrives once, at its final size
  // (lib/diff-highlighter.ts). A list of closed headers has nothing to wait for.
  if (!highlighterReady && mountRank.size > 0) {
    return (
      <ListSkeleton
        variant="rows"
        rows={Math.min(files.length, 8)}
        label="Loading changes"
      />
    );
  }

  const renderFile = (file: FileDiffMetadata, i: number) => {
    const pend = pendingByFile.get(file.name) || NO_ANNOTATIONS;
    const isDraftFile = draft?.fileIndex === i;
    const isEditing = editingPath === file.name;
    // Keep a file open while it holds a draft (the comment form lives inside
    // the diff), already-added pending comments (so they stay visible), or an
    // active edit session (collapsing would unmount the editor mid-edit).
    const isOpen =
      expanded.has(file.name) || isDraftFile || pend.length > 0 || isEditing;
    // Open, but its turn to parse has not come round yet — the header is
    // already drawn open, and the diff drops in a frame or two later.
    const mounted = (mountRank.get(i) ?? 0) < mountBudget;
    const isViewed = viewed.has(file.name);
    const isChanged = !isViewed && !!changedFiles?.has(file.name);
    const resolved = resolvedByFile.get(file.name) || [];
    const editable =
      !!editFile && file.type !== "deleted" && !IMAGE_EXT.test(file.name);
    const s = stats[i];
    const slash = file.name.lastIndexOf("/");
    const dir = slash >= 0 ? file.name.slice(0, slash) : "";
    const base = slash >= 0 ? file.name.slice(slash + 1) : file.name;
    const fileUrl = fileActions?.url(file) ?? null;
    const canDiscard = !!onDiscard && !isEditing;
    const annotations: DiffLineAnnotation<Meta>[] =
      isDraftFile && !isPhone
        ? [
            ...pend,
            {
              side:
                draft!.range.side === "deletions" ? "deletions" : "additions",
              lineNumber: Math.max(draft!.range.start, draft!.range.end),
              metadata: { kind: "draft" as const },
            },
          ]
        : pend;

    return (
      <div
        {...stylex.props(
          styles.fileRow,
          flush ? styles.fileRowFlush : !stickyFileHeaders && styles.fileWell,
        )}
        key={`${file.name}-${i}`}
        data-diff-file={file.name}
        style={stickyFileHeaders ? undefined : surfaceStyle}
      >
        <div
          {...stylex.props(
            diffHeaderMarker,
            stickyFileHeaders && styles.stickyHeader,
          )}
          data-sticky-edge={stickyFileHeaders ? "" : undefined}
        >
          <div
            // `diff-file-header` is a DOM hook, not styling — no rule reaches it
            // any more: PrPanel's Files card finds this row by that class to
            // scroll to and expand a file (`el.querySelector(".diff-file-header")`).
            {...stylex.props(
              styles.fileHeader,
              flush
                ? styles.fileHeaderFlush
                : stickyFileHeaders
                  ? styles.fileHeaderSticky
                  : styles.fileHeaderWell,
              !isEditing && styles.pointer,
            )}
            // The whole row toggles the file, not just the chevron and name.
            // The toggle button stays the keyboard and accessibility target;
            // clicks on the row's own controls keep their own meaning.
            onClick={(event) => {
              if (isEditing) return;
              if (
                event.target instanceof Element &&
                event.target.closest(
                  "button, a, input, label, textarea, [role=menuitem], [role=checkbox]",
                )
              )
                return;
              toggle(file.name);
            }}
          >
            <ListRow
              variant="bare"
              className="diff-file-header"
              xstyle={[reviewRow.row, styles.fileToggle, focusStyles.ringInset]}
              aria-expanded={isOpen}
              onClick={() => toggle(file.name)}
            >
              <IconChevronRight
                size={20}
                {...stylex.props(styles.chevron, isOpen && styles.chevronOpen)}
              />
              {isPhone ? (
                // GitHub's phone header: one path, trimmed from the start so
                // the filename at its end always stays readable.
                <span {...stylex.props(styles.phonePath)}>
                  {dir && (
                    <span {...stylex.props(styles.phoneDir)}>
                      <bdi>{dir}/</bdi>
                    </span>
                  )}
                  <span {...stylex.props(styles.fileName)}>{base}</span>
                </span>
              ) : (
                <>
                  <span {...stylex.props(styles.fileGlyph)}>
                    {fileExt(base) ? (
                      <ExtBadge name={base} size={14} />
                    ) : (
                      <IconFile size={20} />
                    )}
                  </span>
                  {/* Swipe-scrollable for a long path, without drawing a
                      scrollbar under the file name where the platform has one. */}
                  <span {...stylex.props(styles.path)}>
                    <span {...stylex.props(styles.fileName)}>{base}</span>
                    {dir && <span {...stylex.props(styles.dir)}>{dir}</span>}
                  </span>
                </>
              )}
            </ListRow>
            {pend.length > 0 && (
              <span {...stylex.props(styles.headerMeta, styles.pendingCount)}>
                {pend.length}
              </span>
            )}
            {resolved.length > 0 && (
              <span {...stylex.props(styles.headerMeta, styles.desktopOnly)}>
                {resolved.length} resolved
              </span>
            )}
            {isEditing && (
              <span
                {...stylex.props(styles.editActions)}
                onClick={(e) => e.stopPropagation()}
              >
                {editError && (
                  <span {...stylex.props(styles.editError)}>{editError}</span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={cancelEdit}
                  disabled={savingEdit}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={saveEdit}
                  disabled={savingEdit}
                >
                  {savingEdit ? "Saving…" : "Save"}
                </Button>
              </span>
            )}
            {/* Phone moves the counts into the file menu, so the path keeps
                the row; the spacer keeps the trailing controls right. */}
            {isPhone && <span {...stylex.props(styles.end)} />}
            {showFileStats && !isPhone && !isEditing && (
              <span {...stylex.props(styles.end, styles.fileStats)}>
                {s.add > 0 && (
                  <span {...stylex.props(styles.add)}>+{s.add}</span>
                )}
                {s.del > 0 && (
                  <span {...stylex.props(styles.del)}>−{s.del}</span>
                )}
              </span>
            )}
            {viewedEnabled &&
              !isEditing && (
                // One eye toggle, no label, the glyph of the viewed count:
                // filled green once reviewed, a faint outline otherwise. On a
                // pointer the outline only shows while the row is hovered or the toggle has focus, so an
                // unreviewed list stays quiet; touch has no hover, so it stays.
                <span
                  {...stylex.props(
                    styles.viewedToggle,
                    !isViewed && !isChanged && styles.revealOnHover,
                  )}
                >
                  <Tooltip
                    label={
                      isViewed ? "Mark as not reviewed" : "Mark as reviewed"
                    }
                  >
                    <Button
                      variant="ghost"
                      size={isPhone ? "md" : "sm"}
                      role="checkbox"
                      aria-checked={isViewed}
                      aria-label={`Reviewed ${base}`}
                      icon={
                        isViewed ? (
                          <IconEyeFilled
                            size={isPhone ? 22 : 20}
                            {...stylex.props(styles.green)}
                          />
                        ) : (
                          <IconEye
                            size={isPhone ? 22 : 20}
                            {...stylex.props(styles.faint)}
                          />
                        )
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleViewed(file);
                      }}
                    />
                  </Tooltip>
                </span>
              )}
            {viewedEnabled && isChanged && (
              <Tooltip label="You reviewed this file before later commits changed it">
                <span
                  {...stylex.props(
                    styles.changedSince,
                    isPhone && a11y.visuallyHidden,
                  )}
                >
                  Changed since review
                </span>
              </Tooltip>
            )}
            {(fileActions || canDiscard || (editable && !isEditing)) && (
              <Menu.Root>
                <Tooltip label="File actions">
                  <Menu.Trigger
                    render={
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`File actions for ${file.name}`}
                        icon={<IconDotsHorizontal size={20} />}
                      />
                    }
                  />
                </Tooltip>
                <Menu.Popup align="end" xstyle={styles.menuWide}>
                  {isPhone && showFileStats && (s.add > 0 || s.del > 0) && (
                    <div {...stylex.props(styles.menuStats)}>
                      {s.add > 0 && (
                        <span {...stylex.props(styles.add)}>+{s.add}</span>
                      )}
                      {s.del > 0 && (
                        <span {...stylex.props(styles.del)}>−{s.del}</span>
                      )}
                      <span {...stylex.props(styles.faint)}>
                        line{s.add + s.del === 1 ? "" : "s"} changed
                      </span>
                    </div>
                  )}
                  {editable && !isEditing && (
                    <Menu.Item onClick={() => void startEdit(file)}>
                      <IconPencil size={20} className={MENU_ICON} />
                      Edit file in place
                    </Menu.Item>
                  )}
                  {fileUrl && (
                    <>
                      <Menu.Item
                        onClick={() =>
                          window.open(fileUrl, "_blank", "noopener,noreferrer")
                        }
                      >
                        <IconArrowUpRight size={20} className={MENU_ICON} />
                        <span {...stylex.props(styles.menuLabel)}>
                          Open file on {fileActions?.providerName}
                        </span>
                      </Menu.Item>
                      <Menu.Item
                        onClick={() =>
                          copyMenuValue(fileUrl, "File link copied")
                        }
                      >
                        <IconLink size={20} className={MENU_ICON} />
                        <span {...stylex.props(styles.menuLabel)}>
                          Copy link to file
                        </span>
                      </Menu.Item>
                      <Menu.Separator />
                    </>
                  )}
                  <Menu.Item
                    onClick={() => copyMenuValue(file.name, "File path copied")}
                  >
                    <IconCopy size={20} className={MENU_ICON} />
                    <span {...stylex.props(styles.menuLabel)}>
                      Copy full path
                    </span>
                  </Menu.Item>
                  <Menu.Item
                    onClick={() => copyMenuValue(base, "Filename copied")}
                  >
                    <IconCopy size={20} className={MENU_ICON} />
                    <span {...stylex.props(styles.menuLabel)}>
                      Copy filename
                    </span>
                  </Menu.Item>
                  {fileActions?.loadContents &&
                    file.type !== "deleted" &&
                    !IMAGE_EXT.test(file.name) && (
                      <Menu.Item onClick={() => void copyFileContents(file)}>
                        <IconCopy size={20} className={MENU_ICON} />
                        <span {...stylex.props(styles.menuLabel)}>
                          Copy file contents
                        </span>
                      </Menu.Item>
                    )}
                  {canDiscard && (
                    <>
                      <Menu.Separator />
                      <Menu.Item
                        tone="danger"
                        disabled={discarding === file.name}
                        onClick={() => askDiscard(file, base)}
                      >
                        <IconUndo size={20} />
                        {discarding === file.name
                          ? "Discarding…"
                          : "Discard changes"}
                      </Menu.Item>
                    </>
                  )}
                </Menu.Popup>
              </Menu.Root>
            )}
          </div>
        </div>
        {(isOpen || resolved.length > 0) && (
          <div
            // `selectable` opts the code back into text selection: the body
            // rule turns it off app-wide, and the diff's shadow root
            // inherits it from this host.
            className={cn(
              SELECTABLE,
              stylex.props(
                styles.fileBody,
                (flush || !stickyFileHeaders) && styles.fileBodyJoined,
              ).className,
            )}
            style={surfaceStyle}
          >
            {isOpen &&
              (imageSrcs && IMAGE_EXT.test(file.name) ? (
                <ImageDiffRow file={file} srcs={imageSrcs(file)} />
              ) : !mounted ? null : (
                <FileDiffRow
                  key={theme}
                  file={file}
                  fileIndex={i}
                  theme={theme}
                  surfaceStyle={surfaceStyle}
                  diffStyle={diffStyle}
                  wrapLines={wrapLines}
                  structuralHighlighting={structuralHighlighting}
                  annotations={annotations}
                  selectedLines={isDraftFile ? draft!.range : null}
                  onSelect={handleSelect}
                  renderAnnotation={renderAnnotation}
                  editing={isEditing}
                  createEditor={isEditing ? createEditor : undefined}
                  loadDiffFiles={isEditing ? loadDiffFiles : loadContextFiles}
                  flatSeparators={isPhone || flush}
                />
              ))}
            {resolved.length > 0 && (
              <div {...stylex.props(styles.resolvedList)}>
                {resolved.map((thread) => (
                  <ResolvedReviewThread
                    key={thread.id}
                    thread={thread}
                    repo={commentRepo}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const viewedCount = countViewed(viewed, files);
  const controls = (
    <>
      {showGroupsStatus && groupsLoading && (
        <span {...stylex.props(styles.groupsNote)} role="status">
          <Spinner xstyle={styles.faint} />
          Organizing files…
        </span>
      )}
      {showGroupsStatus && !groupsLoading && groupedFiles && (
        <span {...stylex.props(styles.groupsNote)}>
          <Dot tone="accent" size="sm" />
          {groupsSource === "ai" ? "AI organized" : "Grouped by file type"}
        </span>
      )}
      {viewedEnabled && showViewedProgress && (
        <span
          {...stylex.props(styles.viewedCount)}
          aria-label={`${viewedCount} of ${files.length} files viewed`}
        >
          <IconEye size={20} />
          {viewedCount} of {files.length}
        </span>
      )}
      {allowExpandAll && (
        <Tooltip label={allOpen ? "Collapse all" : "Expand all"}>
          <Button
            variant="ghost"
            size="sm"
            icon={
              <IconArrowUpToLine
                size={20}
                {...stylex.props(!allOpen && styles.flipped)}
              />
            }
            aria-label={allOpen ? "Collapse all" : "Expand all"}
            onClick={toggleAll}
          />
        </Tooltip>
      )}
    </>
  );

  return (
    <div
      ref={setStickyRoot}
      {...stylex.props(
        styles.stack,
        flush ? styles.gap0 : stickyFileHeaders ? styles.gap10 : styles.gap16,
      )}
    >
      {confirmDialog}
      {isPhone && draft && files[draft.fileIndex] && (
        <PhoneDiffCommentComposer
          draft={draft}
          file={files[draft.fileIndex]}
          textStore={draftText}
          placeholder={placeholder}
          submitLabel={submitLabel}
          disabled={disabled}
          disabledHint={disabledHint}
          repo={commentRepo}
          onCancel={closeDraft}
          onSubmit={submitDraft}
        />
      )}
      {confirmation && (
        <div
          {...stylex.props(
            styles.confirmation,
            flush && styles.confirmationFlush,
          )}
        >
          {confirmation}
        </div>
      )}
      {controlsTarget === undefined ? (
        <div {...stylex.props(styles.controls)}>{controls}</div>
      ) : controlsTarget ? (
        createPortal(controls, controlsTarget)
      ) : null}
      {groupedFiles
        ? groupedFiles.map((group) => {
            const groupKey = `${group.title}\0${group.indices.join(",")}`;
            const collapsed = collapsedGroups.has(group.title);
            const totals = group.indices.reduce(
              (sum, index) => ({
                add: sum.add + stats[index].add,
                del: sum.del + stats[index].del,
              }),
              { add: 0, del: 0 },
            );
            return (
              // Group headers are deliberately quieter than file rows: they
              // give scan structure without competing with filenames.
              <section
                {...stylex.props(
                  styles.stack,
                  flush ? styles.gap0 : styles.group,
                )}
                key={groupKey}
              >
                <ListRow
                  variant="bare"
                  xstyle={[
                    reviewRow.row,
                    styles.groupRow,
                    flush && styles.groupRowFlush,
                    focusStyles.ringInset,
                  ]}
                  data-diff-group-files={JSON.stringify(
                    group.indices.map((index) => files[index].name),
                  )}
                  aria-expanded={!collapsed}
                  onClick={() => toggleGroup(group.title)}
                >
                  <IconChevronRight
                    size={20}
                    {...stylex.props(
                      styles.chevron,
                      !collapsed && styles.chevronOpen,
                    )}
                  />
                  <span {...stylex.props(styles.groupTitle)}>
                    {group.title}
                  </span>
                  <span {...stylex.props(styles.meta)}>
                    {group.indices.length}
                  </span>
                  {showFileStats && (
                    <span {...stylex.props(styles.end, styles.groupStats)}>
                      {totals.add > 0 && (
                        <span {...stylex.props(styles.add)}>+{totals.add}</span>
                      )}
                      {totals.del > 0 && (
                        <span {...stylex.props(styles.del)}>−{totals.del}</span>
                      )}
                    </span>
                  )}
                </ListRow>
                {!collapsed && (
                  <div
                    {...stylex.props(
                      styles.stack,
                      flush
                        ? styles.gap0
                        : [
                            styles.groupFiles,
                            stickyFileHeaders ? styles.gap8 : styles.gap16,
                          ],
                    )}
                  >
                    {group.indices.map((index) =>
                      renderFile(files[index], index),
                    )}
                  </div>
                )}
              </section>
            );
          })
        : files.map(renderFile)}
      <div
        {...stylex.props(styles.meta, styles.hint, flush && styles.hintFlush)}
      >
        {disabled
          ? disabledHint || "Commenting is unavailable right now."
          : reviewMode
            ? "Click a line number (drag for a range) to add a comment. They stay pending until you finish the review."
            : "Click a line number (drag for a range) to comment."}
      </div>
    </div>
  );
}

/** A resolved provider-native thread. Its summary stays in the file until the
 * reader asks to expand the full conversation. */
function ResolvedReviewThread({
  thread,
  repo,
}: {
  thread: PrReviewThread;
  repo?: string;
}) {
  const [open, setOpen] = useState(false);
  const comments = thread.comments.flatMap((comment) => {
    const body = stripHtmlComments(comment.body);
    return body ? [{ ...comment, body }] : [];
  });
  if (!comments.length) return null;
  const count = comments.length;
  const author = thread.rootAuthor || comments[0].login || "Unknown";

  return (
    <article {...stylex.props(styles.resolved)}>
      <ListRow
        variant="bare"
        xstyle={[reviewRow.row, styles.resolvedRow, focusStyles.ringInset]}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <IconCheckCircle size={20} {...stylex.props(styles.resolvedGlyph)} />
        <span {...stylex.props(styles.resolvedLabel)}>
          {count} resolved {count === 1 ? "comment" : "comments"} from {author}
        </span>
        <IconChevronRight
          size={20}
          {...stylex.props(styles.chevron, open && styles.chevronOpen)}
        />
      </ListRow>
      {open && (
        <div {...stylex.props(styles.resolvedBody)}>
          {comments.map((comment, index) => (
            <div
              key={`${thread.id}-${index}`}
              {...stylex.props(styles.resolvedComment)}
            >
              <div {...stylex.props(styles.resolvedHead)}>
                <UserAvatar
                  name={comment.login || "Unknown"}
                  login={comment.login || null}
                  size={22}
                />
                <span {...stylex.props(styles.resolvedAuthor)}>
                  {comment.login || "Unknown"}
                </span>
                {index === 0 && thread.isOutdated && (
                  <span {...stylex.props(styles.outdated)}>Outdated</span>
                )}
              </div>
              <div
                className={cn(
                  "markdown",
                  stylex.props(markdownStyles.root, styles.resolvedText)
                    .className,
                )}
                dangerouslySetInnerHTML={{
                  __html: renderPrCommentMarkdown(comment.body, { repo }),
                }}
              />
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

/**
 * A changed image, rendered as the actual pictures: before/after side by side
 * for a modification, a single picture for added/deleted files. Sides that
 * fail to load (e.g. an untracked file not in the base) hide themselves.
 */
function ImageDiffRow({
  file,
  srcs,
}: {
  file: FileDiffMetadata;
  srcs: DiffImageSrcs | null;
}) {
  const [oldErr, setOldErr] = useState(false);
  const [newErr, setNewErr] = useState(false);
  const showOld = !!srcs?.oldSrc && file.type !== "new" && !oldErr;
  const showNew = !!srcs?.newSrc && file.type !== "deleted" && !newErr;
  if (!showOld && !showNew)
    return (
      <div {...stylex.props(styles.imageNote)}>
        Image not available to preview
      </div>
    );
  return (
    <div {...stylex.props(styles.images)}>
      {showOld && (
        <figure {...stylex.props(styles.imageCell)}>
          <img
            {...stylex.props(styles.image, styles.imageOld)}
            src={srcs!.oldSrc}
            alt=""
            loading="lazy"
            onError={() => setOldErr(true)}
          />
          <figcaption {...stylex.props(styles.imageCaption)}>
            <span {...stylex.props(styles.imageMark, styles.red)}>−</span>
            {file.type === "deleted" ? "Deleted" : "Before"}
          </figcaption>
        </figure>
      )}
      {showNew && (
        <figure {...stylex.props(styles.imageCell)}>
          <img
            {...stylex.props(styles.image)}
            src={srcs!.newSrc}
            alt=""
            loading="lazy"
            onError={() => setNewErr(true)}
          />
          <figcaption {...stylex.props(styles.imageCaption)}>
            <span {...stylex.props(styles.imageMark, styles.green)}>+</span>
            {file.type === "new" ? "Added" : "After"}
          </figcaption>
        </figure>
      )}
    </div>
  );
}

/**
 * Inline comment form with its own React state, so keystrokes stay local. A
 * tiny non-rendering store preserves text if a selected-range change remounts
 * the form.
 */
const CommentForm = function CommentForm({
  targetLabel,
  disabled,
  disabledHint,
  placeholder,
  submitLabel,
  textStore,
  onCancel,
  onSubmit,
}: {
  targetLabel: string;
  disabled?: boolean;
  disabledHint?: string;
  placeholder: string;
  submitLabel: string;
  textStore: CommentDraftTextStore;
  onCancel: () => void;
  onSubmit: (body: string) => Promise<void>;
}) {
  const [text, setText] = useState(() => textStore.read());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    await onSubmit(body).catch((error) => {
      setError(errorMessage(error, "Failed to submit"));
      setSending(false);
    });
    // Success unmounts this form (parent clears the draft), so do not touch state.
  }

  return (
    <div
      {...stylex.props(styles.card, styles.form)}
      onClick={(e) => e.stopPropagation()}
    >
      <div {...stylex.props(styles.meta)}>{targetLabel}</div>
      {disabled ? (
        <div {...stylex.props(styles.formHint)}>
          {disabledHint || "Unavailable right now"}
        </div>
      ) : (
        <>
          <Textarea
            size="sm"
            autoFocus
            rows={3}
            {...noAutofill}
            placeholder={placeholder}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              textStore.write(e.target.value);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
          {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
          <div {...stylex.props(styles.formActions)}>
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancel}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={submit}
              disabled={sending || !text.trim()}
            >
              {sending ? "Sending…" : submitLabel}
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

/**
 * One file's diff. Memoized so an unrelated re-render (another file's selection,
 * typing in the comment form) doesn't re-parse/re-render this file.
 */
const FileDiffRow = function FileDiffRow({
  file,
  fileIndex,
  theme,
  surfaceStyle,
  diffStyle,
  wrapLines,
  structuralHighlighting,
  annotations,
  selectedLines,
  onSelect,
  renderAnnotation,
  editing,
  createEditor,
  loadDiffFiles,
  flatSeparators,
}: {
  file: FileDiffMetadata;
  fileIndex: number;
  theme: "light" | "dark";
  surfaceStyle: ReturnType<typeof diffSurfaceStyle>;
  diffStyle: "unified" | "split";
  wrapLines: boolean;
  structuralHighlighting: boolean;
  annotations: DiffLineAnnotation<Meta>[];
  selectedLines: SelectedLineRange | null;
  onSelect: (
    fileIndex: number,
    path: string,
    range: SelectedLineRange | null,
  ) => void;
  renderAnnotation: (annotation: DiffLineAnnotation<Meta>) => React.ReactNode;
  editing?: boolean;
  createEditor?: (options: EditorOptions<Meta>) => DiffsEditor<Meta>;
  loadDiffFiles?: (fd: FileDiffMetadata) => Promise<FileDiffLoadedFiles>;
  /** Draw "unmodified lines" as flat full-width bands (phone, flush panels). */
  flatSeparators?: boolean;
}) {
  // FileDiff compares options shallowly and redraws the whole file when any
  // entry differs, so the callbacks in them must keep one identity. The
  // parent's handlers change on most of its renders; read them through a ref.
  const latest = useRef({
    onSelect,
    fileIndex,
    path: file.name,
    loadDiffFiles,
  });
  useLayoutEffect(() => {
    latest.current = { onSelect, fileIndex, path: file.name, loadDiffFiles };
  });
  const [handlers] = useState(() => ({
    onLineSelected: (range: SelectedLineRange | null) => {
      const { onSelect, fileIndex, path } = latest.current;
      onSelect(fileIndex, path, range);
    },
    loadDiffFiles: (fd: FileDiffMetadata) => latest.current.loadDiffFiles!(fd),
  }));
  const canLoadFiles = !!loadDiffFiles;
  const options = {
    ...BASE_OPTIONS,
    diffStyle,
    overflow: wrapLines ? ("wrap" as const) : ("scroll" as const),
    ...diffAppearanceOptions(theme, structuralHighlighting),
    // Line selection drives commenting; while editing, clicks place the
    // caret instead.
    enableLineSelection: !editing,
    onLineSelected: handlers.onLineSelected,
    unsafeCSS: flatSeparators
      ? DIFF_SCROLLBAR_CSS + FLAT_SEPARATOR_CSS
      : DIFF_SCROLLBAR_CSS,
  };
  if (canLoadFiles)
    Object.assign(options, { loadDiffFiles: handlers.loadDiffFiles });

  const fileDiff = (
    <FileDiff<Meta>
      fileDiff={file}
      options={options}
      edit={editing}
      lineAnnotations={annotations}
      selectedLines={selectedLines}
      renderAnnotation={renderAnnotation}
      style={surfaceStyle}
      // Not the lever it looks like: the prop only decides whether to pass the
      // pool down from @pierre/diffs' WorkerPoolContext, and nothing in this
      // app mounts that provider, so highlighting is on the main thread either
      // way. Wiring the pool needs a workerFactory pointing at a bundled
      // worker script, and Bun's bundler (1.3.14) does not transform
      // `new Worker(new URL(...))` at all, so the URL would ship verbatim and
      // 404. Staged mounting above is what keeps the task short instead.
      disableWorkerPool
    />
  );

  // The provider only matters while editing; keeping the read-only tree
  // identical to before avoids any behavior drift on non-editable surfaces.
  return editing && createEditor ? (
    <EditProvider<Meta> createEditor={createEditor}>{fileDiff}</EditProvider>
  ) : (
    fileDiff
  );
};

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  add: { fontWeight: weight.strong, color: color.green },
  del: { fontWeight: weight.strong, color: color.red },
  green: { color: color.green },
  red: { color: color.red },
  dim: { color: color.dim },
  faint: { color: color.faint },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  end: { marginLeft: "auto" },
  pointer: { cursor: "pointer" },
  flipped: { rotate: "180deg" },
  stack: { display: "flex", flexDirection: "column" },
  gap0: { gap: 0 },
  gap8: { gap: space.s8 },
  gap10: { gap: space.s10 },
  gap16: { gap: space.s16 },

  // The comment card and the pending-comment card share their surface.
  card: {
    marginInline: space.s8,
    marginBlock: space.s6,
    display: "flex",
    flexDirection: "column",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    fontFamily: reviewFont.sans,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
  },
  pending: {
    gap: space.s6,
    borderLeftWidth: reviewSize.pendingRule,
    borderColor: color.lineStrong,
    borderLeftColor: color.accent,
    paddingInline: space.s10,
    paddingBlock: space.s8,
  },
  pendingHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
  },
  pendingText: {
    fontSize: text.label,
    lineHeight: leading.body,
    overflowWrap: "anywhere",
    whiteSpace: "pre-wrap",
    color: color.fg,
  },
  form: { gap: space.s8, borderColor: color.accent, padding: space.s10 },
  formHint: { fontSize: text.label, color: color.faint },
  formActions: { display: "flex", justifyContent: "flex-end", gap: space.s8 },

  fileRow: { minWidth: 0, maxWidth: "100%" },
  fileRowFlush: {
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
  },
  fileWell: {
    marginInline: space.s8,
    overflow: "clip",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: reviewColor.fileBorder,
  },
  stickyHeader: {
    position: "sticky",
    top: reviewSize.fileHeaderTop,
    zIndex: 6,
    backgroundColor: color.page,
  },
  fileHeader: {
    position: "relative",
    display: "flex",
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    overflow: "clip",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    paddingInline: { default: space.s8, [media.phone]: space.s10 },
    textAlign: "left",
    color: color.fg,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  fileHeaderSticky: {
    backgroundColor: {
      default: color.page,
      ":hover": { default: color.page, [media.hover]: color.hover },
    },
    boxShadow: {
      default: null,
      [stylex.when.ancestor(":is([data-stuck])", diffHeaderMarker)]:
        reviewColor.stuckRing,
    },
  },
  fileHeaderFlush: {
    borderRadius: 0,
    backgroundColor: {
      default: color.page,
      ":hover": { default: color.page, [media.hover]: color.hover },
    },
    paddingInline: space.s14,
    boxShadow: {
      default: null,
      [stylex.when.ancestor(":is([data-stuck])", diffHeaderMarker)]:
        shadow.stickySeam,
    },
  },
  fileHeaderWell: {
    width: "auto",
    borderRadius: 0,
    backgroundColor: {
      default: reviewColor.fileHeader,
      ":hover": {
        default: reviewColor.fileHeader,
        [media.hover]: reviewColor.fileHeaderHover,
      },
    },
  },
  // A ListRow inside the file's header row: the header already washes on
  // hover, so the toggle keeps the row's focus ring and target but not a
  // second wash.
  fileToggle: {
    width: "auto",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    alignSelf: "stretch",
    // Longhands, so they replace the row's own inline and block padding.
    paddingInline: 0,
    paddingBlock: 0,
    color: color.fg,
    backgroundColor: { default: null, ":is([aria-current])": color.selected },
  },
  chevron: {
    flexShrink: 0,
    color: color.faint,
    transitionProperty: "rotate, transform",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  chevronOpen: { rotate: "90deg" },
  // GitHub's phone header: one path, trimmed from the start so the filename
  // at its end always stays readable.
  phonePath: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    whiteSpace: "nowrap",
    fontSize: text.label,
  },
  // The folder part shrinks first and loses its start, so a deep path reads
  // "…/src/" while the filename after it stays whole.
  phoneDir: {
    minWidth: 0,
    flexShrink: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    color: color.faint,
    direction: "rtl",
  },
  fileName: { flexShrink: 0, fontWeight: weight.strong, color: color.fg },
  dir: { flexShrink: 0, color: color.faint },
  fileGlyph: {
    display: "flex",
    width: space.s20,
    height: space.s20,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.dim,
  },
  // Swipe-scrollable for a long path, without drawing a scrollbar under the
  // file name where the platform has one.
  path: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    overflowX: "auto",
    scrollbarWidth: "none",
    whiteSpace: "nowrap",
    fontSize: text.label,
  },
  headerMeta: {
    flexShrink: 0,
    fontFamily: reviewFont.sans,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  pendingCount: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s4,
    "::before": {
      content: "'💬'",
      fontSize: text.meta,
      fontWeight: weight.regular,
    },
  },
  desktopOnly: { display: { default: null, [media.phone]: "none" } },
  editActions: {
    marginLeft: "auto",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
  },
  editError: {
    ...truncate,
    maxWidth: reviewSize.editErrorMax,
    fontSize: text.label,
    color: color.red,
  },
  fileStats: {
    display: "flex",
    flexShrink: 0,
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  viewedToggle: {
    display: "inline-flex",
    flexShrink: 0,
  },
  revealOnHover: {
    opacity: {
      default: null,
      [media.hover]: 0,
      ":focus-within": 1,
      [stylex.when.ancestor(":hover", diffHeaderMarker)]: {
        default: null,
        [media.hover]: 1,
      },
    },
  },
  changedSince: {
    flexShrink: 0,
    fontFamily: reviewFont.sans,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.yellow,
  },
  menuStats: {
    display: "flex",
    gap: space.s6,
    paddingInline: space.s10,
    paddingTop: space.s6,
    paddingBottom: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  menuLabel: { ...truncate, minWidth: 0, flex: 1 },
  menuWide: { minWidth: reviewSize.menuWide },
  fileBody: {
    position: "relative",
    zIndex: 0,
    marginTop: space.s6,
    maxWidth: "100%",
    overflow: "clip",
    borderRadius: { default: radius.control, [media.phone]: 0 },
    ["cornerShape"]: corner.squircle,
  },
  fileBodyJoined: { marginTop: 0, borderRadius: 0 },
  resolvedList: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.dividerSoft,
    backgroundColor: color.raised,
    padding: space.s8,
  },

  // The "Organizing files…" / "AI organized" note, left of the toolbar's
  // actions; a narrow panel drops it.
  groupsNote: {
    marginRight: "auto",
    display: {
      default: "flex",
      [diffQuery.narrow]: "none",
      [media.phone]: "none",
    },
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.faint,
  },
  viewedCount: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  confirmation: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.greenSoft,
    paddingInline: space.s12,
    paddingBlock: space.s6,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.green,
  },
  confirmationFlush: { marginInline: space.s10, marginBottom: space.s10 },
  controls: {
    marginBottom: `calc(-1 * ${space.s4})`,
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  // A group after another group sits a little further down.
  group: {
    gap: space.s8,
    marginTop: { default: null, ":is(section + *)": space.s4 },
  },
  // Group headers are deliberately quieter than file rows: they give scan
  // structure without competing with filenames.
  groupRow: {
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
    paddingBlock: space.s4,
    fontFamily: reviewFont.sans,
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
  },
  groupRowFlush: {
    borderRadius: 0,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: space.s14,
    paddingBlock: space.s8,
  },
  groupTitle: { fontSize: text.label, fontWeight: weight.strong },
  groupStats: {
    display: "flex",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  groupFiles: {
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.hairline,
    borderLeftColor: color.line,
    paddingLeft: space.s12,
  },
  hint: { paddingBottom: space.s8, textAlign: "center" },
  // Edge-to-edge files leave no gap above the hint, so it brings its own.
  hintFlush: { paddingTop: space.s16, paddingInline: space.s16 },

  resolved: {
    overflow: "hidden",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.dividerSoft,
    backgroundColor: color.page,
  },
  resolvedRow: {
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s8,
    borderRadius: 0,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  resolvedGlyph: { flexShrink: 0, color: color.dim },
  resolvedLabel: { ...truncate, minWidth: 0, flex: 1 },
  resolvedBody: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.dividerSoft,
  },
  resolvedComment: {
    paddingInline: space.s12,
    paddingBlock: space.s12,
    borderTopStyle: { default: null, ":not(:first-child)": "solid" },
    borderTopWidth: { default: null, ":not(:first-child)": stroke.hairline },
    borderTopColor: { default: null, ":not(:first-child)": color.dividerSoft },
  },
  resolvedHead: {
    marginBottom: space.s8,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  resolvedAuthor: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  outdated: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.yellowSoft,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.yellow,
  },
  resolvedText: {
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.dim,
  },

  // A changed image, shown as the actual picture.
  imageNote: { padding: space.s12, fontSize: text.label, color: color.dim },
  images: {
    display: "flex",
    flexWrap: "wrap",
    gap: space.s12,
    padding: space.s12,
  },
  imageCell: {
    margin: 0,
    maxWidth: reviewSize.imageCellMax,
    minWidth: 0,
    flex: "0 1 auto",
  },
  image: {
    display: "block",
    maxHeight: reviewSize.imageMaxHeight,
    maxWidth: "100%",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundImage: reviewColor.checker,
    backgroundSize: reviewColor.checkerTile,
  },
  imageOld: { opacity: 0.8 },
  imageCaption: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  imageMark: { marginRight: space.s4 },
});
