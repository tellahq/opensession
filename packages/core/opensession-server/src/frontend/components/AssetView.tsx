import * as stylex from "@stylexjs/stylex";
import { markdownStyles } from "../lib/markdown-classes";
import {
  blur,
  color,
  controlHeight,
  corner,
  font,
  geometry,
  layer,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import {
  assetDotMarker,
  assetView,
  workspaceColor,
  workspaceMedia,
} from "../lib/workspace.stylex";
/**
 * One scratch asset: how it renders, what you can do to it, and the overlay
 * that lifts it over the conversation.
 *
 * A file an agent wrote is reachable from three places — the chip on the turn
 * that wrote it, the Info panel's list, and the Assets tab — and all three use
 * this preview and action vocabulary, so the file behaves consistently.
 *
 * The overlay is the default way in: an artifact is something you glance at
 * mid-conversation, and an overlay costs nothing to dismiss. The Assets tab
 * stays for when you mean to sit with it — Open in the action bar is the
 * promotion, and the way into the folder around the file.
 */

import React, { useEffect, useRef, useState, type Ref } from "react";
import {
  deleteSessionAssetApi,
  sessionAssetDownloadUrl,
  sessionAssetPreviewUrl,
  sessionAssetRawUrl,
  type SessionAssetFile,
} from "../lib/api";
import {
  ASSET_TEXT_CAP,
  adjacentAssetPath,
  assetFileFor,
  assetPreviewKind,
  formatAssetSize,
} from "../lib/asset-preview";
import {
  parseNewSessionLink,
  type NewSessionPrefill,
} from "../lib/new-session-link";
import {
  canUseNativeIOSShare,
  nativeShareWasCancelled,
  saveFileWithNativeShare,
  shareURL,
} from "../lib/native-file-save";
import { absoluteLink, copyToClipboard } from "../lib/share-link";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { MediaButton } from "../ui/media-button";
import { StageVideo } from "./media/StageVideo";
import { Menu, MENU_ICON } from "../ui/menu";
import { ResponsiveDialog } from "../ui/sheet";
import { Dot } from "../ui/status";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { MarkdownBody } from "./MarkdownBody";
import { renderMarkdown } from "../lib/markdown";
import { openLightbox } from "../lib/media-lightbox";
import { canAnnotateAsset } from "../lib/asset-annotation";
import { AssetAnnotationLayer } from "./AssetAnnotationLayer";
import {
  IconArrowDown,
  IconArrowUpRight,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconDotsHorizontal,
  IconLink,
  IconMessage,
  IconRefresh,
  IconTrash,
  IconX,
} from "./icons";

type AssetNavigation = {
  index: number;
  count: number;
  onPrevious: () => void;
  onNext: () => void;
  onSelect: (index: number) => void;
};

function AssetPager({
  navigation,
  arrows = false,
}: {
  navigation: AssetNavigation;
  arrows?: boolean;
}) {
  const { index, count, onPrevious, onNext, onSelect } = navigation;
  const positionLabel = `Asset ${index + 1} of ${count}`;
  return (
    <nav aria-label="Asset navigation" {...stylex.props(styles.k89)}>
      {arrows && (
        <Tooltip label="Previous asset (Left arrow)">
          <Button
            variant="overlay"
            size="lg"
            icon={<IconChevronLeft size={20} />}
            aria-label="Previous asset"
            onClick={onPrevious}
          />
        </Tooltip>
      )}
      <div
        aria-label={positionLabel}
        title={positionLabel}
        {...stylex.props(styles.k105)}
      >
        {count <= 10 ? (
          Array.from({ length: count }, (_, dot) => (
            <MediaButton
              key={dot}
              onClick={() => onSelect(dot)}
              aria-label={`Show ${dot + 1} of ${count}`}
              aria-current={dot === index ? "true" : undefined}
              // The dot's box and cursor ride the span inside.
              xstyle={[styles.pagerDot, assetDotMarker]}
            >
              <span {...stylex.props(styles.pagerDotBody)}>
                <Dot
                  tone="current"
                  size="sm"
                  xstyle={[
                    styles.pagerInk,
                    dot === index ? styles.pagerInkOn : styles.pagerInkOff,
                  ]}
                />
              </span>
            </MediaButton>
          ))
        ) : (
          <span role="status" {...stylex.props(styles.k131)}>
            {index + 1} / {count}
          </span>
        )}
      </div>
      {arrows && (
        <Tooltip label="Next asset (Right arrow)">
          <Button
            variant="overlay"
            size="lg"
            icon={<IconChevronRight size={20} />}
            aria-label="Next asset"
            onClick={onNext}
          />
        </Tooltip>
      )}
    </nav>
  );
}

function AssetSideButton({
  direction,
  onClick,
}: {
  direction: "previous" | "next";
  onClick: () => void;
}) {
  const previous = direction === "previous";
  const label = previous ? "Previous asset" : "Next asset";
  return (
    <Tooltip label={`${label} (${previous ? "Left" : "Right"} arrow)`}>
      <Button
        variant="overlay"
        size="xl"
        icon={
          previous ? (
            <IconChevronLeft size={20} />
          ) : (
            <IconChevronRight size={20} />
          )
        }
        aria-label={label}
        xstyle={previous ? styles.sidePrevious : styles.sideNext}
        // A separate class: the button sets no position of its own.
        className={
          stylex.props(
            styles.side,
            previous ? styles.sidePreviousEdge : styles.sideNextEdge,
          ).className
        }
        onClick={onClick}
      />
    </Tooltip>
  );
}

function AssetMenu({
  sessionId,
  file,
  refresh,
  onClose,
  deleteOnly = false,
  bar = false,
}: {
  sessionId: string;
  file: SessionAssetFile;
  refresh?: () => void;
  onClose?: () => void;
  /** The overlay exposes its safe actions directly and keeps only Delete here. */
  deleteOnly?: boolean;
  /** Match the overlay's centered action-bar controls. */
  bar?: boolean;
}) {
  const rawUrl = sessionAssetPreviewUrl(sessionId, file);
  const stableUrl = sessionAssetRawUrl(sessionId, file.path);
  const nativeShare = canUseNativeIOSShare();
  const name = file.path.split("/").pop() || "asset";

  async function onDownload() {
    await (async () => {
      await saveFileWithNativeShare(
        sessionAssetDownloadUrl(sessionId, file),
        name,
      );
    })().catch(async (error) => {
      if (!nativeShareWasCancelled(error)) toast("Could not save that file");
    });
  }

  async function onOpen() {
    await (async () => {
      await shareURL(rawUrl);
    })().catch(async (error) => {
      if (!nativeShareWasCancelled(error)) toast("Could not share that link");
    });
  }

  async function onDelete() {
    if (!confirm(`Delete ${file.path}?`)) return;
    await (async () => {
      await deleteSessionAssetApi(sessionId, file.path);
      refresh?.();
      onClose?.();
    })().catch(async () => {
      toast("Could not delete that file");
    });
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={deleteOnly ? "More asset actions" : "Asset actions"}
        render={
          // One of the row's buttons: the overlay bar's size on the backdrop,
          // a small ghost icon in the tab's toolbar.
          <Button
            variant={bar ? "overlay" : "ghost"}
            size={bar ? "md" : "sm"}
            icon={<IconDotsHorizontal size={20} />}
            xstyle={styles.noShrink}
          />
        }
      />
      <Menu.Popup align="end">
        {!deleteOnly && (
          <>
            <Menu.Item
              {...(nativeShare
                ? { onClick: onDownload }
                : {
                    render: (
                      <a href={sessionAssetDownloadUrl(sessionId, file)} />
                    ),
                  })}
            >
              <IconArrowDown size={20} {...stylex.props(styles.k263)} />
              Download
            </Menu.Item>
            <Menu.Item
              {...(nativeShare
                ? { onClick: onOpen }
                : {
                    render: (
                      <a href={rawUrl} target="_blank" rel="noreferrer" />
                    ),
                  })}
            >
              <IconArrowUpRight size={20} {...stylex.props(styles.k275)} />
              {nativeShare ? "Open or share" : "Open in a browser tab"}
            </Menu.Item>
            <Menu.Item
              onClick={() =>
                copyToClipboard(absoluteLink(stableUrl), () =>
                  toast("Link copied"),
                )
              }
            >
              <IconCopy size={20} {...stylex.props(styles.k285)} />
              Copy link
            </Menu.Item>
            {/* The folder follows writes live (assets_changed); this is for
                files an agent wrote straight to disk, which send no event. */}
            {refresh && (
              <Menu.Item onClick={refresh}>
                <IconRefresh size={20} className={MENU_ICON} />
                Refresh files
              </Menu.Item>
            )}
            <Menu.Separator />
          </>
        )}
        <Menu.Item onClick={onDelete} tone="danger">
          <IconTrash size={20} />
          Delete
        </Menu.Item>
      </Menu.Popup>
    </Menu.Root>
  );
}

/** Safe file actions stay visible in the overlay, matching the media
 * lightbox. Delete remains behind More so a destructive action never reads as
 * a peer of Comment, Download, Copy link, and Open. */
function AssetOverlayActionBar({
  sessionId,
  file,
  refresh,
  onClose,
  onOpenAsTab,
  annotating,
  onAnnotate,
  phone,
}: {
  sessionId: string;
  file: SessionAssetFile;
  refresh: () => void;
  onClose: () => void;
  onOpenAsTab?: () => void;
  /** Annotate mode, or undefined when this file takes no comments. */
  annotating?: boolean;
  onAnnotate: (on: boolean) => void;
  phone: boolean;
}) {
  const rawUrl = sessionAssetPreviewUrl(sessionId, file);
  const stableUrl = sessionAssetRawUrl(sessionId, file.path);
  const downloadUrl = sessionAssetDownloadUrl(sessionId, file);
  const nativeShare = canUseNativeIOSShare();
  const name = file.path.split("/").pop() || "asset";
  // The overlay variant is the viewer's one control style, and at phone width
  // every Button is already a 44px touch target.
  const actionSize: "sm" | "md" = phone ? "sm" : "md";
  const actionLabel = (label: string) => (phone ? null : label);

  async function download() {
    await (async () => {
      await saveFileWithNativeShare(downloadUrl, name);
    })().catch(async (error) => {
      if (!nativeShareWasCancelled(error)) toast("Could not save that file");
    });
  }

  async function open() {
    await (async () => {
      await shareURL(rawUrl);
    })().catch(async (error) => {
      if (!nativeShareWasCancelled(error)) toast("Could not share that link");
    });
  }

  return (
    <div
      role="group"
      aria-label="Asset actions"
      {...stylex.props(styles.k362, phone && styles.k362_1)}
    >
      {annotating !== undefined && (
        <Button
          variant="overlay"
          size={actionSize}
          icon={<IconMessage size={20} />}
          xstyle={styles.noShrink}
          aria-label={phone ? "Annotate" : undefined}
          aria-pressed={annotating}
          onClick={() => onAnnotate(!annotating)}
        >
          {actionLabel(annotating ? "Done" : "Annotate")}
        </Button>
      )}
      {nativeShare ? (
        <Button
          variant="overlay"
          size={actionSize}
          icon={<IconArrowDown size={20} />}
          xstyle={styles.noShrink}
          aria-label={phone ? "Download" : undefined}
          onClick={download}
        >
          {actionLabel("Download")}
        </Button>
      ) : (
        <Button
          variant="overlay"
          size={actionSize}
          icon={<IconArrowDown size={20} />}
          xstyle={styles.noShrink}
          aria-label={phone ? "Download" : undefined}
          render={<a href={downloadUrl} />}
        >
          {actionLabel("Download")}
        </Button>
      )}
      <Button
        variant="overlay"
        size={actionSize}
        icon={<IconLink size={20} />}
        xstyle={styles.noShrink}
        aria-label={phone ? "Copy link" : undefined}
        onClick={() =>
          copyToClipboard(absoluteLink(stableUrl), () => toast("Link copied"))
        }
      >
        {actionLabel("Copy link")}
      </Button>
      {onOpenAsTab ? (
        <Button
          variant="overlay"
          size={actionSize}
          icon={<IconArrowUpRight size={20} />}
          xstyle={styles.noShrink}
          aria-label={phone ? "Open" : undefined}
          onClick={onOpenAsTab}
        >
          {actionLabel("Open")}
        </Button>
      ) : nativeShare ? (
        <Button
          variant="overlay"
          size={actionSize}
          icon={<IconArrowUpRight size={20} />}
          xstyle={styles.noShrink}
          aria-label={phone ? "Open or share" : undefined}
          onClick={open}
        >
          {actionLabel("Open or share")}
        </Button>
      ) : (
        <Button
          variant="overlay"
          size={actionSize}
          icon={<IconArrowUpRight size={20} />}
          xstyle={styles.noShrink}
          aria-label={phone ? "Open" : undefined}
          render={<a href={rawUrl} target="_blank" rel="noreferrer" />}
        >
          {actionLabel("Open")}
        </Button>
      )}
      <AssetMenu
        sessionId={sessionId}
        file={file}
        refresh={refresh}
        onClose={onClose}
        deleteOnly
        bar
      />
    </div>
  );
}

/**
 * What you are looking at, under the file — name, then description, then the
 * pager. The same stack the media lightbox puts under a picture, because an
 * asset and a screenshot are the same gesture: glance at one thing lifted over
 * the conversation. Actions stay in their own toolbar, so this stack remains
 * a description rather than another row of controls.
 */
function AssetOverlayFooter({
  file,
  navigation,
  phone,
  showSize,
}: {
  file: SessionAssetFile;
  navigation: AssetNavigation | null;
  phone: boolean;
  showSize: boolean;
}) {
  const name = file.path.split("/").pop() || file.path;
  return (
    <div {...stylex.props(styles.k483, !phone && styles.k483_1)}>
      <div {...stylex.props(styles.k488)}>
        <div {...stylex.props(styles.k489)}>
          <div
            {...stylex.props(
              styles.k491,
              phone ? styles.k491_1 : styles.k491_2,
            )}
            title={file.path}
          >
            {name}
          </div>
          {showSize && (
            <span {...stylex.props(styles.k500)}>
              {formatAssetSize(file.size)}
            </span>
          )}
        </div>
        {file.description && (
          <div
            {...stylex.props(
              styles.k507,
              phone ? styles.k507_1 : styles.k507_2,
            )}
          >
            {file.description}
          </div>
        )}
      </div>
      <div {...stylex.props(styles.k516)}>
        {navigation && <AssetPager navigation={navigation} arrows={phone} />}
      </div>
    </div>
  );
}

/**
 * The Assets tab's toolbar: a switcher when the folder holds more than one
 * file and the file's size, then Annotate, Open in browser and the overflow
 * menu. The tab above carries the file's name (asset-tab-store), so this is a
 * thin row of tools on the tab's own sheet, its continuation rather than a
 * second header.
 */
export function AssetActions({
  sessionId,
  file,
  files,
  onSelectPath,
  refresh,
  annotating,
  onAnnotate,
  showSize = false,
}: {
  sessionId: string;
  file: SessionAssetFile;
  /** The folder, for the name's switcher. */
  files: SessionAssetFile[];
  onSelectPath: (path: string) => void;
  /** Re-list the folder after a delete, or on request. */
  refresh?: () => void;
  /** Annotate mode, or undefined when this file takes no comments. */
  annotating?: boolean;
  onAnnotate?: (on: boolean) => void;
  /** False for a chip path whose folder listing has not caught up yet. */
  showSize?: boolean;
}) {
  const name = file.path.split("/").pop() || file.path;
  const rawUrl = sessionAssetPreviewUrl(sessionId, file);
  const nativeShare = canUseNativeIOSShare();

  return (
    <div {...stylex.props(styles.actions)}>
      <div {...stylex.props(styles.k566)}>
        {files.length > 1 && (
          <Menu.Root>
            <Menu.Trigger
              aria-label={`${name}, switch file`}
              render={<Button variant="ghost" size="sm" caret />}
            >
              {files.indexOf(file) + 1} of {files.length}
            </Menu.Trigger>
            <Menu.Popup align="start" xstyle={styles.switcher}>
              <Menu.RadioGroup
                value={file.path}
                onValueChange={(path: string) => onSelectPath(path)}
              >
                {files.map((candidate) => (
                  <Menu.RadioItem
                    key={candidate.path}
                    value={candidate.path}
                    closeOnClick
                  >
                    <span {...stylex.props(styles.k589)}>{candidate.path}</span>
                    <Menu.Check on={candidate.path === file.path} />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Root>
        )}
        {showSize && (
          <span {...stylex.props(styles.k600)}>
            {formatAssetSize(file.size)}
          </span>
        )}
      </div>
      {annotating !== undefined && (
        <Tooltip label={annotating ? "Stop annotating" : "Annotate"}>
          <Button
            variant="ghost"
            size="sm"
            icon={<IconMessage size={20} />}
            xstyle={styles.noShrink}
            aria-pressed={annotating}
            aria-label={annotating ? "Stop annotating" : "Annotate"}
            onClick={() => onAnnotate?.(!annotating)}
          />
        </Tooltip>
      )}
      <Tooltip label={nativeShare ? "Open or share" : "Open in browser"}>
        <Button
          variant="ghost"
          size="sm"
          icon={<IconArrowUpRight size={20} />}
          xstyle={styles.noShrink}
          aria-label={nativeShare ? "Open or share" : "Open in browser"}
          {...(nativeShare
            ? {
                onClick: () =>
                  void shareURL(rawUrl).catch((error) => {
                    if (!nativeShareWasCancelled(error))
                      toast("Could not share that link");
                  }),
              }
            : { render: <a href={rawUrl} target="_blank" rel="noreferrer" /> })}
        />
      </Tooltip>
      <AssetMenu sessionId={sessionId} file={file} refresh={refresh} />
    </div>
  );
}

/**
 * The file itself. HTML goes in an iframe served from the path-based raw
 * route, so a multi-file artifact's relative references (./style.css,
 * ./data.json) resolve to its siblings.
 */
export function AssetPreview({
  sessionId,
  file,
  onOpenNewSession,
  onBackdropClick,
  ref,
}: {
  sessionId: string;
  file: SessionAssetFile;
  /** The scrolling root, which an annotation layer reads and scrolls. */
  ref?: Ref<HTMLDivElement>;
  /** A link inside an HTML asset that spells out a new session — the artifact
   *  can hand work back to the app it was written in. */
  onOpenNewSession?: (prefill: NewSessionPrefill) => void;
  /** Dismiss an overlay when the letterboxed image canvas is clicked. */
  onBackdropClick?: () => void;
}) {
  const kind = assetPreviewKind(file.path);
  const rawUrl = sessionAssetPreviewUrl(sessionId, file);

  // Text-ish previews fetch the body themselves.
  const [text, setText] = useState<string | null>(null);
  const [textFailed, setTextFailed] = useState(false);
  useEffect(() => {
    setText(null);
    setTextFailed(false);
    if (kind !== "text" && kind !== "markdown") return;
    let alive = true;
    fetch(rawUrl)
      .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
      .then((t) => {
        if (alive)
          setText(t.length > ASSET_TEXT_CAP ? t.slice(0, ASSET_TEXT_CAP) : t);
      })
      .catch(() => {
        if (alive) setTextFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [rawUrl, kind]);

  return (
    <div ref={ref} {...stylex.props(styles.preview)}>
      {kind === "html" ? (
        // allow-same-origin so the page can fetch() sibling assets
        // (./data.json); the sandbox still blocks top navigation. The
        // content is our own agents' output on a tailnet-only UI.
        <iframe
          key={rawUrl}
          title={file.path}
          src={rawUrl}
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals allow-downloads"
          onLoad={(event) => {
            const document = event.currentTarget.contentDocument;
            if (!document) return;
            document.addEventListener("click", (clickEvent) => {
              const link =
                clickEvent.target instanceof Element
                  ? clickEvent.target.closest("a")
                  : null;
              const prefill = link ? parseNewSessionLink(link.href) : null;
              if (!prefill || !onOpenNewSession) return;
              clickEvent.preventDefault();
              onOpenNewSession(prefill);
            });
          }}
          // Block, not the default inline: an inline frame sits on a text
          // baseline and the descender gap below it makes the preview
          // scroll by a few pixels.
          {...stylex.props(styles.k718)}
        />
      ) : kind === "pdf" ? (
        // No sandbox: Chrome's built-in PDF viewer won't render in a
        // sandboxed iframe.
        <iframe
          key={rawUrl}
          title={file.path}
          src={rawUrl}
          {...stylex.props(styles.k727)}
        />
      ) : kind === "image" ? (
        <div {...stylex.props(styles.imageStage)} onClick={onBackdropClick}>
          <MediaButton
            xstyle={[styles.zoom]}
            onClick={(event) => {
              event.stopPropagation();
              openLightbox(
                [
                  {
                    kind: "image",
                    src: rawUrl,
                    sessionTitle: file.path,
                    description: file.description,
                  },
                ],
                0,
                event.currentTarget,
              );
            }}
            aria-label={`Zoom ${file.path}`}
          >
            <img src={rawUrl} alt={file.path} {...stylex.props(styles.image)} />
          </MediaButton>
        </div>
      ) : kind === "video" ? (
        // The player takes its own clicks; only the stage around it is
        // backdrop.
        <div
          {...stylex.props(styles.imageStage)}
          onClick={(event) => {
            if (event.target === event.currentTarget) onBackdropClick?.();
          }}
        >
          <StageVideo key={rawUrl} src={rawUrl} name={file.path} corners="lg" />
        </div>
      ) : kind === "audio" ? (
        <div {...stylex.props(styles.k763)}>
          <audio src={rawUrl} controls {...stylex.props(styles.k764)} />
        </div>
      ) : kind === "markdown" ? (
        textFailed ? (
          <div {...stylex.props(styles.k768)}>Could not load this file.</div>
        ) : text === null ? (
          <div {...stylex.props(styles.k772)}>Loading…</div>
        ) : (
          <div {...stylex.props(styles.k774)}>
            <MarkdownBody
              // `markdown-doc` is the hook its prose styles off
              // (lib/markdown-classes.ts).
              className={`markdown markdown-doc ${
                stylex.props(markdownStyles.root, markdownStyles.doc).className
              }`}
              html={renderMarkdown(text)}
              wrapCode={false}
            />
          </div>
        )
      ) : kind === "text" ? (
        textFailed ? (
          <div {...stylex.props(styles.k784)}>Could not load this file.</div>
        ) : text === null ? (
          <div {...stylex.props(styles.k788)}>Loading…</div>
        ) : (
          <pre {...stylex.props(styles.k790)}>
            {text}
            {file.size > ASSET_TEXT_CAP ? "\n… (truncated preview)" : ""}
          </pre>
        )
      ) : (
        <div {...stylex.props(styles.k796)}>
          No inline preview for this file type. Use Download.
        </div>
      )}
    </div>
  );
}

/**
 * One asset, over the conversation.
 *
 * `path` null means closed; the last file stays rendered while the panel
 * animates away, so a dismissal doesn't blink to an empty box on its way out.
 */
export function AssetOverlay({
  sessionId,
  path,
  files,
  refresh,
  onClose,
  onSelectPath,
  onOpenAsTab,
  onOpenNewSession,
  finalFocus,
}: {
  sessionId: string;
  path: string | null;
  files: SessionAssetFile[];
  refresh: () => void;
  onClose: () => void;
  /** Show another file in this overlay. */
  onSelectPath: (path: string) => void;
  /** Promote the open file into the Assets tab (and dismiss). */
  onOpenAsTab?: (path: string) => void;
  onOpenNewSession: (prefill: NewSessionPrefill) => void;
  /** Where focus lands on close (see ResponsiveDialog). */
  finalFocus?: () => HTMLElement | null;
}) {
  const isPhone = useIsPhone();
  // Survives `path` going null so the exit animation has something to show.
  // While open, render directly from the controlled path so repeated arrow
  // presses never paint the previous asset for a frame.
  const [lastPath, setLastPath] = useState<string | null>(path);
  const [listedPath, setListedPath] = useState<string | null>(null);
  const [missingPath, setMissingPath] = useState<string | null>(null);
  // The file being annotated: moving to another file leaves the mode.
  const [annotatingPath, setAnnotatingPath] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (path) {
      setLastPath(path);
      setMissingPath(null);
    } else setAnnotatingPath(null);
  }, [path]);
  useEffect(() => {
    if (!path) return;
    if (files.some((candidate) => candidate.path === path)) {
      setListedPath(path);
      setMissingPath(null);
      return;
    }
    if (listedPath === path) {
      onClose();
      return;
    }
    const timeout = window.setTimeout(() => setMissingPath(path), 1_500);
    return () => window.clearTimeout(timeout);
  }, [path, files, listedPath, onClose]);
  useEffect(() => {
    if (!path || files.length < 2) return;
    const paths = files.map((file) => file.path);
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
      )
        return;
      // Menus and controls use these keys themselves. Embedded HTML/PDF content
      // lives in its own document and keeps its own keyboard interactions too.
      if (document.querySelector(".app-menu-popup")) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          Boolean(
            target.closest(
              "input, textarea, select, audio, video, [contenteditable='true']",
            ),
          ))
      )
        return;
      const next = adjacentAssetPath(
        paths,
        path,
        event.key === "ArrowLeft" ? -1 : 1,
      );
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      onSelectPath(next);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [path, files, onSelectPath]);
  const shown = path ?? lastPath;
  if (!shown) return null;
  const file = assetFileFor(shown, files);
  const name = file.path.split("/").pop() || file.path;
  const kind = assetPreviewKind(file.path);
  const visual = kind === "image" || kind === "video";
  const annotating = Boolean(path) && annotatingPath === file.path;
  const listed = files.some((candidate) => candidate.path === shown);
  const listedIndex = files.findIndex((candidate) => candidate.path === shown);
  const navigate = (direction: -1 | 1) => {
    const next = adjacentAssetPath(
      files.map((candidate) => candidate.path),
      shown,
      direction,
    );
    if (next) onSelectPath(next);
  };
  const navigation: AssetNavigation | null =
    listedIndex >= 0 && files.length > 1
      ? {
          index: listedIndex,
          count: files.length,
          onPrevious: () => navigate(-1),
          onNext: () => navigate(1),
          onSelect: (index) => {
            const selected = files[index]?.path;
            if (selected) onSelectPath(selected);
          },
        }
      : null;
  const footer = (
    <AssetOverlayFooter
      file={file}
      navigation={navigation}
      phone={isPhone}
      showSize={listed}
    />
  );
  const actions = (
    <AssetOverlayActionBar
      sessionId={sessionId}
      file={file}
      refresh={refresh}
      onClose={onClose}
      onOpenAsTab={onOpenAsTab ? () => onOpenAsTab(file.path) : undefined}
      annotating={canAnnotateAsset(kind) ? annotating : undefined}
      onAnnotate={(on) => setAnnotatingPath(on ? file.path : null)}
      phone={isPhone}
    />
  );

  return (
    <ResponsiveDialog
      open={Boolean(path)}
      onClose={onClose}
      phone={isPhone}
      label={`Preview ${name}`}
      // Assets float directly on the scrim, like transcript media. Files
      // that need a page surface bring their own inside the stage below.
      modalXstyle={styles.stageModal}
      sheetXstyle={styles.stageSheet}
      // The backdrop takes a class only, and its scrim colour is its own:
      // the deeper scrim is a layer over it (75% over the shared 45% is the
      // 85% the media scrim wants), so no property is set twice.
      backdropClassName={stylex.props(styles.stageBackdrop).className}
      showPhoneGrabber={false}
      finalFocus={finalFocus}
    >
      <div {...stylex.props(styles.k970, isPhone && styles.k970_1)}>
        {/* Desktop keeps the centered action bar above the asset. Phones put
				    the same controls at the bottom, beside the caption and pager. */}
        {!isPhone && <div {...stylex.props(styles.k978)}>{actions}</div>}
        <div {...stylex.props(styles.k983, !visual && styles.k983_1)}>
          {missingPath === file.path ? (
            <div {...stylex.props(styles.k989)}>
              This file is no longer available.
            </div>
          ) : (
            <AssetPreview
              ref={previewRef}
              sessionId={sessionId}
              file={file}
              onBackdropClick={onClose}
              onOpenNewSession={(prefill) => {
                onClose();
                onOpenNewSession(prefill);
              }}
            />
          )}
          {annotating && (
            <AssetAnnotationLayer
              sessionId={sessionId}
              path={file.path}
              preview={previewRef}
              onExit={() => setAnnotatingPath(null)}
            />
          )}
        </div>
        {isPhone && footer}
        {isPhone && <div {...stylex.props(styles.k1015)}>{actions}</div>}
      </div>
      {!isPhone && footer}
      {/* Every control on the media scrim is the overlay ghost: the
          toolbar, the pager, the side arrows and Close. */}
      {isPhone ? (
        <Button
          variant="overlay"
          size="xl"
          icon={<IconX size={20} />}
          aria-label="Close"
          // A separate class: the button sets no position of its own.
          className={stylex.props(styles.closePhone).className}
          onClick={onClose}
        />
      ) : (
        <Tooltip label="Close">
          <Button
            variant="overlay"
            size="xl"
            icon={<IconX size={20} />}
            aria-label="Close"
            // A separate class: the button sets no position of its own.
            className={stylex.props(styles.close).className}
            onClick={onClose}
          />
        </Tooltip>
      )}
      {!isPhone && navigation && (
        <>
          <AssetSideButton
            direction="previous"
            onClick={navigation.onPrevious}
          />
          <AssetSideButton direction="next" onClick={navigation.onNext} />
        </>
      )}
    </ResponsiveDialog>
  );
}

const styles = stylex.create({
  /** The full-size viewer: the asset floats on the scrim, with no panel. */
  stageModal: {
    height: assetView.stageHeight,
    width: assetView.stageWidth,
    maxWidth: "none",
    overflow: "visible",
    backgroundColor: color.transparent,
    boxShadow: "none",
  },
  stageSheet: {
    top: 0,
    height: geometry.fullHeight,
    maxHeight: "none",
    backgroundColor: workspaceColor.mediaStage,
    paddingTop: geometry.headerSafeTop,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    boxShadow: "none",
  },
  stageBackdrop: {
    backgroundImage: `linear-gradient(${tint.black75}, ${tint.black75})`,
  },
  /** A pager dot: a small round hit area around the dot itself. */
  pagerDot: {
    flexShrink: 0,
    borderRadius: radius.pill,
  },
  pagerDotBody: {
    display: "flex",
    cursor: "pointer",
    padding: space.s4,
    lineHeight: leading.none,
  },
  pagerInk: {
    transitionProperty: "color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  pagerInkOn: { color: color.onScrim },
  pagerInkOff: {
    color: {
      default: tint.white35,
      [stylex.when.ancestor(":hover", assetDotMarker)]: tint.white70,
    },
  },
  /** The side arrows, beside the stage at its middle. */
  side: {
    position: "absolute",
    top: "50%",
    zIndex: layer.float,
    translate: "0 -50%",
  },
  sidePreviousEdge: { right: "100%" },
  sideNextEdge: { left: "100%" },
  sidePrevious: { marginInlineEnd: space.s12 },
  sideNext: { marginInlineStart: space.s12 },
  noShrink: { flexShrink: 0 },
  /** The tools row on the tab's own sheet. */
  actions: {
    display: "flex",
    height: { default: controlHeight.lg, [media.phone]: "auto" },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.dividerSoft,
    paddingInline: space.s6,
    paddingBlock: { default: null, [media.phone]: space.s4 },
  },
  /** The name's file switcher. */
  switcher: {
    maxHeight: assetView.switcherMaxHeight,
    maxWidth: assetView.switcherMaxWidth,
    minWidth: assetView.switcherMinWidth,
  },
  preview: { minHeight: 0, flex: "1", overflow: "auto" },
  /** The image's zoom target, shrinking to the canvas with the picture. */
  zoom: { maxHeight: "100%", maxWidth: "100%" },
  close: { position: "absolute", right: 0, top: 0, zIndex: layer.float },
  closePhone: {
    position: "absolute",
    right: assetView.closeRightPhone,
    top: assetView.closeTopPhone,
    zIndex: layer.float,
  },
  k89: {
    display: "flex",
    minHeight: geometry.popupRow,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s4,
  },
  k105: {
    display: "flex",
    minWidth: controlHeight.xl,
    alignItems: "center",
    justifyContent: "center",
    paddingInline: space.s4,
  },
  k131: {
    paddingInline: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: tint.white60,
    fontVariantNumeric: "tabular-nums",
  },
  k263: {
    color: color.faint,
  },
  k275: {
    color: color.faint,
  },
  k285: {
    color: color.faint,
  },
  k362: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s4,
  },
  k483: {
    zIndex: layer.float,
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: space.s4,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  k488: {
    display: "flex",
    maxWidth: "100%",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s2,
    textAlign: "center",
  },
  k489: {
    display: "flex",
    maxWidth: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
  },
  k491: {
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.medium,
    color: color.onScrim,
  },
  k500: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: tint.white55,
  },
  k507: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    maxWidth: assetView.descriptionMaxWidth,
    lineHeight: leading.snug,
    color: tint.white75,
  },
  k516: {
    display: "flex",
    maxWidth: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
  },
  k566: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s4,
  },
  k589: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  k600: {
    flexShrink: 0,
    paddingInline: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k718: {
    display: "block",
    height: "100%",
    width: "100%",
    borderStyle: "solid",
    borderWidth: 0,
    backgroundColor: color.onScrim,
  },
  k727: {
    display: "block",
    height: "100%",
    width: "100%",
    borderStyle: "solid",
    borderWidth: 0,
  },
  imageStage: {
    containerType: "size",
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    overflow: "auto",
    padding: space.s12,
  },
  image: {
    display: "block",
    maxHeight: assetView.imageMaxHeight,
    maxWidth: assetView.imageMaxWidth,
    objectFit: "contain",
  },
  k763: {
    padding: space.s16,
  },
  k764: {
    width: "100%",
  },
  k768: {
    padding: space.s16,
    fontSize: text.label,
    color: color.faint,
  },
  k772: {
    padding: space.s16,
    fontSize: text.label,
    color: color.faint,
  },
  k774: {
    containerType: "inline-size",
    minHeight: "100%",
    backgroundColor: color.raised,
    paddingInline: {
      default: space.s24,
      [workspaceMedia.smUp]: space.s48,
    },
    paddingBlock: {
      default: space.s40,
      [workspaceMedia.smUp]: space.s48,
    },
  },
  k784: {
    padding: space.s16,
    fontSize: text.label,
    color: color.faint,
  },
  k788: {
    padding: space.s16,
    fontSize: text.label,
    color: color.faint,
  },
  k790: {
    paddingInline: space.s16,
    paddingBlock: space.s12,
    fontFamily: font.mono,
    fontSize: text.label,
    lineHeight: leading.body,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: color.fg,
  },
  k796: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    fontSize: text.label,
    color: color.faint,
  },
  k970: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    overflow: "hidden",
  },
  k978: {
    display: "flex",
    minHeight: controlHeight.xl,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingInline: space.s48,
    paddingBottom: space.s8,
  },
  k983: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
  },
  k989: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingInline: space.s24,
    textAlign: "center",
    fontSize: text.label,
    color: tint.white60,
  },
  k1015: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingInline: space.s20,
    paddingTop: space.s8,
    paddingBottom: space.s16,
  },
  k491_1: {
    fontSize: text.label,
  },
  k362_1: {
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: tint.white10,
    padding: space.s4,
    boxShadow: `0 0 0 ${stroke.hairline} ${tint.white10}`,
    WebkitBackdropFilter: blur.xl,
    backdropFilter: blur.xl,
  },
  k483_1: {
    position: "absolute",
    top: "100%",
    right: 0,
    left: 0,
    marginTop: space.s8,
  },
  k507_1: {
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  k970_1: {
    backgroundColor: color.mask,
  },
  k983_1: {
    margin: space.s12,
    overflow: "hidden",
    borderRadius: radius.card,
    backgroundColor: color.page,
    color: color.fg,
    ["cornerShape"]: corner.squircle,
  },
  k491_2: {
    fontSize: text.label,
    lineHeight: leading.label,
  },
  k507_2: {
    fontSize: text.label,
    lineHeight: leading.label,
  },
});
