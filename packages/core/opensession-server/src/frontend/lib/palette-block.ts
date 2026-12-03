/**
 * The ```palette fence: one colour per line, rendered as a row of swatches
 * that copy their value on click. Also the one place that decides what a
 * colour is for the swatch chip a hex codespan gets (markdown.ts).
 *
 * The parser is a grammar, not the browser: a value is a colour when it
 * matches a hex form, a known colour function with a flat argument list, or
 * a CSS colour name. It never asks `CSS.supports`, so the fence resolves the
 * same way in a unit test and in the page, and the only thing that ever
 * reaches a `style` attribute is a value this grammar accepted.
 */

import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  focus,
  font,
  media,
  radius,
  space,
  text,
} from "../ui/tokens.stylex";
import { richBlock, paletteSwatchMarker } from "./blocks.stylex";
import type { FenceUpgrader } from "./fence-upgraders";
import { copyToClipboard } from "./share-link";

/**
 * A row of swatches, and a hex codespan's chip. The colours themselves are
 * the reader's, set inline from the validated value; everything around them
 * is tokens.
 */
const styles = stylex.create({
  palette: {
    display: "flex",
    flexWrap: "wrap",
    gap: { default: space.s10, [media.phone]: space.s8 },
    marginTop: space.s2,
    marginInline: 0,
    marginBottom: space.s8,
  },
  swatch: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    gap: space.s4,
    // Fits `rebeccapurple` and `#ff0080cc` on one line at the meta size;
    // three across on a phone.
    width: {
      default: richBlock.swatchWidth,
      [media.phone]: richBlock.swatchPhone,
    },
    minHeight: richBlock.touch44,
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    color: color.dim,
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  // Checkerboard under the fill so a translucent colour reads as one; the
  // hairline keeps a white or near-white tile visible on a light page.
  tile: {
    position: "relative",
    display: "block",
    height: richBlock.swatchTile,
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    boxShadow: richBlock.insetDivider,
    backgroundColor: color.page,
    backgroundImage: richBlock.checkerboard,
    backgroundSize: richBlock.checkerSize,
    backgroundPosition: richBlock.checkerPosition,
    transitionProperty: "transform",
    transitionDuration: richBlock.swatchLift,
    transitionTimingFunction: "ease",
    transform: {
      default: null,
      [stylex.when.ancestor(":hover", paletteSwatchMarker)]: richBlock.liftUp,
      [stylex.when.ancestor(":active", paletteSwatchMarker)]: "none",
    },
    // The hairline sits above the fill, so it draws on the colour's own edge.
    "::after": {
      content: '""',
      position: "absolute",
      inset: 0,
      borderRadius: "inherit",
      ["cornerShape"]: "inherit",
      boxShadow: richBlock.insetDivider,
      pointerEvents: "none",
    },
  },
  fill: { position: "absolute", inset: 0 },
  // Wrap rather than truncate: a phone has no hover for the full value, and
  // `oklch(0.7 0.16 200)` is the value someone wants to read off the swatch.
  line: {
    display: "block",
    paddingBlock: 0,
    paddingInline: space.s2,
    fontSize: text.meta,
    lineHeight: richBlock.swatchLeading,
    overflowWrap: "anywhere",
  },
  name: { color: color.fg },
  value: {
    fontFamily: font.mono,
    fontVariantNumeric: "tabular-nums",
    color: {
      default: color.faint,
      [stylex.when.ancestor(":is([data-copied])", paletteSwatchMarker)]:
        color.green,
    },
  },
  // A hex codespan's chip: sits before the text, inside the code capsule.
  chip: {
    display: "inline-block",
    width: richBlock.chipSize,
    height: richBlock.chipSize,
    marginRight: richBlock.chipGap,
    verticalAlign: richBlock.chipDrop,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    boxShadow: richBlock.insetDivider,
  },
});

/** The swatch chip a hex codespan leads with (markdown.ts). `swatch` is a
 *  value `hexSwatchColor` returned: validated and lowercased. */
export function colorChipMarkup(swatch: string): string {
  return `<span class="md-color-chip ${classString(styles.chip)}" style="background:${swatch}"></span>`;
}

export interface PaletteEntry {
  /** The colour as written, trimmed. What the swatch shows and copies. */
  value: string;
  /** Optional label, from either `#hex Name` or `Name: #hex`. */
  name: string;
}

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`. */
const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * A colour function with a flat argument list: numbers, percentages, angles,
 * `none`, a colour space name, separators. No nested parentheses, so
 * `color-mix()` and `calc()` stay out: the value is copied verbatim, and a
 * swatch should show one colour, not a computation.
 */
const COLOR_FUNCTION =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(([0-9a-z.%,/+\s-]*[0-9a-z%][0-9a-z.%,/+\s-]*)\)$/i;

/** CSS Color Level 4 named colours, plus `transparent`. */
const NAMED_COLORS = new Set(
  (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black " +
    "blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse " +
    "chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan " +
    "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta " +
    "darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen " +
    "darkslateblue darkslategray darkslategrey darkturquoise darkviolet " +
    "deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite " +
    "forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green " +
    "greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender " +
    "lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan " +
    "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink " +
    "lightsalmon lightseagreen lightskyblue lightslategray lightslategrey " +
    "lightsteelblue lightyellow lime limegreen linen magenta maroon " +
    "mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen " +
    "mediumslateblue mediumspringgreen mediumturquoise mediumvioletred " +
    "midnightblue mintcream mistyrose moccasin navajowhite navy oldlace " +
    "olive olivedrab orange orangered orchid palegoldenrod palegreen " +
    "paleturquoise palevioletred papayawhip peachpuff peru pink plum " +
    "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown " +
    "salmon sandybrown seagreen seashell sienna silver skyblue slateblue " +
    "slategray slategrey snow springgreen steelblue tan teal thistle tomato " +
    "turquoise violet wheat white whitesmoke yellow yellowgreen transparent"
  ).split(" "),
);

/** Whether `value` is a colour this block will paint and copy. */
export function isCssColor(value: string): boolean {
  return (
    HEX_COLOR.test(value) ||
    COLOR_FUNCTION.test(value) ||
    NAMED_COLORS.has(value.toLowerCase())
  );
}

/**
 * The colour a codespan gets a swatch chip for: exactly `#rrggbb` or
 * `#rrggbbaa`, lowercased, or null. Three and four digit forms are left out
 * on purpose: `#123` in a codespan is far more often an issue number or a
 * heading anchor than a colour, and a wrong chip is worse than a missing one.
 */
export function hexSwatchColor(text: string): string | null {
  return /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text)
    ? text.toLowerCase()
    : null;
}

/** A line's leading token: hex, `fn(...)`, or a bare word, up to whitespace
 *  or the end. What the prefix form (`#hex Name`) reads its colour from. */
const LEADING_TOKEN = /^(#[0-9a-f]+|[a-z]+\([^()]*\)|[a-z]+)(?=\s|$)/i;

function parseLine(line: string): PaletteEntry | null {
  const lead = LEADING_TOKEN.exec(line);
  if (lead && isCssColor(lead[1]!)) {
    return { value: lead[1]!, name: line.slice(lead[0].length).trim() };
  }
  const colon = line.indexOf(":");
  if (colon <= 0) return null;
  const name = line.slice(0, colon).trim();
  // A trailing `;` or `,` is how a colour arrives when the line was lifted
  // from a stylesheet or an object literal.
  const value = line
    .slice(colon + 1)
    .trim()
    .replace(/[;,]$/, "")
    .trim();
  return name && isCssColor(value) ? { value, name } : null;
}

/**
 * Every non-blank line as a colour, or null when any line is not one: a
 * fence with prose in it is not a palette and stays code.
 */
export function parsePalette(source: string): PaletteEntry[] | null {
  const entries: PaletteEntry[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const entry = parseLine(line);
    if (!entry) return null;
    entries.push(entry);
  }
  return entries.length ? entries : null;
}

const COPIED_LABEL = "Copied";
const COPIED_MS = 1600;
const flashTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

function flashCopied(swatch: HTMLElement, valueEl: HTMLElement, value: string) {
  const running = flashTimers.get(swatch);
  if (running) clearTimeout(running);
  swatch.dataset.copied = "";
  valueEl.textContent = COPIED_LABEL;
  flashTimers.set(
    swatch,
    setTimeout(() => {
      delete swatch.dataset.copied;
      valueEl.textContent = value;
      flashTimers.delete(swatch);
    }, COPIED_MS),
  );
}

function swatchElement({ value, name }: PaletteEntry): HTMLButtonElement {
  const swatch = document.createElement("button");
  swatch.type = "button";
  swatch.className = classString(styles.swatch, paletteSwatchMarker);
  swatch.title = `Copy ${value}`;
  swatch.setAttribute("aria-label", `Copy ${name ? `${name} ` : ""}${value}`);
  const tile = document.createElement("span");
  tile.className = classString(styles.tile);
  const fill = document.createElement("span");
  fill.className = classString(styles.fill);
  // `value` passed the grammar above: a hex, a flat colour function or a
  // colour name. Nothing else ever reaches a style.
  fill.style.background = value;
  tile.append(fill);
  const valueEl = document.createElement("span");
  valueEl.className = classString(styles.line, styles.value);
  valueEl.textContent = value;
  swatch.append(tile);
  if (name) {
    const nameEl = document.createElement("span");
    nameEl.className = classString(styles.line, styles.name);
    nameEl.textContent = name;
    swatch.append(nameEl);
  }
  swatch.append(valueEl);
  swatch.addEventListener("click", () =>
    copyToClipboard(value, () => flashCopied(swatch, valueEl, value)),
  );
  return swatch;
}

/** Source with a line that is not a colour keeps the plain code fence. */
export const paletteUpgrader: FenceUpgrader = {
  langs: ["palette"],
  async upgrade({ pre, source, root, alive }) {
    const entries = parsePalette(source);
    if (!entries || !alive() || !root.contains(pre)) return false;
    const block = document.createElement("div");
    block.className = classString(styles.palette);
    block.append(...entries.map(swatchElement));
    pre.replaceWith(block);
    return true;
  },
};
