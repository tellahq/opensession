import { NodeSelection } from "@tiptap/pm/state";
import { linkHref } from "../../lib/docs-editor/attrs";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useEffect, useState } from "react";
import {
  DOC_BLOCKS,
  applyBlock,
  currentBlockId,
  type BlockActions,
} from "../../lib/docs-editor/blocks";
import * as stylex from "@stylexjs/stylex";
import { docsStyles } from "../../lib/docs-styles";
import { docsScale } from "../../lib/docs.stylex";
import { color, geometry, space, text, weight } from "../../ui/tokens.stylex";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Menu, MenuCheck } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowUpRight,
  IconBold,
  IconCode,
  IconItalic,
  IconLink,
  IconStrikethrough,
  IconTrash,
} from "../icons";
import { BlockGlyph } from "./BlockGlyph";

const styles = stylex.create({
  group: { display: "flex", alignItems: "center", gap: space.s4 },
  linkField: { width: docsScale.linkField },
  href: {
    maxWidth: docsScale.linkHrefMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingInline: space.s8,
    fontSize: text.label,
    color: color.dim,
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
  divider: {
    marginInline: space.s2,
    height: space.s20,
    width: geometry.hairline,
    backgroundColor: color.divider,
  },
});

function isMac() {
  return (
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform)
  );
}

/**
 * The toolbar over selected text: turn the block into another kind, mark
 * the text, or link it. With the caret in a link, it edits that link.
 */
export function FormatBubble({
  editor,
  actions,
  onOpenLink,
}: {
  editor: Editor;
  actions: BlockActions;
  onOpenLink: (href: string) => void;
}) {
  const [linking, setLinking] = useState(false);
  const [draft, setDraft] = useState("");
  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      bold: ed.isActive("bold"),
      italic: ed.isActive("italic"),
      strike: ed.isActive("strike"),
      code: ed.isActive("code"),
      link: ed.isActive("link"),
      href: linkHref(ed),
      block: currentBlockId(ed),
      empty: ed.state.selection.empty,
    }),
  });
  const mod = isMac() ? "⌘" : "Ctrl";

  // Cmd/Ctrl+K links the selection, as in every editor.
  useEffect(() => {
    const dom = editor.view.dom;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey
      )
        return;
      if (editor.state.selection.empty && !editor.isActive("link")) return;
      event.preventDefault();
      setDraft(linkHref(editor));
      setLinking(true);
    };
    dom.addEventListener("keydown", onKey);
    return () => dom.removeEventListener("keydown", onKey);
  }, [editor]);
  const current =
    DOC_BLOCKS.find((block) => block.id === state.block) ?? DOC_BLOCKS[0];

  const applyLink = () => {
    const href = draft.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else
      chain
        .setLink({
          href: /^[a-z][a-z0-9+.-]*:|^[./#]|\.md$/i.test(href)
            ? href
            : `https://${href}`,
        })
        .run();
    setLinking(false);
  };

  const mark = (
    label: string,
    keys: string[],
    active: boolean,
    icon: React.ReactNode,
    run: () => void,
  ) => (
    <Tooltip label={label} shortcut={keys}>
      <Button
        variant={active ? "default" : "ghost"}
        size="sm"
        icon={icon}
        aria-label={label}
        aria-pressed={active}
        onClick={run}
      />
    </Tooltip>
  );

  return (
    <BubbleMenu
      editor={editor}
      options={{
        placement: "top",
        offset: 8,
        flip: true,
        shift: { padding: 8 },
      }}
      shouldShow={({ editor: ed, from, to }) => {
        if (!ed.isEditable) return false;
        if (
          ed.isActive("codeBlock") ||
          ed.isActive("image") ||
          ed.isActive("rawBlock")
        )
          return false;
        // A caret in a link shows the link's own controls.
        if (from === to) return ed.isActive("link");
        if (ed.state.selection instanceof NodeSelection) return false;
        return ed.state.doc.textBetween(from, to, " ").trim().length > 0;
      }}
      {...stylex.props(docsStyles.toolbar)}
    >
      {linking ? (
        <form
          {...stylex.props(styles.group)}
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <Input
            autoFocus
            size="sm"
            value={draft}
            placeholder="Paste a link or a page path"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setLinking(false);
                editor.commands.focus();
              }
            }}
            xstyle={styles.linkField}
          />
          <Button type="submit" size="sm" variant="primary">
            Link
          </Button>
        </form>
      ) : state.empty && state.link ? (
        <div {...stylex.props(styles.group)}>
          <span {...stylex.props(styles.href)}>{state.href}</span>
          <Tooltip label="Open link">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconArrowUpRight size={20} />}
              aria-label="Open link"
              onClick={() => onOpenLink(state.href)}
            />
          </Tooltip>
          <Tooltip label="Edit link">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconLink size={20} />}
              aria-label="Edit link"
              onClick={() => {
                setDraft(state.href);
                setLinking(true);
              }}
            />
          </Tooltip>
          <Tooltip label="Remove link">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconTrash size={20} />}
              aria-label="Remove link"
              onClick={() =>
                editor.chain().focus().extendMarkRange("link").unsetLink().run()
              }
            />
          </Tooltip>
        </div>
      ) : (
        <>
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button variant="ghost" size="sm" caret>
                  {current.label}
                </Button>
              }
            />
            <Menu.Popup align="start">
              {DOC_BLOCKS.filter((block) => block.turnInto).map((block) => (
                <Menu.Item
                  key={block.id}
                  onClick={() => applyBlock(editor, block.id, actions)}
                >
                  <span {...stylex.props(styles.glyph)}>
                    <BlockGlyph icon={block.icon} />
                  </span>
                  <span {...stylex.props(styles.label)}>{block.label}</span>
                  <MenuCheck on={block.id === state.block} />
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Root>
          <span aria-hidden {...stylex.props(styles.divider)} />
          {mark("Bold", [mod, "B"], state.bold, <IconBold size={20} />, () =>
            editor.chain().focus().toggleBold().run(),
          )}
          {mark(
            "Italic",
            [mod, "I"],
            state.italic,
            <IconItalic size={20} />,
            () => editor.chain().focus().toggleItalic().run(),
          )}
          {mark(
            "Strikethrough",
            [mod, "⇧", "S"],
            state.strike,
            <IconStrikethrough size={20} />,
            () => editor.chain().focus().toggleStrike().run(),
          )}
          {mark("Code", [mod, "E"], state.code, <IconCode size={20} />, () =>
            editor.chain().focus().toggleCode().run(),
          )}
          {mark("Link", [mod, "K"], state.link, <IconLink size={20} />, () => {
            setDraft(state.href);
            setLinking(true);
          })}
        </>
      )}
    </BubbleMenu>
  );
}
