import type { Editor } from "@tiptap/core";
import { BubbleMenu } from "@tiptap/react/menus";
import * as stylex from "@stylexjs/stylex";
import { docsStyles } from "../../lib/docs-styles";
import { Button } from "../../ui/button";
import { Menu, MENU_ICON } from "../../ui/menu";
import { IconDotsHorizontal, IconPlus, IconTrash } from "../icons";

/** Row and column controls while the caret is in a table. */
export function TableBubble({ editor }: { editor: Editor }) {
  const run =
    (fn: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) =>
    () =>
      fn(editor.chain().focus()).run();
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableBubble"
      options={{
        placement: "top",
        offset: 8,
        flip: true,
        shift: { padding: 8 },
      }}
      shouldShow={({ editor: ed }) =>
        ed.isEditable && ed.isActive("table") && ed.state.selection.empty
      }
      {...stylex.props(docsStyles.toolbar)}
    >
      <Button
        variant="ghost"
        size="md"
        icon={<IconPlus size={20} />}
        onClick={run((c) => c.addRowAfter())}
      >
        Row
      </Button>
      <Button
        variant="ghost"
        size="md"
        icon={<IconPlus size={20} />}
        onClick={run((c) => c.addColumnAfter())}
      >
        Column
      </Button>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              icon={<IconDotsHorizontal size={20} />}
              aria-label="More table options"
            />
          }
        />
        <Menu.Popup align="end">
          <Menu.Item onClick={run((c) => c.addRowBefore())}>
            Add row above
          </Menu.Item>
          <Menu.Item onClick={run((c) => c.addColumnBefore())}>
            Add column left
          </Menu.Item>
          <Menu.Item onClick={run((c) => c.toggleHeaderRow())}>
            Toggle header row
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item onClick={run((c) => c.deleteRow())}>Delete row</Menu.Item>
          <Menu.Item onClick={run((c) => c.deleteColumn())}>
            Delete column
          </Menu.Item>
          <Menu.Item tone="danger" onClick={run((c) => c.deleteTable())}>
            <IconTrash size={20} className={MENU_ICON} />
            Delete table
          </Menu.Item>
        </Menu.Popup>
      </Menu.Root>
    </BubbleMenu>
  );
}
