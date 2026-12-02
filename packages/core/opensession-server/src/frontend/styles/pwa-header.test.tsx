import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { IconSearch } from "../components/icons";
import { Button } from "../ui/button";
import { ControlScale, IconStyle, chromeGlyph } from "../ui/control-scale";

test("installed phone header controls use larger foreground icons", () => {
  // SessionHeader sets `headerStandalone` and `chromeGlyph.standalone` around
  // its actions in the installed phone app.
  const html = renderToStaticMarkup(
    <ControlScale value="headerStandalone">
      <IconStyle value={chromeGlyph.standalone}>
        <Button aria-label="More" icon={<IconSearch size={22} />} />
      </IconStyle>
    </ControlScale>,
  );

  // StyleX names classes `<file>__<styles>.<key>` under test.
  expect(html).toContain("button__styles.scaleHeaderPhone");
  expect(html).toContain("button__styles.scaleStandalone");
  expect(html).toContain("control-scale__chromeGlyph.standalone");
});

test("a link in the phone header keeps its own size", () => {
  const html = renderToStaticMarkup(
    <ControlScale value="headerPhone">
      <Button aria-label="Open" render={<a href="#x" />}>
        Open
      </Button>
    </ControlScale>,
  );
  expect(html).not.toContain("button__styles.scaleHeaderPhone");
});
