import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { useEffect, useState } from "react";
import {
  CODE_LANGUAGES,
  codeLanguageLabel,
} from "../../../lib/docs-editor/languages";
import { renderDocsMermaid } from "../../../lib/docs-editor/mermaid";
import { stringAttr } from "../../../lib/docs-editor/attrs";
import { DOCS_CODE_BAR, DOCS_DIAGRAM } from "../../../lib/docs-classes";
import { Button } from "../../../ui/button";
import { Menu, MenuCheck } from "../../../ui/menu";
import { toast } from "../../../ui/toast";
import { IconCopy } from "../../icons";

/**
 * A code block with its language picker and a copy button. A `mermaid`
 * block also draws the diagram under its source.
 */
export function CodeBlockView({
  node,
  updateAttributes,
  editor,
}: ReactNodeViewProps) {
  const language = stringAttr.parse(node.attrs.language ?? null);
  const source = node.textContent;
  const mermaid = language === "mermaid";
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!mermaid) return;
    let alive = true;
    const timer = setTimeout(() => {
      void renderDocsMermaid(source)
        .then((out) => {
          if (!alive) return;
          setSvg(out);
          setFailed(!out && !!source.trim());
        })
        .catch(() => alive && setFailed(true));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [mermaid, source]);

  return (
    <NodeViewWrapper className="docs-code-block group/code relative">
      <div className={DOCS_CODE_BAR} contentEditable={false}>
        <Menu.Root>
          <Menu.Trigger
            render={
              <Button
                variant="ghost"
                size="xs"
                caret
                disabled={!editor.isEditable}
              >
                {codeLanguageLabel(language)}
              </Button>
            }
          />
          <Menu.Popup align="start" className="max-h-80">
            {CODE_LANGUAGES.map((option) => (
              <Menu.Item
                key={option.id ?? "plain"}
                onClick={() => updateAttributes({ language: option.id })}
              >
                <MenuCheck on={option.id === language} />
                {option.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
        <Button
          variant="ghost"
          size="xs"
          icon={<IconCopy size={20} />}
          aria-label="Copy code"
          onClick={() => {
            void navigator.clipboard
              .writeText(source)
              .then(() => toast("Code copied"));
          }}
        />
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" />
      </pre>
      {mermaid && (svg || failed) && (
        <div contentEditable={false} className={DOCS_DIAGRAM}>
          {svg ? (
            // Mermaid's own SVG output, rendered by lib/mermaid.ts.
            <div
              className="md-mermaid"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <p className="text-label text-faint">
              The diagram has an error. Check the source above.
            </p>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}
