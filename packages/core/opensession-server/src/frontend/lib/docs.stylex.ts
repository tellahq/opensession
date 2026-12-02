import * as stylex from "@stylexjs/stylex";

/**
 * Lengths and markers only Docs (components/docs/) measures. Shared steps
 * live in ui/tokens.stylex.ts; these are the area's own geometry.
 */
export const docsScale = stylex.defineConsts({
  /** The room under a page's last line, so its end can scroll up to the
   *  middle of the pane. */
  pageFoot: "40vh",
  /** A page's or a tree row's options menu, whose rows carry longer labels. */
  menuWide: "240px",
  /** The outline's list of headings, open over the pane's right edge. */
  outlineWidth: "240px",
  /** A page's leading glyph box, on the sidebar's 22px rail. */
  glyph: "22px",
  /** A page shown in a conversation (DocPageCard) scrolls past this. */
  cardBodyMax: "min(480px, 60vh)",
  /** The home page's search field. */
  searchMax: "24rem",
  /** The version history: the list beside the preview, how tall the pair
   *  stands, and the list's cap when it stacks on a phone. */
  historyList: "240px",
  historyHeight: "60dvh",
  historyListPhone: "224px",
  /** The link field in the format toolbar, and the href it shows. */
  linkField: "256px",
  linkHrefMax: "224px",
  /** The `/` and `[[` popups: 320px wide, 8px clear of each window edge,
   *  and a list that scrolls past 360px or half the window. */
  suggestWidth: "320px",
  suggestMaxWidth: "calc(100vw - 16px)",
  suggestListMax: "min(360px, 50vh)",
  /** A code block's language menu. */
  languageMenuMax: "320px",
  /** An image that failed to load holds this much room. */
  imageMissingMinHeight: "96px",
  /** An image's resize bar: the ink at 60%, centred on the image's side. */
  imageHandleInk: "color-mix(in srgb, var(--text) 60%, transparent)",
  imageHandleTop: "50%",
  imageHandleCenter: "0 -50%",
  /** A page link's underline, and its icon's drop to the text's baseline. */
  chipUnderlineOffset: "3px",
  chipIconDrop: "-3px",
});

/** The outline at a page's right edge: its list opens with its hover or
 *  keyboard focus. */
export const docsOutlineMarker = stylex.defineMarker();
/** A page or folder row in a Docs tree: its glyph swap and trailing actions
 *  read the row's hover, focus and open menu through this. */
export const docsTreeRowMarker = stylex.defineMarker();
/** An image block: hovering it shows its resize bars. */
export const docsImageMarker = stylex.defineMarker();
/** A code block: hovering it shows its language and copy controls. */
export const docsCodeMarker = stylex.defineMarker();
