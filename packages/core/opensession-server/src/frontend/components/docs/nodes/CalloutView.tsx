import { stringAttr } from "../../../lib/docs-editor/attrs";
import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { CALLOUT_KINDS } from "../../../../shared/docs/schema";
import { calloutKindLabel } from "../../../lib/docs-editor/callouts";
import { cn } from "../../../ui/cn";
import { Button } from "../../../ui/button";
import { Menu, MenuCheck } from "../../../ui/menu";
import { CalloutGlyph } from "../CalloutGlyph";
import { IconChevronDown } from "../../icons";

/**
 * A callout (`> [!NOTE]`), drawn like the chat's callouts: the kind's glyph
 * tile beside its title and body. The chevron after the title picks the kind.
 */
export function CalloutView({
  node,
  updateAttributes,
  editor,
}: ReactNodeViewProps) {
  const kind = stringAttr.parse(node.attrs.kind ?? null) ?? "note";
  const known = CALLOUT_KINDS.find((k) => k === kind) ?? "note";
  const title = stringAttr.parse(node.attrs.title ?? null) || null;
  return (
    <NodeViewWrapper
      // Hooks only: `md-callout*` are the chat's callout styles
      // (styles/blocks/callout.css), `docs-callout*` the editor's own
      // (styles/blocks/docs-editor.css).
      className={cn("md-callout docs-callout", `md-callout-${known}`)}
    >
      {/* The kind's glyph tile (styles/blocks/callout.css), beside the body. */}
      <span contentEditable={false} className="md-callout-icon">
        <CalloutGlyph kind={known} />
      </span>
      <div className="md-callout-body">
        <div contentEditable={false} className="md-callout-title">
          <span>{title ?? calloutKindLabel(known)}</span>
          <Menu.Root>
            <Menu.Trigger
              disabled={!editor.isEditable}
              render={
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<IconChevronDown size={20} />}
                  aria-label="Callout type"
                />
              }
            />
            <Menu.Popup align="start">
              {CALLOUT_KINDS.map((option) => (
                <Menu.Item
                  key={option}
                  onClick={() => updateAttributes({ kind: option })}
                >
                  <MenuCheck on={option === known} />
                  {calloutKindLabel(option)}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Root>
        </div>
        <NodeViewContent className="docs-callout-body" />
      </div>
    </NodeViewWrapper>
  );
}
