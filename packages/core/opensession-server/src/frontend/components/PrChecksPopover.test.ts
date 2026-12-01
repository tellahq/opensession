import { expect, test } from "bun:test";

const popoverSource = await Bun.file(
  new URL("./PrChecksPopover.tsx", import.meta.url),
).text();
const statusBarSource = await Bun.file(
  new URL("./PrStatusBar.tsx", import.meta.url),
).text();
const summarySource = await Bun.file(
  new URL("./WorkspaceSummary.tsx", import.meta.url),
).text();
const popupClassesSource = await Bun.file(
  new URL("../ui/popup-classes.ts", import.meta.url),
).text();
const tokensSource = await Bun.file(
  new URL("../ui/tokens.stylex.ts", import.meta.url),
).text();
const popupStylesSource = await Bun.file(
  new URL("../ui/popup-styles.ts", import.meta.url),
).text();
const menuSource = await Bun.file(
  new URL("../ui/menu.tsx", import.meta.url),
).text();
const tooltipSource = await Bun.file(
  new URL("../ui/tooltip.tsx", import.meta.url),
).text();
const floatingPrimitiveSources = await Promise.all([
  ...["popover.tsx", "select.tsx", "combobox.tsx"].map((file) =>
    Bun.file(new URL(`../ui/${file}`, import.meta.url)).text(),
  ),
  menuSource,
  tooltipSource,
]);
const floatingFeatureSources = await Promise.all(
  ["./useFileMentions.tsx", "./useSlackMentions.tsx"].map((file) =>
    Bun.file(new URL(file, import.meta.url)).text(),
  ),
);

test("shared floating interactions paint above the workspace summary", () => {
  expect(summarySource).toContain("positionerXstyle={styles.positioner}");
  expect(summarySource).toContain("positioner: { zIndex: layer.frameHole }");
  // One layer token, one step above the summary's frame-hole layer.
  expect(tokensSource).toContain('frameHole: "2147483646"');
  expect(tokensSource).toContain('floating: "2147483647"');
  expect(popupStylesSource).toContain("layer: { zIndex: layer.floating }");
  expect(popupStylesSource).toContain(
    'positioner: { zIndex: layer.floating, outline: "none" }',
  );
  expect(popupClassesSource).toContain("stylex.props(popup.layer)");
  for (const source of floatingPrimitiveSources) {
    expect(source).toMatch(/popup\.(positioner|layer)/);
  }
  // The floating layer, as its class string or its StyleX style.
  for (const source of floatingFeatureSources) {
    expect(source).toMatch(/FLOATING_OVERLAY_LAYER|popupStyles\.layer/);
  }
});

test("active floating interactions escape nested popup portal containers", () => {
  expect(tooltipSource).toContain("document.body");
  expect(menuSource).toContain("<BaseContextMenu.Portal");
  expect(menuSource).toContain("document.body");
});

test("the summary separates its headline from PR metadata", () => {
  const summaryStart = statusBarSource.indexOf('if (variant === "summary")');
  const summaryEnd = statusBarSource.indexOf('if (variant === "header")');
  const summary = statusBarSource.slice(summaryStart, summaryEnd);

  expect(summaryStart).toBeGreaterThan(-1);
  // One line: the headline sized to its words, then the PR's mark and number
  // as their own link, with the title in that link's hover.
  expect(summary).toContain("flex flex-initial cursor-pointer");
  expect(summary).toContain("<BrandMark name={provider.key}");
  expect(summary).toContain("{pr.title || `#${pr.number}`}");
});

test("the summary's checks preview stays open with its parent", () => {
  const summaryStart = statusBarSource.indexOf('if (variant === "summary")');
  const summaryEnd = statusBarSource.indexOf('if (variant === "header")');
  const summary = statusBarSource.slice(summaryStart, summaryEnd);

  expect(summaryStart).toBeGreaterThan(-1);
  expect(summary).toContain("<PrChecksPopover");
  expect(summary).toContain("nested");
  expect(popoverSource).toContain("<Popover.Root exclusive={!nested}>");
  expect(popoverSource).toContain("document.body");
});
