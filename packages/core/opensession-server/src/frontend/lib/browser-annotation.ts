import { z } from "zod";

/**
 * Comments on a page in the Browser or Portal tab.
 *
 * Annotate mode lays a transparent layer over the framed page: a click marks
 * a point, a drag marks an area, and the comment goes to the chat with where
 * it was made. The page is cross-origin, so this window cannot read its DOM.
 * A page that wants its comments to name the element under them answers an
 * inspect request (the desktop app adds this answer to every framed page):
 *
 *   parent → page  { type: "opensession:inspect", id, x, y }
 *   page → parent  { type: "opensession:inspected", id, element, scroll, viewport }
 *
 * `x` and `y` are CSS pixels from the page's top left; `element` is the one
 * `document.elementFromPoint` finds there, or null. A page without an answer
 * still gets point and area comments, sized against the frame.
 */

export const INSPECT_REQUEST = "opensession:inspect";
export const INSPECT_REPLY = "opensession:inspected";

export interface FrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const rectSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
});

const elementSchema = z.object({
  selector: z.string().max(400),
  tag: z.string().max(40),
  text: z.string().max(400).optional(),
  rect: rectSchema,
});

const replySchema = z.object({
  type: z.literal(INSPECT_REPLY),
  id: z.string(),
  element: elementSchema.nullable(),
  scroll: z.object({ x: z.number().finite(), y: z.number().finite() }),
  viewport: z.object({
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
  }),
});

export type InspectedElement = z.infer<typeof elementSchema>;
export type InspectReply = z.infer<typeof replySchema>;

/** A reply from `frame` to the request `id`, or null for anything else. */
export function inspectReply(
  event: Pick<MessageEvent, "data" | "source">,
  frame: MessageEventSource | null | undefined,
  id: string,
): InspectReply | null {
  if (!frame || event.source !== frame) return null;
  const parsed = replySchema.safeParse(event.data);
  return parsed.success && parsed.data.id === id ? parsed.data : null;
}

/** Below this many pixels of travel a press is a click, not a drag. */
export const DRAG_THRESHOLD = 6;

export type BrowserMark =
  | { kind: "point"; x: number; y: number }
  | { kind: "area"; rect: FrameRect };

/** What a press from `start` to `end` marked, in frame pixels. */
export function markBetween(
  start: { x: number; y: number },
  end: { x: number; y: number },
): BrowserMark {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.hypot(dx, dy) < DRAG_THRESHOLD) {
    return { kind: "point", x: Math.round(start.x), y: Math.round(start.y) };
  }
  return {
    kind: "area",
    rect: {
      x: Math.round(Math.min(start.x, end.x)),
      y: Math.round(Math.min(start.y, end.y)),
      width: Math.round(Math.abs(dx)),
      height: Math.round(Math.abs(dy)),
    },
  };
}

/** The point to inspect for a mark: the click, or the middle of the area. */
export function markCenter(mark: BrowserMark): { x: number; y: number } {
  return mark.kind === "point"
    ? { x: mark.x, y: mark.y }
    : {
        x: Math.round(mark.rect.x + mark.rect.width / 2),
        y: Math.round(mark.rect.y + mark.rect.height / 2),
      };
}

/** The box a mark draws: the element it landed on, the area, or a dot. */
export function markBox(
  mark: BrowserMark,
  element: InspectedElement | null,
): FrameRect {
  if (mark.kind === "area") return mark.rect;
  if (element) return element.rect;
  return { x: mark.x - 8, y: mark.y - 8, width: 16, height: 16 };
}

export interface BrowserComment {
  url: string;
  /** Set for a session asset: the comment names the file, not a URL. */
  asset?: string;
  mark: BrowserMark;
  /** The frame's size in CSS pixels. */
  view: { width: number; height: number };
  /** From the page's own answer, when it gave one. */
  inspected: InspectReply | null;
  text: string;
}

const px = (n: number) => Math.round(n);

function oneLine(text: string, max = 120): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > max
    ? `${compact.slice(0, max).trimEnd()}...`
    : compact;
}

function scaleMark(mark: BrowserMark, ratio: number): BrowserMark {
  return mark.kind === "point"
    ? { kind: "point", x: mark.x * ratio, y: mark.y * ratio }
    : {
        kind: "area",
        rect: {
          x: mark.rect.x * ratio,
          y: mark.rect.y * ratio,
          width: mark.rect.width * ratio,
          height: mark.rect.height * ratio,
        },
      };
}

/**
 * The chat message for a comment: where it was made as a quoted header, then
 * what the person wrote. The header is plain enough for the agent to open the
 * same page at the same size and find the spot again.
 */
export function browserCommentMessage(comment: BrowserComment): string {
  const { inspected } = comment;
  // Marks are made in the layer's pixels. A page drawn scaled (an inline
  // asset shown at desktop width) has its own, and those are what the agent
  // can find the spot again in.
  const viewport = inspected?.viewport;
  const ratio =
    viewport && comment.view.width > 0
      ? viewport.width / comment.view.width
      : 1;
  const scaled = Math.abs(ratio - 1) > 0.02;
  const mark = scaled ? scaleMark(comment.mark, ratio) : comment.mark;
  const view = scaled && viewport ? viewport : comment.view;
  const where =
    mark.kind === "point"
      ? `Point at (${px(mark.x)}, ${px(mark.y)})`
      : `Area ${px(mark.rect.width)}×${px(mark.rect.height)} at (${px(mark.rect.x)}, ${px(mark.rect.y)})`;
  const scroll = inspected?.scroll;
  const scrolled =
    scroll && (scroll.x || scroll.y)
      ? `, scrolled to (${px(scroll.x)}, ${px(scroll.y)})`
      : "";
  const lines = [
    comment.asset
      ? `Comment on asset \`${comment.asset.replaceAll("`", "'")}\``
      : `Browser comment on ${comment.url}`,
    `${where} in a ${px(view.width)}×${px(view.height)} view${scrolled}`,
  ];
  const element = inspected?.element;
  if (element) {
    const text = element.text ? oneLine(element.text) : "";
    const selector = element.selector.replaceAll("`", "'");
    lines.push(`Element \`${selector}\`${text ? `: "${text}"` : ""}`);
  }
  const header = lines.map((line) => `> ${line}`).join("\n");
  return `${header}\n\n${comment.text.trim()}`;
}

/** A comment message read back for display: browserCommentMessage in reverse. */
export interface SentBrowserComment {
  /** The session asset it was made on, or null for a Browser page. */
  asset: string | null;
  /** The page's address, for a Browser page. */
  url: string | null;
  mark: BrowserMark;
  view: { width: number; height: number };
  /** The element under the mark, when the page named one. */
  element: { selector: string; text: string } | null;
  /** The header's location lines, as the agent reads them. */
  where: string[];
  /** What the person wrote. */
  text: string;
}

const NUM = String.raw`(-?\d+(?:\.\d+)?)`;
const POINT_LINE = new RegExp(
  String.raw`^Point at \(${NUM}, ${NUM}\) in an? ${NUM}×${NUM} view`,
);
const AREA_LINE = new RegExp(
  String.raw`^Area ${NUM}×${NUM} at \(${NUM}, ${NUM}\) in an? ${NUM}×${NUM} view`,
);
const ELEMENT_LINE = /^Element `([^`]*)`(?:: "(.*)")?$/;

/** The mark and view a header's location line names, or null. */
function parseLocation(
  line: string,
): Pick<SentBrowserComment, "mark" | "view"> | null {
  const point = POINT_LINE.exec(line);
  if (point) {
    return {
      mark: { kind: "point", x: Number(point[1]), y: Number(point[2]) },
      view: { width: Number(point[3]), height: Number(point[4]) },
    };
  }
  const area = AREA_LINE.exec(line);
  if (!area) return null;
  return {
    mark: {
      kind: "area",
      rect: {
        x: Number(area[3]),
        y: Number(area[4]),
        width: Number(area[1]),
        height: Number(area[2]),
      },
    },
    view: { width: Number(area[5]), height: Number(area[6]) },
  };
}

/**
 * The comment a message carries, or null when it is not one. Only the exact
 * header browserCommentMessage writes counts, so an ordinary quote that
 * happens to start the same way stays a quote.
 */
export function parseBrowserComment(
  message: string,
): SentBrowserComment | null {
  const content = message.replace(/^\s+/, "");
  const split = content.indexOf("\n\n");
  if (split < 0) return null;
  const header = content.slice(0, split).split("\n");
  if (header.length < 2 || header.length > 3) return null;
  if (!header.every((line) => line.startsWith("> "))) return null;
  const [target, location, elementLine] = header.map((line) => line.slice(2));
  const assetMatch = /^Comment on asset `([^`]+)`$/.exec(target ?? "");
  const urlMatch = /^Browser comment on (\S+)$/.exec(target ?? "");
  if (!assetMatch && !urlMatch) return null;
  const placed = parseLocation(location ?? "");
  if (!placed) return null;
  const { mark, view } = placed;
  let element: SentBrowserComment["element"] = null;
  if (elementLine !== undefined) {
    const found = ELEMENT_LINE.exec(elementLine);
    if (!found) return null;
    element = { selector: found[1] ?? "", text: found[2] ?? "" };
  }
  const text = content.slice(split + 2).trim();
  if (!text) return null;
  return {
    asset: assetMatch?.[1] ?? null,
    url: urlMatch?.[1] ?? null,
    mark,
    view,
    element,
    where: header.slice(1).map((line) => line.slice(2)),
    text,
  };
}

/**
 * Where a thumbnail of the comment's screenshot shows: the marked spot,
 * zoomed until it fills about half the thumbnail, never smaller than the
 * whole picture covering it. Returned as the picture's drawn size and offset
 * in thumbnail pixels.
 */
export function commentThumbCrop(
  comment: Pick<SentBrowserComment, "mark" | "view">,
  thumb: { width: number; height: number },
) {
  const { view } = comment;
  const cover = Math.max(thumb.width / view.width, thumb.height / view.height);
  // A point has no size of its own: frame a button-sized neighbourhood.
  const spot =
    comment.mark.kind === "area"
      ? comment.mark.rect
      : { width: 120, height: 80 };
  const fit = Math.min(
    thumb.width / Math.max(1, spot.width * 2),
    thumb.height / Math.max(1, spot.height * 2),
  );
  const scale = Math.min(Math.max(cover, fit), cover * 6);
  const center = markCenter(comment.mark);
  const width = view.width * scale;
  const height = view.height * scale;
  const clamp = (value: number, min: number) =>
    Math.min(0, Math.max(min, value));
  return {
    width,
    height,
    left: clamp(thumb.width / 2 - center.x * scale, thumb.width - width),
    top: clamp(thumb.height / 2 - center.y * scale, thumb.height - height),
  };
}
