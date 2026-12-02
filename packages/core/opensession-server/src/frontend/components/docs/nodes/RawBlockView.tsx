import { stringAttr } from "../../../lib/docs-editor/attrs";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useDocContext } from "../../../lib/docs-editor/context";
import * as stylex from "@stylexjs/stylex";
import { sx } from "../../../ui/sx";
import {
  color,
  corner,
  font,
  radius,
  space,
  text,
} from "../../../ui/tokens.stylex";

const styles = stylex.create({
  block: {
    marginBlock: space.s12,
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.codeWell,
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  source: {
    margin: 0,
    whiteSpace: "pre-wrap",
    backgroundColor: color.transparent,
    padding: 0,
    fontFamily: font.mono,
    fontSize: text.label,
    color: color.dim,
  },
});

/**
 * Markdown the editor has no block for (raw HTML, reference definitions),
 * kept exactly as written. Shown as its source; double-click to edit it.
 */
export function RawBlockView({
  node,
  getPos,
  selected,
  editor,
}: ReactNodeViewProps) {
  const doc = useDocContext();
  const source = stringAttr.parse(node.attrs.source ?? null) ?? "";
  const edit = () => {
    const pos = getPos();
    if (editor.isEditable && pos !== undefined) doc.editRaw(pos, source);
  };
  return (
    <NodeViewWrapper
      // `docs-node-selected` is the hook styles/blocks/docs-editor.css draws
      // the selection ring by.
      {...sx(styles.block, selected ? "docs-node-selected" : undefined)}
      data-drag-handle=""
      onDoubleClick={edit}
      title="Markdown kept as written. Double-click to edit."
    >
      <pre {...stylex.props(styles.source)}>{source}</pre>
    </NodeViewWrapper>
  );
}
