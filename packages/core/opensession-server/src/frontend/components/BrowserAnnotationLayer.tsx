import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  layer,
  leading,
  media,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
} from "../ui/tokens.stylex";
import { annotationNote } from "../lib/workspace.stylex";
import { motion, useReducedMotion } from "motion/react";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type BrowserMark,
  type FrameRect,
  INSPECT_REQUEST,
  type InspectReply,
  type InspectedElement,
  browserCommentMessage,
  inspectReply,
  markBetween,
  markBox,
  markCenter,
} from "../lib/browser-annotation";
import { captureMarkedFrame } from "../lib/browser-annotation-capture";
import { submitPageComment } from "../lib/image-region-comment-registry";
import { anchoredCommentPosition } from "../lib/image-region-comment";
import { errorMessage } from "../lib/error-message";
import { randomUUID } from "../lib/random-uuid";
import { Button } from "../ui/button";
import { InlineAlert } from "../ui/state";
import { cn } from "../ui/cn";
import { duration } from "../ui/motion";
import { Textarea } from "../ui/input";
import { SendButton } from "../ui/send-button";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { IconX } from "./icons";

/** How long a page gets to answer an inspect request before we go without. */
const INSPECT_TIMEOUT_MS = 250;

/** Ask the framed page what is at (x, y). Null when it does not answer. */
function inspectFrame(
  frame: HTMLIFrameElement | null,
  point: { x: number; y: number },
): Promise<InspectReply | null> {
  const target = frame?.contentWindow;
  if (!target) return Promise.resolve(null);
  const id = randomUUID();
  return new Promise((resolve) => {
    const done = (reply: InspectReply | null) => {
      window.removeEventListener("message", listener);
      clearTimeout(timer);
      resolve(reply);
    };
    const listener = (event: MessageEvent) => {
      const reply = inspectReply(event, target, id);
      if (reply) done(reply);
    };
    const timer = setTimeout(() => done(null), INSPECT_TIMEOUT_MS);
    window.addEventListener("message", listener);
    target.postMessage({ type: INSPECT_REQUEST, id, ...point }, "*");
  });
}

interface Pending {
  mark: BrowserMark;
  inspected: InspectReply | null;
  view: { width: number; height: number };
  screenshot: File | null;
}

/**
 * Annotate mode over a framed page: hover names the element under the
 * pointer (when the page answers inspect requests), a click marks it or a
 * point, a drag marks an area, and the comment card sends it to the chat.
 */
export function BrowserAnnotationLayer({
  sessionId,
  url,
  frame,
  asset,
  inspect,
  capture,
  scrollBy,
  hint = "Click an element or drag an area",
  onExit,
}: {
  sessionId: string;
  /** The page's current address, as the address bar shows it. */
  url: string;
  /** The framed page, looked up when needed: kept frames live elsewhere. */
  frame?: () => HTMLIFrameElement | null;
  /** A session asset under the layer: the comment names it instead of a URL. */
  asset?: string;
  /** Read what is at a point directly, instead of asking the framed page. */
  inspect?: (
    layer: HTMLElement,
    point: { x: number; y: number },
  ) => InspectReply | null;
  /** The comment's picture, when the default window capture does not fit. */
  capture?: (layer: DOMRect, box: FrameRect) => Promise<File | null>;
  /** Scroll what is under the layer; true when it moved. */
  scrollBy?: (dx: number, dy: number) => boolean;
  hint?: string;
  onExit: () => void;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [hover, setHover] = useState<InspectedElement | null>(null);
  const [press, setPress] = useState<{
    start: { x: number; y: number };
    end: { x: number; y: number };
  } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardSize, setCardSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const hoverBusy = useRef(false);
  const reduceMotion = useReducedMotion();

  const local = (event: ReactPointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const reset = () => {
    setPending(null);
    setText("");
    setError(null);
    setCardSize(null);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    // Esc belongs to the comment layer, not the dialog or chat behind it.
    event.stopPropagation();
    if (pending && !sending) reset();
    else if (!pending) onExit();
  });
  useEffect(() => {
    // Capture phase, so Esc closes the comment before the transcript reads it
    // as the first press of a stop.
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);
  // A wheel over the layer scrolls what is under it. Native and non-passive:
  // when the page moved, the chat around it must not scroll too.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (scrollBy?.(event.deltaX, event.deltaY)) event.preventDefault();
  });
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const listener = (event: WheelEvent) => onWheel(event);
    layer.addEventListener("wheel", listener, { passive: false });
    return () => layer.removeEventListener("wheel", listener);
  }, []);
  const inspectAt = (point: { x: number; y: number }) => {
    const layer = layerRef.current;
    if (inspect) return Promise.resolve(layer ? inspect(layer, point) : null);
    return inspectFrame(frame?.() ?? null, point);
  };

  useLayoutEffect(() => {
    if (!pending) return;
    const card = cardRef.current;
    if (!card) return;
    const { width, height } = card.getBoundingClientRect();
    setCardSize((size) =>
      size?.width === width && size.height === height
        ? size
        : { width, height },
    );
  }, [pending, text, error]);
  // Focus once the card is placed: it stays hidden for its first measured
  // frame, and a hidden field cannot take focus.
  const placed = Boolean(pending && cardSize);
  useEffect(() => {
    if (placed) inputRef.current?.focus({ preventScroll: true });
  }, [placed]);

  const hoverAt = async (point: { x: number; y: number }) => {
    if (hoverBusy.current || pending) return;
    hoverBusy.current = true;
    const reply = await inspectAt(point);
    hoverBusy.current = false;
    setHover(reply?.element ?? null);
  };

  const finishPress = async (end: { x: number; y: number }) => {
    if (!press) return;
    const mark = markBetween(press.start, end);
    setPress(null);
    setHover(null);
    const layer = layerRef.current?.getBoundingClientRect();
    if (!layer) return;
    const inspected = await inspectAt(markCenter(mark));
    const box = markBox(mark, inspected?.element ?? null);
    const screenshot = await (capture ?? captureMarkedFrame)(layer, box).catch(
      () => null,
    );
    setPending({
      mark,
      inspected,
      view: { width: layer.width, height: layer.height },
      screenshot,
    });
  };

  const send = async () => {
    const typed = text.trim();
    if (!pending || !typed || sending) return;
    setSending(true);
    setError(null);
    await submitPageComment({
      sessionId,
      text: browserCommentMessage({ url, asset, ...pending, text: typed }),
      files: pending.screenshot ? [pending.screenshot] : [],
    }).then(
      () => {
        reset();
        toast("Comment sent to chat");
      },
      (failure) => setError(errorMessage(failure, "Could not send comment")),
    );
    setSending(false);
  };

  const marked: FrameRect | null = pending
    ? markBox(pending.mark, pending.inspected?.element ?? null)
    : press
      ? (() => {
          const mark = markBetween(press.start, press.end);
          return mark.kind === "area" ? mark.rect : null;
        })()
      : (hover?.rect ?? null);
  const anchor =
    pending && marked
      ? anchoredCommentPosition(
          {
            left: marked.x,
            top: marked.y,
            width: marked.width,
            height: marked.height,
          },
          cardSize ?? { width: 320, height: 52 },
          pending.view,
        )
      : null;

  return (
    <div
      ref={layerRef}
      // Over the frame, which paints from KeptFrameLayer: z-sticky lifts this
      // above it. A crosshair says the page is not live while this is up.
      {...stylex.props(styles.layer)}
      data-testid="browser-annotation-layer"
      // A dialog around the layer leaves Esc to it (ui/sheet.tsx).
      data-consumes-escape=""
      onPointerMove={(event) => {
        if (press) {
          setPress({ ...press, end: local(event) });
        } else if (event.pointerType === "mouse") {
          void hoverAt(local(event));
        }
      }}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(event) => {
        if (event.button !== 0 || event.target !== event.currentTarget) return;
        if (pending) {
          // A press outside the card while one is open dismisses it, unless
          // something is written: losing words to a stray click is worse.
          if (!text.trim() && !sending) reset();
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        const at = local(event);
        setPress({ start: at, end: at });
      }}
      onPointerUp={(event) => {
        if (press) void finishPress(local(event));
      }}
      onPointerCancel={() => setPress(null)}
    >
      {!pending && !press ? (
        <div {...stylex.props(styles.hintRow)}>
          <div {...stylex.props(styles.hint)}>{hint}</div>
        </div>
      ) : null}
      {marked ? (
        <div
          aria-hidden="true"
          {...stylex.props(
            styles.mark,
            pending || press ? styles.markActive : styles.markIdle,
          )}
          style={{
            left: marked.x,
            top: marked.y,
            width: marked.width,
            height: marked.height,
          }}
        />
      ) : null}
      {pending && anchor ? (
        <motion.form
          ref={cardRef}
          {...stylex.props(styles.note)}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", duration: duration.base, bounce: 0 }}
          style={{
            left: anchor.left,
            top: anchor.top,
            transformOrigin:
              anchor.placement === "above" ? "bottom left" : "top left",
            ...(cardSize ? null : { visibility: "hidden" }),
          }}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div {...stylex.props(styles.composeRow)}>
            <Textarea
              appearance="bare"
              ref={inputRef}
              value={text}
              rows={1}
              placeholder="What should change here?"
              aria-label="Comment"
              disabled={sending}
              onChange={(event) => {
                setText(event.target.value);
                const field = event.target;
                field.style.height = "0px";
                field.style.height = `${Math.min(field.scrollHeight, 132)}px`;
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing &&
                  window.matchMedia("(hover: hover) and (pointer: fine)")
                    .matches
                ) {
                  event.preventDefault();
                  void send();
                }
              }}
              xstyle={styles.draft}
            />
            <Tooltip label="Cancel" shortcut={["Esc"]}>
              <Button
                variant="ghost"
                icon={<IconX size={20} />}
                xstyle={styles.cancel}
                onClick={reset}
                disabled={sending}
                aria-label="Cancel comment"
              />
            </Tooltip>
            <Tooltip label="Send" shortcut={["↵"]}>
              <SendButton
                type="submit"
                touch
                disabled={!text.trim() || sending}
                aria-label={sending ? "Sending comment" : "Send comment"}
              />
            </Tooltip>
          </div>
          {error ? (
            <InlineAlert appearance="plain" xstyle={styles.error}>
              {error}
            </InlineAlert>
          ) : null}
        </motion.form>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  draft: {
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    flex: "1",
    scrollbarWidth: "none",
    paddingInline: space.s10,
    paddingBlock: space.s8,
    lineHeight: leading.snug,
    "::-webkit-scrollbar": { display: "none" },
  },
  cancel: { flexShrink: 0 },
  layer: {
    position: "absolute",
    inset: 0,
    zIndex: layer.sticky,
    cursor: "crosshair",
    touchAction: "none",
    overflow: "hidden",
    WebkitUserSelect: "none",
    userSelect: "none",
  },
  hintRow: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    top: space.s12,
    display: "flex",
    justifyContent: "center",
  },
  hint: {
    borderRadius: radius.capsule,
    backgroundColor: color.popupGlass,
    paddingInline: space.s12,
    paddingBlock: space.s6,
    fontSize: text.label,
    color: color.fg,
    boxShadow: shadow.ringMd,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.floatingRing,
    ["cornerShape"]: corner.squircle,
  },
  mark: {
    pointerEvents: "none",
    position: "absolute",
    borderRadius: radius.sm,
    borderStyle: "solid",
    borderWidth: stroke.double,
    borderColor: color.blue,
    ["cornerShape"]: corner.squircle,
  },
  note: {
    position: "absolute",
    display: "flex",
    width: annotationNote.width,
    cursor: "text",
    flexDirection: "column",
    gap: space.s4,
    borderRadius: radius.card,
    backgroundColor: color.popupGlass,
    padding: space.s6,
    boxShadow: shadow.ringMd,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.popupRing,
    ["cornerShape"]: corner.squircle,
  },
  composeRow: {
    display: "flex",
    alignItems: "flex-end",
    gap: space.s4,
  },
  error: {
    paddingInline: space.s10,
    paddingBottom: space.s4,
  },
  markActive: {
    backgroundColor: tint.blue10,
  },
  markIdle: {
    backgroundColor: tint.blue6,
  },
});
