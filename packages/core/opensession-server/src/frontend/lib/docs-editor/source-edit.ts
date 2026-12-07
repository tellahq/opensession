import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from "@tiptap/pm/state";
import { parseMarkdown } from "../../../shared/docs/markdown";

/**
 * The block whose source is open in a dialog (an equation, or Markdown kept
 * as written), followed through every change to the page until the dialog
 * closes. Others keep editing meanwhile, so the position the dialog opened
 * at is not where the block is when it saves.
 */
interface Target {
  pos: number;
  /** The block as it was when the dialog opened. A block someone changed
   *  since is another object: the dialog's text no longer starts from it. */
  node: PMNode;
}

interface Follow {
  target: Target | null;
}

const key = new PluginKey<Target | null>("docsSourceEdit");

/** Where the block is after `tr`, or null once it was deleted or replaced. */
function follow(tr: Transaction, target: Target): Target | null {
  const { node } = target;
  const mapped = tr.mapping.mapResult(target.pos, 1);
  if (!mapped.deletedAfter && tr.doc.nodeAt(mapped.pos) === node)
    return { pos: mapped.pos, node };
  // Someone else's change arrives as a rewrite of every top-level block it
  // touched, with the blocks inside that it left alone put back as they
  // were. The block is still there if it is in what was written, once.
  const from = tr.mapping.map(target.pos, -1);
  const to = tr.mapping.map(target.pos + node.nodeSize, 1);
  const found: number[] = [];
  tr.doc.nodesBetween(from, to, (candidate, at) => {
    if (candidate === node) found.push(at);
    return found.length < 2;
  });
  return found.length === 1 ? { pos: found[0], node } : null;
}

export function sourceEditPlugin(): Plugin<Target | null> {
  return new Plugin<Target | null>({
    key,
    state: {
      init: () => null,
      apply(tr, target) {
        const next: Follow | undefined = tr.getMeta(key);
        if (next) return next.target;
        if (!target || !tr.docChanged) return target;
        return follow(tr, target);
      },
    },
  });
}

/** Follows the block a source dialog is editing. */
export const SourceEdit = Extension.create({
  name: "sourceEdit",
  addProseMirrorPlugins: () => [sourceEditPlugin()],
});

const to = (tr: Transaction, target: Target | null) =>
  tr.setMeta(key, { target } satisfies Follow);

/** Start following the block at `pos` (its dialog opened). Null when no
 *  block is there. */
export function followSource(
  state: EditorState,
  pos: number,
): Transaction | null {
  const node = state.doc.nodeAt(pos);
  return node ? to(state.tr, { pos, node }) : null;
}

/** Stop following (the dialog closed). */
export function unfollowSource(state: EditorState): Transaction {
  return to(state.tr, null);
}

/**
 * Write the dialog's text to the block it was opened on, where that block
 * is now. Null when the block was deleted or replaced meanwhile: nothing
 * else is written to in its place.
 */
export function saveSource(
  state: EditorState,
  kind: "math" | "raw",
  value: string,
): Transaction | null {
  const target = key.getState(state);
  if (!target) return null;
  const { pos, node } = target;
  const end = pos + node.nodeSize;
  const tr = to(state.tr, null);
  if (!value.trim()) return tr.delete(pos, end);
  if (kind === "math")
    return tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      latex: value.trim(),
    });
  // Markdown the editor understands now becomes real blocks.
  const parsed = parseMarkdown(value).doc.content ?? [];
  const blocks = parsed.filter(
    (block) => block.type !== "paragraph" || (block.content ?? []).length,
  );
  if (blocks.length && blocks.every((block) => block.type !== "rawBlock"))
    return tr.replaceWith(
      pos,
      end,
      blocks.map((block) => state.schema.nodeFromJSON(block)),
    );
  return tr.setNodeMarkup(pos, undefined, { ...node.attrs, source: value });
}

/**
 * Close the dialog without saving. A new equation left empty goes away
 * again, if it is still there.
 */
export function cancelSource(state: EditorState): Transaction {
  const target = key.getState(state);
  const tr = to(state.tr, null);
  if (!target) return tr;
  const { pos, node } = target;
  const math =
    node.type.name === "blockMath" || node.type.name === "inlineMath";
  return math && !node.attrs.latex ? tr.delete(pos, pos + node.nodeSize) : tr;
}
