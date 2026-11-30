/**
 * The picture a person wears until they have one of their own: nested
 * squares after Josef Albers' "Homage to the Square", with their initial
 * set in white in the innermost one. It replaces a flat grey tile, which
 * said "no picture" rather than "this person".
 *
 * The palettes keep the prints' manner, three or four related colours
 * stepping inward, but in clean colours that all hold a white letter, so
 * none of them reads as muddy beside a photo. A palette is chosen by the
 * person's first name, the same key the directory uses for logins and
 * uploaded pictures (UserAvatar), so "Kent" and "Kent de Bruin" are drawn
 * alike. These are artwork, not theme colours: like a photo, a picture
 * keeps its colours in both appearances.
 */
const PALETTES: readonly (readonly string[])[] = [
  ["#f2a33a", "#e8762c", "#d4502a", "#b8321f"],
  ["#8fb3e8", "#5a85d6", "#3a5fc0", "#24409a"],
  ["#6fcdbf", "#2a9d8f", "#1a7268"],
  ["#f4a6b8", "#e06a8c", "#b8325e"],
  ["#bba6e6", "#8c6ad1", "#5d3ea8"],
  ["#a8d08f", "#5a9e5f", "#2a6e44"],
  ["#f59a7e", "#e0503a", "#a8231f"],
  ["#0083a4", "#845697", "#ad302e"],
  ["#f2c14e", "#e98a3c", "#3a4fa0"],
  ["#f3b58a", "#d9708a", "#7a3a78"],
  ["#e8b04a", "#c96a30", "#8a2e1e"],
  ["#86d4e3", "#2fa3c4", "#17628f"],
  ["#f6a37f", "#ef6f5c", "#1f7f86"],
  ["#e07a52", "#b23b2c", "#6a1a20"],
];

/** The innermost square's side, by how many squares are nested. Four leave
 *  the inner one at 16 of 40, three at 18, as in the prints. */
function innerSide(squares: number): number {
  return squares === 3 ? 18 : 16;
}
const CANVAS = 40;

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

/** Where square `k` (0 is the outer one) sits, in canvas units. */
function square(palette: readonly string[], k: number) {
  const n = palette.length;
  const step = (CANVAS - innerSide(n)) / (2 * (n - 1));
  // A third of each step's vertical gap goes under the square, the rest
  // over it: 1.5 units above for every 1 at the side, 0.5 below.
  return { x: step * k, y: 1.5 * step * k, size: CANVAS - 2 * step * k };
}

/** The squares as SVG, outer first. */
export function albersSvg(name: string): string {
  const palette = albersPalette(name);
  const rects = palette.map((fill, k) => {
    const { x, y, size } = square(palette, k);
    return `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${fill}"/>`;
  });
  // A whisper of light from above, so the print reads as a surface rather
  // than a flat swatch beside photos.
  const sheen =
    '<linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" shape-rendering="crispEdges"><defs>${sheen}</defs>${rects.join("")}<rect width="${CANVAS}" height="${CANVAS}" fill="url(#s)" shape-rendering="auto"/></svg>`;
}

export interface AvatarArt {
  /** A CSS `background-image`. */
  background: string;
  /** The inner square's centre, as a fraction of the tile's height from
   *  the top: the initial is set there. */
  letterY: number;
}

const cache = new Map<string, AvatarArt>();

/** The squares and where the initial goes, cached per person. */
export function albersAvatar(name: string): AvatarArt {
  const key = albersKey(name);
  const hit = cache.get(key);
  if (hit) return hit;
  const palette = albersPalette(name);
  const inner = square(palette, palette.length - 1);
  const art = {
    background: `url("data:image/svg+xml,${encodeURIComponent(albersSvg(name))}")`,
    letterY: (inner.y + inner.size / 2) / CANVAS,
  };
  cache.set(key, art);
  return art;
}
