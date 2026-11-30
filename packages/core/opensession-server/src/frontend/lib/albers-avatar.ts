/**
 * The picture a person wears until they have one of their own: nested squares
 * after Josef Albers' "Homage to the Square", in one of a set of his
 * palettes, picked by their name. It replaces a grey tile with an initial on
 * it, which said "no picture" rather than "this person".
 *
 * The geometry is his. Every square shares the outer one's centre line, and
 * the gap under a square is a third of the gap over it, so the squares sit
 * low, as if they had settled. On a 40-unit canvas with four squares the side
 * gap is 4, the gap above 6 and the gap below 2, at every step.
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

/** The squares as SVG, outer first. */
export function albersSvg(name: string): string {
  const palette = albersPalette(name);
  const n = palette.length;
  const inner = innerSide(n);
  const side = (CANVAS - inner) / (2 * (n - 1));
  const rects = palette.map((fill, k) => {
    const size = CANVAS - 2 * side * k;
    // A third of each step's vertical gap goes under the square, the rest
    // over it: 1.5 units above for every 1 at the side, 0.5 below.
    const y = 1.5 * side * k;
    return `<rect x="${side * k}" y="${y}" width="${size}" height="${size}" fill="${fill}"/>`;
  });
  // A whisper of light from above, so the print reads as a surface rather
  // than a flat swatch beside photos.
  const sheen =
    '<linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" shape-rendering="crispEdges"><defs>${sheen}</defs>${rects.join("")}<rect width="${CANVAS}" height="${CANVAS}" fill="url(#s)" shape-rendering="auto"/></svg>`;
}

const cache = new Map<string, string>();

/** A CSS `url()` of the picture, cached per person. */
export function albersAvatarUrl(name: string): string {
  const key = albersKey(name);
  let url = cache.get(key);
  if (!url) {
    url = `url("data:image/svg+xml,${encodeURIComponent(albersSvg(name))}")`;
    cache.set(key, url);
  }
  return url;
}
