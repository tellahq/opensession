import { expect, test } from "bun:test";
import { TextSelection } from "@tiptap/pm/state";
import { linkAt, linkTyped, pinPosition, pinText } from "./pins";
import { paragraph, type Peer, peers, schema, text } from "./testing/peers";

/** Where `needle` starts in the page's text, as a document position. */
function at(peer: Peer, needle: string): number {
  let found = -1;
  peer.state.doc.descendants((node, pos) => {
    const index = node.isText ? (node.text ?? "").indexOf(needle) : -1;
    if (found < 0 && index >= 0) found = pos + index;
    return found < 0;
  });
  return found;
}

/** The range of `[[Launch`, as the page picker has it when New page is
 *  chosen. */
function query(peer: Peer) {
  const from = at(peer, "[[Launch");
  return { from, to: from + "[[Launch".length };
}

const read = (peer: Peer, range: { from: number; to: number } | null) =>
  range && peer.state.doc.textBetween(range.from, range.to, "\n");

const line = (words: string) => schema.nodeFromJSON(paragraph(text(words)));

test("pinned text is found again after someone added a block above it", () => {
  const { ada, bo } = peers([paragraph(text("See [[Launch"))]);
  const before = query(ada);
  const pinned = pinText(ada.state, before);
  bo.dispatch(bo.state.tr.insert(0, line("Bo's line, longer than hers.")));
  // The range it had is in Bo's line now.
  expect(read(ada, before)).not.toBe("[[Launch");
  const now = pinned(ada.state);
  expect(read(ada, now)).toBe("[[Launch");
  expect(now).toEqual(query(ada));
});

test("pinned text is found again after edits around it in its own paragraph", () => {
  const { ada, bo } = peers([paragraph(text("See [[Launch"))]);
  const pinned = pinText(ada.state, query(ada));
  bo.dispatch(bo.state.tr.insertText("Please ", 1));
  bo.dispatch(bo.state.tr.insertText("now: ", at(bo, "[[Launch")));
  // She went on typing behind it while the page was being made.
  ada.dispatch(ada.state.tr.insertText(" today", query(ada).to));
  expect(ada.state.doc.textContent).toBe("Please See now: [[Launch today");
  expect(pinned(ada.state)).toEqual(query(ada));
});

test("pinned text someone changed or removed is not found", () => {
  for (const change of [
    // Removed.
    (bo: Peer) => bo.state.tr.delete(query(bo).from, query(bo).to),
    // Typed into.
    (bo: Peer) => bo.state.tr.insertText(" ", query(bo).from + 4),
    // The paragraph split through it.
    (bo: Peer) => bo.state.tr.split(query(bo).from + 4),
  ]) {
    const { ada, bo } = peers([
      paragraph(text("See [[Launch")),
      paragraph(text("After.")),
    ]);
    const pinned = pinText(ada.state, query(ada));
    bo.dispatch(change(bo));
    expect(pinned(ada.state)).toBeNull();
  }
});

test("a pinned position stays between the blocks it was put between", () => {
  const { ada, bo } = peers([
    paragraph(text("First.")),
    paragraph(text("Second.")),
  ]);
  // Where a file was dropped: between the two paragraphs.
  const dropped = ada.state.doc.child(0).nodeSize;
  const pinned = pinPosition(ada.state, dropped);
  bo.dispatch(bo.state.tr.insert(0, line("Bo's line.")));
  const now = pinned(ada.state);
  expect(now).not.toBe(dropped);
  expect(
    now === null ? null : ada.state.doc.resolve(now).nodeBefore?.textContent,
  ).toBe("First.");
  expect(
    now === null ? null : ada.state.doc.resolve(now).nodeAfter?.textContent,
  ).toBe("Second.");
});

test("a link goes where the text was typed, whatever is selected by then", () => {
  const { ada, bo } = peers([
    paragraph(text("A sentence she selects meanwhile.")),
    paragraph(text("See [[Launch]] soon")),
  ]);
  const pinned = pinText(ada.state, query(ada));
  // While the page is being made she selects the first sentence, and Bo
  // adds a line above.
  ada.dispatch(
    ada.state.tr.setSelection(
      TextSelection.create(
        ada.state.doc,
        1,
        ada.state.doc.child(0).nodeSize - 1,
      ),
    ),
  );
  bo.dispatch(bo.state.tr.insert(0, line("Bo's line.")));
  const typed = pinned(ada.state);
  expect(typed).not.toBeNull();
  if (typed) ada.dispatch(linkTyped(ada.state, typed, "Launch"));
  const blocks: string[] = [];
  bo.state.doc.forEach((node) => blocks.push(node.textContent));
  // The link stands where the text was, closing brackets included.
  expect(blocks).toEqual([
    "Bo's line.",
    "A sentence she selects meanwhile.",
    "See   soon",
  ]);
  const link = bo.state.doc.child(2).child(1);
  expect([link.type.name, link.attrs.target]).toEqual(["wikiLink", "Launch"]);
  // Her selection is still the sentence.
  const { from, to } = ada.state.selection;
  expect(ada.state.doc.textBetween(from, to)).toBe(
    "A sentence she selects meanwhile.",
  );
});

test("a cursor left behind the typed text ends up behind the link", () => {
  const { ada } = peers([paragraph(text("See [[Launch"))]);
  const typed = query(ada);
  ada.dispatch(
    ada.state.tr.setSelection(TextSelection.create(ada.state.doc, typed.to)),
  );
  ada.dispatch(linkTyped(ada.state, typed, "Launch"));
  const { selection } = ada.state;
  expect(selection.empty).toBe(true);
  expect(selection.$from.nodeBefore?.text).toBe(" ");
  expect(selection.$from.parentOffset).toBe(
    selection.$from.parent.content.size,
  );
});

test("a pinned cursor stays where it was when the selection moves on", () => {
  const { ada, bo } = peers([
    paragraph(text("First.")),
    paragraph(),
    paragraph(text("Last.")),
  ]);
  // The cursor is in the empty paragraph when the upload starts.
  const cursor = ada.state.doc.child(0).nodeSize + 1;
  ada.dispatch(
    ada.state.tr.setSelection(TextSelection.create(ada.state.doc, cursor)),
  );
  const pinned = pinPosition(ada.state, ada.state.selection.from);
  // She selects the last paragraph meanwhile, and Bo adds a line above.
  ada.dispatch(
    ada.state.tr.setSelection(
      TextSelection.create(
        ada.state.doc,
        ada.state.doc.content.size - 6,
        ada.state.doc.content.size - 1,
      ),
    ),
  );
  bo.dispatch(bo.state.tr.insert(0, line("Bo's line.")));
  const now = pinned(ada.state);
  expect(now).not.toBeNull();
  expect(now).not.toBe(ada.state.selection.from);
  const parent = now === null ? null : ada.state.doc.resolve(now).parent;
  expect(parent?.type.name).toBe("paragraph");
  expect(parent?.childCount).toBe(0);
});

test("a pinned position is gone once its block was deleted", () => {
  const { ada, bo } = peers([
    paragraph(text("First.")),
    paragraph(),
    paragraph(text("Last.")),
  ]);
  const cursor = ada.state.doc.child(0).nodeSize + 1;
  const pinned = pinPosition(ada.state, cursor);
  bo.dispatch(bo.state.tr.delete(cursor - 1, cursor + 1));
  expect(pinned(ada.state)).toBeNull();
});

test("a subpage's link goes where the cursor was, whatever is selected by then", () => {
  const { ada, bo } = peers([
    paragraph(text("A sentence she selects meanwhile.")),
    paragraph(),
  ]);
  // The cursor is in the empty line the slash menu left.
  const cursor = ada.state.doc.child(0).nodeSize + 1;
  ada.dispatch(
    ada.state.tr.setSelection(TextSelection.create(ada.state.doc, cursor)),
  );
  const place = pinPosition(ada.state, ada.state.selection.from);
  // While the page is being made she selects the sentence, and Bo adds a
  // line above.
  ada.dispatch(
    ada.state.tr.setSelection(
      TextSelection.create(
        ada.state.doc,
        1,
        ada.state.doc.child(0).nodeSize - 1,
      ),
    ),
  );
  bo.dispatch(bo.state.tr.insert(0, line("Bo's line.")));
  const at = place(ada.state);
  const linked = at === null ? null : linkAt(ada.state, at, "Hub/Untitled");
  expect(linked).not.toBeNull();
  if (linked) ada.dispatch(linked);
  const blocks: string[] = [];
  bo.state.doc.forEach((node) => blocks.push(node.textContent));
  expect(blocks).toEqual([
    "Bo's line.",
    "A sentence she selects meanwhile.",
    " ",
  ]);
  expect(bo.state.doc.child(2).child(0).attrs.target).toBe("Hub/Untitled");
  const { from, to } = ada.state.selection;
  expect(ada.state.doc.textBetween(from, to)).toBe(
    "A sentence she selects meanwhile.",
  );
});

test("a subpage's link is not added once its line is gone", () => {
  const { ada, bo } = peers([paragraph(text("First.")), paragraph()]);
  const cursor = ada.state.doc.child(0).nodeSize + 1;
  const place = pinPosition(ada.state, cursor);
  bo.dispatch(bo.state.tr.delete(cursor - 1, cursor + 1));
  expect(place(ada.state)).toBeNull();
  // Nor between blocks, where no text is.
  expect(linkAt(ada.state, 0, "Hub/Untitled")).toBeNull();
});
