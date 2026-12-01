import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";

interface Heading {
  level: number;
  text: string;
  pos: number;
}

function readHeadings(editor: Editor): Heading[] {
  const out: Heading[] = [];
  editor.state.doc.forEach((node, offset) => {
    if (node.type.name === "heading" && node.textContent.trim())
      out.push({
        level: Number(node.attrs.level),
        text: node.textContent,
        pos: offset,
      });
  });
  return out;
}

/**
 * The page's headings as a strip of short lines at the pane's right edge.
 * Hovering or focusing it opens the list; a heading scrolls into view.
 */
export function DocOutline({ editor }: { editor: Editor }) {
  const [headings, setHeadings] = useState<Heading[]>(() =>
    readHeadings(editor),
  );
  const [active, setActive] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setHeadings(readHeadings(editor)));
    };
    editor.on("update", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      editor.off("update", update);
    };
  }, [editor]);

  // Which heading the reader is under.
  useEffect(() => {
    const scroller = editor.view.dom.closest("[data-page-scroll]");
    if (!scroller) return;
    const onScroll = () => {
      const top = scroller.getBoundingClientRect().top + 80;
      let current = 0;
      headings.forEach((heading, index) => {
        const dom = editor.view.nodeDOM(heading.pos);
        if (
          dom instanceof HTMLElement &&
          dom.getBoundingClientRect().top <= top
        )
          current = index;
      });
      setActive(current);
    };
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [editor, headings]);

  if (headings.length < 2) return null;
  const minLevel = Math.min(...headings.map((h) => h.level));

  const go = (heading: Heading) => {
    const dom = editor.view.nodeDOM(heading.pos);
    if (dom instanceof HTMLElement)
      dom.scrollIntoView({ behavior: "smooth", block: "start" });
    editor.commands.setTextSelection(heading.pos + 1);
  };

  return (
    <nav
      aria-label="Outline"
      className="group/outline absolute top-12 right-3 z-2 flex flex-col items-end"
    >
      <div className="flex flex-col items-end gap-2 py-2 pr-1 group-hover/outline:invisible group-focus-within/outline:invisible">
        {headings.map((heading, index) => (
          <span
            key={heading.pos}
            aria-hidden
            className={cn(
              "h-0.5 rounded-full transition-colors",
              index === active ? "bg-fg" : "bg-line-strong",
            )}
            style={{
              width: `${Math.max(8, 20 - (heading.level - minLevel) * 5)}px`,
            }}
          />
        ))}
      </div>
      {/* ui-audit-keep: the outline list is a reading aid that opens from the strip under the pointer or keyboard focus. */}
      <div className="invisible absolute top-0 right-0 w-60 rounded-popup bg-popup-glass p-1 opacity-0 transition-opacity [backdrop-filter:var(--popup-blur)] smooth-shadow-ring-md [--smooth-ring-color:var(--popup-ring)] group-hover/outline:visible group-hover/outline:opacity-100 group-focus-within/outline:visible group-focus-within/outline:opacity-100">
        {headings.map((heading, index) => (
          <ListRow
            key={heading.pos}
            align="center"
            onClick={() => go(heading)}
            className={cn(
              "min-h-8 py-1",
              index === active ? "text-fg" : "text-dim",
            )}
            style={{ paddingLeft: `${8 + (heading.level - minLevel) * 12}px` }}
          >
            <span className="truncate text-label">{heading.text}</span>
          </ListRow>
        ))}
      </div>
    </nav>
  );
}
