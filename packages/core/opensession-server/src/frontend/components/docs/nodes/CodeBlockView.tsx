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
import * as stylex from "@stylexjs/stylex";
import { docsScale, docsCodeMarker } from "../../../lib/docs.stylex";
import { Button } from "../../../ui/button";
import { sx } from "../../../ui/sx";
import { Menu, MenuCheck } from "../../../ui/menu";
import { toast } from "../../../ui/toast";
import { IconCopy } from "../../icons";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
  text,
} from "../../../ui/tokens.stylex";

const styles = stylex.create({
  block: { position: "relative" },
  /** The language and copy controls over the code. */
  bar: {
    position: "absolute",
    top: space.s6,
    right: space.s6,
    left: space.s6,
    zIndex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s4,
    // ui-audit-keep: the code's own chrome stays off the source until the block is hovered or focused, as in the chat's code blocks.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", docsCodeMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
      ":focus-within": 1,
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  languageMenu: { maxHeight: docsScale.languageMenuMax },
  /** A Mermaid diagram drawn under its source. */
  diagram: {
    marginTop: space.s8,
    marginBottom: space.s20,
    overflowX: "auto",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s16,
  },
  error: { fontSize: text.label, color: color.faint },
});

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
    <NodeViewWrapper
      // `docs-code-block` is the hook styles/blocks/docs-editor.css styles
      // the code well by.
      {...sx([docsCodeMarker, styles.block], "docs-code-block")}
    >
      <div {...stylex.props(styles.bar)} contentEditable={false}>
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
          <Menu.Popup align="start" xstyle={styles.languageMenu}>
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
        <div contentEditable={false} {...stylex.props(styles.diagram)}>
          {svg ? (
            // Mermaid's own SVG output, rendered by lib/mermaid.ts.
            // `md-mermaid` is the hook styles/base-markdown.css sizes it by.
            <div
              className="md-mermaid"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <p {...stylex.props(styles.error)}>
              The diagram has an error. Check the source above.
            </p>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}
