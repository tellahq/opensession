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
import * as stylex from "@stylexjs/stylex";
import {
  color,
  media,
  motion,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { classString } from "../../ui/sx";

const styles = stylex.create({
  /** The handle fades out between blocks; touch has none (blocks move by
   *  the `/` menu there). */
  handle: {
    display: { default: null, [media.touch]: "none" },
    opacity: { default: 1, ":empty": 0, ":is([data-hidden])": 0 },
    transitionProperty: "opacity",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  bar: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    paddingRight: space.s4,
  },
  glyph: {
    display: "inline-flex",
    width: space.s20,
    justifyContent: "center",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  label: { minWidth: 0, flex: 1 },
});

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
      className={classString(styles.handle)}
      onNodeChange={({ node, pos }) => {
        if (menuOpen) return;
        target.current = { node, pos };
        setKind(node?.type.name ?? null);
      }}
    >
      <div {...stylex.props(styles.bar)}>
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
                  <span {...stylex.props(styles.label)}>Turn into</span>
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
                      <span {...stylex.props(styles.glyph)}>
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
