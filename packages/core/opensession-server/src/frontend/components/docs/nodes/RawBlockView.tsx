import { docsEditorStyles } from "../../../lib/docs-editor/editor-styles";
import { stringAttr } from "../../../lib/docs-editor/attrs";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useDocContext } from "../../../lib/docs-editor/context";
import * as stylex from "@stylexjs/stylex";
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
    borderRadius: radius.card,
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
      {...stylex.props(styles.block, selected && docsEditorStyles.selected)}
      data-drag-handle=""
      onDoubleClick={edit}
      title="Markdown kept as written. Double-click to edit."
    >
      <pre {...stylex.props(styles.source)}>{source}</pre>
    </NodeViewWrapper>
  );
}
