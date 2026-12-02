import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import * as stylex from "@stylexjs/stylex";
import { motion, useIsPresent, useReducedMotion } from "motion/react";
import {
  canUseNativeIOSShare,
  nativeShareWasCancelled,
  saveFileWithNativeShare,
  shareURL,
} from "../lib/native-file-save";
import { copyImageToClipboard } from "../lib/image-clipboard";
import { diagramCanvasColor } from "../lib/diagram-media";
import { copyToClipboard } from "../lib/share-link";
import { isApple } from "../lib/platform";
import { eventChord } from "../lib/shortcut-chord";
import { fullTime } from "../lib/time";
import {
  WALKTHROUGH_LABEL_CLASS,
  WALKTHROUGH_LABEL_TEXT,
  WALKTHROUGH_LABEL_TONE,
} from "../lib/walkthrough-label";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { SendButton } from "../ui/send-button";
import { toast } from "../ui/toast";
import { Menu, MENU_ICON } from "../ui/menu";
import { Tooltip } from "../ui/tooltip";
import {
  anchoredCommentPosition,
  type ImageRegion,
  type ScreenRect,
} from "../lib/image-region-comment";
import {
  canCommentOnImageRegion,
  submitImageRegionComment,
} from "../lib/image-region-comment-registry";
import {
  type FocusOptionsWithVisible,
  type ImageRegionAnnotation,
  type LightboxItem,
  mediaDownloadHref,
  shareableMediaSrc,
  suggestedMediaName,
} from "../lib/media-lightbox";
import {
  LIGHTBOX_COMPOSER_SELECTOR,
  LIGHTBOX_PREVIEW_LABEL,
} from "../lib/media-lightbox-gallery";
import { lightbox } from "../lib/onboarding.stylex";
import { floatingPill } from "../ui/floating-pill";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  motion as motionTokens,
  opacity,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { screenLayer } from "../ui/screen-layer";
import { Textarea } from "../ui/input";
import { MediaButton } from "../ui/media-button";
import { MediaLightboxViewer } from "./MediaLightboxViewer";
import { StageVideo } from "./media/StageVideo";
import {
  IconDownload,
  IconArrowUpRight,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconLink,
  IconMessage,
  IconShare,
  IconX,
} from "./icons";

/** How far the session input slides to sit under the viewer's middle. */
const COMPOSER_SHIFT_VAR = "--lightbox-composer-shift";

export function MediaLightboxGallery({
  items,
  index,
  onIndex,
  onClose,
  useHeroTransition,
  startCommenting = false,
  heroTransitionName,
}: {
  items: LightboxItem[];
  index: number;
  onIndex: (i: number) => void;
  onClose: (allowHeroTransition?: boolean) => void;
  useHeroTransition: boolean;
  startCommenting?: boolean;
  heroTransitionName?: string;
}) {
  const isPhone = useIsPhone();
  const item = items[index];
  const many = items.length > 1;
  const [chromeVisible, setChromeVisible] = useState(true);
  const [phoneBottomHeight, setPhoneBottomHeight] = useState(0);
  const phoneBottomRef = useRef<HTMLDivElement>(null);
  const filmstripRef = useRef<HTMLDivElement>(null);
  const filmstripIndexRef = useRef(index);
  const [imageZoomed, setImageZoomed] = useState(false);
  // Which file the copy receipt belongs to, so a page turn shows the fresh
  // "Copy link" for the item now on screen rather than a stale "Copied".
  const [copiedSrc, setCopiedSrc] = useState<string | null>(null);
  const copied = !!item && copiedSrc === item.src;
  const [copiedImageSrc, setCopiedImageSrc] = useState<string | null>(null);
  const copiedImage = !!item && copiedImageSrc === item.src;
  // The session input stays usable over a desktop viewer: the picture and
  // its tools fit above it, and the scrim leaves it lit
  // (LIGHTBOX_COMPOSER_SELECTOR). Null where the page has no input.
  const [composerTop, setComposerTop] = useState<number | null>(null);
  const composerRef = useRef<HTMLElement | null>(null);
  const [savingSrc, setSavingSrc] = useState<string | null>(null);
  const nativeShare = canUseNativeIOSShare();
  const saving = savingSrc === item.src;
  // Which way the last page turn went, so the arriving item slides in from
  // the side it came from — set by the arrows and the keyboard too, not just
  // by the drag, so every route through the gallery reads the same.
  const [direction, setDirection] = useState<-1 | 0 | 1>(0);
  const [commenting, setCommenting] = useState(startCommenting);
  const [selection, setSelection] = useState<ImageRegion | null>(null);
  /** Where that selection sits on screen, reported by the viewer. */
  const [selectionRect, setSelectionRect] = useState<ScreenRect | null>(null);
  const [commentCardSize, setCommentCardSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === "undefined" ? 0 : window.innerWidth,
    height: typeof window === "undefined" ? 0 : window.innerHeight,
  }));
  const [commentText, setCommentText] = useState("");
  const [editingAnnotation, setEditingAnnotation] =
    useState<ImageRegionAnnotation | null>(null);
  const [annotationsByIndex, setAnnotationsByIndex] = useState(() =>
    items.map((entry) => entry.regionAnnotations ?? []),
  );
  const annotations = annotationsByIndex[index] ?? [];
  const [commentError, setCommentError] = useState<string | null>(null);
  const [sendingComment, setSendingComment] = useState(false);
  const sendingCommentRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const commentCardRef = useRef<HTMLFormElement>(null);
  /** The field is as tall as its own text, between one line and a bar that
   *  would start to cover the picture. Measured from scrollHeight, so it is
   *  the wrapped line count rather than the character count that decides. */
  const fitCommentField = (field: HTMLTextAreaElement) => {
    const min = isPhone ? 44 : 36;
    // Zero, not "auto": a textarea's auto height is its `rows` height, so
    // scrollHeight read against it never falls back below one row and the bar
    // cannot shrink again when the text is deleted.
    field.style.height = "0px";
    field.style.height = `${Math.min(Math.max(field.scrollHeight, min), 132)}px`;
  };
  const effectFitCommentField = useEffectEvent(fitCommentField);
  const reduceMotion = useReducedMotion();
  const resetComment = () => {
    setChromeVisible(true);
    setCommenting(false);
    setSelection(null);
    setSelectionRect(null);
    setCommentCardSize(null);
    setCommentText("");
    setEditingAnnotation(null);
    setCommentError(null);
  };
  const prev = () => {
    setImageZoomed(false);
    resetComment();
    setDirection(-1);
    onIndex((index - 1 + items.length) % items.length);
  };
  const next = () => {
    setImageZoomed(false);
    resetComment();
    setDirection(1);
    onIndex((index + 1) % items.length);
  };
  const go = (i: number) => {
    if (i === index) return;
    setImageZoomed(false);
    resetComment();
    setDirection(i > index ? 1 : -1);
    onIndex(i);
  };
  const requestClose = () => onClose(!imageZoomed);
  // The scrim lifts with a dismissal drag, so what is underneath is already
  // showing through before the finger leaves the glass. Written straight to
  // the element like the drag transform itself: a re-render per pointer move
  // is what this whole surface is built to avoid. A rejected drag restores the
  // scrim over the same quarter-second that returns the picture.
  const dragScrim = (progress: number) => {
    const el = scrimRef.current;
    if (!el) return;
    el.style.transition =
      progress === 0 && !reduceMotion ? "opacity 0.24s ease-out" : "none";
    el.style.opacity = progress ? (1 - progress * 0.55).toFixed(3) : "";
  };
  const togglePhoneChrome = () => {
    if (!isPhone || commenting) return;
    setChromeVisible((visible) => !visible);
  };
  const saveItem = async () => {
    if (saving) return;
    setSavingSrc(item.src);
    await (async () => {
      await saveFileWithNativeShare(
        mediaDownloadHref(item),
        suggestedMediaName(item),
      );
    })()
      .catch(async (error) => {
        if (!nativeShareWasCancelled(error)) toast("Could not save that file");
      })
      .finally(async () => {
        setSavingSrc(null);
      });
  };
  const openItem = async () => {
    await (async () => {
      await shareURL(item.src);
    })().catch(async (error) => {
      if (!nativeShareWasCancelled(error)) toast("Could not share that link");
    });
  };
  const copyImage = () => {
    const background =
      item.kind === "diagram" ? diagramCanvasColor() : undefined;
    void copyImageToClipboard(item.src, { background }).then(
      () => setCopiedImageSrc(item.src),
      () => toast("Could not copy that image"),
    );
  };
  const copyLink = () =>
    copyToClipboard(shareableMediaSrc(item), () => setCopiedSrc(item.src));
  const commentable =
    item.kind === "image" &&
    (Boolean(item.onRegionComment) ||
      canCommentOnImageRegion(item.commentSessionId));
  const toggleComment = () => {
    if (commenting) resetComment();
    else {
      setChromeVisible(true);
      setCommenting(true);
      setCommentError(null);
    }
  };
  const sendRegionComment = async (keepOpen = false) => {
    const text = commentText.trim();
    const { commentSessionId, onRegionComment, src } = item;
    if (
      (!commentSessionId && !onRegionComment) ||
      !selection ||
      !text ||
      sendingCommentRef.current
    )
      return;
    sendingCommentRef.current = true;
    setSendingComment(true);
    setCommentError(null);
    await (async () => {
      if (onRegionComment) {
        const request: Parameters<
          NonNullable<LightboxItem["onRegionComment"]>
        >[0] = {
          region: selection,
          text,
          keepOpen,
        };
        if (editingAnnotation) request.existing = editingAnnotation;
        await onRegionComment(request);
        const saved: ImageRegionAnnotation = {
          id: editingAnnotation?.id ?? `local-${Date.now()}`,
          region: selection,
          text,
        };
        setAnnotationsByIndex((all) =>
          all.map((entry, itemIndex) =>
            itemIndex !== index
              ? entry
              : editingAnnotation
                ? entry.map((annotation) =>
                    annotation.id === editingAnnotation.id ? saved : annotation,
                  )
                : [...entry, saved],
          ),
        );
      } else if (commentSessionId) {
        await submitImageRegionComment({
          sessionId: commentSessionId,
          src,
          region: selection,
          text,
        });
      }
      if (keepOpen) {
        setSelection(null);
        setSelectionRect(null);
        setCommentCardSize(null);
        setCommentText("");
        setEditingAnnotation(null);
      } else {
        onClose(false);
      }
    })()
      .catch(async (error) => {
        setCommentError(
          error instanceof Error
            ? error.message
            : "Could not send this comment",
        );
      })
      .finally(async () => {
        sendingCommentRef.current = false;
        setSendingComment(false);
      });
  };

  const editAnnotation = (annotation: ImageRegionAnnotation) => {
    setChromeVisible(true);
    setCommenting(true);
    setEditingAnnotation(annotation);
    setSelection(annotation.region);
    setCommentText(annotation.text);
    setCommentError(null);
  };

  const deleteAnnotation = async (annotation: ImageRegionAnnotation) => {
    if (!item.onDeleteRegionComment || sendingCommentRef.current) return;
    sendingCommentRef.current = true;
    setSendingComment(true);
    setCommentError(null);
    await (async () => {
      await item.onDeleteRegionComment?.(annotation);
      setAnnotationsByIndex((all) =>
        all.map((entry, itemIndex) =>
          itemIndex === index
            ? entry.filter((comment) => comment.id !== annotation.id)
            : entry,
        ),
      );
      if (editingAnnotation?.id === annotation.id) resetComment();
    })()
      .catch(async (error) => {
        toast(
          error instanceof Error
            ? error.message
            : "Could not delete this comment",
          { variant: "error" },
        );
      })
      .finally(async () => {
        sendingCommentRef.current = false;
        setSendingComment(false);
      });
  };

  useEffect(() => {
    if (!copiedSrc && !copiedImageSrc) return;
    const t = setTimeout(() => {
      setCopiedSrc(null);
      setCopiedImageSrc(null);
    }, 1600);
    return () => clearTimeout(t);
  }, [copiedSrc, copiedImageSrc]);

  useLayoutEffect(() => {
    if (isPhone) return;
    const composer = Array.from(
      document.querySelectorAll<HTMLElement>(LIGHTBOX_COMPOSER_SELECTOR),
    ).find((element) => element.getClientRects().length > 0);
    if (!composer) return;
    composerRef.current = composer;
    const root = document.documentElement;
    root.dataset.lightboxComposer = "";
    // The picture centres on the window, so the input slides under its
    // middle while the viewer is up (base-global.css). Its own place is read
    // from layout offsets, which the slide (a translate) does not move.
    let shift: number | null = null;
    const measure = () => {
      const top = composer.getBoundingClientRect().top;
      setComposerTop((current) =>
        current !== null && Math.abs(current - top) < 0.5 ? current : top,
      );
      const band = composer.offsetParent?.getBoundingClientRect();
      if (!band) return;
      const centre = band.left + composer.offsetLeft + composer.offsetWidth / 2;
      const next = Math.round(window.innerWidth / 2 - centre);
      if (next === shift) return;
      shift = next;
      root.style.setProperty(COMPOSER_SHIFT_VAR, `${shift}px`);
    };
    measure();
    // The input grows upward as a draft wraps, and the window can reflow it.
    const observer = new ResizeObserver(measure);
    observer.observe(composer);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      delete root.dataset.lightboxComposer;
      root.style.removeProperty(COMPOSER_SHIFT_VAR);
      composerRef.current = null;
      setComposerTop(null);
    };
  }, [isPhone]);

  // Closing, the input slides back under the fading scrim rather than
  // jumping once the viewer has gone.
  const present = useIsPresent();
  useEffect(() => {
    if (!present && composerRef.current)
      document.documentElement.style.setProperty(COMPOSER_SHIFT_VAR, "0px");
  }, [present]);

  // The image fits above the phone bar, whose height changes with captions and
  // the home indicator. Measure the rendered bar instead of assuming one size.
  useLayoutEffect(() => {
    if (!isPhone) return;
    const bar = phoneBottomRef.current;
    if (!bar) return;
    const measure = () => {
      const height = bar.getBoundingClientRect().height;
      setPhoneBottomHeight((current) =>
        Math.abs(current - height) < 0.5 ? current : height,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [isPhone]);

  // Swiping the main image and tapping a thumbnail keep the active still in
  // the middle of the strip. The first positioning is immediate.
  useEffect(() => {
    const changed = filmstripIndexRef.current !== index;
    filmstripIndexRef.current = index;
    filmstripRef.current
      ?.querySelector<HTMLElement>(`[data-lightbox-thumb="${index}"]`)
      ?.scrollIntoView({
        behavior: changed && !reduceMotion ? "smooth" : "auto",
        block: "nearest",
        inline: "center",
      });
  }, [index, isPhone, reduceMotion]);

  // A hidden toolbar must not retain focus. Focus the dialog itself so Enter,
  // Space, or a fresh tap can reveal the controls again.
  useEffect(() => {
    if (!isPhone || chromeVisible) return;
    dialogRef.current?.focus({ preventScroll: true });
  }, [chromeVisible, isPhone]);

  // The card is placed against the selection, so it needs the room it is being
  // placed in. visualViewport rather than innerHeight: an open phone keyboard
  // shrinks the first and not the second, and a card measured against the
  // second would sit under the keys the person is typing on.
  useEffect(() => {
    const measure = () =>
      setViewport((current) => {
        const next = {
          width: window.visualViewport?.width ?? window.innerWidth,
          height: window.visualViewport?.height ?? window.innerHeight,
        };
        return Math.abs(current.width - next.width) < 0.5 &&
          Math.abs(current.height - next.height) < 0.5
          ? current
          : next;
      });
    measure();
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, []);

  // Its own height decides whether it fits below the region, and that height
  // changes as an error appears or the text wraps.
  useLayoutEffect(() => {
    const el = commentCardRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setCommentCardSize((current) =>
        current &&
        Math.abs(current.width - rect.width) < 0.5 &&
        Math.abs(current.height - rect.height) < 0.5
          ? current
          : { width: rect.width, height: rect.height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
    // selectionRect too: the card only mounts once the viewer has reported
    // where the region is, which is a render after the selection itself.
  }, [commenting, selection, selectionRect]);

  useEffect(() => {
    // The card mounts one render after the selection, once the viewer has
    // reported its viewport position. Waiting for that position keeps this
    // focus attempt from running while the textarea ref is still null.
    if (!selection || !selectionRect) return;
    const frame = requestAnimationFrame(() => {
      const field = commentInputRef.current;
      if (!field) return;
      // Before focus, so the bar is never one frame taller or shorter than
      // the words already in it.
      effectFitCommentField(field);
      field.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selection, selectionRect]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    // Focus returns to whatever opened the viewer, but the ring only comes
    // back if it was there to begin with: a mouse click on a session image
    // focuses its wrapping <a> silently, and closing with Escape puts the
    // browser in keyboard modality, so a plain focus() would leave an
    // outline around an image nobody deliberately focused.
    const restore: FocusOptionsWithVisible = {
      preventScroll: true,
      focusVisible: !!previousFocus?.matches?.(":focus-visible"),
    };
    const frame = requestAnimationFrame(() =>
      closeRef.current?.focus({ preventScroll: true }),
    );
    return () => {
      cancelAnimationFrame(frame);
      // Typing in the input is where the person went next: leave them there.
      if (composerRef.current?.contains(document.activeElement)) return;
      if (previousFocus?.isConnected) previousFocus.focus(restore);
    };
  }, []);

  // Capture-phase so the arrows/Escape don't also drive whatever is behind
  // the modal (composer, session viewer shortcuts).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const editingText = Boolean(
        target?.matches("input, textarea, [contenteditable='true']"),
      );
      // A diagram's right-click menu sits over the viewer and takes its
      // own keys: Escape there closes the menu, not the viewer.
      // The input's own suggestion list takes its keys the same way.
      if (target?.closest('[role="menu"], [role="listbox"]')) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
      } else if (
        !editingText &&
        !e.repeat &&
        commentable &&
        eventChord(e, isApple) === "c"
      ) {
        e.preventDefault();
        e.stopPropagation();
        toggleComment();
      } else if (
        isPhone &&
        !chromeVisible &&
        !editingText &&
        (e.key === "Enter" || e.key === " ")
      ) {
        e.preventDefault();
        e.stopPropagation();
        setChromeVisible(true);
      } else if (!editingText && e.key === "ArrowLeft" && many) {
        e.stopPropagation();
        e.preventDefault();
        prev();
      } else if (!editingText && e.key === "ArrowRight" && many) {
        e.stopPropagation();
        e.preventDefault();
        next();
      } else if (e.key === "Tab") {
        // The input kept above the scrim is part of the viewer for Tab.
        const focusable = [dialogRef.current, composerRef.current]
          .flatMap((scope) =>
            Array.from(
              scope?.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), video[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])',
              ) || [],
            ),
          )
          .filter(
            (element) =>
              element.getClientRects().length > 0 &&
              !element.closest("[inert]"),
          );
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
        const active = document.activeElement;
        // Composer owns Tab while its field is focused (a prediction takes
        // it); its own buttons still wrap back here at the end.
        if (editingText && composerRef.current?.contains(active)) return;
        // Stepped by hand: the dialog and the input are not neighbours in the
        // document, so the browser's own order would leave between them.
        const at = focusable.findIndex((element) => element === active);
        e.preventDefault();
        const step = e.shiftKey ? -1 : 1;
        const nextIndex =
          at === -1
            ? e.shiftKey
              ? focusable.length - 1
              : 0
            : (at + step + focusable.length) % focusable.length;
        focusable[nextIndex].focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (!item) return null;
  // When it was taken, the way the rest of the app says it — "14:32" today,
  // "Jul 12 at 09:05" — rather than a raw locale stamp with seconds in it.
  const caption = [item.sessionTitle, item.at ? fullTime(item.at) : null]
    .filter(Boolean)
    .join(" · ");
  const description = item.description?.trim();
  // Desktop centres the picture and its tools on the window and gives them
  // its full width: the viewer sits over every pane, sidebars included, so
  // an open sidebar or panel never pushes the picture aside or shrinks it.
  const sidePadding = !isPhone
    ? { paddingLeft: 16, paddingRight: 16 }
    : undefined;
  // Wide enough for a sentence, never wider than the screen it floats on.
  const commentCardWidth = Math.min(340, Math.max(220, viewport.width - 24));
  const commentAnchor =
    commenting && selection && selectionRect
      ? anchoredCommentPosition(
          selectionRect,
          { width: commentCardWidth, height: commentCardSize?.height ?? 0 },
          viewport,
        )
      : null;
  const phoneStageInset = chromeVisible || imageZoomed || commenting;
  // Photos keeps the still centered on the screen and floats its chrome over it.
  // Using the full bottom bar as one-sided padding made tall images look pulled
  // upward. Preserve the same fitted size, but share that clearance between the
  // top and bottom so the image's center stays at the viewport's center.
  const phoneStagePadding = (68 + phoneBottomHeight) / 2;
  const canCopyImage = item.kind !== "video";
  const canCopyLink = !item.src.startsWith("data:");
  const copiedAny = copied || copiedImage;
  const downloadName =
    item.src.startsWith("data:") || item.src.startsWith("blob:")
      ? suggestedMediaName(item)
      : undefined;
  // Desktop's actions: on the right beside Close. `text` gives one its name
  // in words rather than a tooltip.
  const tool = (
    label: string,
    icon: React.ReactNode,
    props: Omit<React.ComponentProps<typeof Button>, "icon" | "variant">,
    text?: string,
  ) =>
    text ? (
      <Button
        variant="glass"
        size="xl"
        icon={icon}
        className={ROUND_BUTTON}
        {...props}
      >
        {text}
      </Button>
    ) : (
      <Tooltip label={label} side="bottom">
        <Button
          variant="glass"
          size="xl"
          icon={icon}
          className={ROUND_BUTTON}
          {...props}
        />
      </Tooltip>
    );
  const tools = (
    <div
      role="group"
      aria-label="Media actions"
      {...stylex.props(styles.tools)}
    >
      {commentable &&
        tool(
          commenting ? "Cancel comment" : "Comment",
          <IconMessage size={20} />,
          {
            onClick: toggleComment,
            "aria-pressed": commenting,
            "aria-keyshortcuts": "C",
            "aria-label": commenting
              ? "Cancel image comment"
              : "Comment on image",
          },
          "Comment",
        )}
      {/* One Copy for both things a picture can be copied as: its pixels
          for a paste into a document, its URL for a ticket or a message. */}
      {canCopyImage && canCopyLink ? (
        <Menu.Root>
          <Tooltip label={copiedAny ? "Copied" : "Copy"} side="bottom">
            <Menu.Trigger
              render={
                <Button
                  variant="glass"
                  size="xl"
                  icon={
                    copiedAny ? <IconCheck size={20} /> : <IconCopy size={20} />
                  }
                  className={ROUND_BUTTON}
                  aria-label={copiedAny ? "Copied" : "Copy"}
                />
              }
            />
          </Tooltip>
          <Menu.Popup side="bottom" align="end" sideOffset={6}>
            <Menu.Item onClick={copyImage}>
              <IconCopy size={20} className={MENU_ICON} />
              Copy image
            </Menu.Item>
            <Menu.Item onClick={copyLink}>
              <IconLink size={20} className={MENU_ICON} />
              Copy link
            </Menu.Item>
          </Menu.Popup>
        </Menu.Root>
      ) : canCopyImage ? (
        tool(
          copiedImage ? "Copied" : "Copy image",
          copiedImage ? <IconCheck size={20} /> : <IconCopy size={20} />,
          {
            onClick: copyImage,
            "aria-label": copiedImage ? "Image copied" : "Copy image",
          },
        )
      ) : canCopyLink ? (
        tool(
          copied ? "Copied" : "Copy link",
          copied ? <IconCheck size={20} /> : <IconLink size={20} />,
          {
            onClick: copyLink,
            "aria-label": copied ? "Link copied" : "Copy link",
          },
        )
      ) : null}
      {nativeShare
        ? tool(saving ? "Preparing…" : "Download", <IconDownload size={20} />, {
            onClick: saveItem,
            disabled: saving,
            "aria-label": saving ? "Preparing download" : "Download",
          })
        : tool("Download", <IconDownload size={20} />, {
            "aria-label": "Download",
            render: (
              <a href={mediaDownloadHref(item)} download={downloadName} />
            ),
          })}
      {!item.src.startsWith("data:") &&
        (nativeShare
          ? tool("Open or share", <IconArrowUpRight size={20} />, {
              onClick: openItem,
              "aria-label": "Open or share",
            })
          : tool("Open", <IconArrowUpRight size={20} />, {
              "aria-label": "Open",
              render: (
                <a href={item.src} target="_blank" rel="noopener noreferrer" />
              ),
            }))}
    </div>
  );
  // The other pictures in the set, the current one centred and full size.
  // The phone keeps it above its actions; desktop has it under the picture.
  const filmstrip = (
    <div
      ref={filmstripRef}
      {...stylex.props(styles.filmstrip)}
      role="group"
      aria-label="Media filmstrip"
    >
      {items.map((thumb, thumbIndex) => {
        const active = thumbIndex === index;
        return (
          <MediaButton
            key={`${thumb.src}-${thumbIndex}`}
            data-lightbox-thumb={thumbIndex}
            xstyle={styles.thumbButton}
            onClick={() => go(thumbIndex)}
            aria-label={`Show ${thumb.kind} ${thumbIndex + 1} of ${items.length}`}
            aria-current={active ? "true" : undefined}
          >
            <span
              {...stylex.props(
                styles.thumb,
                active ? styles.thumbActive : styles.thumbIdle,
              )}
            >
              {thumb.kind === "video" ? (
                <video
                  src={thumb.src}
                  muted
                  playsInline
                  preload="metadata"
                  {...stylex.props(styles.thumbMedia)}
                />
              ) : (
                <img
                  src={thumb.src}
                  alt=""
                  loading="lazy"
                  {...stylex.props(styles.thumbMedia)}
                />
              )}
            </span>
          </MediaButton>
        );
      })}
    </div>
  );

  // Comment mode swaps the tools for its one instruction until a region is
  // drawn; the card beside the region takes over from there.
  const commentHint =
    commenting && !selection ? (
      // A floating pill: an opaque lid over the page, like every other
      // control that floats over content (ui/floating-pill).
      <div {...stylex.props(floatingPill.pill, styles.hintPill)}>
        <span>Drag over the part you mean</span>
        <Button variant="ghost" size="sm" onClick={resetComment}>
          Cancel
        </Button>
      </div>
    ) : null;

  return (
    <motion.div
      ref={dialogRef}
      data-media-lightbox=""
      // Non-modal (ui/screen-layer): the session input stays live beside it.
      {...stylex.props(screenLayer.root, styles.layer)}
      role="dialog"
      tabIndex={-1}
      // Not modal while the session input stays usable beside it.
      aria-modal={composerTop !== null ? undefined : "true"}
      aria-label={LIGHTBOX_PREVIEW_LABEL[item.kind]}
      initial={useHeroTransition ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={useHeroTransition ? { opacity: 1 } : { opacity: 0 }}
      transition={
        useHeroTransition
          ? { duration: 0 }
          : { duration: 0.16, ease: "easeOut" }
      }
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div ref={scrimRef} {...stylex.props(styles.scrim)} aria-hidden />
      {/* Where you are in the set, centred on the picture rather than on
          the top bar: the bar's sides differ in width (window controls on
          the left, the actions on the right). */}
      {many && !isPhone && (
        <div {...stylex.props(styles.position)}>
          {index + 1} of {items.length}
        </div>
      )}
      <div
        // Beside the window controls, base-platform.css moves the bar's
        // left edge past them (data-lightbox-bar under html.wco).
        data-lightbox-bar=""
        {...stylex.props(
          styles.bar,
          isPhone && styles.chromeFade,
          isPhone && !chromeVisible && styles.barHidden,
        )}
        inert={isPhone && !chromeVisible ? true : undefined}
        aria-hidden={isPhone && !chromeVisible ? true : undefined}
      >
        {/* The caption reads under the picture, as on the phone, so the
            corner beside the window controls stays clear. */}
        <div />
        <div />
        <div {...stylex.props(styles.barEnd)}>
          {!isPhone && tools}
          <Button
            ref={closeRef}
            variant="glass"
            size="xl"
            icon={<IconX size={20} />}
            className={ROUND_BUTTON_LIVE}
            onClick={requestClose}
            aria-label="Close"
          />
        </div>
      </div>

      {/* Positioned, so the stage paints above the absolute scrim before it.
          A static stage only rose above it while the enter animation's
          opacity made a stacking context; a video, whose wrapper is not
          positioned the way the photo viewer's is, then sank under the
          frost once the animation settled. */}
      <div
        {...stylex.props(styles.stage, isPhone && styles.stagePhone)}
        style={
          isPhone
            ? {
                paddingTop: phoneStageInset ? phoneStagePadding : 0,
                paddingBottom: phoneStageInset ? phoneStagePadding : 0,
                transition: reduceMotion
                  ? "none"
                  : "padding 0.25s cubic-bezier(0.77, 0, 0.175, 1)",
              }
            : sidePadding
        }
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
      >
        {many && !isPhone && (
          <div {...stylex.props(styles.arrowRoom)} aria-hidden />
        )}
        <motion.div
          {...stylex.props(styles.media)}
          initial={
            useHeroTransition
              ? false
              : { opacity: 0, scale: reduceMotion ? 1 : 0.96 }
          }
          animate={{ opacity: 1, scale: 1 }}
          exit={
            useHeroTransition
              ? { opacity: 1, scale: 1 }
              : { opacity: 0, scale: reduceMotion ? 1 : 0.985 }
          }
          transition={
            useHeroTransition
              ? { duration: 0 }
              : reduceMotion
                ? { duration: 0.14, ease: "easeOut" }
                : { type: "spring", duration: 0.28, bounce: 0 }
          }
        >
          {item.kind !== "video" ? (
            <MediaLightboxViewer
              key={item.src}
              src={item.src}
              diagram={item.diagram}
              onTapBackdrop={isPhone ? togglePhoneChrome : requestClose}
              onTapMedia={
                isPhone && item.kind === "image" && !commenting
                  ? togglePhoneChrome
                  : undefined
              }
              onZoomChange={(zoomed) => {
                setImageZoomed(zoomed);
                if (isPhone && zoomed) setChromeVisible(false);
              }}
              onSwipe={
                many && !commenting
                  ? (d) => (d === 1 ? next() : prev())
                  : undefined
              }
              // Drag down to close, the way every photo viewer on a
              // phone does. The picture has already left its thumbnail
              // behind by then, so it fades out from where the finger
              // dropped it rather than flying back.
              onDismiss={
                isPhone && !commenting ? () => onClose(false) : undefined
              }
              onDragProgress={isPhone ? dragScrim : undefined}
              enterFrom={direction}
              viewTransitionName={heroTransitionName}
              commentMode={commenting}
              selection={selection}
              onSelection={(region) => {
                setSelection(region);
                setCommentError(null);
              }}
              onSelectionRect={setSelectionRect}
              annotations={annotations}
              onEditAnnotation={
                item.onRegionComment ? editAnnotation : undefined
              }
              onDeleteAnnotation={
                item.onDeleteRegionComment ? deleteAnnotation : undefined
              }
            />
          ) : (
            // The video never fills the stage, so the space beside it has to
            // close too. Without this, only the thin strip outside this
            // wrapper was a backdrop and the lightbox felt stuck.
            <div
              {...stylex.props(styles.videoStage)}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) requestClose();
              }}
            >
              <StageVideo
                key={item.src}
                src={item.src}
                startAt={item.startAt}
                corners="xxl"
                autoPlay
                lifted
              />
            </div>
          )}
        </motion.div>
        {many && !isPhone && (
          <div {...stylex.props(styles.arrowRoom)} aria-hidden />
        )}
      </div>
      {/* The page arrows sit on the window's middle, not the picture's: the
          input and caption under the picture lift it above the middle, and
          arrows riding with it read as off centre. The stage keeps their
          room with the spacers either side of the picture. */}
      {many && !isPhone && (
        <>
          <div {...stylex.props(styles.arrow, styles.arrowPrev)}>
            <Button
              variant="glass"
              size="xl"
              icon={<IconChevronLeft size={22} />}
              className={ROUND_BUTTON}
              onClick={prev}
              aria-label="Previous"
            />
          </div>
          <div {...stylex.props(styles.arrow, styles.arrowNext)}>
            <Button
              variant="glass"
              size="xl"
              icon={<IconChevronRight size={22} />}
              className={ROUND_BUTTON}
              onClick={next}
              aria-label="Next"
            />
          </div>
        </>
      )}

      {isPhone && (
        <div
          ref={phoneBottomRef}
          {...stylex.props(
            styles.phoneBottom,
            styles.chromeFade,
            !chromeVisible && styles.phoneBottomHidden,
          )}
          inert={!chromeVisible ? true : undefined}
          aria-hidden={!chromeVisible ? true : undefined}
        >
          {!commenting && (item.walkthroughLabel || caption || description) && (
            <div {...stylex.props(styles.captionBlock, styles.captionPhone)}>
              <div {...stylex.props(styles.captionRow)}>
                {caption && (
                  <div {...stylex.props(styles.caption, styles.clamp2)}>
                    {caption}
                  </div>
                )}
                {item.walkthroughLabel && (
                  <span
                    className={cn(
                      WALKTHROUGH_LABEL_CLASS,
                      WALKTHROUGH_LABEL_TONE[item.walkthroughLabel],
                    )}
                  >
                    {WALKTHROUGH_LABEL_TEXT[item.walkthroughLabel]}
                  </span>
                )}
              </div>
              {description && (
                <div {...stylex.props(styles.description, styles.clamp2)}>
                  {description}
                </div>
              )}
            </div>
          )}

          {many && filmstrip}

          {/* The comment hint floats over this row and replaces it, as the
              desktop toolbar does, so the row steps out of sight and focus. */}
          <div
            {...stylex.props(
              styles.phoneActions,
              commentHint && styles.invisible,
            )}
          >
            <div {...stylex.props(styles.startCell)}>
              {nativeShare ? (
                <Button
                  variant="ghost"
                  icon={<IconShare size={20} />}
                  onClick={saveItem}
                  disabled={saving}
                  aria-label={saving ? "Preparing image" : "Share image"}
                />
              ) : (
                <Button
                  variant="ghost"
                  icon={<IconDownload size={20} />}
                  aria-label="Download"
                  render={
                    <a href={mediaDownloadHref(item)} download={downloadName} />
                  }
                />
              )}
            </div>

            {commentable && (
              <Button
                variant="ghost"
                xstyle={styles.centerCell}
                icon={<IconMessage size={20} />}
                onClick={toggleComment}
                aria-pressed={commenting}
                aria-keyshortcuts="C"
                aria-label={
                  commenting ? "Cancel image comment" : "Comment on image"
                }
              />
            )}

            <Button
              variant="ghost"
              xstyle={styles.endCell}
              icon={
                copiedImage ? <IconCheck size={20} /> : <IconCopy size={20} />
              }
              onClick={copyImage}
              disabled={item.kind === "video"}
              aria-label={copiedImage ? "Image copied" : "Copy image"}
            />
          </div>
        </div>
      )}

      {isPhone && commentHint && (
        <div {...stylex.props(styles.phoneHint)}>{commentHint}</div>
      )}

      {commentAnchor && (
        <motion.form
          ref={commentCardRef}
          /* Fixed and placed against the region: the remark and the pixels it
					   is about read as one thing. Kept to a single row, because on a
					   phone a taller card would cover the picture it is describing. */
          {...stylex.props(
            styles.commentCard,
            // One frame of measurement before it knows which side of the
            // region it fits on. Showing it first would place it, then move it.
            !commentCardSize && styles.invisible,
          )}
          // It grows out of the corner of the region it belongs to, rather
          // than fading in beside it.
          initial={reduceMotion ? false : { opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", duration: 0.3, bounce: 0.12 }}
          style={{
            left: commentAnchor.left,
            top: commentAnchor.top,
            width: commentCardWidth,
            transformOrigin:
              commentAnchor.placement === "above" ? "bottom left" : "top left",
          }}
          onSubmit={(event) => {
            event.preventDefault();
            void sendRegionComment();
          }}
          // The whole bar is the field, the way a text input is: pressing
          // the padding beside the words puts the caret in them rather than
          // doing nothing. The buttons keep their own presses.
          onPointerDown={(event) => {
            if (
              event.target instanceof HTMLElement &&
              event.target.closest("button, textarea")
            )
              return;
            event.preventDefault();
            commentInputRef.current?.focus({ preventScroll: true });
          }}
        >
          <div {...stylex.props(styles.commentRow)}>
            <Textarea
              ref={commentInputRef}
              value={commentText}
              onChange={(event) => {
                setCommentText(event.target.value);
                fitCommentField(event.target);
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  (!event.shiftKey || Boolean(item.onRegionComment)) &&
                  !event.nativeEvent.isComposing &&
                  window.matchMedia("(hover: hover) and (pointer: fine)")
                    .matches
                ) {
                  event.preventDefault();
                  void sendRegionComment(
                    event.shiftKey && Boolean(item.onRegionComment),
                  );
                }
              }}
              rows={1}
              placeholder="What should change here?"
              // No surface of its own: the bar behind it is the input, so
              // the bare Textarea. A long remark grows the bar rather than
              // scrolling inside one line, up to the point where it would
              // start covering the picture it is about. The bar is dark
              // glass in both themes, so the ink is the scrim's.
              appearance="bare"
              xstyle={styles.commentField}
              disabled={sendingComment}
            />
            <Button
              variant="overlay"
              xstyle={styles.noShrink}
              icon={<IconX size={20} />}
              onClick={resetComment}
              disabled={sendingComment}
              aria-label="Cancel comment"
            />
            <SendButton
              type="submit"
              touch
              disabled={!commentText.trim() || sendingComment}
              aria-label={sendingComment ? "Sending comment" : "Send comment"}
            />
          </div>
          {commentError && (
            <div {...stylex.props(styles.commentError)} role="alert">
              {commentError}
            </div>
          )}
        </motion.form>
      )}

      {!isPhone && (
        <div
          className={stylex.props(styles.desktopFoot).className}
          style={{
            ...sidePadding,
            // Rests just above the input, or on the window's edge without one.
            paddingBottom:
              composerTop !== null
                ? Math.max(16, viewport.height - composerTop + 16)
                : 20,
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) requestClose();
          }}
        >
          <div {...stylex.props(styles.footColumn)}>
            {/* Where it came from and what it shows, read straight under
                the picture, the same block the phone puts there. */}
            {(item.walkthroughLabel || caption || description) && (
              <div
                {...stylex.props(styles.captionBlock, styles.captionDesktop)}
              >
                {(caption || item.walkthroughLabel) && (
                  <div {...stylex.props(styles.captionRow)}>
                    {caption && (
                      <div {...stylex.props(styles.caption, styles.truncate)}>
                        {caption}
                      </div>
                    )}
                    {item.walkthroughLabel && (
                      <span
                        className={cn(
                          WALKTHROUGH_LABEL_CLASS,
                          WALKTHROUGH_LABEL_TONE[item.walkthroughLabel],
                        )}
                      >
                        {WALKTHROUGH_LABEL_TEXT[item.walkthroughLabel]}
                      </span>
                    )}
                  </div>
                )}
                {description && (
                  <p {...stylex.props(styles.description, styles.clamp3)}>
                    {description}
                  </p>
                )}
              </div>
            )}
            {/* The rest of the set under that, the way a photo viewer's
                filmstrip runs along the bottom. Comment mode borrows the
                row for its one instruction. */}
            {commentHint ??
              (many && (
                <div {...stylex.props(styles.filmstripBox)}>{filmstrip}</div>
              ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

const styles = stylex.create({
  /** Close, the page arrows and the desktop tools are Button `glass` at
   *  `size="xl"`: frosted discs. This only lifts them over the stage. */
  roundButton: {
    position: "relative",
    zIndex: layer.sticky,
    flexShrink: 0,
  },
  live: { pointerEvents: "auto" },
  tools: {
    pointerEvents: "auto",
    display: "flex",
    alignItems: "center",
    gap: space.s6,
  },
  /** The current picture centred in the strip: half the strip less half a
   *  44px thumbnail either side. */
  filmstrip: {
    display: "flex",
    height: space.s48,
    width: "100%",
    scrollSnapType: "x mandatory",
    alignItems: "center",
    gap: space.s4,
    overflowX: "auto",
    paddingInline: lightbox.filmstripInset,
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  thumbButton: {
    display: "grid",
    width: controlHeight.touch,
    height: controlHeight.touch,
    cursor: "pointer",
    scrollSnapAlign: "center",
    placeItems: "center",
  },
  thumb: {
    display: "block",
    overflow: "hidden",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    outlineStyle: "solid",
    outlineWidth: stroke.hairline,
    outlineOffset: stroke.hairline,
    transitionProperty: {
      default: "width, height, opacity",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motionTokens.ease,
    transitionDuration: motionTokens.standard,
  },
  thumbActive: {
    height: controlHeight.touch,
    width: controlHeight.touch,
    opacity: 1,
    outlineColor: tint.fg85,
  },
  thumbIdle: {
    height: controlHeight.lg,
    width: geometry.popupRow,
    opacity: {
      default: opacity.glyphMuted,
      ":hover": { default: null, [media.hover]: opacity.secondary },
    },
    outlineColor: color.transparent,
  },
  thumbMedia: { width: "100%", height: "100%", objectFit: "cover" },
  hintPill: {
    pointerEvents: "auto",
    gap: space.s4,
    paddingRight: space.s4,
  },
  layer: { zIndex: layer.lightbox },
  /** The viewer frosts the page behind it in the page's own colour. Thin
   *  enough that the session still shows through, so the picture reads as
   *  lifted off the chat rather than opened on a blank page. */
  scrim: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    backgroundColor: tint.page55,
    WebkitBackdropFilter: lightbox.scrimBlur,
    backdropFilter: lightbox.scrimBlur,
  },
  position: {
    pointerEvents: "none",
    position: "absolute",
    top: lightbox.barTop,
    left: "50%",
    zIndex: layer.sticky,
    display: "flex",
    height: controlHeight.xl,
    translate: "-50% 0",
    alignItems: "center",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  bar: {
    pointerEvents: "none",
    position: "absolute",
    top: lightbox.barTop,
    right: lightbox.barRight,
    left: lightbox.edgeLeft,
    zIndex: layer.sticky,
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
    alignItems: "center",
    gap: space.s12,
  },
  chromeFade: {
    transitionProperty: {
      default: "opacity, transform, translate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motionTokens.ease,
    transitionDuration: motionTokens.standard,
  },
  barHidden: { translate: lightbox.barHide, opacity: 0 },
  barEnd: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    justifySelf: "end",
    gap: space.s6,
  },
  /** Positioned, so the stage paints above the absolute scrim. */
  stage: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s12,
    paddingTop: lightbox.stageTop,
    paddingBottom: space.s12,
  },
  stagePhone: { gap: 0, paddingInline: 0 },
  arrowRoom: {
    width: controlHeight.xl,
    height: controlHeight.xl,
    flexShrink: 0,
  },
  media: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    alignSelf: "stretch",
  },
  videoStage: {
    // The player's width reads the stage's height (StageVideo).
    containerType: "size",
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  arrow: {
    position: "absolute",
    top: "50%",
    zIndex: layer.sticky,
    translate: "0 -50%",
  },
  arrowPrev: { left: lightbox.edgeLeft },
  arrowNext: { right: lightbox.edgeRight },
  phoneBottom: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    zIndex: layer.sticky,
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    backgroundImage: lightbox.phoneFoot,
    paddingInline: 0,
    paddingTop: space.s32,
    paddingBottom: lightbox.phoneFootBottom,
  },
  phoneBottomHidden: {
    pointerEvents: "none",
    translate: lightbox.footHide,
    opacity: 0,
  },
  captionBlock: {
    display: "flex",
    maxWidth: "100%",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s2,
    textAlign: "center",
  },
  captionPhone: { paddingInline: space.s24 },
  captionDesktop: { paddingInline: space.s16 },
  captionRow: {
    display: "flex",
    maxWidth: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
  },
  caption: {
    maxWidth: "100%",
    minWidth: 0,
    fontSize: text.label,
    lineHeight: leading.snug,
    fontWeight: weight.medium,
    color: color.fg,
  },
  description: {
    margin: 0,
    maxWidth: "100%",
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.dim,
  },
  clamp2: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
  },
  clamp3: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  phoneActions: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    alignItems: "center",
    paddingInline: space.s20,
  },
  invisible: { visibility: "hidden" },
  startCell: { justifySelf: "start" },
  centerCell: { justifySelf: "center" },
  endCell: { gridColumn: "3", justifySelf: "end" },
  phoneHint: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: lightbox.hintBottom,
    zIndex: layer.float,
    display: "flex",
    justifyContent: "center",
    paddingInline: space.s16,
  },
  commentCard: {
    position: "fixed",
    zIndex: layer.float,
    display: "flex",
    cursor: "text",
    flexDirection: "column",
    gap: space.s4,
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.black55,
    padding: space.s6,
    boxShadow: shadow.lg,
    WebkitBackdropFilter: lightbox.commentBlur,
    backdropFilter: lightbox.commentBlur,
  },
  commentRow: { display: "flex", alignItems: "flex-end", gap: space.s4 },
  /** The bar is dark glass in both themes, so the ink is the scrim's. */
  commentField: {
    flex: 1,
    paddingInline: space.s10,
    paddingBlock: space.s8,
    lineHeight: leading.snug,
    color: { default: color.onScrim, "::placeholder": tint.white45 },
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  noShrink: { flexShrink: 0 },
  commentError: {
    paddingInline: space.s10,
    paddingBottom: space.s4,
    fontSize: text.label,
    color: color.red,
  },
  desktopFoot: {
    zIndex: layer.sticky,
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: space.s8,
  },
  footColumn: {
    display: "flex",
    width: "100%",
    maxWidth: geometry.dialog2xl,
    minWidth: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: space.s12,
  },
  filmstripBox: { width: lightbox.filmstripWidth },
});

const ROUND_BUTTON = stylex.props(styles.roundButton).className;
const ROUND_BUTTON_LIVE = stylex.props(
  styles.roundButton,
  styles.live,
).className;
