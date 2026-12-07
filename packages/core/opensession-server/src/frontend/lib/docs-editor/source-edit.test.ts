import { expect, test } from "bun:test";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  cancelSource,
  followSource,
  saveSource,
  sourceEditPlugin,
} from "./source-edit";
import {
  paragraph,
  type Peer as View,
  peers,
  schema,
  text,
} from "./testing/peers";

const page = (...blocks: object[]) => peers(blocks, () => [sourceEditPlugin()]);

const raw = (source: string) => ({ type: "rawBlock", attrs: { source } });
const math = (latex: string) => ({ type: "inlineMath", attrs: { latex } });

/** The position of the first node of a type. */
function find(view: View, type: string): number {
  let found = -1;
  view.state.doc.descendants((node, pos) => {
    if (found < 0 && node.type.name === type) found = pos;
    return found < 0;
  });
  return found;
}

function open(view: View, pos: number) {
  const followed = followSource(view.state, pos);
  if (!followed) throw new Error("No block to edit there.");
  view.dispatch(followed);
}

const blocks = (view: View) => {
  const out: string[] = [];
  view.state.doc.forEach((node: PMNode) =>
    out.push(
      node.type.name === "rawBlock"
        ? `raw:${node.attrs.source}`
        : node.textContent,
    ),
  );
  return out;
};

test("a save lands on the block the dialog opened on, after someone added a block above it", () => {
  const { ada, bo } = page(
    raw("<aside>A note.</aside>"),
    paragraph(text("After.")),
  );
  const opened = find(ada, "rawBlock");
  open(ada, opened);
  bo.dispatch(
    bo.state.tr.insert(0, schema.nodeFromJSON(paragraph(text("Bo's line.")))),
  );
  // Where the dialog opened is Bo's paragraph now.
  expect(ada.state.doc.nodeAt(opened)?.textContent).toBe("Bo's line.");
  const saved = saveSource(ada.state, "raw", "<aside>A longer note.</aside>");
  expect(saved).not.toBeNull();
  if (saved) ada.dispatch(saved);
  const after = ["Bo's line.", "raw:<aside>A longer note.</aside>", "After."];
  expect(blocks(ada)).toEqual(after);
  expect(blocks(bo)).toEqual(after);
});

test("a save is not written anywhere once the block was deleted", () => {
  const { ada, bo } = page(
    raw("<aside>A note.</aside>"),
    paragraph(text("After.")),
  );
  open(ada, find(ada, "rawBlock"));
  const at = find(bo, "rawBlock");
  bo.dispatch(bo.state.tr.delete(at, at + 1));
  expect(
    saveSource(ada.state, "raw", "<aside>A longer note.</aside>"),
  ).toBeNull();
  expect(blocks(ada)).toEqual(["After."]);
});

test("a save is not written over a block someone changed meanwhile", () => {
  const { ada, bo } = page(
    raw("<aside>A note.</aside>"),
    paragraph(text("After.")),
  );
  open(ada, find(ada, "rawBlock"));
  bo.dispatch(
    bo.state.tr.setNodeMarkup(find(bo, "rawBlock"), undefined, {
      source: "<aside>Bo's note.</aside>",
    }),
  );
  expect(
    saveSource(ada.state, "raw", "<aside>A longer note.</aside>"),
  ).toBeNull();
  expect(blocks(ada)).toEqual(["raw:<aside>Bo's note.</aside>", "After."]);
});

test("an equation is still found after someone typed in its paragraph", () => {
  const { ada, bo } = page(
    paragraph(text("Energy: "), math("e = mc"), text(" as known.")),
  );
  open(ada, find(ada, "inlineMath"));
  bo.dispatch(bo.state.tr.insertText("Mass and e", 1, 2));
  const saved = saveSource(ada.state, "math", "e = mc^2");
  expect(saved).not.toBeNull();
  if (saved) ada.dispatch(saved);
  expect(bo.state.doc.nodeAt(find(bo, "inlineMath"))?.attrs.latex).toBe(
    "e = mc^2",
  );
  expect(bo.state.doc.textContent).toBe("Mass and energy:  as known.");
});

test("closing an empty new equation removes that equation only", () => {
  const { ada, bo } = page(paragraph(math("")), paragraph(text("After.")));
  const opened = find(ada, "inlineMath");
  open(ada, opened);
  bo.dispatch(
    bo.state.tr.insert(0, schema.nodeFromJSON(paragraph(text("Bo's line.")))),
  );
  // Where the dialog opened is inside Bo's paragraph now.
  expect(ada.state.doc.nodeAt(opened)?.type.name).toBe("text");
  ada.dispatch(cancelSource(ada.state));
  expect(find(bo, "inlineMath")).toBe(-1);
  expect(blocks(bo)).toEqual(["Bo's line.", "", "After."]);
});

test("closing an empty new equation leaves the page alone once it is gone", () => {
  const { ada, bo } = page(paragraph(math("")), paragraph(text("After.")));
  open(ada, find(ada, "inlineMath"));
  const at = find(bo, "inlineMath");
  bo.dispatch(bo.state.tr.delete(at, at + 1));
  bo.dispatch(bo.state.tr.insertText("Bo's line.", 1));
  ada.dispatch(cancelSource(ada.state));
  expect(blocks(bo)).toEqual(["Bo's line.", "After."]);
});
