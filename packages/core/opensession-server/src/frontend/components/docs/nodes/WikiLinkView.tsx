import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";
import { useDocContext } from "../../../lib/docs-editor/context";
import { DOCS_PAGE_CHIP } from "../../../lib/docs-classes";
import { pageTitle } from "../../../../shared/docs/paths";
import { cn } from "../../../ui/cn";
import { IconFileText2 } from "../../icons";

/**
 * `[[Page]]`: a link to another page, drawn with its icon and title. A link
 * to a page that does not exist yet reads quieter, like Obsidian's.
 */
export function WikiLinkView({ node, selected }: ReactNodeViewProps) {
  const doc = useDocContext();
  const target = String(node.attrs.target ?? "");
  const label = node.attrs.label ? String(node.attrs.label) : null;
  const [resolved, setResolved] = useState<string | null | undefined>(
    undefined,
  );
  useEffect(() => {
    let alive = true;
    void doc.resolveWiki(target).then((path) => alive && setResolved(path));
    return () => {
      alive = false;
    };
  }, [doc, target]);
  const entry = resolved
    ? doc.entries.find((e) => e.path === resolved)
    : undefined;
  const heading = target.includes("#")
    ? target.slice(target.indexOf("#") + 1)
    : null;
  const text =
    label ??
    (resolved ? pageTitle(resolved) : target.split("#")[0]) +
      (heading ? ` › ${heading}` : "");
  return (
    <NodeViewWrapper
      as="span"
      className={cn(
        DOCS_PAGE_CHIP,
        resolved === null && "text-faint",
        selected && "docs-node-selected",
      )}
      onClick={(event: React.MouseEvent) => {
        if (!resolved) return;
        event.preventDefault();
        doc.openPage(doc.space, resolved);
      }}
      title={
        resolved
          ? `Open ${pageTitle(resolved)}`
          : "This page does not exist yet"
      }
    >
      <span aria-hidden className="mr-1 inline-flex align-[-3px]">
        {entry?.icon ? (
          <span className="leading-none">{entry.icon}</span>
        ) : (
          <IconFileText2 size={16} dense />
        )}
      </span>
      {text}
    </NodeViewWrapper>
  );
}
