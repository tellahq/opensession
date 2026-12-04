/**
 * The ```compare fence: two stills, three ways to look at them.
 *
 * The server writes the fence for an `OPENSESSION_COMPARE: /a.png /b.png`
 * line (server/transcript-media.ts placeMediaMarkers), so a client without
 * this upgrader reads two links and a caption. Here the fence becomes the
 * comparison a GitHub image diff offers, with a switch beside the caption:
 *
 * - 2-up: both stills side by side, each opening the gallery on click.
 * - Swipe: the before still underneath, the after still clipped to the right
 *   of a divider, and a native range input laid over the whole thing. The
 *   input is what makes it work everywhere without a pointer handler of its
 *   own: a drag or a tap anywhere moves it, arrow keys move it, a finger
 *   moves it, and it carries the accessible name and value.
 * - Onion skin: the after still laid over the before at an opacity set by a
 *   second range under the stills.
 *
 * The view is one per-user preference (user-pref.ts), not one per block:
 * whoever prefers dragging a divider picks Swipe once and every comparison
 * after that opens the same way. The pref is created on the first build
 * rather than at import, so this module stays inert in a test without a
 * window and in the copy control that imports the registry.
 *
 * A touch screen gets no switch and always 2-up: a divider under a finger
 * fights the transcript's scroll and hides what it is dragged over, while
 * two whole stills, stacked at phone width, are each a large tap into the
 * gallery. The switch on a pointer device is a quiet row beside the
 * caption that shows on hover or focus, since 2-up already shows everything.
 */

import {
  chevronsLeftRightIconMarkup,
  expandIconMarkup,
} from "../components/icons";
import * as stylex from "@stylexjs/stylex";
import { classString, type Styles } from "../ui/sx";
import {
  color,
  corner,
  focus,
  media,
  motion,
  controlHeight,
  leading,
  radius,
  space,
  weight,
} from "../ui/tokens.stylex";
import { compareMarker, richBlock } from "./blocks.stylex";
import { mediaStyles } from "./markdown-classes";
import type { FenceUpgrader } from "./fence-upgraders";
import { applyMediaSize, mediaSizeFromSrc } from "./media-size";
import {
  MISSING_STILL_ATTR,
  showMissingStill,
  stillFailed,
} from "./missing-still";
import { isTouchPrimary } from "./platform";
import * as UserPrefs from "./user-pref";

/**
 * A condition that holds wherever the block renders (inside a message), at
 * (0,2,0): it outranks base-markdown.css's `.markdown img` for the stills, as
 * the old `.md-compare .md-compare-img` selector did. It falls away once that
 * prose rule moves onto marked's own images.
 */
const PROSE = ":is(.markdown *)";
/** Inside an opened `.md` document. Its prose list, item and picture values
 *  outranked the block's own here, so they still do. A selector string, not
 *  a const: StyleX takes a `:is()` condition only as a literal key. */
const DOC = ":is(.markdown-doc *)";
/** The same for a still in 2-up, at (0,3,0) so it outranks `PROSE`. */
const PROSE_TWO_UP = ':is(.markdown [data-mode="two-up"] *)';

export interface CompareSpec {
  before: string;
  after: string;
  caption?: string;
}

/** A root-relative path (the `/media?path=` form the server writes) or an
 *  http(s) URL. Nothing else is a still we should load. */
const SRC_RE = /^(?:\/|https?:\/\/)\S+$/;

/**
 * `before: <src>` and `after: <src>`, one per line, in either order, plus an
 * optional `caption: <text>`. Anything else on a line, or a missing half,
 * keeps the fence as code.
 */
export function parseCompareFence(source: string): CompareSpec | null {
  let before: string | undefined;
  let after: string | undefined;
  let caption: string | undefined;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(before|after|caption):\s*(.*)$/i.exec(line);
    if (!m) return null;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "caption") {
      caption = value || undefined;
      continue;
    }
    if (!SRC_RE.test(value)) return null;
    if (key === "before") before = value;
    else after = value;
  }
  return before && after ? { before, after, caption } : null;
}

/** The block's classes (styles/blocks/compare.css). */
/**
 * The figure carries `data-mode`, one of the three views on the switch
 * beside the caption; the styles without a mode are Swipe, and 2-up and Onion
 * skin override them. A touch screen is always 2-up and has no switch.
 *
 * Swipe: the before still is in flow and sizes the box; the after still lies
 * over it, clipped to the right of the divider. `--p` is the divider's
 * position in percent, set by the range input that covers the whole box and
 * is the only thing there that takes input.
 *
 * 2-up: both stills whole, side by side (stacked on a phone), each under its
 * pill. The box stops being a well: the stills carry their own corners and
 * each takes the click into the gallery (MediaLightbox.tsx), so the divider,
 * the range and the expand button have nothing to do and go.
 *
 * Onion skin: the after still lies whole over the before at `--blend`
 * percent opacity, set by the range in the bar. Nothing covers the stills,
 * so a click on the box opens the after still in the gallery. The pills go:
 * the range's own Before and After say which end is which.
 */
const styles = stylex.create({
  wrap: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    gridTemplateAreas: '"box box" "blend blend" "caption modes"',
    alignItems: "center",
    columnGap: space.s12,
    marginTop: space.s2,
    marginInline: 0,
    marginBottom: space.s8,
  },
  box: {
    "--p": "50",
    "--blend": "50",
    "--pos": "calc(var(--p) * 1%)",
    gridArea: "box",
    position: "relative",
    display: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "grid",
    },
    gridTemplateColumns: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: {
        default: "minmax(0, 1fr) minmax(0, 1fr)",
        [media.phone]: "minmax(0, 1fr)",
      },
    },
    gridTemplateAreas: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: {
        default: '"label-before label-after" "before after"',
        [media.phone]: '"label-before" "before" "label-after" "after"',
      },
    },
    rowGap: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        space.s6,
    },
    columnGap: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        space.s8,
    },
    width: {
      default: "fit-content",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "auto",
    },
    maxWidth: "100%",
    overflow: {
      default: "hidden",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "visible",
    },
    borderRadius: {
      default: richBlock.mediaRadius,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: 0,
    },
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.panel,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "transparent",
    },
    userSelect: "none",
    WebkitUserSelect: "none",
    outline: {
      default: null,
      ":has(> input:focus-visible)": richBlock.focusAccent,
    },
    outlineOffset: {
      default: null,
      ":has(> input:focus-visible)": focus.offset,
    },
    // A transcript image's edge would double up where the after still shows
    // over the before, so the box draws one over both instead.
    "::after": {
      content: '""',
      display: {
        default: null,
        [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
          "none",
      },
      position: "absolute",
      inset: 0,
      borderRadius: "inherit",
      ["cornerShape"]: "inherit",
      boxShadow: richBlock.mediaEdgeInset,
      pointerEvents: "none",
    },
  },
  // Stills whose pixel size the server read (lib/media-size.ts) hold their
  // boxes before they load: the swipe box takes the width the before still
  // will, and each still keeps its ratio, so the block does not grow from
  // nothing when the files arrive.
  boxSized: {
    width: {
      default: richBlock.sizedStill,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "auto",
    },
  },
  // A transcript image's cap (`.markdown img`, 360px) has always outranked
  // this block's own, so the stills keep it; its corner and inset edge
  // offset too.
  img: {
    display: "block",
    justifySelf: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "start",
    },
    maxWidth: "100%",
    // A document lets a picture run its natural height.
    maxHeight: { default: richBlock.stillCap, [DOC]: "none" },
    height: "auto",
    // Outranks `.markdown img`'s 6px, as the block's own rule did.
    margin: { default: 0, [PROSE]: 0 },
    borderRadius: richBlock.mediaRadius,
    ["cornerShape"]: corner.squircle,
    // Swipe and onion draw no edge of their own (the box draws one over
    // both stills); 2-up gives each still the media edge. Inside a message
    // both outrank `.markdown img`'s edge.
    outlineWidth: {
      default: 0,
      [PROSE]: 0,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        richBlock.mediaEdgeWidth,
      [PROSE_TWO_UP]: richBlock.mediaEdgeWidth,
    },
    outlineStyle: {
      default: "none",
      [PROSE]: "none",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "solid",
      [PROSE_TWO_UP]: "solid",
    },
    outlineColor: {
      default: "currentColor",
      [PROSE]: "currentColor",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        richBlock.mediaEdge,
      [PROSE_TWO_UP]: richBlock.mediaEdge,
    },
    outlineOffset: richBlock.mediaEdgeOffset,
    backgroundColor: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        color.panel,
    },
    pointerEvents: {
      default: "none",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "auto",
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]: "auto",
    },
    cursor: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "zoom-in",
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]:
        "zoom-in",
    },
  },
  imgSized: { aspectRatio: "var(--media-w) / var(--media-h)" },
  before: {
    gridArea: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "before",
    },
  },
  beforeSized: {
    width: {
      default: "100%",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        richBlock.sizedStill,
    },
  },
  after: {
    gridArea: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "after",
    },
    position: {
      default: "absolute",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "static",
    },
    inset: 0,
    width: {
      default: "100%",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "auto",
    },
    objectFit: {
      default: "cover",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "contain",
    },
    clipPath: {
      default: "inset(0 0 0 var(--pos))",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "none",
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]: "none",
    },
    opacity: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]:
        "calc(var(--blend) / 100)",
    },
  },
  afterSized: {
    width: {
      default: "100%",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        richBlock.sizedStill,
    },
  },
  // The Before/After pill: panel fill under a red or green tint and the same
  // ink, opaque so it reads on a white screenshot and a dark one alike. The
  // text box is trimmed to the cap height and the baseline, so the word sits
  // in the optical middle of the pill whatever the font's line metrics are.
  label: {
    display: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]: "none",
    },
    position: {
      default: "absolute",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "static",
    },
    justifySelf: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "start",
    },
    bottom: space.s8,
    paddingBlock: {
      default: space.s2,
      [richBlock.textBoxTrim]: space.s6,
    },
    paddingInline: space.s8,
    textBox: { default: null, [richBlock.textBoxTrim]: richBlock.capTrim },
    borderRadius: radius.capsule,
    fontSize: {
      default: richBlock.text11,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: {
        default: richBlock.text11,
        [media.phone]: richBlock.noteText,
      },
    },
    fontWeight: weight.strong,
    lineHeight: leading.box16,
    pointerEvents: "none",
  },
  // Each label fades as the divider reaches it, so it never sits on the
  // other still. Unitless maths on --p: fully shown 6 points away, gone at
  // the edge.
  labelBefore: {
    gridArea: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "label-before",
    },
    left: space.s8,
    backgroundImage: richBlock.redWash,
    backgroundColor: color.panel,
    color: color.red,
    opacity: {
      default: "clamp(0, calc((var(--p) - 10) / 6), 1)",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: 1,
    },
  },
  labelAfter: {
    gridArea: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "label-after",
    },
    right: space.s8,
    marginTop: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: {
        default: null,
        [media.phone]: space.s10,
      },
    },
    backgroundImage: richBlock.greenWash,
    backgroundColor: color.panel,
    color: color.green,
    opacity: {
      default: "clamp(0, calc((90 - var(--p)) / 6), 1)",
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]: 1,
    },
  },
  divider: {
    display: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "none",
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]: "none",
    },
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "var(--pos)",
    width: space.s2,
    marginLeft: richBlock.dividerHalf,
    backgroundColor: color.page,
    pointerEvents: "none",
  },
  handle: {
    position: "absolute",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    display: "grid",
    placeItems: "center",
    width: controlHeight.lg,
    height: controlHeight.lg,
    borderRadius: radius.capsule,
    backgroundColor: color.page,
    color: color.fg,
    boxShadow: richBlock.lineRing,
  },
  // The stills read through the input: it is invisible but it is the hit
  // target, so a press anywhere jumps the divider there and drags it on. The
  // thumb is a hairline so the divider sits where the finger is; a wide
  // thumb would drift from it toward the edges.
  range: {
    display: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "none",
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]: "none",
    },
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    margin: 0,
    padding: 0,
    opacity: 0,
    cursor: "ew-resize",
    appearance: "none",
    WebkitAppearance: "none",
    backgroundColor: "transparent",
    touchAction: "pan-y",
    "::-webkit-slider-thumb": {
      WebkitAppearance: "none",
      width: space.s2,
      height: "100%",
    },
    "::-moz-range-thumb": {
      width: space.s2,
      height: "100%",
      borderWidth: 0,
      borderStyle: "none",
      borderRadius: 0,
    },
  },
  // 2-up already shows everything, so the expand button goes.
  expand: {
    display: {
      default: null,
      [stylex.when.ancestor(':is([data-mode="two-up"])', compareMarker)]:
        "none",
    },
  },
  caption: { gridArea: "caption" },
  // A quiet row of words at the end of the caption line. Where there is a
  // hover it shows only while the pointer is over the comparison or keyboard
  // focus is inside it.
  modes: {
    gridArea: "modes",
    // With a still missing there is nothing to swipe or blend.
    display: {
      default: "inline-flex",
      [stylex.when.ancestor(":is([data-missing-still])", compareMarker)]:
        "none",
    },
    justifySelf: "end",
    gap: space.s2,
    marginTop: space.s6,
    fontFamily: richBlock.sans,
    fontSize: richBlock.text11,
    opacity: {
      default: null,
      [media.hover]: {
        default: 0,
        [stylex.when.ancestor(":hover", compareMarker)]: 1,
        [stylex.when.ancestor(":is([data-focus-visible])", compareMarker)]: 1,
      },
    },
    transitionProperty: {
      default: null,
      [media.hover]: { default: "opacity", [media.reducedMotion]: "none" },
    },
    transitionDuration: { default: null, [media.hover]: motion.micro },
    transitionTimingFunction: { default: null, [media.hover]: motion.ease },
  },
  mode: {
    minHeight: richBlock.modeHeight,
    paddingBlock: richBlock.hairlinePad,
    paddingInline: space.s6,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: richBlock.caretRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: "transparent",
      ':is([aria-pressed="true"])': color.hover,
    },
    color: {
      default: color.faint,
      ":hover": color.fg,
      ':is([aria-pressed="true"])': color.fg,
    },
    font: "inherit",
    fontWeight: weight.medium,
    whiteSpace: "nowrap",
    cursor: "pointer",
    transitionProperty: "background, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  // Onion skin's blend range sits under the stills; on a narrow column it
  // takes the full width.
  blend: {
    gridArea: "blend",
    display: {
      default: "none",
      [stylex.when.ancestor(':is([data-mode="onion"])', compareMarker)]: "flex",
    },
    alignItems: "center",
    gap: space.s8,
    maxWidth: { default: richBlock.blendMax, [media.phone]: "none" },
    marginTop: space.s6,
    color: color.dim,
    fontFamily: richBlock.sans,
    fontSize: richBlock.text11,
    fontWeight: weight.medium,
  },
  // A still that will not load leaves its tile in the still's grid cell;
  // the figure is held in 2-up meanwhile (`syncMissing`).
  missingBefore: { gridArea: "before", justifySelf: "start" },
  missingAfter: { gridArea: "after", justifySelf: "start" },
  blendBefore: { color: color.red },
  blendAfter: { color: color.green },
  blendRange: {
    flex: "1",
    minWidth: richBlock.blendRangeMin,
    margin: 0,
    accentColor: color.accent,
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
});

/** Hooks: the gallery (media-lightbox-gallery.ts, MediaLightbox.tsx) finds
 *  a comparison's box and stills by these, and `applyMode` finds every
 *  figure and its switch by the wrap's and the mode button's. */
export const COMPARE_CLASS = "md-compare";
export const COMPARE_AFTER_CLASS = "md-compare-after";
export const COMPARE_IMAGE_CLASS = "md-compare-img";

export type CompareMode = "two-up" | "swipe" | "onion";

/** The switch's options, in the order GitHub lists them. */
export const COMPARE_MODES: readonly { value: CompareMode; label: string }[] = [
  { value: "two-up", label: "2-up" },
  { value: "swipe", label: "Swipe" },
  { value: "onion", label: "Onion skin" },
];

/** 2-up, as on GitHub: the whole of both stills is on screen at once, so a
 *  reader who has never met the switch still sees everything. */
export const DEFAULT_COMPARE_MODE: CompareMode = "two-up";

export const COMPARE_MODE_CHANGE_EVENT = "opensession-compare-mode-changed";

/** A stored value back to a mode, or null when it is not one. */
export function decodeCompareMode(
  raw: string | null | undefined,
): CompareMode | null {
  return COMPARE_MODES.find((mode) => mode.value === raw)?.value ?? null;
}

/** The view a block shows: the preference, except on a touch screen, where
 *  only 2-up works under a finger. */
export function effectiveCompareMode(
  mode: CompareMode,
  touch: boolean,
): CompareMode {
  return touch ? "two-up" : mode;
}

let pref: UserPrefs.UserPref<CompareMode> | null = null;

function compareModePref(): UserPrefs.UserPref<CompareMode> {
  if (pref) return pref;
  pref = UserPrefs.makeUserPref<CompareMode>({
    localKey: "opensession-compare-mode",
    prefKey: "compare-mode",
    changeEvent: COMPARE_MODE_CHANGE_EVENT,
    defaultValue: DEFAULT_COMPARE_MODE,
    decode: decodeCompareMode,
    encode: (mode) => mode,
  });
  // One listener for every block on the page, rather than one per block
  // that outlives the DOM it was built for: a switch in one comparison
  // flips the others too, the way one preference should.
  pref.onChanged(() => {
    const mode = compareModePref().get();
    for (const figure of Array.from(
      document.querySelectorAll<HTMLElement>(".md-compare-wrap"),
    ))
      applyMode(figure, mode);
  });
  return pref;
}

function applyMode(figure: HTMLElement, preferred: CompareMode): void {
  // A comparison missing a still shows what it has side by side: a divider
  // or a blend over a blank half compares nothing.
  const mode = figure.hasAttribute(MISSING_ATTR)
    ? "two-up"
    : effectiveCompareMode(preferred, isTouchPrimary);
  figure.dataset.mode = mode;
  for (const button of Array.from(
    figure.querySelectorAll<HTMLElement>(".md-compare-mode"),
  ))
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
}

/** On a figure while one of its stills will not load. */
const MISSING_ATTR = "data-missing-still";

function syncMissing(figure: HTMLElement): void {
  figure.toggleAttribute(
    MISSING_ATTR,
    figure.querySelector(`img[${MISSING_STILL_ATTR}]`) !== null,
  );
  applyMode(figure, compareModePref().get());
}

/** Watch a still for a failed load and stand the missing tile in for it. */
function watchStill(
  figure: HTMLElement,
  img: HTMLImageElement,
  area: Styles,
): void {
  const missing = () => {
    showMissingStill(img, {
      hide: img,
      className: classString(area),
      onRecovered: () => syncMissing(figure),
    });
    syncMissing(figure);
  };
  img.addEventListener("error", missing);
  if (stillFailed(img)) missing();
}

const DEFAULT_POSITION = 50;

function dividerValueText(position: number): string {
  return `${Math.round(position)}% before`;
}

function blendValueText(blend: number): string {
  return `${Math.round(blend)}% after`;
}

/** A 0 to 100 range that writes its value to `property` on `box` and reads
 *  it back through `valueText` for assistive tech. */
function rangeInput(
  box: HTMLElement,
  property: string,
  className: string,
  label: string,
  valueText: (value: number) => string,
): HTMLInputElement {
  const range = document.createElement("input");
  range.type = "range";
  range.className = className;
  range.min = "0";
  range.max = "100";
  // One percent per arrow key: fine enough to line the divider up with a
  // detail, coarse enough that a keyboard gets across in a hundred presses
  // rather than two hundred (Home and End jump to either end).
  range.step = "1";
  range.value = String(DEFAULT_POSITION);
  range.setAttribute("aria-label", label);
  range.setAttribute("aria-valuetext", valueText(DEFAULT_POSITION));
  box.style.setProperty(property, String(DEFAULT_POSITION));
  range.addEventListener("input", () => {
    const value = Number(range.value);
    box.style.setProperty(property, String(value));
    range.setAttribute("aria-valuetext", valueText(value));
  });
  return range;
}

/** The view switch, set beside the caption. */
function buildModes(): HTMLElement {
  const modes = document.createElement("div");
  modes.className = classString(styles.modes);
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "View");
  for (const { value, label } of COMPARE_MODES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `md-compare-mode ${classString(styles.mode)}`;
    button.dataset.mode = value;
    button.textContent = label;
    button.addEventListener("click", () => compareModePref().set(value));
    modes.append(button);
  }
  return modes;
}

/** Onion skin's blend range, under the stills while that view is on. */
function buildBlend(box: HTMLElement): HTMLElement {
  const blend = document.createElement("div");
  blend.className = classString(styles.blend);
  const blendBefore = document.createElement("span");
  blendBefore.className = classString(styles.blendBefore);
  blendBefore.textContent = "Before";
  const blendAfter = document.createElement("span");
  blendAfter.className = classString(styles.blendAfter);
  blendAfter.textContent = "After";
  blend.append(
    blendBefore,
    rangeInput(
      box,
      "--blend",
      classString(styles.blendRange),
      "Blend before and after",
      blendValueText,
    ),
    blendAfter,
  );
  return blend;
}

/** The block as DOM. Thin on purpose: the grammar above is the tested part. */
function buildCompare(spec: CompareSpec): HTMLElement {
  const figure = document.createElement("figure");
  figure.className = `md-compare-wrap ${classString(styles.wrap, compareMarker)}`;
  // Stills the server measured hold their boxes before they load
  // (lib/media-size.ts); the before still also sizes the swipe box.
  const beforeSize = mediaSizeFromSrc(spec.before);
  const afterSize = mediaSizeFromSrc(spec.after);
  const box = document.createElement("div");
  box.className = `${COMPARE_CLASS} ${classString(styles.box, beforeSize && styles.boxSized)}`;

  const before = document.createElement("img");
  before.className = `${COMPARE_IMAGE_CLASS} ${classString(
    styles.img,
    styles.before,
    beforeSize && styles.imgSized,
    beforeSize && styles.beforeSized,
  )}`;
  before.src = spec.before;
  before.alt = "Before";
  before.loading = "lazy";
  before.draggable = false;
  const after = document.createElement("img");
  after.className = `${COMPARE_IMAGE_CLASS} ${COMPARE_AFTER_CLASS} ${classString(
    styles.img,
    styles.after,
    afterSize && styles.imgSized,
    afterSize && styles.afterSized,
  )}`;
  after.src = spec.after;
  after.alt = "After";
  after.loading = "lazy";
  after.draggable = false;

  const labelBefore = document.createElement("span");
  labelBefore.className = classString(styles.label, styles.labelBefore);
  labelBefore.textContent = "Before";
  const labelAfter = document.createElement("span");
  labelAfter.className = classString(styles.label, styles.labelAfter);
  labelAfter.textContent = "After";

  const divider = document.createElement("div");
  divider.className = classString(styles.divider);
  divider.setAttribute("aria-hidden", "true");
  const handle = document.createElement("span");
  handle.className = classString(styles.handle);
  handle.innerHTML = chevronsLeftRightIconMarkup();
  divider.append(handle);

  const range = rangeInput(
    box,
    "--p",
    classString(styles.range),
    "Compare before and after",
    dividerValueText,
  );

  // In Swipe the stills sit under the range, so the button is the way into
  // the lightbox (MediaLightbox.tsx opens the after still through
  // lightboxBlockMediaFor). It comes after the input in the DOM so it wins
  // the hit test. 2-up hides it: there the stills take the click themselves.
  const expand = document.createElement("button");
  expand.type = "button";
  expand.className = `md-diagram-expand ${classString(
    mediaStyles.expand,
    mediaStyles.expandDiagram,
    styles.expand,
  )}`;
  expand.dataset.mdExpand = "compare";
  expand.title = "Expand";
  expand.setAttribute("aria-label", "Expand");
  expand.innerHTML = expandIconMarkup();

  if (beforeSize) {
    applyMediaSize(before, beforeSize);
    applyMediaSize(box, beforeSize);
  }
  if (afterSize) applyMediaSize(after, afterSize);

  box.append(before, after, labelBefore, labelAfter, divider, range, expand);
  figure.append(box);
  if (!isTouchPrimary) figure.append(buildBlend(box), buildModes());
  if (spec.caption) {
    const caption = document.createElement("figcaption");
    caption.className = `md-figcaption ${classString(
      mediaStyles.figcaption,
      styles.caption,
    )}`;
    caption.textContent = spec.caption;
    figure.append(caption);
  }
  // Keyboard focus anywhere in the comparison shows the switch. Flagged on
  // the figure from here rather than read with `:has(:focus-visible)`, which
  // Chrome cannot scope (styles/has-selectors.test.ts).
  figure.addEventListener("focusin", (event) => {
    const visible =
      event.target instanceof Element && event.target.matches(":focus-visible");
    figure.toggleAttribute("data-focus-visible", visible);
  });
  figure.addEventListener("focusout", () =>
    figure.removeAttribute("data-focus-visible"),
  );
  applyMode(figure, compareModePref().get());
  watchStill(figure, before, styles.missingBefore);
  watchStill(figure, after, styles.missingAfter);
  return figure;
}

export const compareUpgrader: FenceUpgrader = {
  langs: ["compare"],
  async upgrade({ pre, source, root, alive }) {
    const spec = parseCompareFence(source);
    if (!spec || !alive() || !root.contains(pre)) return false;
    pre.replaceWith(buildCompare(spec));
    return true;
  },
};
