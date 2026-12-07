import * as stylex from "@stylexjs/stylex";
import { codeStyles, markdownStyles, proseStyles } from "../markdown-classes";
import { mdColor, mdGlyph, mdSize } from "../markdown.stylex";
import { docsScale } from "../docs.stylex";
import { classString } from "../../ui/sx";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";

/**
 * The live page's look. A page reads like a Markdown file opened on its own,
 * so its nodes carry the same classes the Markdown renderer writes
 * (lib/markdown-classes.ts), keyed on the `markdown-doc` container. Tiptap
 * builds the DOM, so each node gets its class from its extension
 * (lib/docs-editor/extensions.ts); this adds what only an editor has: carets,
 * placeholders, task boxes, toggles, selected cells and nodes.
 */

// Placeholders: Tiptap's Placeholder marks the empty node it shows one on.
const EMPTY =
  ":is(.is-empty[data-placeholder], .is-editor-empty[data-placeholder])";
// A paragraph is a list item's or a cell's text, not a block of its own.
const IN_ITEM = ":is(li > *, li > div > *, td > *, th > *)";
// The last block in a callout, a toggle or a quote sits flush with its end.
const LAST_IN_BOX =
  ":is([data-node-view-content-react] > *, [data-type=detailsContent] > *, blockquote > *):last-child";
// The lead paragraph under a top-level heading 1 (as in a `.md` file).
const LEAD = ":is(.markdown-doc > h1 + *)";
// A task list inside a task: it follows its parent's text closely.
const NESTED = ":is(li > div > *)";
const CHECKED = ":is(input[type=checkbox]):checked";
const DONE = ":is([data-checked=true] > *)";
const OPEN = ":is(.is-open > *)";
const SELECTED_CELL = ":is(.selectedCell)";
const SELECTED_NODE = ":is(.ProseMirror-selectednode)";

const styles = stylex.create({
  /** The editor fills its column; the measure is the page's. */
  root: {
    maxWidth: "none",
    marginInline: 0,
    minHeight: docsScale.editorMin,
    outlineStyle: "none",
    caretColor: color.fg,
  },
  placeholder: {
    "::before": {
      content: { default: null, [EMPTY]: "attr(data-placeholder)" },
      float: { default: null, [EMPTY]: "left" },
      height: { default: null, [EMPTY]: 0 },
      color: { default: null, [EMPTY]: color.faint },
      pointerEvents: { default: null, [EMPTY]: "none" },
    },
  },
  /** The document's paragraph spacing, where an editor's paragraphs sit
   *  inside list items, cells and boxes that a rendered file has none in. */
  paragraph: {
    marginBottom: {
      default: space.s16,
      [LEAD]: space.s8,
      [IN_ITEM]: 0,
      [LAST_IN_BOX]: 0,
    },
  },
  link: { cursor: "text" },
  taskList: {
    paddingLeft: 0,
    marginTop: { default: 0, [NESTED]: space.s4 },
    marginBottom: { default: space.s16, [NESTED]: 0 },
  },
  taskItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: space.s10,
    marginBlock: space.s4,
    paddingLeft: 0,
    listStyleType: "none",
  },
  taskLabel: {
    flex: "none",
    display: "inline-flex",
    marginTop: docsScale.taskBoxDrop,
    userSelect: "none",
  },
  taskBox: {
    appearance: "none",
    position: "relative",
    width: mdSize.glyph,
    height: mdSize.glyph,
    margin: 0,
    borderWidth: mdSize.taskEdge,
    borderStyle: "solid",
    borderColor: { default: color.lineStrong, ":checked": color.fg },
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: { default: color.transparent, ":checked": color.fg },
    cursor: "pointer",
    "::after": {
      content: { default: null, [CHECKED]: '""' },
      position: { default: null, [CHECKED]: "absolute" },
      inset: { default: null, [CHECKED]: 0 },
      backgroundColor: { default: null, [CHECKED]: mdColor.bg },
      maskImage: { default: null, [CHECKED]: mdGlyph.check },
      maskPosition: { default: null, [CHECKED]: "center" },
      maskSize: { default: null, [CHECKED]: mdSize.checkMask },
      maskRepeat: { default: null, [CHECKED]: "no-repeat" },
    },
  },
  taskText: {
    flex: 1,
    minWidth: 0,
    color: { default: null, [DONE]: color.faint },
    textDecorationLine: { default: null, [DONE]: "line-through" },
    textDecorationColor: { default: null, [DONE]: color.lineStrong },
  },
  toggle: {
    display: "flex",
    gap: space.s4,
    marginTop: 0,
    marginBottom: space.s12,
  },
  toggleButton: {
    flex: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: docsScale.glyph,
    height: docsScale.toggleHeight,
    marginLeft: docsScale.toggleHang,
    padding: 0,
    borderStyle: "none",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    cursor: "pointer",
    "::before": {
      content: '""',
      width: 0,
      height: 0,
      borderTopWidth: docsScale.toggleArrowHalf,
      borderTopStyle: "solid",
      borderTopColor: color.transparent,
      borderBottomWidth: docsScale.toggleArrowHalf,
      borderBottomStyle: "solid",
      borderBottomColor: color.transparent,
      borderLeftWidth: docsScale.toggleArrow,
      borderLeftStyle: "solid",
      borderLeftColor: color.current,
      transitionProperty: "transform",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
      transform: { default: null, [OPEN]: docsScale.toggleOpen },
    },
  },
  toggleBody: { flex: 1, minWidth: 0 },
  toggleSummary: {
    display: "block",
    fontWeight: weight.medium,
    listStyleType: "none",
  },
  cell: {
    position: "relative",
    minWidth: docsScale.cellMin,
    borderLeftWidth: { default: 0, ":not(:first-child)": stroke.hairline },
    borderLeftStyle: "solid",
    borderLeftColor: color.line,
    "::after": {
      content: { default: null, [SELECTED_CELL]: '""' },
      position: { default: null, [SELECTED_CELL]: "absolute" },
      inset: { default: null, [SELECTED_CELL]: 0 },
      backgroundColor: {
        default: null,
        [SELECTED_CELL]: docsScale.cellSelected,
      },
      pointerEvents: { default: null, [SELECTED_CELL]: "none" },
    },
  },
  math: {
    cursor: "pointer",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    outlineWidth: { default: null, [SELECTED_NODE]: stroke.double },
    outlineStyle: { default: null, [SELECTED_NODE]: "solid" },
    outlineColor: { default: null, [SELECTED_NODE]: color.accent },
    outlineOffset: { default: null, [SELECTED_NODE]: space.s2 },
  },
  mathBlock: {
    display: "block",
    marginTop: space.s4,
    marginBottom: space.s16,
    paddingBlock: space.s8,
    textAlign: "center",
    overflowX: "auto",
  },
  /** A selected image, raw block or page link. */
  selected: {
    outlineWidth: stroke.double,
    outlineStyle: "solid",
    outlineColor: color.accent,
    outlineOffset: space.s2,
    borderRadius: radius.sm,
  },
  /** A code block's well: the frame is the block's, so no margin. */
  flushPre: { marginTop: 0, marginBottom: 0 },
  caret: {
    position: "relative",
    marginInline: docsScale.caretHang,
    borderInlineStartWidth: stroke.double,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: "var(--caret)",
    wordBreak: "normal",
    pointerEvents: "none",
  },
  caretLabel: {
    position: "absolute",
    bottom: "100%",
    left: docsScale.caretLabelLeft,
    paddingBlock: docsScale.caretLabelPadBlock,
    paddingInline: space.s6,
    borderRadius: radius.sm,
    borderBottomLeftRadius: 0,
    backgroundColor: "var(--caret)",
    color: color.onAccent,
    fontSize: text.meta,
    fontWeight: weight.medium,
    fontStyle: "normal",
    lineHeight: docsScale.caretLabelLeading,
    whiteSpace: "nowrap",
    userSelect: "none",
  },
  caretSelection: { backgroundColor: docsScale.caretSelection },
});

export const docsEditorStyles = styles;

/** The editor element: `markdown markdown-doc` are the hooks the prose
 *  keys on (lib/markdown-classes.ts); `docs-editor` is how the block
 *  handle and the toolbars find the page (components/docs). */
export const DOCS_EDITOR_CLASS = `markdown markdown-doc docs-editor ${classString(
  markdownStyles.root,
  markdownStyles.doc,
  styles.root,
)}`;

const heading = (level: 1 | 2 | 3 | 4) =>
  classString(
    [proseStyles.h1, proseStyles.h2, proseStyles.h3, proseStyles.h4][level - 1],
    styles.placeholder,
  );

/** Each node's and mark's class, by extension. */
export const DOCS_NODE_CLASS = {
  paragraph: classString(proseStyles.p, styles.paragraph, styles.placeholder),
  headings: [heading(1), heading(2), heading(3), heading(4)],
  list: classString(proseStyles.list),
  listItem: classString(proseStyles.li),
  taskList: classString(proseStyles.list, styles.taskList),
  taskItem: classString(styles.taskItem),
  taskLabel: classString(styles.taskLabel),
  taskBox: classString(styles.taskBox),
  taskText: classString(styles.taskText),
  quote: classString(proseStyles.quote),
  rule: classString(proseStyles.hr),
  bold: classString(proseStyles.strong),
  link: classString(proseStyles.link, styles.link),
  code: classString(codeStyles.code),
  table: classString(proseStyles.table),
  th: classString(proseStyles.th, styles.cell),
  td: classString(proseStyles.td, styles.cell),
  toggle: classString(styles.toggle),
  toggleButton: classString(styles.toggleButton),
  toggleBody: classString(styles.toggleBody),
  toggleSummary: classString(styles.toggleSummary),
  inlineMath: classString(styles.math),
  blockMath: classString(styles.math, styles.mathBlock),
  pre: classString(codeStyles.pre, styles.flushPre),
  blockCode: classString(codeStyles.blockCode),
  caret: classString(styles.caret),
  caretLabel: classString(styles.caretLabel),
  caretSelection: classString(styles.caretSelection),
} as const;
