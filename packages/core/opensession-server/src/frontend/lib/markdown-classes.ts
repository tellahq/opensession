import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  focus,
  font,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import {
  mdColor,
  mdGlyph,
  mdMedia,
  mdMisc,
  mdShadow,
  mdSize,
  prose,
} from "./markdown.stylex";

/**
 * Rendered markdown, in StyleX: the prose (what was `.markdown p`, `h1`,
 * `pre`, `table` ... in base-markdown.css), the `.md` document scale (was
 * markdown-doc.css), the media and diagram wells, the code fence controls
 * (lib/code-copy.ts) and the smart tables (lib/markdown-tables.ts).
 *
 * The markup is an HTML string (lib/markdown.ts, the sanitizer for PR prose)
 * or DOM built by hand, so each element carries its class from where it is
 * built: marked's renderer overrides put one on every `<p>`, `<li>`, `<code>`.
 * Nothing here styles an element through an ancestor's selector, except the
 * conditions below, which read the state of an ancestor the way the old
 * descendant rules did.
 *
 * Conditions on an ancestor are written as `:is(<ancestor> *)` keys against
 * hook classes that something else needs anyway: `markdown` (base-global.css
 * makes it selectable; the first/last child margin trim), `markdown-doc` and
 * `review-preview-markdown` (the container variants), `md-code-wrap`,
 * `md-smart-table-*` (closest() calls in code-copy.ts / markdown-tables.ts),
 * `msg-reasoning-body`. Where two conditions can both match one element, the
 * key is written to the specificity the old selector had, so the same one
 * wins (the `:is(img)` on `DOC_IMG`, say, is there for that alone).
 */

// The `.md` document variant (AssetView's `markdown-doc` container).
const DOC = ":is(.markdown-doc *)";
// A heading straight after another heading: one unit, not a new section.
const PLUS = ":is(:is(h1, h2, h3, h4) + *)";
const DOC_PLUS = ":is(.markdown-doc *):is(:is(h1, h2, h3, h4) + *)";
// The lead paragraph under a document's title reads as a subtitle.
const DOC_CHILD = ":is(.markdown-doc > *)";
const DOC_LEAD = ":is(.markdown-doc > h1 + *)";
const DOC_QUOTE_LAST = ":is(.markdown-doc blockquote > *):last-child";
// The automated-review preview (WorkspaceInfo) opens on its own h3 title.
const REVIEW = ":is(.review-preview-markdown *)";
const REVIEW_FIRST = ":is(.review-preview-markdown > *):first-child";
// A message in a compact thread (SessionThread's `markdown-thread` body):
// headings mark structure at the message's own size, not a document's ramp.
const THREAD = ":is(.markdown-thread *)";
// A reasoning body (MessageBubble) keeps a provider's `**title**` at body weight.
const REASONING = ":is(.msg-reasoning-body *)";
const IN_LI = ":is(li > *)";
const DOC_IN_LI = ":is(.markdown-doc li > *)";
const DOC_OL_ITEM = ":is(.markdown-doc ol > *)";
const DOC_TASK = ":is(.markdown-doc *):has(> input[type=checkbox])";
const DOC_TASK_DONE =
  ":is(.markdown-doc *):has(> input[type=checkbox]:checked)";
const DOC_TASK_BOX_CHECKED = ":is(.markdown-doc li > *):checked";
const LAST_ROW = ":is(tr:last-child > *)";
const DOC_LAST = ":is(.markdown-doc *):last-child";
const NUMBER_COL = ":is([data-col-type=number])";
const CODE_COL = ":is([data-col-type=code])";
const SMART = ":is(.md-smart-table-scroll > *)";
const DOC_SMART = ":is(.markdown-doc .md-smart-table-scroll > *)";
const DOC_IMG = ":is(.markdown-doc *):is(img)";
const LIGHT = ":is(html[data-theme=light] *)";
const GLASS = ":is(html[data-material=glass] *)";
const LIGHT_GLASS = ":is(html[data-theme=light][data-material=glass] *)";
// Weighs what `.markdown .x` weighed, so the container's first/last child
// margin trim (base-markdown.css) still loses to it.
const IN_MARKDOWN = ":is(.markdown *)";
// The code fence wrapper (lib/code-copy.ts) and its wrapping switch.
const IN_WRAP = ":is(.md-code-wrap > *)";
const DOC_IN_WRAP = ":is(.markdown-doc .md-code-wrap > *)";
const UNWRAPPED = ":is(.md-code-wrap[data-wrapped=false] > *)";
const WRAPPED_ON = ":is([data-wrapped=true] *)";
const COPIED = ":is([data-copied] > *)";
// Asset chip labels written in backticks: a label, not a code chip. Weighs
// what `.markdown a.asset-ref code` did, so it beats the light chip colours.
const ASSET_CODE = ":is(.markdown a.asset-ref *)";
const OPEN = ":is([open] > *)";
const WIDE = ":is([data-wide=true])";
const SMART_WRAP_HOVER = ":is(.md-smart-table-wrap:hover *)";

/** Inside a button: copy there stays unselectable chrome. */
const IN_BUTTON = ':is(button *, [role="button"] *)';

/** The markdown container: what `.markdown` itself set. */
export const markdownStyles = stylex.create({
  /* Model and GitHub output carries tokens no line break can fall inside (a
     module path, a bare URL). `anywhere` wraps them and takes them out of the
     intrinsic width, so a flex/grid ancestor sized off min-content does not
     grow with them. Prose reads one step below the app's medium: macOS
     rasterization puts about 10% more ink in each stem, which reads as weight
     across a paragraph. Bold and headings set their own 600. */
  root: {
    // Content: selectable in the app's unselectable chrome (base-global.css
    // makes <body> unselectable; what is inside inherits this), except
    // inside a button, which stays chrome.
    userSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitUserSelect: { default: "text", [IN_BUTTON]: "none" },
    WebkitTouchCallout: "default",
    overflowWrap: "anywhere",
    fontWeight: prose.weight,
  },
  /* A `.md` file opened on its own (AssetView): a centred reading measure and
     a document's leading on top of the chat scale. */
  doc: {
    maxWidth: mdSize.docMeasure,
    marginInline: "auto",
    fontSize: text.body,
    lineHeight: prose.leadDoc,
    fontWeight: weight.regular,
    color: color.fg,
    textWrap: "pretty",
  },
  /* The full automated-review preview: a readable long-form scale. */
  reviewPreview: {
    fontSize: text.body,
    lineHeight: prose.leadReview,
    color: color.dim,
  },
});

/** A markdown container: the `markdown` hook plus its StyleX. */
export const MARKDOWN = `markdown ${classString(markdownStyles.root)}`;

/** Paragraphs, headings, lists, quotes, tables, rules and details. */
export const proseStyles = stylex.create({
  /* 8px on a 15px/24px body: the 0.47em block rhythm of the native app. */
  p: {
    marginTop: 0,
    marginInline: 0,
    marginBottom: {
      default: space.s8,
      [DOC]: space.s16,
      [DOC_LEAD]: space.s8,
      [DOC_QUOTE_LAST]: 0,
    },
    color: { default: null, [DOC_LEAD]: color.dim },
  },
  link: {
    color: color.link,
    textDecoration: { default: "none", ":hover": "underline" },
  },
  strong: {
    fontWeight: { default: weight.strong, [REASONING]: weight.regular },
    color: color.fg,
  },
  /* Agent answers carry their structure in h2/h3. The ramp mirrors the
     native app's: section / dialog / body, semibold throughout, tracking
     tightening as the size grows. Space is asymmetric: a heading belongs to
     what follows it. A document shifts the ladder up one step. */
  h1: {
    marginInline: 0,
    marginTop: {
      default: space.s16,
      [PLUS]: space.s8,
      [DOC]: 0,
      [DOC_PLUS]: space.s12,
    },
    marginBottom: {
      default: space.s4,
      [DOC]: space.s12,
      [DOC_QUOTE_LAST]: 0,
    },
    lineHeight: prose.leadHeading,
    fontWeight: weight.strong,
    letterSpacing: tracking.title,
    color: color.fg,
    fontSize: {
      default: text.sectionTitle,
      [DOC]: text.pageTitle,
      [THREAD]: text.itemTitle,
    },
    textWrap: { default: null, [DOC]: "balance" },
  },
  h2: {
    marginInline: 0,
    marginTop: {
      default: space.s16,
      [PLUS]: space.s8,
      [DOC]: space.s40,
      [DOC_PLUS]: space.s12,
    },
    marginBottom: {
      default: space.s4,
      [DOC]: space.s10,
      [DOC_QUOTE_LAST]: 0,
    },
    lineHeight: prose.leadHeading,
    fontWeight: weight.strong,
    letterSpacing: { default: tracking.tight, [DOC]: tracking.title },
    color: color.fg,
    fontSize: {
      default: text.dialogTitle,
      [DOC]: text.sectionTitle,
      [THREAD]: text.itemTitle,
    },
    textWrap: { default: null, [DOC]: "balance" },
  },
  h3: {
    marginInline: 0,
    marginTop: {
      default: space.s16,
      [PLUS]: space.s8,
      [DOC]: mdSize.px28,
      [DOC_PLUS]: space.s12,
      [REVIEW_FIRST]: 0,
    },
    marginBottom: {
      default: space.s4,
      [DOC]: space.s6,
      [DOC_QUOTE_LAST]: 0,
      [REVIEW_FIRST]: space.s12,
    },
    lineHeight: prose.leadHeading,
    fontWeight: weight.strong,
    letterSpacing: { default: tracking.tight, [REVIEW_FIRST]: tracking.title },
    color: color.fg,
    fontSize: {
      default: text.body,
      [DOC]: text.dialogTitle,
      [REVIEW_FIRST]: text.sectionTitle,
      [THREAD]: text.itemTitle,
    },
    textWrap: { default: null, [DOC]: "balance", [REVIEW_FIRST]: "balance" },
  },
  h4: {
    marginInline: 0,
    marginTop: {
      default: space.s16,
      [PLUS]: space.s8,
      [DOC]: space.s24,
      [DOC_PLUS]: space.s12,
    },
    marginBottom: { default: space.s4, [DOC_QUOTE_LAST]: 0 },
    lineHeight: prose.leadHeading,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: { default: color.fg, [DOC]: color.dim },
    fontSize: { default: text.body, [THREAD]: text.itemTitle },
    textWrap: { default: null, [DOC]: "balance" },
  },
  list: {
    marginInline: 0,
    marginTop: {
      default: 0,
      [IN_LI]: mdSize.px3,
      [DOC]: 0,
      [DOC_IN_LI]: space.s4,
    },
    marginBottom: {
      default: space.s8,
      [IN_LI]: 0,
      [DOC]: space.s16,
      [DOC_IN_LI]: 0,
      [DOC_QUOTE_LAST]: 0,
    },
    paddingLeft: { default: space.s20, [DOC]: mdSize.px22 },
  },
  li: {
    marginBlock: { default: mdSize.px3, [DOC]: space.s4 },
    marginRight: 0,
    marginLeft: { default: 0, [DOC_TASK]: mdSize.taskHang },
    paddingLeft: { default: null, [DOC]: space.s4, [DOC_TASK]: mdSize.taskPad },
    /* A document's task list: the checkbox is the marker. It hangs in the
       item's indent rather than making the item a flex row, which split a
       line with inline code or a link into columns. */
    listStyleType: { default: null, [DOC_TASK]: "none" },
    position: { default: null, [DOC_TASK]: "relative" },
    color: { default: null, [DOC_TASK_DONE]: color.faint },
    textDecorationLine: { default: null, [DOC_TASK_DONE]: "line-through" },
    textDecorationColor: { default: null, [DOC_TASK_DONE]: color.lineStrong },
    "::marker": {
      color: { default: null, [DOC]: color.faint },
      fontVariantNumeric: { default: null, [DOC_OL_ITEM]: "tabular-nums" },
    },
  },
  /* A task list's checkbox. Chat keeps the native box; a document draws one
     box in place of the bullet. */
  checkbox: {
    appearance: { default: null, [DOC_IN_LI]: "none" },
    position: { default: null, [DOC_IN_LI]: "absolute" },
    left: { default: null, [DOC_IN_LI]: 0 },
    top: { default: null, [DOC_IN_LI]: mdSize.taskDrop },
    width: { default: null, [DOC_IN_LI]: mdSize.glyph },
    height: { default: null, [DOC_IN_LI]: mdSize.glyph },
    margin: { default: null, [DOC_IN_LI]: 0 },
    borderWidth: { default: null, [DOC_IN_LI]: mdSize.taskEdge },
    borderStyle: { default: null, [DOC_IN_LI]: "solid" },
    borderColor: {
      default: null,
      [DOC_IN_LI]: color.lineStrong,
      [DOC_TASK_BOX_CHECKED]: color.fg,
    },
    borderRadius: { default: null, [DOC_IN_LI]: radius.sm },
    ["cornerShape"]: { default: null, [DOC_IN_LI]: corner.squircle },
    backgroundColor: {
      default: null,
      [DOC_IN_LI]: color.transparent,
      [DOC_TASK_BOX_CHECKED]: color.fg,
    },
    "::after": {
      content: { default: null, [DOC_TASK_BOX_CHECKED]: '""' },
      position: { default: null, [DOC_TASK_BOX_CHECKED]: "absolute" },
      inset: { default: null, [DOC_TASK_BOX_CHECKED]: 0 },
      backgroundColor: { default: null, [DOC_TASK_BOX_CHECKED]: mdColor.bg },
      maskImage: { default: null, [DOC_TASK_BOX_CHECKED]: mdGlyph.check },
      maskPosition: { default: null, [DOC_TASK_BOX_CHECKED]: "center" },
      maskSize: { default: null, [DOC_TASK_BOX_CHECKED]: mdSize.checkMask },
      maskRepeat: { default: null, [DOC_TASK_BOX_CHECKED]: "no-repeat" },
    },
  },
  /* Not the accent: a red rule down a quotation reads as a warning callout. */
  quote: {
    marginInline: 0,
    marginTop: { default: space.s2, [DOC]: space.s4 },
    marginBottom: {
      default: space.s8,
      [DOC]: space.s16,
      [DOC_QUOTE_LAST]: 0,
    },
    paddingBlock: { default: mdSize.px3, [DOC]: space.s2 },
    paddingLeft: { default: space.s12, [DOC]: space.s16 },
    paddingRight: { default: space.s12, [DOC]: 0 },
    borderLeftWidth: stroke.double,
    borderLeftStyle: "solid",
    borderLeftColor: color.lineStrong,
    color: color.dim,
  },
  /* A block that scrolls sideways; in a document it hugs its content inside
     a hairline frame; in a smart table (lib/markdown-tables.ts) it is a real
     table inside the wrapper's scroller. */
  table: {
    borderCollapse: { default: "collapse", [DOC]: "separate" },
    borderSpacing: { default: null, [DOC]: 0 },
    marginInline: 0,
    marginTop: {
      default: space.s2,
      [DOC]: space.s4,
      [SMART]: 0,
      [DOC_SMART]: space.s4,
    },
    marginBottom: {
      default: space.s10,
      [DOC]: space.s20,
      [SMART]: 0,
      [DOC_SMART]: space.s20,
      [DOC_QUOTE_LAST]: 0,
    },
    fontSize: text.label,
    display: { default: "block", [SMART]: "table" },
    overflowX: { default: "auto", [SMART]: "visible" },
    overflowY: { default: null, [SMART]: "visible" },
    maxWidth: "100%",
    width: { default: null, [DOC]: "max-content" },
    borderWidth: { default: null, [DOC]: stroke.hairline },
    borderStyle: { default: null, [DOC]: "solid" },
    borderColor: { default: null, [DOC]: color.lineStrong },
    borderRadius: { default: null, [DOC]: radius.control },
    ["cornerShape"]: { default: null, [DOC]: corner.squircle },
  },
  th: {
    textAlign: { default: "left", [NUMBER_COL]: "right" },
    fontSize: { default: text.meta, [DOC]: text.label },
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: { default: color.faint, [DOC]: color.dim },
    backgroundColor: { default: null, [DOC]: color.hover },
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: { default: color.lineStrong, [DOC]: color.line },
    paddingTop: { default: space.s4, [DOC]: space.s8 },
    paddingBottom: { default: mdSize.px5, [DOC]: space.s8 },
    paddingLeft: { default: 0, [DOC]: space.s14 },
    paddingRight: {
      default: space.s16,
      ":last-child": 0,
      [DOC]: space.s20,
      [DOC_LAST]: space.s20,
    },
    fontVariantNumeric: { default: null, [NUMBER_COL]: "tabular-nums" },
    whiteSpace: { default: null, [NUMBER_COL]: "nowrap", [CODE_COL]: "nowrap" },
    /* On a phone a table squeezes every column: keep short values whole and
       let the table scroll sideways instead. */
    overflowWrap: { default: null, [media.phone]: "break-word" },
  },
  td: {
    textAlign: { default: null, [NUMBER_COL]: "right" },
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: { default: "solid", [LAST_ROW]: "none" },
    borderBottomColor: { default: color.line, [LAST_ROW]: color.current },
    paddingBlock: { default: space.s6, [DOC]: mdSize.px9 },
    paddingLeft: { default: 0, [DOC]: space.s14 },
    paddingRight: {
      default: space.s16,
      ":last-child": 0,
      [DOC]: space.s20,
      [DOC_LAST]: space.s20,
    },
    verticalAlign: "top",
    fontVariantNumeric: { default: null, [NUMBER_COL]: "tabular-nums" },
    whiteSpace: { default: null, [NUMBER_COL]: "nowrap", [CODE_COL]: "nowrap" },
    overflowWrap: { default: null, [media.phone]: "break-word" },
  },
  /* A prose column (marked by the renderer, lib/markdown.ts) keeps a
     readable floor on a phone. The floor is a zero-height block rather than
     min-width, which table layout ignores on cells. */
  proseCell: {
    overflowWrap: { default: null, [media.phone]: "anywhere" },
    "::before": {
      content: { default: null, [media.phone]: '""' },
      display: { default: null, [media.phone]: "block" },
      width: { default: null, [media.phone]: mdSize.proseCellFloor },
    },
  },
  hr: {
    borderStyle: "none",
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
    marginInline: 0,
    marginBlock: { default: space.s12, [DOC]: mdSize.px36 },
  },
  /* A folded `<details>` in PR prose (renderPrCommentMarkdown). On the Glass
     material it sits on a tone of the panel instead of inside a hairline. */
  details: {
    marginInline: 0,
    marginBlock: { default: null, [IN_MARKDOWN]: space.s8 },
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: { default: color.line, [GLASS]: color.transparent },
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.transparent,
      [GLASS]: mdColor.glassBlock,
    },
    overflow: "hidden",
  },
  summary: {
    display: "flex",
    alignItems: "center",
    gap: mdSize.px7,
    paddingBlock: mdSize.px9,
    paddingInline: mdSize.px11,
    cursor: "pointer",
    fontWeight: weight.strong,
    color: color.fg,
    listStyleType: "none",
    "::-webkit-details-marker": { display: "none" },
    "::before": {
      content: '"›"',
      color: color.faint,
      fontSize: prose.disclosure,
      lineHeight: prose.leadNone,
      transitionProperty: "transform",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
      transform: { default: null, [OPEN]: mdSize.rotateOpen },
    },
  },
  detailsBody: {
    paddingBlock: space.s10,
    paddingInline: space.s12,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
  },
  sub: {
    fontSize: prose.sub,
    color: color.faint,
  },
});

/** Code: the fence well, inline code, the fence's controls. */
export const codeStyles = stylex.create({
  /* A fence is a well: sunk below whatever it sits on. Dark has an absolute
     for that; light uses translucent ink, one value a fixed step below any
     surface. It soft-wraps at the conversation width (each block's switch
     turns that off), and keeps its first line clear of the controls. */
  pre: {
    backgroundColor: { default: mdColor.well, [LIGHT]: mdColor.wellLight },
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: { default: color.line, [LIGHT]: mdColor.wellEdgeLight },
    borderRadius: { default: radius.xl, [DOC]: radius.control },
    ["cornerShape"]: corner.squircle,
    paddingBlock: { default: space.s10, [DOC]: space.s14 },
    paddingLeft: { default: space.s12, [DOC]: space.s16 },
    paddingRight: {
      default: space.s12,
      [DOC]: space.s16,
      [IN_WRAP]: "var(--code-pad-right)",
      [DOC_IN_WRAP]: "var(--code-pad-right)",
    },
    /* How far the controls reach in; the diff wash bleeds exactly this far. */
    "--code-pad-right": {
      default: null,
      [IN_WRAP]: {
        default: mdSize.codePadRight,
        [mdMedia.coarse]: mdSize.codePadRightTouch,
      },
    },
    marginInline: 0,
    marginTop: { default: space.s2, [DOC]: space.s4 },
    marginBottom: {
      default: space.s8,
      [DOC]: space.s20,
      [DOC_QUOTE_LAST]: 0,
    },
    whiteSpace: { default: "pre-wrap", [UNWRAPPED]: "pre" },
    overflowWrap: { default: "anywhere", [UNWRAPPED]: "normal" },
    overflowX: "auto",
    maxWidth: { default: null, [REVIEW]: "100%" },
    fontFamily: font.mono,
    fontSize: prose.code,
    lineHeight: prose.leadCode,
    color: { default: null, [LIGHT]: mdColor.wellInkLight },
  },
  /* The same well on a block that replaces its fence but is still code (the
     JSON tree). Glass drops its edge; the dark fill already sets it apart. */
  well: {
    backgroundColor: { default: mdColor.well, [LIGHT]: mdColor.wellLight },
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: {
      default: color.line,
      [LIGHT]: mdColor.wellEdgeLight,
      [GLASS]: color.transparent,
      [LIGHT_GLASS]: color.transparent,
    },
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    paddingBlock: space.s10,
    paddingInline: space.s12,
    marginInline: 0,
    marginTop: { default: null, [IN_MARKDOWN]: space.s2 },
    marginBottom: { default: null, [IN_MARKDOWN]: space.s8 },
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    overflowX: "auto",
    fontFamily: font.mono,
    fontSize: prose.code,
    lineHeight: prose.leadCode,
    color: { default: null, [LIGHT]: mdColor.wellInkLight },
  },
  /* An inline code chip: a capsule tinted with its own ink, so a sentence of
     them reads as words with a highlight. Inside an asset chip it is just
     the chip's label. */
  code: {
    fontFamily: { default: font.mono, [ASSET_CODE]: "inherit" },
    fontSize: { default: prose.code, [ASSET_CODE]: "inherit" },
    backgroundColor: {
      default: mdColor.chipWash,
      [LIGHT]: mdColor.chipWashLight,
      [ASSET_CODE]: color.transparent,
    },
    borderRadius: { default: radius.md, [ASSET_CODE]: 0 },
    ["cornerShape"]: corner.squircle,
    padding: { default: mdSize.codePad, [ASSET_CODE]: 0 },
    color: {
      default: mdColor.chipInk,
      [LIGHT]: mdColor.chipInkLight,
      [ASSET_CODE]: "inherit",
    },
  },
  /* A fence's own `<code>`: the well's ink, no chip. */
  blockCode: {
    fontFamily: font.mono,
    fontSize: prose.code,
    backgroundColor: color.transparent,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    color: "inherit",
  },
  /* In a document code keeps its lines (code-copy.ts starts these blocks
     unwrapped), so a top-level fence breaks out of the prose measure,
     centred on it, up to the page's width (AssetView's @container). A fence
     nested in a list keeps its item's measure. */
  wrap: {
    position: "relative",
    "--code-measure": { default: null, [DOC_CHILD]: mdSize.codeMeasure },
    width: { default: null, [DOC_CHILD]: "var(--code-measure)" },
    marginInlineStart: {
      default: null,
      [DOC_CHILD]: mdSize.codeMeasureOffset,
    },
  },
  /* Copy and settings, siblings of the <pre>, so they stay put while an
     unwrapped block scrolls and stay out of copied code. */
  controls: {
    position: "absolute",
    top: { default: space.s6, [mdMedia.coarse]: space.s4 },
    right: { default: space.s6, [mdMedia.coarse]: space.s4 },
    display: "flex",
    alignItems: "center",
    gap: space.s4,
  },
  iconButton: {
    display: "grid",
    placeItems: "center",
    /* A fence that became an artifact frame moves these into the frame's
       bottom row at 28px (styles/blocks/artifact.css: its condition is a
       :has() on the wrapper, which StyleX may not emit off-subject). */
    width: { default: controlHeight.md, [mdMedia.coarse]: controlHeight.touch },
    height: {
      default: controlHeight.md,
      [mdMedia.coarse]: controlHeight.touch,
    },
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.transparent,
    color: color.faint,
    cursor: "pointer",
    outlineWidth: { default: null, ":focus-visible": stroke.double },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineColor: { default: null, ":focus-visible": color.accent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  copy: {
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: { default: color.faint, ":hover": color.dim },
  },
  /* The settings trigger paints its hover on an inset plate, the size of
     the copy glyph's neighbours rather than its whole target. */
  settingsTrigger: {
    position: "relative",
    color: {
      default: color.faint,
      ":hover": color.dim,
      ":is([data-open])": color.dim,
    },
    "::before": {
      content: '""',
      position: "absolute",
      inset: space.s4,
      borderRadius: radius.md,
      ["cornerShape"]: corner.squircle,
      backgroundColor: {
        default: color.transparent,
        ":hover": color.hover,
        ":is([data-open])": color.hover,
      },
      pointerEvents: "none",
    },
  },
  settingsGlyph: {
    position: "relative",
  },
  /* Both glyphs share one cell, so the swap to the check carries no layout. */
  copyGlyph: {
    gridArea: "1 / 1",
    display: "grid",
    placeItems: "center",
  },
  copyGlyphIdle: {
    opacity: { default: null, [COPIED]: 0 },
  },
  copyGlyphDone: {
    opacity: { default: 0, [COPIED]: 1 },
    color: color.green,
  },
  /* Not the Base UI popover: the fence is injected HTML, not JSX. Same
     material, edge, radius and type as ui/popover. */
  settings: {
    position: "absolute",
    top: { default: space.s40, [mdMedia.coarse]: mdSize.px52 },
    right: 0,
    zIndex: 2,
    display: { default: "flex", ":is([hidden])": "none" },
    alignItems: "center",
    gap: space.s16,
    width: mdSize.settingsWidth,
    boxSizing: "border-box",
    padding: space.s12,
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popup,
    boxShadow: mdShadow.settings,
    color: color.fg,
  },
  settingsCopy: {
    minWidth: 0,
    flex: 1,
  },
  settingsTitle: {
    fontSize: text.label,
    fontWeight: weight.strong,
    lineHeight: prose.leadNote,
  },
  settingsDescription: {
    marginTop: space.s2,
    fontSize: text.meta,
    lineHeight: prose.leadNote,
    color: color.dim,
  },
  /* A compact ui/switch: the 44px button is the hit target, the 44×20 track
     and its knob are painted on pseudo-elements. */
  toggle: {
    position: "relative",
    flex: "none",
    width: controlHeight.touch,
    height: controlHeight.touch,
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: color.transparent,
    cursor: "pointer",
    outlineWidth: { default: null, ":focus-visible": stroke.double },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineColor: { default: null, ":focus-visible": color.accent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
    borderRadius: { default: null, ":focus-visible": radius.capsule },
    "::before": {
      content: '""',
      position: "absolute",
      left: 0,
      top: space.s12,
      width: controlHeight.touch,
      height: mdSize.switchTrack,
      borderRadius: radius.capsule,
      backgroundColor: {
        default: color.active,
        [WRAPPED_ON]: color.accentControl,
      },
    },
    "::after": {
      content: '""',
      position: "absolute",
      left: space.s2,
      top: space.s14,
      width: mdSize.switchKnobWidth,
      height: mdSize.switchKnobHeight,
      borderRadius: radius.capsule,
      backgroundColor: color.onAccentControl,
      boxShadow: mdShadow.knob,
      transitionProperty: "translate",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
      translate: { default: null, [WRAPPED_ON]: mdSize.switchTravel },
    },
  },
  /* Code margin annotations (lib/code-annotations.ts). */
  annotatedLine: {
    display: "inline-flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s12,
    width: "100%",
    backgroundColor: mdColor.accent6,
    borderRadius: radius.xs,
  },
  marginNote: {
    marginLeft: "auto",
    paddingLeft: space.s8,
    borderLeftWidth: stroke.double,
    borderLeftStyle: "solid",
    borderLeftColor: mdColor.accent45,
    fontFamily: mdMisc.sans,
    fontSize: text.meta,
    fontStyle: "normal",
    color: color.dim,
    whiteSpace: "normal",
    userSelect: "text",
  },
});

/** Pictures, video, embeds, figures and the diagram and chart wells. */
export const mediaStyles = stylex.create({
  /* A markdown picture, and every `md-image` the transcript shows. */
  image: {
    maxWidth: "100%",
    maxHeight: { default: mdSize.mediaCap, [DOC_IMG]: "none" },
    height: "auto",
    borderRadius: { default: mdMisc.radiusMedia, [DOC_IMG]: radius.control },
    ["cornerShape"]: corner.squircle,
    outlineWidth: mdSize.half,
    outlineStyle: "solid",
    outlineColor: mdColor.mediaEdge,
    outlineOffset: mdSize.halfIn,
    marginBlock: space.s6,
    marginInline: 0,
    display: "block",
  },
  /* Opens the media lightbox (MediaLightbox.tsx). */
  zoom: {
    cursor: "zoom-in",
  },
  /* Session media placed where the agent wrote it gets more room than a
     thumbnail, capped so a tall phone capture does not take the viewport. */
  imageInFigure: {
    maxHeight: {
      default: mdSize.figureCap,
      [media.phone]: mdSize.figureCapPhone,
      [DOC_IMG]: "none",
    },
    marginBlock: 0,
  },
  imageInGrid: {
    width: "100%",
    maxHeight: mdSize.figureCap,
    objectFit: "contain",
  },
  /* A still whose pixel size the server read fills the box its link holds. */
  imageSized: {
    width: "100%",
    height: "auto",
    aspectRatio: mdSize.sizedRatio,
  },
  /* An image in a table cell is a badge, not a figure. */
  imageInCell: {
    display: "inline-block",
    verticalAlign: "middle",
    marginBlock: 0,
    outlineWidth: 0,
    outlineStyle: "none",
    outlineColor: color.current,
    borderRadius: { default: 0, [DOC_IMG]: radius.control },
  },
  /* An <img> written as raw HTML in PR prose (the sanitizer tags it): bots
     use them for 16px avatars and status badges. Keep the author's sizing. */
  imageInline: {
    display: "inline-block",
    verticalAlign: "middle",
    maxHeight: "none",
    marginBlock: 0,
    outlineWidth: 0,
    outlineStyle: "none",
    outlineColor: color.current,
    borderRadius: 0,
  },
  imageLink: {
    display: "inline-block",
    lineHeight: 0,
  },
  imageLinkInFigure: {
    display: "block",
    width: "fit-content",
    maxWidth: "100%",
  },
  /* The link takes the width the loaded picture would, so the row holds its
     height from the first paint (lib/media-size.ts writes --media-w/-h). */
  imageLinkSized: {
    "--media-cap": mdSize.mediaCap,
    width: mdSize.sizedWidth,
  },
  imageLinkSizedInFigure: {
    "--media-cap": {
      default: mdSize.figureCap,
      [media.phone]: mdSize.figureCapPhone,
    },
  },
  imageLinkInGrid: {
    width: "100%",
  },
  figure: {
    marginTop: space.s2,
    marginBottom: space.s8,
    marginInline: 0,
  },
  figureInGrid: {
    margin: 0,
    minWidth: 0,
  },
  figcaption: {
    marginTop: space.s6,
    fontSize: text.meta,
    lineHeight: prose.leadNote,
    color: color.dim,
  },
  /* Two or more session images in a row: a contact sheet. */
  figureGrid: {
    display: "grid",
    gridTemplateColumns: {
      default: mdSize.gridTile,
      [media.phone]: mdSize.gridTilePhone,
    },
    gap: { default: space.s12, [media.phone]: space.s8 },
    alignItems: "start",
    marginTop: space.s2,
    marginBottom: space.s8,
    marginInline: 0,
  },
  /* The letterbox black stays off the translucent edge. */
  video: {
    maxWidth: "100%",
    maxHeight: mdSize.figureCap,
    borderRadius: mdMisc.radiusMedia,
    ["cornerShape"]: corner.squircle,
    outlineWidth: mdSize.half,
    outlineStyle: "solid",
    outlineColor: mdColor.mediaEdge,
    outlineOffset: mdSize.halfIn,
    marginBlock: space.s6,
    marginInline: 0,
    display: "block",
    backgroundColor: mdColor.media,
    backgroundClip: "padding-box",
  },
  videoInFigure: {
    maxHeight: {
      default: mdSize.figureCap,
      [media.phone]: mdSize.figureCapPhone,
    },
    marginBlock: 0,
  },
  videoWrap: {
    position: "relative",
    lineHeight: 0,
  },
  /* A Tella share link framed as its player (lib/tella-embed.ts). */
  embed: {
    display: "block",
    width: "100%",
    maxWidth: mdSize.embedMax,
    aspectRatio: mdMisc.ratio16x9,
    marginBlock: space.s6,
    marginInline: 0,
    borderWidth: 0,
    borderStyle: "none",
    outlineWidth: mdSize.half,
    outlineStyle: "solid",
    outlineColor: mdColor.mediaEdge,
    outlineOffset: mdSize.halfIn,
    borderRadius: mdMisc.radiusMedia,
    ["cornerShape"]: corner.squircle,
    backgroundColor: mdColor.media,
  },
  embedInFigure: {
    marginBlock: 0,
  },
  /* The expand control over a picture: always visible, so it works on touch. */
  expand: {
    position: "absolute",
    top: space.s12,
    right: space.s6,
    display: "grid",
    placeItems: "center",
    width: mdSize.px28,
    height: mdSize.px28,
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.capsule,
    backgroundColor: { default: mdColor.puck, ":hover": mdColor.puckHover },
    color: color.onScrim,
    cursor: "pointer",
    opacity: { default: mdMisc.puckOpacity, ":hover": 1 },
  },
  /* A diagram's margin is on its wrapper, so it sits at the plain inset. */
  expandDiagram: {
    top: space.s6,
  },
  /* In a diagram or chart well the control takes the code block's quiet
     icon button instead of the video's dark puck. */
  expandInWell: {
    right: space.s6,
    width: controlHeight.md,
    height: controlHeight.md,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: mdColor.diagramButton,
    backgroundImage: { default: null, ":hover": mdColor.hoverLayer },
    color: { default: color.faint, ":hover": color.dim },
    opacity: 1,
    outlineWidth: { default: null, ":focus-visible": stroke.double },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineColor: { default: null, ":focus-visible": color.accent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  diagramWrap: {
    position: "relative",
    marginTop: space.s2,
    marginBottom: space.s8,
    marginInline: 0,
  },
  diagramWell: {
    padding: space.s12,
    backgroundColor: mdColor.diagram,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    overflowX: "auto",
  },
  chartCanvas: {
    display: "block",
    minHeight: mdSize.chartMin,
  },
});

/** Smart prose tables (lib/markdown-tables.ts): typed columns, wide
 *  breakout, Copy CSV. */
export const smartTableStyles = stylex.create({
  wrap: {
    position: "relative",
    marginTop: { default: null, [IN_MARKDOWN]: space.s4 },
    marginBottom: { default: null, [IN_MARKDOWN]: space.s12 },
    marginInline: 0,
    width: {
      default: null,
      [mdMedia.wide]: { default: null, [WIDE]: mdSize.wideTable },
    },
    maxWidth: {
      default: null,
      [mdMedia.wide]: { default: null, [WIDE]: "none" },
    },
  },
  scroll: {
    overflowX: "auto",
    maxWidth: "100%",
  },
  copy: {
    position: "absolute",
    top: mdMisc.nudgeUp,
    right: 0,
    zIndex: 2,
    display: "inline-flex",
    alignItems: "center",
    gap: space.s4,
    height: mdSize.px22,
    paddingBlock: 0,
    paddingInline: mdSize.px7,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: {
      default: color.line,
      ":hover": color.lineStrong,
      ":focus-visible": color.lineStrong,
    },
    borderRadius: radius.capsule,
    backgroundColor: color.panel,
    color: {
      default: color.faint,
      ":hover": "inherit",
      ":focus-visible": "inherit",
    },
    fontSize: text.meta,
    fontWeight: weight.medium,
    cursor: "pointer",
    // ui-audit-keep: Copy CSV stays out of a table you are only reading.
    opacity: {
      default: 0,
      [SMART_WRAP_HOVER]: 1,
      ":focus-visible": 1,
      ":is([data-copied])": 1,
    },
    transitionProperty: "opacity, color, border-color",
    transitionDuration: mdMisc.fade,
    transitionTimingFunction: "ease",
  },
  glyphIdle: {
    display: { default: "inline-flex", [COPIED]: "none" },
    alignItems: "center",
  },
  glyphDone: {
    display: { default: "none", [COPIED]: "inline-flex" },
    alignItems: "center",
    color: color.green,
  },
});

/** The class strings the HTML emitters write. */
export const MD = {
  p: classString(proseStyles.p),
  link: classString(proseStyles.link),
  strong: classString(proseStyles.strong),
  h1: classString(proseStyles.h1),
  h2: classString(proseStyles.h2),
  h3: classString(proseStyles.h3),
  h4: classString(proseStyles.h4),
  list: classString(proseStyles.list),
  li: classString(proseStyles.li),
  checkbox: classString(proseStyles.checkbox),
  quote: classString(proseStyles.quote),
  table: classString(proseStyles.table),
  th: classString(proseStyles.th),
  td: classString(proseStyles.td),
  thProse: classString(proseStyles.th, proseStyles.proseCell),
  tdProse: classString(proseStyles.td, proseStyles.proseCell),
  hr: classString(proseStyles.hr),
  details: classString(proseStyles.details),
  summary: classString(proseStyles.summary),
  detailsBody: classString(proseStyles.detailsBody),
  sub: classString(proseStyles.sub),
  pre: classString(codeStyles.pre),
  code: classString(codeStyles.code),
  blockCode: classString(codeStyles.blockCode),
  figure: classString(mediaStyles.figure),
  figureInGrid: classString(mediaStyles.figure, mediaStyles.figureInGrid),
  figcaption: classString(mediaStyles.figcaption),
  figureGrid: classString(mediaStyles.figureGrid),
  video: classString(mediaStyles.video),
  videoInFigure: classString(mediaStyles.video, mediaStyles.videoInFigure),
  videoWrap: classString(mediaStyles.videoWrap),
  embed: classString(mediaStyles.embed),
  embedInFigure: classString(mediaStyles.embed, mediaStyles.embedInFigure),
  videoExpand: classString(mediaStyles.expand),
  imageInline: classString(mediaStyles.image, mediaStyles.imageInline),
} as const;

/** Where a markdown picture sits, which decides its box. */
export interface ImagePlacement {
  figure?: boolean;
  grid?: boolean;
  sized?: boolean;
  cell?: boolean;
}

/** The `md-image` picture's classes for a placement. */
export function markdownImageClass(at: ImagePlacement = {}): string {
  return classString(
    mediaStyles.image,
    mediaStyles.zoom,
    at.figure && mediaStyles.imageInFigure,
    at.grid && mediaStyles.imageInGrid,
    at.sized && mediaStyles.imageSized,
    at.cell && mediaStyles.imageInCell,
  );
}

/** The link around a markdown picture: a prose link that holds the box. */
export function markdownImageLinkClass(at: ImagePlacement = {}): string {
  return classString(
    proseStyles.link,
    mediaStyles.imageLink,
    at.figure && mediaStyles.imageLinkInFigure,
    at.sized && mediaStyles.imageLinkSized,
    at.sized && at.figure && mediaStyles.imageLinkSizedInFigure,
    at.grid && mediaStyles.imageLinkInGrid,
  );
}
