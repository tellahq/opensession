import * as stylex from "@stylexjs/stylex";
import { useFrameSrc } from "../lib/preview-unlock";
import {
  color,
  controlHeight,
  layer,
  leading,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import {
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getKeptFrame,
  hideKeptFrame,
  keptFrameElement,
  keptFrameStepped,
  keptPageDeploying,
  loadKeptFrame,
  showKeptFrame,
  subscribeKeptFrames,
} from "../lib/kept-frames";
import {
  type FrameHistory,
  canStepFrame,
  frameEntered,
  frameLoaded,
  frameReturned,
  frameStepped,
  freshFrameHistory,
} from "../lib/frame-history";
import { useFrameFocus } from "../hooks/useFrameFocus";
import { useFrameLocation } from "../hooks/useFrameLocation";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { PageLoader } from "../ui/page-loader";
import { BrowserAnnotationLayer } from "./BrowserAnnotationLayer";
import {
  IconArrowUpRight,
  IconChevronLeft,
  IconChevronRight,
  IconMessage,
  IconRestore,
} from "./icons";

/**
 * What the person typed, as a URL the frame can load. A bare host gets https,
 * except a local one, which gets http as a browser would.
 */
export function browserAddress(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(text)
    ? text
    : `${local.test(text) ? "http" : "https"}://${text}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

interface BrowserPaneProps {
  url: string;
  /** Names the page in control labels ("Reload Simulator"). */
  name: string;
  frameTitle: string;
  /** Status to the left of the address bar. */
  leading?: ReactNode;
  /** Extra controls after the built-in ones. */
  actions?: ReactNode;
  openWindowName?: string;
  allow?: string;
  sandbox?: string;
  /**
   * Keeps the page loaded after this pane unmounts, so coming back to it
   * (another tab, another session) finds it where it was. See kept-frames.ts.
   */
  keepAliveKey?: string;
  /** The session a comment on this page goes to; enables Annotate. */
  commentSessionId?: string;
  /** In the side panel, whose open tab fills with the panel's plate rather
   *  than the page. The toolbar and loading cover take that tab's fill. */
  inPanel?: boolean;
}

/**
 * A framed page with a browser's toolbar: back and forward, reload, an
 * address bar, and a break-out to a real browser tab. Portals and preview
 * deployments share it.
 */
export function BrowserPane(props: BrowserPaneProps) {
  return props.keepAliveKey ? (
    <KeptBrowserPane {...props} keepAliveKey={props.keepAliveKey} />
  ) : (
    <OwnedBrowserPane {...props} />
  );
}

/** The frame lives and dies with this pane. */
function OwnedBrowserPane({
  url,
  name,
  frameTitle,
  leading,
  actions,
  openWindowName,
  allow,
  sandbox,
  commentSessionId,
  inPanel = false,
}: BrowserPaneProps) {
  // The frame's own navigation is cross-origin and invisible to us, so the
  // address bar tracks what this pane loaded (the given URL, or one typed in)
  // until the page reports where it went (frame-location.ts).
  const [base, setBase] = useState(url);
  const [address, setAddress] = useState(url);
  const [reported, setReported] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState(() => freshFrameHistory(0));
  const [annotating, setAnnotating] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  useFrameFocus(
    frameRef,
    () => setHistory(frameEntered),
    () => setHistory((h) => frameReturned(h, window.history.length)),
  );
  useFrameLocation(frameRef, setReported);
  const src = useFrameSrc(address);
  if (base !== url) {
    setBase(url);
    setAddress(url);
    setReported(null);
    setLoading(true);
    setHistory((h) => freshFrameHistory(h.length));
  }

  function load(next: string) {
    setAddress(next);
    setReported(null);
    setLoading(true);
    setHistory((h) => freshFrameHistory(h.length));
    setReloadNonce((nonce) => nonce + 1);
  }

  function loaded() {
    const length = window.history.length;
    setHistory((h) =>
      loading ? freshFrameHistory(length) : frameLoaded(h, length),
    );
    setLoading(false);
  }

  return (
    <div {...stylex.props(styles.pane, inPanel && styles.paneInPanel)}>
      <BrowserToolbar
        name={name}
        address={reported ?? address}
        history={history}
        onLoad={load}
        onStep={(delta, length) =>
          setHistory((h) => frameStepped(h, delta, length))
        }
        leading={leading}
        actions={actions}
        openWindowName={openWindowName}
        annotating={commentSessionId ? annotating : undefined}
        onAnnotate={setAnnotating}
      />
      <div {...stylex.props(styles.stage)}>
        {loading ? <BrowserLoading name={name} inPanel={inPanel} /> : null}
        {commentSessionId && annotating ? (
          <BrowserAnnotationLayer
            sessionId={commentSessionId}
            url={reported ?? address}
            frame={() => frameRef.current}
            onExit={() => setAnnotating(false)}
          />
        ) : null}
        {src ? (
          <iframe
            key={`${src}#${reloadNonce}`}
            ref={frameRef}
            {...stylex.props(browserStyles.frame)}
            src={src}
            title={frameTitle}
            onLoad={loaded}
            allow={allow}
            sandbox={sandbox}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The frame lives in KeptFrameLayer; this pane only marks where it goes. The
 * slot is not positioned, so the layer's frame paints over it.
 */
function KeptBrowserPane({
  url,
  name,
  frameTitle,
  leading,
  actions,
  openWindowName,
  allow,
  sandbox,
  keepAliveKey: key,
  commentSessionId,
  inPanel = false,
}: BrowserPaneProps & { keepAliveKey: string }) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [annotating, setAnnotating] = useState(false);
  const read = () => getKeptFrame(key);
  const frame = useSyncExternalStore(subscribeKeptFrames, read, read);
  useLayoutEffect(() => {
    if (!slot) return;
    return () => hideKeptFrame(key, slot);
  }, [key, slot]);
  useLayoutEffect(() => {
    if (!slot) return;
    showKeptFrame(key, { url, name, title: frameTitle, allow, sandbox }, slot);
  }, [key, slot, url, name, frameTitle, allow, sandbox]);

  const address = frame?.url === url ? (frame.location ?? frame.address) : url;
  // A newer deploy of this preview is on its way; the page reloads by itself
  // once it lands (see useReloadOnFreshDeploy). The pane's own status, when
  // it passes one, already says so.
  const readDeploying = () => keptPageDeploying(url);
  const deploying = useSyncExternalStore(
    subscribeKeptFrames,
    readDeploying,
    readDeploying,
  );

  return (
    <div {...stylex.props(styles.pane, inPanel && styles.paneInPanel)}>
      <BrowserToolbar
        name={name}
        address={address}
        history={frame?.url === url ? frame.history : undefined}
        onLoad={(next) => loadKeptFrame(key, next)}
        onStep={(delta, length) => keptFrameStepped(key, delta, length)}
        leading={
          leading ??
          (deploying ? (
            <span {...stylex.props(styles.deploying)}>Deploying…</span>
          ) : undefined)
        }
        actions={actions}
        openWindowName={openWindowName}
        annotating={commentSessionId ? annotating : undefined}
        onAnnotate={setAnnotating}
      />
      <div {...stylex.props(styles.keptStage)}>
        <div ref={setSlot} {...stylex.props(styles.slot)} />
        {commentSessionId && annotating ? (
          <BrowserAnnotationLayer
            sessionId={commentSessionId}
            url={address}
            frame={() => keptFrameElement(key)}
            onExit={() => setAnnotating(false)}
          />
        ) : null}
      </div>
    </div>
  );
}

/** The page itself, white like a browser's own canvas until it paints.
 *  KeptFrameLayer draws the kept frames with it. */
export const browserStyles = stylex.create({
  frame: {
    display: "block",
    height: "100%",
    width: "100%",
    borderStyle: "solid",
    borderWidth: 0,
    backgroundColor: color.onScrim,
  },
});

/** Covers the page until it loads, in the fill of the tab it hangs from:
 *  the page in the main tabs, the panel's plate in the side panel. */
export function BrowserLoading({
  name,
  inPanel = false,
}: {
  name: string;
  inPanel?: boolean;
}) {
  return (
    <div
      role="status"
      aria-label={`Loading ${name}`}
      {...stylex.props(styles.loading, inPanel && styles.loadingInPanel)}
    >
      <PageLoader {...stylex.props(styles.loader)} />
    </div>
  );
}

function BrowserToolbar({
  name,
  address,
  history,
  onLoad,
  onStep,
  leading,
  actions,
  openWindowName = "_blank",
  annotating,
  onAnnotate,
}: {
  name: string;
  address: string;
  history: FrameHistory | undefined;
  onLoad: (address: string) => void;
  /**
   * Records a step at the window's current `history.length`; the toolbar
   * itself moves the window's history.
   */
  onStep: (delta: -1 | 1, length: number) => void;
  leading?: ReactNode;
  actions?: ReactNode;
  openWindowName?: string;
  /** Annotate mode, or undefined when this page takes no comments. */
  annotating?: boolean;
  onAnnotate?: (on: boolean) => void;
}) {
  const phone = useIsPhone();
  const [shown, setShown] = useState(address);
  const [draft, setDraft] = useState(address);
  if (shown !== address) {
    setShown(address);
    setDraft(address);
  }
  // The frame's navigations are in the window's history, so stepping it
  // steps the frame, as the browser's own Back button would. Once the app has
  // pushed its own entries after the frame's, a step would move the app.
  const canStep = (delta: -1 | 1) =>
    !!history &&
    canStepFrame(history, delta) &&
    history.length === window.history.length;
  const step = (delta: -1 | 1) => {
    const go = canStep(delta);
    onStep(delta, window.history.length);
    if (go) window.history.go(delta);
  };

  return (
    <div {...stylex.props(styles.toolbar)}>
      {leading}
      <Button
        variant="ghost"
        size="md"
        icon={<IconChevronLeft size={20} />}
        onClick={() => step(-1)}
        disabled={!canStep(-1)}
        aria-label={`Back in ${name}`}
        title="Back"
      />
      <Button
        variant="ghost"
        size="md"
        icon={<IconChevronRight size={20} />}
        onClick={() => step(1)}
        disabled={!canStep(1)}
        aria-label={`Forward in ${name}`}
        title="Forward"
      />
      <Button
        variant="ghost"
        size="md"
        icon={<IconRestore size={20} />}
        onClick={() => onLoad(address)}
        aria-label={`Reload ${name}`}
        title="Reload"
      />
      <Input
        size="md"
        type="text"
        inputMode="url"
        enterKeyHint="go"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={`${name} address`}
        xstyle={styles.address}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => setDraft(address)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            const next = browserAddress(draft);
            setDraft(next ?? address);
            if (next) onLoad(next);
          } else if (event.key === "Escape") {
            setDraft(address);
            event.currentTarget.blur();
          }
        }}
      />
      {annotating !== undefined ? (
        <Button
          variant="ghost"
          size="md"
          icon={<IconMessage size={20} />}
          onClick={() => onAnnotate?.(!annotating)}
          aria-pressed={annotating}
          aria-label={
            annotating ? `Stop annotating ${name}` : `Annotate ${name}`
          }
          title={annotating ? "Stop annotating" : "Annotate"}
        >
          {/* Named on desktop, where the toolbar has room; an icon at phone width. */}
          {phone ? null : "Annotate"}
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="md"
        icon={<IconArrowUpRight size={20} />}
        onClick={() => window.open(address, openWindowName, "noopener")}
        aria-label={`Open ${name} in a new browser tab`}
        title="Open in browser"
      />
      {actions}
    </div>
  );
}

const styles = stylex.create({
  pane: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  paneInPanel: { backgroundColor: color.panelSurface },
  loader: { color: color.dim },
  /** The address reads quieter than the page until you edit it. */
  address: {
    minWidth: 0,
    flex: "1",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: { default: color.dim, ":focus": color.fg },
  },
  stage: {
    position: "relative",
    minHeight: 0,
    flex: 1,
    backgroundColor: color.onScrim,
  },
  deploying: {
    marginRight: space.s4,
    flexShrink: 0,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.dim,
  },
  keptStage: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  slot: {
    minHeight: 0,
    flex: 1,
    backgroundColor: color.onScrim,
  },
  loading: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    zIndex: layer.sticky,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.page,
  },
  loadingInPanel: { backgroundColor: color.panelSurface },
  toolbar: {
    display: "flex",
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s6,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s6,
  },
});
