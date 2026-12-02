import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PageLoader } from "./page-loader";

test("page loading uses the larger arc spinner", () => {
  const html = renderToStaticMarkup(<PageLoader className="loader-hook" />);
  expect(html).toContain("spinner__styles.mark");
  expect(html).toContain('pathLength="100"');
  expect(html).toContain("spinner__styles.lg");
  expect(html).toContain("loader-hook");
  expect(html.match(/<span/g)).toHaveLength(1);
  // The faint track ring, then the arc.
  expect(html.match(/<circle/g)).toHaveLength(2);
});
