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

/**
 * A callout (`> [!NOTE]`), drawn like the chat's callouts: a rule and an
 * icon in the kind's colour. The icon picks the kind.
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
      className={cn("md-callout docs-callout", `md-callout-${known}`)}
    >
      <div contentEditable={false} className="md-callout-title">
        <Menu.Root>
          <Menu.Trigger
            disabled={!editor.isEditable}
            render={
              <Button
                variant="ghost"
                size="xs"
                icon={<CalloutGlyph kind={known} />}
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
        <span>{title ?? calloutKindLabel(known)}</span>
      </div>
      <NodeViewContent className="docs-callout-body" />
    </NodeViewWrapper>
  );
}
