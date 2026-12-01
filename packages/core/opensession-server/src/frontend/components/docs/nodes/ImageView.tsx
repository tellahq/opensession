import { numberAttr, stringAttr } from "../../../lib/docs-editor/attrs";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useRef, useState } from "react";
import { docAssetUrl, useDocContext } from "../../../lib/docs-editor/context";
import { DOCS_IMAGE, DOCS_IMAGE_HANDLE } from "../../../lib/docs-classes";
import { cn } from "../../../ui/cn";

const MIN_WIDTH = 80;

/**
 * An image block: drawn from the page's folder, with handles on both sides
 * to set its width (saved as `<img width>` or Obsidian's `![[x|w]]`).
 */
export function ImageView({
  node,
  updateAttributes,
  selected,
  editor,
}: ReactNodeViewProps) {
  const doc = useDocContext();
  const frame = useRef<HTMLDivElement>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const src = stringAttr.parse(node.attrs.src ?? null) ?? "";
  const url = docAssetUrl(doc.space, doc.path, src, !!node.attrs.wiki);
  const width = dragWidth ?? numberAttr.parse(node.attrs.width ?? null);

  const startResize = (event: React.PointerEvent, side: "left" | "right") => {
    event.preventDefault();
    event.stopPropagation();
    const box = frame.current?.getBoundingClientRect();
    const column = frame.current?.parentElement?.getBoundingClientRect();
    if (!box || !column) return;
    const startX = event.clientX;
    const startWidth = box.width;
    let latest = startWidth;
    const move = (e: PointerEvent) => {
      // Images are centred, so a handle moves both edges.
      const delta = (e.clientX - startX) * (side === "right" ? 2 : -2);
      latest = Math.round(
        Math.max(MIN_WIDTH, Math.min(column.width, startWidth + delta)),
      );
      setDragWidth(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDragWidth(null);
      updateAttributes({ width: latest >= column.width - 2 ? null : latest });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <NodeViewWrapper className="docs-image-block" data-drag-handle="">
      <div
        ref={frame}
        className={cn(DOCS_IMAGE, selected && "docs-node-selected")}
        style={width ? { width: `${width}px` } : undefined}
      >
        {failed ? (
          <div className="flex min-h-24 items-center justify-center rounded-lg bg-panel px-4 py-6 text-label text-faint">
            Image not found: {src}
          </div>
        ) : (
          <img
            src={url}
            alt={String(node.attrs.alt ?? "")}
            title={node.attrs.title ? String(node.attrs.title) : undefined}
            draggable={false}
            onError={() => setFailed(true)}
            className="block h-auto w-full rounded-lg"
          />
        )}
        {editor.isEditable && !failed && (
          <>
            <span
              aria-hidden
              className={cn(DOCS_IMAGE_HANDLE, "left-2")}
              onPointerDown={(event) => startResize(event, "left")}
            />
            <span
              aria-hidden
              className={cn(DOCS_IMAGE_HANDLE, "right-2")}
              onPointerDown={(event) => startResize(event, "right")}
            />
          </>
        )}
      </div>
    </NodeViewWrapper>
  );
}
