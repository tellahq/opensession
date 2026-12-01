import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PageLoader } from "./page-loader";

test("page loading uses the larger arc spinner", () => {
  const html = renderToStaticMarkup(<PageLoader className="text-dim" />);
  expect(html).toContain("spinner__styles.mark");
  expect(html).toContain('pathLength="100"');
  expect(html).toContain("spinner__styles.lg");
  expect(html).toContain("text-dim");
  expect(html.match(/<span/g)).toHaveLength(1);
  expect(html.match(/<circle/g)).toHaveLength(1);
});
