/**
 * The picture a person wears until they have one of their own: their initial
 * over a soft gradient in one of Josef Albers' "Homage to the Square"
 * palettes, picked by their name. It replaces a flat grey tile, which said
 * "no picture" rather than "this person".
 *
 * The gradient keeps the prints' order. The outer colours wash across the
 * tile from the top left, the next-to-inner one gathers in the top right,
 * and the innermost rises from below the bottom edge, so it sits low in the
 * frame the way his inner square does.
 *
 * The palettes were sampled from ten of the prints (outer square first),
 * then filled out with four more in the same manner so a team of a dozen
 * rarely shares one. A palette is chosen by the person's first name, the same
 * key the directory uses for logins and uploaded pictures (UserAvatar), so
 * "Kent" and "Kent de Bruin" are drawn alike. These are artwork, not theme
 * colours: like a photo, a picture keeps its colours in both appearances.
 */
const PALETTES: readonly (readonly string[])[] = [
  ["#92b8cb", "#a7a495", "#cda04d", "#f5a206"],
  ["#686866", "#7e7a77", "#778226"],
  ["#d8884d", "#df9637", "#e2a020"],
  ["#6e4c1f", "#783725", "#6c090c"],
  ["#5d7b6f", "#0c8075", "#4fa2a6", "#06905d"],
  ["#0083a4", "#845697", "#ad302e"],
  ["#e6d4ac", "#534d3d", "#37372f", "#1a1819"],
  ["#855a30", "#67717a", "#069993"],
  ["#944e35", "#885f3f", "#0a6b60", "#004a3d"],
  ["#ddcf90", "#e7e8e2", "#cacac8", "#eece2e"],
  ["#e7a3a6", "#d9636f", "#b52a43"],
  ["#2f3f7d", "#5367a8", "#e9b23c"],
  ["#a9b58f", "#d8c88a", "#e2703a"],
  ["#5a3553", "#8c4a6e", "#e08a5e"],
];

/** Ink for the initial: white, or a near-black on the light palettes,
 *  whichever stands out more from the middle of the tile. */
const INK_LIGHT = "#ffffff";
const INK_DARK = "rgb(20 20 20 / 0.82)";
/** Roughly the luminance of the dark ink over a light tile. */
const INK_DARK_LUMINANCE = 0.007;

/** FNV-1a over the lowercased first name. */
function hash(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The key a person is drawn by: their first name, lowercased. */
export function albersKey(name: string): string {
  return name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
}

export function albersPalette(name: string): readonly string[] {
  return PALETTES[hash(albersKey(name)) % PALETTES.length];
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface AvatarArt {
  /** A CSS `background-image`. */
  background: string;
  /** The initial's colour. */
  ink: string;
  /** A soft lift under a white initial, so it holds on the lighter parts
   *  of the gradient; none under dark ink, where it would muddy. */
  inkShadow: string | undefined;
}

const cache = new Map<string, AvatarArt>();

/** The gradient and ink a person is drawn with, cached per person. */
export function albersAvatar(name: string): AvatarArt {
  const key = albersKey(name);
  const hit = cache.get(key);
  if (hit) return hit;
  const palette = albersPalette(name);
  const outer = palette[0];
  const middle = palette[1];
  const inner = palette[palette.length - 1];
  const nextInner = palette[palette.length - 2];
  const fade = (c: string) => `color-mix(in oklab, ${c} 0%, transparent)`;
  const background = [
    `radial-gradient(in oklab 90% 80% at 50% 105%, ${inner} 0%, ${fade(inner)} 70%)`,
    `radial-gradient(in oklab 80% 70% at 100% 0%, ${nextInner}, ${fade(nextInner)} 75%)`,
    `linear-gradient(in oklab 160deg, ${outer}, ${middle})`,
  ].join(", ");
  // Under the letter sits mostly the middle of the outer wash, with the
  // tails of the two radials. Mix them in oklab, where lightness goes
  // roughly as the cube root of luminance.
  const lightness = (c: string) => Math.cbrt(luminance(c));
  const under =
    (0.35 * lightness(outer) +
      0.35 * lightness(middle) +
      0.1 * lightness(nextInner) +
      0.2 * lightness(inner)) **
    3;
  const whiteContrast = 1.05 / (under + 0.05);
  const darkContrast = (under + 0.05) / (INK_DARK_LUMINANCE + 0.05);
  const dark = darkContrast > whiteContrast;
  const art = {
    background,
    ink: dark ? INK_DARK : INK_LIGHT,
    inkShadow: dark ? undefined : "0 1px 2px rgb(0 0 0 / 0.16)",
  };
  cache.set(key, art);
  return art;
}
