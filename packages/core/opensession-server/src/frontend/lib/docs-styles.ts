import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  geometry,
  media,
  radius,
  shadow,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/**
 * Styles Docs (components/docs/) shares across its files. The page's prose
 * carries the classes a Markdown file opened on its own reads with, and
 * what only an editor has (carets, placeholders, task boxes, selected
 * nodes) is in lib/docs-editor/editor-styles.ts.
 */
export const docsStyles = stylex.create({
  /** The reading column every page and the home page share. */
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: { default: space.s24, [media.phone]: space.s16 },
  },
  /** A floating toolbar over the text (selection, link, table). */
  toolbar: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    padding: space.s4,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.popupRing,
    boxShadow: shadow.ringMd,
  },
  /** The glyph tile at the start of a `/` menu row. */
  suggestTile: {
    display: "flex",
    width: space.s32,
    height: space.s32,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
});
