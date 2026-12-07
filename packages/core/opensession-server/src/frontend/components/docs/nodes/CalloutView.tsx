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
import { calloutClasses } from "../../../lib/callout-block";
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
  // The chat's callout (lib/callout-block.ts), with an editable body.
  const parts = calloutClasses(known);
  return (
    <NodeViewWrapper
      // `md-callout md-callout-<kind>` are the callout's hooks, as in chat.
      className={cn("md-callout", `md-callout-${known}`, parts.root)}
    >
      {/* The kind's glyph tile, beside the body. */}
      <span contentEditable={false} className={parts.icon}>
        <CalloutGlyph kind={known} className={parts.glyph} />
      </span>
      <div className={cn("md-callout-body", parts.body)}>
        <div contentEditable={false} className={parts.title}>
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
        <NodeViewContent />
      </div>
    </NodeViewWrapper>
  );
}
