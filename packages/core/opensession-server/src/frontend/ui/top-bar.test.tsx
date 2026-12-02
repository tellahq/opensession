import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PhoneTopBar,
  PhoneTopBarAction,
  PhoneTopBarTitle,
  TopBar,
  TopBarAction,
  TopBarActions,
  TopBarBack,
  TopBarLeading,
  TopBarTitle,
} from "./top-bar";

test("top bars share structure while keeping feature layout classes", () => {
  const html = renderToStaticMarkup(
    <TopBar as="header" className="feature-bar">
      <TopBarLeading>Leading</TopBarLeading>
      <TopBarTitle>Title</TopBarTitle>
      <TopBarActions>Actions</TopBarActions>
    </TopBar>,
  );

  expect(html).toContain("<header");
  expect(html).toContain('data-top-bar=""');
  expect(html).toContain("feature-bar");
  expect(html).toContain("Leading");
  expect(html).toContain("Title");
  expect(html).toContain("Actions");
});

test("column hosts can restyle portaled top-bar rows", () => {
  const html = renderToStaticMarkup(
    <TopBar className="hosted-row">Hosted row</TopBar>,
  );

  // The host's class lands after the bar's own, so it wins the merge.
  expect(html).toMatch(/top-bar__styles\.bar[^"]* hosted-row"/);
});

test("phone pages and sheets share one bar and action rhythm", () => {
  const html = renderToStaticMarkup(
    <PhoneTopBar>
      <PhoneTopBarAction aria-label="Close" icon={<span>Close</span>} />
      <PhoneTopBarTitle>Settings</PhoneTopBarTitle>
    </PhoneTopBar>,
  );

  // StyleX names classes `<file>__<styles>.<key>` under test.
  expect(html).toContain("top-bar__styles.phoneBar");
  expect(html).toContain("top-bar__styles.phoneAction");
  expect(html).toContain("Settings");
});

test("floating controls reuse application mobile chrome", () => {
  const html = renderToStaticMarkup(
    <>
      <TopBarBack floating aria-label="Back" />
      <TopBarAction floating aria-label="More" icon={<span>Icon</span>} />
    </>,
  );

  expect(html).toContain("appHeaderStyles.control");
  expect(html).toContain("app-header-classes__styles.backGlyph");
  expect(html).toContain("appHeaderStyles.glassFill");
  expect(html).toContain("appHeaderStyles.glassEffects");
  expect(html).toContain('aria-label="Back"');
  expect(html).toContain('aria-label="More"');
});
