import type { Editor } from "@tiptap/core";
import DragHandle from "@tiptap/extension-drag-handle-react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { useRef, useState } from "react";
import {
  DOC_BLOCKS,
  applyBlock,
  type BlockActions,
} from "../../lib/docs-editor/blocks";
import { Button } from "../../ui/button";
import { Menu, MENU_ICON } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import { IconCopy, IconGripVertical, IconPlus, IconTrash } from "../icons";
import { BlockGlyph } from "./BlockGlyph";

const TEXT_BLOCKS = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "codeBlock",
]);

/**
 * The controls left of the block under the pointer: + adds a block below
 * (and opens the `/` menu), the grip drags the block, and clicking the grip
 * opens the block's menu.
 */
export function BlockHandle({
  editor,
  actions,
}: {
  editor: Editor;
  actions: BlockActions;
}) {
  const target = useRef<{ node: PMNode | null; pos: number }>({
    node: null,
    pos: -1,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [kind, setKind] = useState<string | null>(null);

  const select = () => {
    const { node, pos } = target.current;
    if (!node || pos < 0) return false;
    editor.chain().focus().setNodeSelection(pos).run();
    return true;
  };

  const addBelow = () => {
    const { node, pos } = target.current;
    if (!node || pos < 0) return;
    const after = pos + node.nodeSize;
    const empty = node.type.name === "paragraph" && node.content.size === 0;
    if (empty) {
      editor
        .chain()
        .focus()
        .setTextSelection(pos + 1)
        .insertContent("/")
        .run();
      return;
    }
    editor
      .chain()
      .focus()
      .insertContentAt(after, {
        type: "paragraph",
        content: [{ type: "text", text: "/" }],
      })
      .command(({ tr }) => {
        tr.setSelection(TextSelection.create(tr.doc, after + 2));
        return true;
      })
      .run();
  };

  return (
    <DragHandle
      editor={editor}
      className="docs-block-handle"
      onNodeChange={({ node, pos }) => {
        if (menuOpen) return;
        target.current = { node, pos };
        setKind(node?.type.name ?? null);
      }}
    >
      <div className="flex items-center gap-0.5 pr-1">
        <Tooltip label="Add a block below">
          <Button
            variant="ghost"
            size="xs"
            icon={<IconPlus size={20} />}
            aria-label="Add a block below"
            onClick={addBelow}
          />
        </Tooltip>
        <Menu.Root
          open={menuOpen}
          onOpenChange={(open) => {
            if (open) select();
            setMenuOpen(open);
          }}
        >
          <Tooltip label="Drag to move, click for options">
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<IconGripVertical size={20} />}
                  aria-label="Block options"
                  data-drag-handle=""
                />
              }
            />
          </Tooltip>
          <Menu.Popup align="start" side="left">
            {kind && TEXT_BLOCKS.has(kind) && (
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger>
                  <span className="min-w-0 flex-1">Turn into</span>
                  <Menu.SubmenuArrow />
                </Menu.SubmenuTrigger>
                <Menu.Popup>
                  {DOC_BLOCKS.filter((block) => block.turnInto).map((block) => (
                    <Menu.Item
                      key={block.id}
                      onClick={() => {
                        const { pos } = target.current;
                        if (pos >= 0)
                          editor
                            .chain()
                            .focus()
                            .setTextSelection(pos + 1)
                            .run();
                        applyBlock(editor, block.id, actions);
                      }}
                    >
                      <span className="inline-flex w-5 justify-center text-label font-semibold text-dim">
                        <BlockGlyph icon={block.icon} />
                      </span>
                      {block.label}
                    </Menu.Item>
                  ))}
                </Menu.Popup>
              </Menu.SubmenuRoot>
            )}
            <Menu.Item
              onClick={() => {
                const { node, pos } = target.current;
                if (!node || pos < 0) return;
                editor
                  .chain()
                  .focus()
                  .insertContentAt(pos + node.nodeSize, node.toJSON())
                  .run();
              }}
            >
              <IconCopy size={20} className={MENU_ICON} />
              Duplicate
            </Menu.Item>
            <Menu.Separator />
            <Menu.Item
              tone="danger"
              onClick={() => {
                const { node, pos } = target.current;
                if (!node || pos < 0) return;
                const tr = editor.state.tr.setSelection(
                  NodeSelection.create(editor.state.doc, pos),
                );
                editor.view.dispatch(tr.deleteSelection());
                editor.commands.focus();
              }}
            >
              <IconTrash size={20} />
              Delete
            </Menu.Item>
          </Menu.Popup>
        </Menu.Root>
      </div>
    </DragHandle>
  );
}
