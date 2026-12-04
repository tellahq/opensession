import { expect, test } from "bun:test";
import { pinPosition, pinText } from "./pins";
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
