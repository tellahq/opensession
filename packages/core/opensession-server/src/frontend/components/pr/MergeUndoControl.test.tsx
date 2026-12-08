import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MergeUndoControl, MergingLabel } from "./MergeUndoControl";

test("renders one bare undo glyph button", () => {
  const html = renderToStaticMarkup(
    <MergeUndoControl onUndo={() => undefined} />,
  );
  expect(html).toContain('aria-label="Undo merge"');
  expect(html).not.toContain("MergeUndoControl__styles.slot");
  expect(html.match(/<button/g)).toHaveLength(1);
});

test("the merging label counts down the seconds left", () => {
  const html = renderToStaticMarkup(
    <MergingLabel deadline={Date.now() + 4900} />,
  );
  expect(html).toContain("Merging in </span>");
  expect(html).toContain(">5</span>");
  expect(html).toContain("Merging in 5s");
});

test("the merging label names what merges", () => {
  const html = renderToStaticMarkup(
    <MergingLabel deadline={Date.now() + 2100} subject="stack" />,
  );
  expect(html).toContain("Merging stack in 3s");
});

test("the merging label reads Merging… once the merge has fired", () => {
  const html = renderToStaticMarkup(<MergingLabel />);
  expect(html).toContain("Merging…");
  expect(html).not.toContain(" in ");
});
