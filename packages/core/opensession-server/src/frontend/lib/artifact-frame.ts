/**
 * The DOM half of an artifact block: the sandboxed frame, its controls
 * (Source toggle, expand) and the height grip under it. The document inside
 * the frame and the policy on it come from artifact-document.ts, which is
 * where the security lives; this file only puts that document into an
 * <iframe sandbox> and never reads out of it, except for one height read off
 * the inert probe frame described there.
 *
 * The block reads as part of the reply: no border or header, the page on
 * the transcript's own background, the controls on hover. It takes the
 * document's own height, measured at the block's width and again whenever
 * that width changes, until the reader drags the grip.
 */

import * as stylex from "@stylexjs/stylex";
import { expandIconMarkup } from "../components/icons";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  focus,
  radius,
  space,
  stroke,
} from "../ui/tokens.stylex";
import {
  ARTIFACT_DEFAULT_HEIGHT,
  ARTIFACT_PROBE_SANDBOX,
  ARTIFACT_SANDBOX,
  artifactHtmlDocument,
  artifactSvgDocument,
  clampArtifactHeight,
  svgArtifactSize,
  type ArtifactTheme,
} from "./artifact-document";
import { openBlockExpand } from "./block-expand";
import type { UpgradeRoot } from "./fence-upgraders";
import { ARTIFACT_FRAME_CLASS, FRAME_CLASS } from "./artifact-frame-class";
import { artifactMarker, richBlock } from "./blocks.stylex";
import { readHtmlTheme } from "./html-theme";

/**
 * A condition that holds wherever the block renders (inside a message), at
 * (0,2,0): it outranks base-markdown.css's `.markdown <el>` rules and ties
 * `.markdown .md-code-well` for the block's own elements, as the old
 * `.markdown .md-…` selectors did. Each use repeats a default value; it falls
 * away once those prose rules move onto marked's own elements.
 */
const PROSE = ":is(.markdown *)";

/** Hooks: `releaseArtifactBlocks` finds every block by the wrap's, the grip
 *  and the autosizer find the frame by the frame's (it is swapped on a
 *  navigation), and the code controls' placement under the block in
 *  styles/blocks.css keys on the wrap's. */
const WRAP_CLASS = "md-artifact-wrap";

/** The wrapper's wrap toggle (lib/code-copy.ts) set to unwrapped. */
const UNWRAPPED = ':is([data-wrapped="false"] *)';
const SOURCE_VIEW = ':is([data-view="source"] > *)';

/**
 * A sandboxed frame that reads as part of the reply: no border or header,
 * the page on the transcript's background, sized to its document. The
 * controls sit in a quiet row under it, never over the page: a document in a
 * frame takes the pointer, so the page around it never sees a hover there and
 * cannot reveal anything on one. Source and expand sit at the row's right,
 * beside the fence's copy controls (lib/code-copy.ts), which move down into
 * the same row. The fence's own <pre> stays inside the block, hidden, for the
 * Source view and the copy control.
 */
const styles = stylex.create({
  wrap: {
    position: "relative",
    marginTop: space.s2,
    marginInline: 0,
    marginBottom: space.s8,
    paddingBottom: {
      default: controlHeight.md,
      [richBlock.coarse]: richBlock.touch44,
    },
  },
  head: {
    position: "absolute",
    bottom: 0,
    right: {
      default: richBlock.artifactHeadEnd,
      [richBlock.coarse]: richBlock.artifactHeadEndCoarse,
    },
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    height: {
      default: controlHeight.md,
      [richBlock.coarse]: richBlock.touch44,
    },
    fontSize: richBlock.noteText,
    lineHeight: richBlock.metricFigureLeading,
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s4,
    height: {
      default: richBlock.control28,
      [richBlock.coarse]: richBlock.touch44,
    },
    paddingBlock: 0,
    paddingInline: { default: space.s8, [richBlock.coarse]: space.s12 },
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: richBlock.artifactButtonRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: "transparent",
      ":hover": color.hover,
      ':is([aria-pressed="true"])': color.hover,
    },
    color: {
      default: color.faint,
      ":hover": color.dim,
      ':is([aria-pressed="true"])': color.dim,
    },
    font: "inherit",
    fontSize: richBlock.noteText,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": richBlock.focusOffset1 },
  },
  // Square: on touch the row's padding comes back with the 44px box.
  expand: {
    width: {
      default: richBlock.control28,
      [richBlock.coarse]: richBlock.touch44,
    },
    paddingInline: { default: 0, [richBlock.coarse]: space.s12 },
    justifyContent: "center",
  },
  body: {
    position: "relative",
    display: { default: null, [SOURCE_VIEW]: "none" },
  },
  grip: {
    display: "block",
    position: "relative",
    width: "100%",
    height: { default: space.s12, [richBlock.coarse]: space.s24 },
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    cursor: "ns-resize",
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.insetOffset },
    "::after": {
      content: '""',
      position: "absolute",
      left: "50%",
      top: "50%",
      width: richBlock.grabberWidth,
      height: stroke.bar,
      marginTop: richBlock.grabberHalfHeight,
      marginRight: 0,
      marginBottom: 0,
      marginLeft: richBlock.grabberHalfWidth,
      borderRadius: radius.capsule,
      backgroundColor: color.dim,
      opacity: {
        default: richBlock.faded40,
        ":hover": richBlock.gripLit,
        ":focus-visible": richBlock.gripLit,
      },
    },
  },
  // The Source view: the fence in its own well, its first line below the
  // controls. `prose.any` outranks `.markdown pre`'s margin, as the block's own
  // rule did; a document's (`.markdown.markdown-doc pre`) still wins.
  pre: {
    display: { default: "none", [SOURCE_VIEW]: "block" },
    margin: { default: 0, [PROSE]: 0 },
    whiteSpace: { default: null, [UNWRAPPED]: "pre" },
    overflowWrap: { default: null, [UNWRAPPED]: "normal" },
  },
});

const FRAME_SELECTOR = `iframe.${FRAME_CLASS}`;
const PROBE_TIMEOUT_MS = 4000;

interface FrameSpec {
  srcdoc: string;
  label: string;
}

function readTheme(): ArtifactTheme {
  const theme = readHtmlTheme();
  return { scheme: theme.appearance, variables: theme.variables };
}

function frameSpec(source: string, lang: string): FrameSpec {
  const theme = readTheme();
  return lang === "svg"
    ? { srcdoc: artifactSvgDocument(source, theme), label: "SVG" }
    : { srcdoc: artifactHtmlDocument(source, theme), label: "Artifact" };
}

/**
 * A frame loads exactly once, with the artifact. A later load means the
 * document navigated itself, which with scripts off and every link aimed
 * at a window the sandbox refuses takes a click on a link the author
 * marked `_self`; the frame goes back to the artifact, same size, same
 * place. The grip and the dialog find the frame through its container, so
 * the swap is invisible to them.
 */
function createFrame(spec: FrameSpec): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.className = ARTIFACT_FRAME_CLASS;
  frame.title = `${spec.label} preview`;
  // The attribute is set before srcdoc so the document never loads outside
  // the sandbox.
  frame.setAttribute("sandbox", ARTIFACT_SANDBOX);
  frame.referrerPolicy = "no-referrer";
  frame.srcdoc = spec.srcdoc;
  let loaded = false;
  frame.addEventListener("load", () => {
    if (!loaded) {
      loaded = true;
      return;
    }
    const fresh = createFrame(spec);
    fresh.style.cssText = frame.style.cssText;
    if (frame.dataset.fill !== undefined) fresh.dataset.fill = "";
    frame.replaceWith(fresh);
  });
  return frame;
}

/**
 * The document's laid-out height at `width`, from a hidden probe frame: the
 * same `srcdoc` under ARTIFACT_PROBE_SANDBOX, off screen, removed once read.
 * Null when it cannot be read in time.
 */
export function measureArtifactHeight(
  srcdoc: string,
  width: number,
): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = document.createElement("iframe");
    probe.setAttribute("sandbox", ARTIFACT_PROBE_SANDBOX);
    probe.setAttribute("aria-hidden", "true");
    probe.tabIndex = -1;
    probe.referrerPolicy = "no-referrer";
    probe.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:1px;border:0;visibility:hidden;pointer-events:none`;
    let done = false;
    const finish = (height: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      probe.remove();
      resolve(height);
    };
    const timer = setTimeout(() => finish(null), PROBE_TIMEOUT_MS);
    probe.addEventListener(
      "load",
      () => {
        try {
          const root = probe.contentDocument?.documentElement;
          finish(root ? Math.ceil(root.scrollHeight) : null);
        } catch {
          finish(null);
        }
      },
      { once: true },
    );
    probe.srcdoc = srcdoc;
    document.body.append(probe);
  });
}

function button(
  className: string,
  label: string,
  html: string,
): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.title = label;
  el.setAttribute("aria-label", label);
  el.innerHTML = html;
  return el;
}

/** Drag or arrow the frame's height. The grip is a real button so it is in
 *  the tab order; pointer capture keeps a drag alive over the frame. */
function attachGrip(
  grip: HTMLButtonElement,
  body: HTMLElement,
  wrap: HTMLElement,
): void {
  const frame = () => body.querySelector<HTMLIFrameElement>(FRAME_SELECTOR);
  const height = () => frame()?.getBoundingClientRect().height ?? 0;
  const setHeight = (next: number) => {
    const el = frame();
    if (!el) return;
    el.style.height = `${clampArtifactHeight(next)}px`;
    wrap.dataset.sized = "manual";
  };
  let start: { y: number; height: number } | null = null;
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    start = { y: e.clientY, height: height() };
    grip.setPointerCapture(e.pointerId);
    wrap.dataset.resizing = "";
    e.preventDefault();
  });
  grip.addEventListener("pointermove", (e) => {
    if (!start) return;
    setHeight(start.height + (e.clientY - start.y));
  });
  const end = () => {
    start = null;
    delete wrap.dataset.resizing;
  };
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
  grip.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 120 : 40;
    if (e.key === "ArrowDown") setHeight(height() + step);
    else if (e.key === "ArrowUp") setHeight(height() - step);
    else return;
    e.preventDefault();
  });
}

/** Each block's width watcher, released by `releaseArtifactBlocks`. Keyed
 *  by object so the release can take the registry's plain root type. */
const watchers = new WeakMap<object, ResizeObserver>();

/** Stop watching every block under `root`, before its DOM is discarded. */
export function releaseArtifactBlocks(root: UpgradeRoot): void {
  for (const wrap of Array.from(root.querySelectorAll(`.${WRAP_CLASS}`))) {
    watchers.get(wrap)?.disconnect();
    watchers.delete(wrap);
  }
}

/** Fit the frame to its document at the body's width, and again whenever
 *  that width changes, until the reader sizes it by hand. */
function autoSize(
  wrap: HTMLElement,
  body: HTMLElement,
  spec: FrameSpec,
  initial: number,
) {
  let measuredAt = -1;
  let pending = 0;
  const fit = async () => {
    const width = Math.round(body.clientWidth);
    if (width <= 0 || width === measuredAt) return;
    if (wrap.dataset.sized === "manual") return;
    measuredAt = width;
    const run = ++pending;
    const height = await measureArtifactHeight(spec.srcdoc, width);
    if (run !== pending || height === null || !wrap.isConnected) return;
    if (wrap.dataset.sized === "manual") return;
    const frame = body.querySelector<HTMLIFrameElement>(FRAME_SELECTOR);
    if (frame) frame.style.height = `${clampArtifactHeight(height)}px`;
    wrap.dataset.sized = "auto";
  };
  const frame = body.querySelector<HTMLIFrameElement>(FRAME_SELECTOR);
  if (frame) frame.style.height = `${initial}px`;
  const observer = new ResizeObserver(() => void fit());
  observer.observe(body);
  watchers.set(wrap, observer);
}

/**
 * Replace `pre` with the block, keeping `pre` inside it (hidden) for the
 * Source view and the copy control.
 */
export function mountArtifactBlock(
  pre: HTMLElement,
  source: string,
  lang: string,
): void {
  const spec = frameSpec(source, lang);
  const wrap = document.createElement("div");
  wrap.className = `${WRAP_CLASS} ${classString(styles.wrap, artifactMarker)}`;
  wrap.dataset.view = "preview";
  wrap.setAttribute("role", "figure");
  wrap.setAttribute("aria-label", spec.label);

  const head = document.createElement("div");
  head.className = classString(styles.head);
  const sourceToggle = document.createElement("button");
  sourceToggle.type = "button";
  sourceToggle.className = classString(styles.button);
  sourceToggle.textContent = "Source";
  sourceToggle.setAttribute("aria-pressed", "false");
  sourceToggle.addEventListener("click", () => {
    const showing = wrap.dataset.view === "source";
    wrap.dataset.view = showing ? "preview" : "source";
    sourceToggle.setAttribute("aria-pressed", String(!showing));
  });
  const expand = button(
    classString(styles.button, styles.expand),
    `Expand ${spec.label.toLowerCase()}`,
    expandIconMarkup(16),
  );
  expand.addEventListener("click", () => {
    openBlockExpand({
      title: spec.label,
      fill: true,
      mount(host) {
        const large = createFrame(spec);
        large.dataset.fill = "";
        host.append(large);
        return () => host.replaceChildren();
      },
    });
  });
  head.append(sourceToggle, expand);

  const body = document.createElement("div");
  body.className = classString(styles.body);
  const frame = createFrame(spec);
  const grip = button(classString(styles.grip), "Resize preview", "");
  body.append(frame, grip);
  attachGrip(grip, body, wrap);

  // The block takes the fence's place first, then takes the fence in: the
  // other way round, `pre` has already left the document by the time it
  // is asked to be replaced.
  pre.replaceWith(wrap);
  pre.classList.add(...classString(styles.pre).split(" "));
  wrap.append(head, body, pre);

  // Until the probe answers, an SVG takes its declared aspect ratio and
  // anything else the default, so the first paint is already close.
  let initial = ARTIFACT_DEFAULT_HEIGHT;
  if (lang === "svg") {
    const size = svgArtifactSize(source);
    const width = body.clientWidth;
    if (size && width > 0)
      initial = clampArtifactHeight((width * size.h) / size.w);
  }
  autoSize(wrap, body, spec, initial);
}
