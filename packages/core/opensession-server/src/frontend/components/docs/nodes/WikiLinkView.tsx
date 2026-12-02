import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import useSWR from "swr";
import { useDocContext } from "../../../lib/docs-editor/context";
import * as stylex from "@stylexjs/stylex";
import { docsScale } from "../../../lib/docs.stylex";
import { pageTitle } from "../../../../shared/docs/paths";
import { sx } from "../../../ui/sx";
import {
  color,
  corner,
  leading,
  media,
  radius,
  space,
  weight,
} from "../../../ui/tokens.stylex";
import { IconFileText2 } from "../../icons";

const styles = stylex.create({
  /** An inline link to another page. */
  chip: {
    cursor: "pointer",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    fontWeight: weight.medium,
    color: color.fg,
    textDecorationLine: "underline",
    textDecorationColor: {
      default: color.lineStrong,
      [media.hover]: { default: color.lineStrong, ":hover": color.fg },
    },
    textUnderlineOffset: docsScale.chipUnderlineOffset,
    backgroundColor: {
      default: null,
      [media.hover]: { default: null, ":hover": color.hover },
    },
  },
  missing: { color: color.faint },
  icon: {
    marginRight: space.s4,
    display: "inline-flex",
    verticalAlign: docsScale.chipIconDrop,
  },
  emoji: { lineHeight: leading.none },
});

/**
 * `[[Page]]`: a link to another page, drawn with its icon and title. A link
 * to a page that does not exist yet reads quieter, like Obsidian's.
 */
export function WikiLinkView({ node, selected }: ReactNodeViewProps) {
  const doc = useDocContext();
  const target = String(node.attrs.target ?? "");
  const label = node.attrs.label ? String(node.attrs.label) : null;
  // Undefined until resolved, null for a page that does not exist. A lookup
  // that failed says so instead of passing for a missing page.
  const lookup = useSWR(`docs:wiki:${doc.space}:${doc.path}:${target}`, () =>
    doc.resolveWiki(target),
  );
  const resolved = lookup.data;
  const unchecked = !!lookup.error && resolved === undefined;
  const entry = resolved
    ? doc.entries.find((e) => e.path === resolved)
    : undefined;
  const heading = target.includes("#")
    ? target.slice(target.indexOf("#") + 1)
    : null;
  const text =
    label ??
    (resolved ? pageTitle(resolved) : target.split("#")[0]) +
      (heading ? ` › ${heading}` : "");
  return (
    <NodeViewWrapper
      as="span"
      // `docs-node-selected` is the hook styles/blocks/docs-editor.css draws
      // the selection ring by.
      {...sx(
        [styles.chip, resolved === null && styles.missing],
        selected ? "docs-node-selected" : undefined,
      )}
      onClick={(event: React.MouseEvent) => {
        if (!resolved) return;
        event.preventDefault();
        doc.openPage(doc.space, resolved);
      }}
      title={
        resolved
          ? `Open ${pageTitle(resolved)}`
          : unchecked
            ? "Could not check this link"
            : "This page does not exist yet"
      }
    >
      <span aria-hidden {...stylex.props(styles.icon)}>
        {entry?.icon ? (
          <span {...stylex.props(styles.emoji)}>{entry.icon}</span>
        ) : (
          <IconFileText2 size={16} dense />
        )}
      </span>
      {text}
    </NodeViewWrapper>
  );
}
