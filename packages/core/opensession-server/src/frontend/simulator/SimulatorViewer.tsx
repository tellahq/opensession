import * as stylex from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { z } from "zod";
import {
  viewerMessageSchema,
  viewerInputSchema,
  type ViewerInput,
  type ViewerState,
} from "../../simulator-portal/protocol";
import { simulatorPointer } from "../lib/simulator-viewer";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { simulator, touchCursorMarker } from "../lib/onboarding.stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";

export function SimulatorViewer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const touchCursor = useRef<HTMLDivElement>(null);
  const socket = useRef<WebSocket | null>(null);
  const gesture = useRef<{ x: number; y: number; pointerId: number } | null>(
    null,
  );
  const pendingMove = useRef<{ x: number; y: number } | null>(null);
  const moveFrame = useRef<number | null>(null);
  const [state, setState] = useState<ViewerState>({ phase: "starting" });
  const [connected, setConnected] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let disposed = false;
    let ws: WebSocket | undefined;
    let decoding = false;
    async function connect() {
      const response = await fetch("/api/bootstrap", { signal: abort.signal });
      if (!response.ok)
        throw new Error("Could not connect to the simulator Portal");
      const bootstrap = z
        .object({ token: z.string() })
        .parse(await response.json());
      if (disposed) return;
      const url = new URL("/socket", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("token", bootstrap.token);
      url.searchParams.set("frames", "ack");
      ws = new WebSocket(url);
      socket.current = ws;
      ws.onopen = () => {
        setConnected(true);
        setError("");
      };
      ws.onclose = () => {
        if (!disposed) {
          setConnected(false);
          setHasFrame(false);
          setError("Viewer disconnected. Reconnect to continue.");
        }
      };
      ws.onerror = () => {
        if (!disposed) setError("Could not connect to the simulator Portal");
      };
      ws.onmessage = async (event: MessageEvent<unknown>) => {
        if (event.data instanceof Blob) {
          // Never queue frame decoding behind a slow or backgrounded browser.
          if (decoding || !canvas.current) return;
          decoding = true;
          try {
            const image = await createImageBitmap(event.data);
            const target = canvas.current;
            if (!disposed && target) {
              if (target.width !== image.width) target.width = image.width;
              if (target.height !== image.height) target.height = image.height;
              target.getContext("2d")?.drawImage(image, 0, 0);
              setHasFrame(true);
            }
            image.close();
          } catch {
            if (!disposed) setError("Could not decode the simulator screen");
          }
          decoding = false;
          if (!disposed && ws?.readyState === WebSocket.OPEN)
            ws.send(JSON.stringify({ type: "frame-ack" }));
          return;
        }
        const textMessage = z.string().safeParse(event.data);
        if (!textMessage.success) return;
        try {
          const message = viewerMessageSchema.parse(
            JSON.parse(textMessage.data),
          );
          if (message.type === "state") setState(message.state);
          else setError(message.message);
        } catch {
          setError("The simulator sent an invalid response");
        }
      };
    }
    void connect().catch((cause) => {
      if (!disposed)
        setError(
          cause instanceof Error ? cause.message : "Viewer connection failed",
        );
    });
    return () => {
      disposed = true;
      abort.abort();
      if (moveFrame.current !== null) cancelAnimationFrame(moveFrame.current);
      moveFrame.current = null;
      pendingMove.current = null;
      gesture.current = null;
      ws?.close();
      socket.current = null;
    };
  }, [attempt]);

  const ready = state.phase === "ready" && connected && hasFrame;
  function hideTouchCursor() {
    if (touchCursor.current) touchCursor.current.hidden = true;
    canvas.current?.removeAttribute("data-touch-cursor");
  }
  function updateTouchCursor(
    event: React.PointerEvent<HTMLCanvasElement>,
    location: { x: number; y: number } | null,
  ) {
    const cursor = touchCursor.current;
    if (!cursor) return;
    if (!ready || !location || event.pointerType !== "mouse") {
      hideTouchCursor();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    // Keep pointer motion out of React's render cycle and off the video canvas.
    cursor.style.transform = `translate3d(${event.clientX - rect.left}px, ${event.clientY - rect.top}px, 0)`;
    cursor.dataset.pressed = String((event.buttons & 1) !== 0);
    cursor.hidden = false;
    event.currentTarget.setAttribute("data-touch-cursor", "");
  }
  const hideCursorOnLifecycleChange = useEffectEvent(hideTouchCursor);
  useEffect(() => {
    if (!ready) {
      hideCursorOnLifecycleChange();
      return;
    }
    window.addEventListener("blur", hideCursorOnLifecycleChange);
    window.addEventListener("resize", hideCursorOnLifecycleChange);
    document.addEventListener("visibilitychange", hideCursorOnLifecycleChange);
    return () => {
      window.removeEventListener("blur", hideCursorOnLifecycleChange);
      window.removeEventListener("resize", hideCursorOnLifecycleChange);
      document.removeEventListener(
        "visibilitychange",
        hideCursorOnLifecycleChange,
      );
      hideCursorOnLifecycleChange();
    };
  }, [ready]);

  function send(input: ViewerInput) {
    if (!ready || socket.current?.readyState !== WebSocket.OPEN) return;
    setError("");
    socket.current.send(JSON.stringify(input));
  }
  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    if (state.phase !== "ready") return null;
    return simulatorPointer({
      clientX: event.clientX,
      clientY: event.clientY,
      rect: event.currentTarget.getBoundingClientRect(),
      width: state.width,
      height: state.height,
    });
  }

  function finishTouch(end?: { x: number; y: number } | null) {
    const active = gesture.current;
    if (!active) return;
    gesture.current = null;
    if (moveFrame.current !== null) cancelAnimationFrame(moveFrame.current);
    moveFrame.current = null;
    pendingMove.current = null;
    const location = end ?? active;
    send({ type: "touch", phase: "up", x: location.x, y: location.y });
  }

  return (
    <main {...stylex.props(styles.main)}>
      <header {...stylex.props(styles.header)}>
        <div {...stylex.props(styles.shrinkable)}>
          <h1 {...stylex.props(styles.title)}>
            {state.phase === "ready" ? state.deviceName : "iOS simulator"}
          </h1>
          <p {...stylex.props(styles.subtitle)}>
            {ready ? "Live simulator" : "Simulator Portal"}
          </p>
        </div>
        <Button
          xstyle={styles.noShrink}
          variant="ghost"
          disabled={!ready}
          onClick={() => send({ type: "home" })}
        >
          Home
        </Button>
      </header>
      <div {...stylex.props(styles.screen)}>
        <canvas
          ref={canvas}
          role="application"
          aria-label="Simulator screen. Click or swipe to interact. Type when focused."
          tabIndex={ready ? 0 : -1}
          {...stylex.props(styles.canvas)}
          onPointerEnter={(event) => updateTouchCursor(event, point(event))}
          onPointerLeave={hideTouchCursor}
          onPointerDown={(event) => {
            if (!ready || event.button !== 0 || !event.isPrimary) return;
            const start = point(event);
            if (!start) return;
            updateTouchCursor(event, start);
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            gesture.current = { ...start, pointerId: event.pointerId };
            send({ type: "touch", phase: "down", ...start });
          }}
          onPointerMove={(event) => {
            const location = point(event);
            updateTouchCursor(event, location);
            const active = gesture.current;
            if (!active || active.pointerId !== event.pointerId || !location)
              return;
            gesture.current = { ...location, pointerId: active.pointerId };
            pendingMove.current = location;
            if (moveFrame.current !== null) return;
            moveFrame.current = requestAnimationFrame(() => {
              moveFrame.current = null;
              const next = pendingMove.current;
              pendingMove.current = null;
              if (next && gesture.current)
                send({ type: "touch", phase: "move", ...next });
            });
          }}
          onPointerUp={(event) => {
            const location = point(event);
            if (gesture.current?.pointerId === event.pointerId)
              finishTouch(location);
            updateTouchCursor(event, location);
          }}
          onPointerCancel={(event) => {
            if (gesture.current?.pointerId === event.pointerId) finishTouch();
            hideTouchCursor();
          }}
          onLostPointerCapture={(event) => {
            if (gesture.current?.pointerId === event.pointerId) {
              finishTouch();
              hideTouchCursor();
            }
          }}
          onBlur={() => {
            finishTouch();
            hideTouchCursor();
          }}
          onKeyDown={(event) => {
            if (
              !ready ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.key === "Tab"
            )
              return;
            const special = viewerInputSchema.safeParse({
              type: "key",
              key: event.key,
            });
            if (special.success) {
              event.preventDefault();
              send(special.data);
            } else if (event.key.length === 1) {
              event.preventDefault();
              send({ type: "text", text: event.key });
            }
          }}
        />
        <div
          ref={touchCursor}
          hidden
          aria-hidden="true"
          data-simulator-touch-cursor
          {...stylex.props(styles.cursor, touchCursorMarker)}
        >
          <span {...stylex.props(styles.cursorDot)} />
        </div>
        {!ready ? (
          <div {...stylex.props(styles.status)} role="status">
            {state.phase === "error" ? (
              <p {...stylex.props(styles.para)}>{state.message}</p>
            ) : (
              <>
                <Spinner />
                <p {...stylex.props(styles.para)}>
                  {state.phase === "starting"
                    ? "Starting simulator…"
                    : connected
                      ? "Waiting for the screen…"
                      : "Viewer disconnected"}
                </p>
              </>
            )}
            {state.phase === "error" ? (
              <p {...stylex.props(styles.para, styles.small)}>
                Fix the setup, then restart this Portal.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      {error ? (
        <div role="alert" {...stylex.props(styles.error)}>
          {error}
        </div>
      ) : null}
      {!connected && error ? (
        <Button
          xstyle={styles.noShrink}
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          Reconnect
        </Button>
      ) : null}
      <form
        {...stylex.props(styles.form)}
        onSubmit={(event) => {
          event.preventDefault();
          if (text) {
            send({ type: "text", text });
            setText("");
          }
        }}
      >
        <Input
          className={stylex.props(styles.field).className}
          aria-label="Text to type in the simulator"
          placeholder="Type in simulator"
          disabled={!ready}
          maxLength={1_000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" disabled={!ready || !text}>
          Send
        </Button>
      </form>
    </main>
  );
}

const styles = stylex.create({
  main: {
    boxSizing: "border-box",
    display: "flex",
    height: geometry.fullHeight,
    minHeight: 0,
    flexDirection: "column",
    gap: space.s8,
    backgroundColor: color.panel,
    padding: space.s12,
    color: color.fg,
  },
  header: {
    display: "flex",
    minHeight: controlHeight.touch,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
  },
  shrinkable: { minWidth: 0 },
  title: {
    margin: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    lineHeight: leading.label,
    fontWeight: weight.medium,
  },
  subtitle: {
    margin: 0,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.dim,
  },
  noShrink: { flexShrink: 0 },
  screen: {
    position: "relative",
    minHeight: 0,
    flex: 1,
    overflow: "hidden",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
  },
  canvas: {
    display: "block",
    height: "100%",
    width: "100%",
    touchAction: "none",
    objectFit: "contain",
    outlineStyle: "none",
    cursor: { default: null, ":is([data-touch-cursor])": "none" },
  },
  cursor: {
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    left: 0,
    transitionProperty: "none",
  },
  /** The finger: a ring that shrinks and fills while pressed. */
  cursorDot: {
    display: "block",
    width: space.s24,
    height: space.s24,
    translate: "-50% -50%",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: stroke.double,
    borderColor: tint.fg80,
    backgroundColor: {
      default: tint.panel25,
      [stylex.when.ancestor(':is([data-pressed="true"])', touchCursorMarker)]:
        tint.fg30,
    },
    boxShadow: simulator.cursorRing,
    transitionProperty: "none",
    scale: {
      default: null,
      [stylex.when.ancestor(':is([data-pressed="true"])', touchCursorMarker)]:
        simulator.pressedScale,
    },
  },
  status: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s12,
    backgroundColor: color.page,
    padding: space.s16,
    textAlign: "center",
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.dim,
  },
  para: { margin: 0 },
  small: { fontSize: text.label, lineHeight: leading.small },
  error: {
    flexShrink: 0,
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.dim,
  },
  form: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingBottom: geometry.safeBottom,
  },
  field: { minWidth: 0, flex: 1 },
});
