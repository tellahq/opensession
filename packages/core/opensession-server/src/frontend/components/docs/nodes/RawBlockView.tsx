import { stringAttr } from "../../../lib/docs-editor/attrs";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useDocContext } from "../../../lib/docs-editor/context";
import { DOCS_RAW_BLOCK } from "../../../lib/docs-classes";
import { cn } from "../../../ui/cn";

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
      className={cn(DOCS_RAW_BLOCK, selected && "docs-node-selected")}
      data-drag-handle=""
      onDoubleClick={edit}
      title="Markdown kept as written. Double-click to edit."
    >
      <pre className="m-0 whitespace-pre-wrap bg-transparent p-0 font-mono text-label text-dim">
        {source}
      </pre>
    </NodeViewWrapper>
  );
}
