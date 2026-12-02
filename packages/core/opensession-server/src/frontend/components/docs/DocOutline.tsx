import type { Editor } from "@tiptap/core";
import * as stylex from "@stylexjs/stylex";
import type { Node as PmNode } from "@tiptap/pm/model";
import { useSyncExternalStore } from "react";
import { docsOutlineMarker, docsScale } from "../../lib/docs.stylex";
import { ListRow } from "../../ui/list-row";
import {
  color,
  controlHeight,
  corner,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
} from "../../ui/tokens.stylex";

interface Heading {
  level: number;
  text: string;
  pos: number;
}

function readHeadings(doc: PmNode): Heading[] {
  const out: Heading[] = [];
  doc.forEach((node, offset) => {
    if (node.type.name === "heading" && node.textContent.trim())
      out.push({
        level: Number(node.attrs.level),
        text: node.textContent,
        pos: offset,
      });
  });
  return out;
}

/** The index of the last heading above the top of the page's scroller. */
function headingAbove(editor: Editor): number {
  const scroller = editor.view.dom.closest("[data-page-scroll]");
  if (!scroller) return 0;
  const top = scroller.getBoundingClientRect().top + 80;
  let current = 0;
  readHeadings(editor.state.doc).forEach((heading, index) => {
    const dom = editor.view.nodeDOM(heading.pos);
    if (dom instanceof HTMLElement && dom.getBoundingClientRect().top <= top)
      current = index;
  });
  return current;
}

/**
 * The page's headings as a strip of short lines at the pane's right edge.
 * Hovering or focusing it opens the list; a heading scrolls into view.
 */
export function DocOutline({ editor }: { editor: Editor }) {
  // The document changes identity with every edit; the headings are read
  // from the one on screen.
  const doc = useSyncExternalStore(
    (changed) => {
      editor.on("update", changed);
      return () => {
        editor.off("update", changed);
      };
    },
    () => editor.state.doc,
  );
  const headings = readHeadings(doc);
  // Which heading the reader is under: the last one above the pane's top.
  const active = useSyncExternalStore(
    (changed) => {
      const scroller = editor.view.dom.closest("[data-page-scroll]");
      scroller?.addEventListener("scroll", changed, { passive: true });
      editor.on("update", changed);
      return () => {
        scroller?.removeEventListener("scroll", changed);
        editor.off("update", changed);
      };
    },
    () => headingAbove(editor),
  );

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
      {...stylex.props(styles.outline, docsOutlineMarker)}
    >
      <div {...stylex.props(styles.strip)}>
        {headings.map((heading, index) => (
          <span
            key={heading.pos}
            aria-hidden
            {...stylex.props(
              styles.line,
              index === active && styles.lineActive,
            )}
            style={{
              width: `${Math.max(8, 20 - (heading.level - minLevel) * 5)}px`,
            }}
          />
        ))}
      </div>
      <div {...stylex.props(styles.list)}>
        {headings.map((heading, index) => (
          <ListRow
            key={heading.pos}
            align="center"
            onClick={() => go(heading)}
            xstyle={[styles.row, index === active && styles.rowActive]}
            style={{ paddingLeft: `${8 + (heading.level - minLevel) * 12}px` }}
          >
            <span {...stylex.props(styles.rowText)}>{heading.text}</span>
          </ListRow>
        ))}
      </div>
    </nav>
  );
}

const styles = stylex.create({
  outline: {
    position: "absolute",
    top: space.s48,
    right: space.s12,
    zIndex: 2,
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
  },
  /** The strip steps aside while the list it stands for is open. */
  strip: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: space.s8,
    paddingBlock: space.s8,
    paddingRight: space.s4,
    visibility: {
      default: null,
      [stylex.when.ancestor(":hover", docsOutlineMarker)]: "hidden",
      [stylex.when.ancestor(":focus-within", docsOutlineMarker)]: "hidden",
    },
  },
  line: {
    height: stroke.double,
    borderRadius: radius.pill,
    backgroundColor: color.lineStrong,
    transitionProperty: "color, background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  lineActive: { backgroundColor: color.fg },
  list: {
    position: "absolute",
    top: 0,
    right: 0,
    width: docsScale.outlineWidth,
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    padding: space.s4,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.popupRing,
    boxShadow: shadow.ringMd,
    transitionProperty: "opacity",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    // ui-audit-keep: the outline list is a reading aid that opens from the strip under the pointer or keyboard focus.
    visibility: {
      default: "hidden",
      [stylex.when.ancestor(":hover", docsOutlineMarker)]: "visible",
      [stylex.when.ancestor(":focus-within", docsOutlineMarker)]: "visible",
    },
    // ui-audit-keep: the outline list is a reading aid that opens from the strip under the pointer or keyboard focus.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", docsOutlineMarker)]: 1,
      [stylex.when.ancestor(":focus-within", docsOutlineMarker)]: 1,
    },
  },
  row: {
    minHeight: controlHeight.md,
    paddingBlock: space.s4,
    color: color.dim,
  },
  rowActive: { color: color.fg },
  rowText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
  },
});
