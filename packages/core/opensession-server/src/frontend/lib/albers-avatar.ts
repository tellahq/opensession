/**
 * The picture a person wears until they have one of their own: nested
 * squares after Josef Albers' "Homage to the Square", with their initial
 * set in white in the middle. It replaces a flat grey tile, which
 * said "no picture" rather than "this person".
 *
 * The squares are flat colour with rounded inner corners, under one sheen
 * of glass across the whole tile (and a lit rim, UserAvatar), so the tile
 * sits with the app's glass material without layering shadows inside.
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
  // Concentric, unlike the prints, whose squares sit low: centred, they
  // frame the initial instead of pulling the tile off balance.
  return { at: step * k, size: CANVAS - 2 * step * k };
}

/** The glass over the tile: light from the top, gone by the middle. */
const SHEEN =
  '<linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>';

/** An inner square's corner, as a share of its side. */
const ROUNDING = 0.28;

/** The squares as SVG, outer first. */
export function albersSvg(name: string): string {
  const palette = albersPalette(name);
  const squares = palette.map((fill, k) => {
    const { at, size } = square(palette, k);
    // The outer square is the tile itself, which the frame rounds.
    const rx = k === 0 ? 0 : size * ROUNDING;
    return `<rect x="${at}" y="${at}" width="${size}" height="${size}" rx="${rx}" fill="${fill}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}"><defs>${SHEEN}</defs>${squares.join("")}<rect width="${CANVAS}" height="${CANVAS}" fill="url(#s)"/></svg>`;
}

const cache = new Map<string, string>();

/** A CSS `url()` of the squares, cached per person. */
export function albersAvatarUrl(name: string): string {
  const key = albersKey(name);
  let url = cache.get(key);
  if (!url) {
    url = `url("data:image/svg+xml,${encodeURIComponent(albersSvg(name))}")`;
    cache.set(key, url);
  }
  return url;
}
