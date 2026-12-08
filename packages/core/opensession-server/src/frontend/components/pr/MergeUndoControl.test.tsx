import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MergingLabel } from "./MergeUndoControl";

test("the merging label counts down the seconds left", () => {
  const html = renderToStaticMarkup(
    <MergingLabel deadline={Date.now() + 4900} />,
  );
  expect(html).toContain("Merging in </span>");
  expect(html).toContain(">5</span>");
  expect(html).toContain("Undo merge, merging in 5s");
});

test("the merging label names what merges", () => {
  const html = renderToStaticMarkup(
    <MergingLabel deadline={Date.now() + 2100} subject="stack" />,
  );
  expect(html).toContain("Undo merge, merging stack in 3s");
});

test("the merging label reads Merging… once the merge has fired", () => {
  const html = renderToStaticMarkup(<MergingLabel />);
  expect(html).toContain("Merging…");
  expect(html).not.toContain(" in ");
});
