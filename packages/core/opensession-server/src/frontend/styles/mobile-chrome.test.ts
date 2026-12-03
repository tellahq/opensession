import * as stylex from "@stylexjs/stylex";
import { expect, test } from "bun:test";
import { readBaseCss } from "./base-css-test-support";
import {
  APP_HEADER_ACTIONS,
  HEADER_TITLE_PILL,
  MOBILE_BACK,
  MOBILE_BACK_GLYPH,
  MOBILE_CONTROL_GLASS,
  MOBILE_SEARCH_BTN,
  MOBILE_TOP_BAR_CONTROL,
  mobileTopBarGlyph,
  appHeader,
  mobileFilterBtn,
} from "../lib/app-header-classes";
import { TAB_ITEM, tabClass } from "../lib/session-tab-classes";
import {
  infoTopbarClass,
  TRANSCRIPT_PILL_TOP,
} from "../lib/session-viewer-classes";

const headerStyles = await Bun.file(
  new URL("../ui/app-header-styles.ts", import.meta.url),
).text();
const tokens = await Bun.file(
  new URL("../ui/tokens.stylex.ts", import.meta.url),
).text();
const headerClasses = await Bun.file(
  new URL("../lib/app-header-classes.ts", import.meta.url),
).text();
const tabSource = await Bun.file(
  new URL("../lib/session-tab-classes.ts", import.meta.url),
).text();
const shellTokens = await Bun.file(
  new URL("../lib/shell.stylex.ts", import.meta.url),
).text();

/** StyleX names a class `<file>__<styles>.<key>` under test. */
const style = (key: string) => `app-header-styles__appHeaderStyles.${key}`;
const own = (key: string) => `app-header-classes__styles.${key}`;
const tab = (key: string) => `session-tab-classes__tabStyles.${key}`;

const sessionViewer = await Bun.file(
  new URL("../components/SessionViewer.tsx", import.meta.url),
).text();

test("phone transcript chrome never changes the scroll viewport", () => {
  const floatingHeader = appHeader({ detail: true, floating: true });

  expect(floatingHeader).toContain("app-header-overlay");
  expect(floatingHeader).toContain(own("overlay"));
  expect(headerClasses).toContain('position: phone("fixed")');
  expect(floatingHeader).not.toContain("chrome-collapsed");
  expect(tabSource).not.toContain("chrome-collapsed");
  expect(TRANSCRIPT_PILL_TOP).not.toContain("chrome-collapsed");
  expect(sessionViewer).not.toContain("chrome-collapsed");
});

test("phone top-bar actions use neutral ink", () => {
  expect(stylex.props(mobileTopBarGlyph).className).toContain(
    own("controlGlyph"),
  );
  expect(MOBILE_BACK).toContain(style("control"));
  expect(MOBILE_BACK_GLYPH).toContain(own("backGlyph"));
  // The control, Search and an active Filter take the foreground; a resting
  // Filter is dim. None of them is accent-coloured.
  expect(headerStyles).toMatch(/control: \{[^}]*color: phone\(color\.fg\)/);
  expect(headerStyles).toMatch(/searchSegment: \{\s*color: phone\(color\.fg\)/);
  expect(headerStyles).toContain(
    "filterSegmentActive: { color: phone(color.fg) }",
  );
  expect(headerStyles).not.toContain("color.accent");
  expect(MOBILE_SEARCH_BTN).toContain(style("searchSegment"));
  expect(mobileFilterBtn(true)).toContain(style("filterSegmentActive"));
  expect(mobileFilterBtn(false)).not.toContain(style("filterSegmentActive"));
});

test("phone navigation chrome has no hard divider bars", async () => {
  const css = await readBaseCss();

  expect(css).not.toMatch(
    /@media \(display-mode: standalone\)\s*\{\s*\.app\s*\{\s*border-top:/,
  );
  // The strip's closing hairline is desktop-only, and a phone strip is
  // transparent; the rule between two tabs hides on a phone.
  expect(tabSource).toContain(`content: desktop('""')`);
  expect(tabSource).toMatch(
    /\[media\.desktop\]: color\.page,\s*\[media\.phone\]: color\.transparent/,
  );
  expect(TAB_ITEM).toContain(tab("item"));
  expect(tabSource).toMatch(
    /":is\(\[data-next-active\]\)": "none",\s*\[media\.phone\]: "none"/,
  );
  expect(infoTopbarClass(true)).not.toMatch(/\bborder-b\b/);
  expect(infoTopbarClass(false)).not.toMatch(/\bborder-b\b/);
  // The Reports column's title bar draws its rule on a desktop only.
  const reports = await Bun.file(
    new URL("../lib/reports-classes.ts", import.meta.url),
  ).text();
  const header = reports.slice(reports.indexOf("columnHeader: {"));
  expect(header.slice(0, header.indexOf("\n  },"))).toContain(
    'borderBottomStyle: { default: null, [media.desktop]: "solid" }',
  );
});

test("archived search focus collapses the phone header without clipping its shadow", () => {
  const archived = appHeader({
    detail: true,
    floating: false,
    archivedSearch: true,
  });
  expect(archived).toContain(own("archivedSearch"));
  const rule = headerClasses.slice(
    headerClasses.indexOf("archivedSearch: {"),
    headerClasses.indexOf("leading: {"),
  );
  expect(rule).not.toContain("overflow");
  expect(shellTokens).toContain(
    'archivedHeight: "calc(max(env(safe-area-inset-top, 0px), 16px) + 60px)"',
  );
  expect(rule).toContain('":is(body.kb-open *)": 0');
  expect(rule).toContain('default: "height, padding-top, opacity, transform"');
  expect(rule).toContain('[media.reducedMotion]: "none"');
});

test("every floating phone header control is made of the same glass", async () => {
  const css = await readBaseCss();

  // The prefixed spelling is the whole point on iOS Safari and the installed
  // PWA, which still ship backdrop-filter only under `-webkit-`.
  expect(headerStyles).toContain(
    "WebkitBackdropFilter: phone(blur.headerControl)",
  );
  expect(tokens).toContain(
    'headerControl: "var(--mobile-header-control-blur)"',
  );
  expect(MOBILE_CONTROL_GLASS).toContain(style("glassEffects"));
  expect(MOBILE_CONTROL_GLASS).toContain(style("glassFill"));
  for (const control of [MOBILE_BACK, HEADER_TITLE_PILL, APP_HEADER_ACTIONS]) {
    expect(control).toContain(style("glassEffects"));
    expect(control).toContain(style("glassFill"));
    expect(control).toContain(style("capsule"));
  }

  const inactiveTab = tabClass({
    active: false,
    waiting: false,
    colored: false,
  });
  const activeTab = tabClass({ active: true, waiting: false, colored: false });
  // Both phone states are blurred pills, and both fills are OPAQUE: the
  // selected tab is the bright plate, the rest the grey a step under it.
  // A thinned fill here let the transcript read through the tab labels.
  expect(inactiveTab).toContain(style("glassEffects"));
  expect(inactiveTab).toContain(tab("surfaceIdle"));
  expect(activeTab).toContain(style("glassEffects"));
  expect(activeTab).toContain(tab("surfaceActive"));
  expect(shellTokens).toContain('phoneSurface: "var(--mobile-tab-surface)"');
  expect(shellTokens).toContain(
    'phoneSurfaceSelected: "var(--mobile-tab-surface-selected)"',
  );
  expect(css).toContain("--mobile-tab-surface-selected: var(--bg-hover);");
  expect(css).toContain("--mobile-tab-surface-selected: var(--bg);");
  expect(css).toContain("--mobile-tab-surface: var(--bg-raised);");
  expect(css).toContain("--mobile-tab-surface: var(--bg-hover);");
  expect(css).not.toContain("--mobile-tab-surface: color-mix(");

  const floatingHeader = appHeader({ detail: false, floating: true });
  // The scroll edge stops at the header while a docked strip is under it.
  expect(headerClasses).toContain('":is(.app[data-session-tabs] *)": "100%"');
  // The root bar floats over the sidebar list, so its scroll edge fades from
  // the sidebar grey; a pushed page keeps the page colour.
  expect(floatingHeader).toContain(own("overlayRoot"));
  expect(appHeader({ detail: true, floating: true })).not.toContain(
    own("overlayRoot"),
  );

  // Glass is an enhancement: both opt-outs collapse the fill back to opaque.
  const optOuts = css.match(/--mobile-header-control-surface: var\(--bg\);/g);
  expect(optOuts?.length).toBe(2);
});
