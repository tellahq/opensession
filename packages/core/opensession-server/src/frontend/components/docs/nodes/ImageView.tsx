import { docsEditorStyles } from "../../../lib/docs-editor/editor-styles";
import { numberAttr, stringAttr } from "../../../lib/docs-editor/attrs";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useRef, useState } from "react";
import { docAssetUrl, useDocContext } from "../../../lib/docs-editor/context";
import * as stylex from "@stylexjs/stylex";
import { docsScale, docsImageMarker } from "../../../lib/docs.stylex";
import { sx } from "../../../ui/sx";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
  text,
} from "../../../ui/tokens.stylex";

const MIN_WIDTH = 80;

const styles = stylex.create({
  /** An image sits in the flow like a paragraph of the page. */
  block: { marginTop: space.s4, marginBottom: space.s20 },
  /** The image's frame: centred, sized by its width attribute. */
  frame: { position: "relative", marginInline: "auto", maxWidth: "100%" },
  missing: {
    display: "flex",
    minHeight: docsScale.imageMissingMinHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s16,
    paddingBlock: space.s24,
    fontSize: text.label,
    color: color.faint,
  },
  image: {
    display: "block",
    height: "auto",
    width: "100%",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  /** The grab bars on the image's sides. */
  handle: {
    position: "absolute",
    top: docsScale.imageHandleTop,
    height: space.s48,
    width: space.s6,
    translate: docsScale.imageHandleCenter,
    cursor: "ew-resize",
    borderRadius: radius.pill,
    backgroundColor: docsScale.imageHandleInk,
    // ui-audit-keep: resize bars are a pointer affordance on top of the image; touch keeps the image's default width.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", docsImageMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  handleLeft: { left: space.s8 },
  handleRight: { right: space.s8 },
});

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
    <NodeViewWrapper {...stylex.props(styles.block)} data-drag-handle="">
      <div
        ref={frame}
        {...sx(
          [
            docsImageMarker,
            styles.frame,
            selected && docsEditorStyles.selected,
          ],
          undefined,
          width ? { width: `${width}px` } : undefined,
        )}
      >
        {failed ? (
          <div {...stylex.props(styles.missing)}>Image not found: {src}</div>
        ) : (
          <img
            src={url}
            alt={String(node.attrs.alt ?? "")}
            title={node.attrs.title ? String(node.attrs.title) : undefined}
            draggable={false}
            onError={() => setFailed(true)}
            {...stylex.props(styles.image)}
          />
        )}
        {editor.isEditable && !failed && (
          <>
            <span
              aria-hidden
              {...stylex.props(styles.handle, styles.handleLeft)}
              onPointerDown={(event) => startResize(event, "left")}
            />
            <span
              aria-hidden
              {...stylex.props(styles.handle, styles.handleRight)}
              onPointerDown={(event) => startResize(event, "right")}
            />
          </>
        )}
      </div>
    </NodeViewWrapper>
  );
}
