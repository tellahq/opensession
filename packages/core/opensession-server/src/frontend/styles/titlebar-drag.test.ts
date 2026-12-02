import { expect, test } from "bun:test";
import { readBaseCss } from "./base-css-test-support";

const HTML = new URL("../index.html", import.meta.url);
const USER_PICKER = new URL("../components/UserPicker.tsx", import.meta.url);
const APP_SHELL = new URL("../components/AppShell.tsx", import.meta.url);
const FIRST_MILE = new URL("../components/FirstMile.tsx", import.meta.url);
const SETTINGS_CLASSES = new URL("../lib/settings-classes.ts", import.meta.url);
const TITLE_BAR = new URL("../components/TitleBar.tsx", import.meta.url);

test("Electron titlebar drag regions do not depend on WCO visibility", async () => {
  const [
    html,
    css,
    userPicker,
    appShell,
    firstMile,
    settingsClasses,
    titleBar,
  ] = await Promise.all([
    Bun.file(HTML).text(),
    readBaseCss(),
    Bun.file(USER_PICKER).text(),
    Bun.file(APP_SHELL).text(),
    Bun.file(FIRST_MILE).text(),
    Bun.file(SETTINGS_CLASSES).text(),
    Bun.file(TITLE_BAR).text(),
  ]);

  expect(html).toContain("window.os1.desktop === true");
  expect(html).toContain('classList.add("desktop-shell")');
  expect(css).toMatch(
    /html:is\(\.wco, \.desktop-shell\) \.wco-chrome \{\s*-webkit-app-region: drag;/,
  );
  // The tab strip stretches over the window row past its last tab; that
  // stretch drags the window while each tab's slot stays clickable.
  expect(css).toMatch(
    /html:is\(\.wco, \.desktop-shell\) \[data-pane-top-row-tabs\] \{\s*-webkit-app-region: drag;/,
  );
  expect(css).toMatch(
    /\[data-pane-top-row-tabs\]\s+:is\([^)]*\[data-tab-key\]\s*\) \{\s*-webkit-app-region: no-drag;/,
  );
  expect(css).toContain(
    "html:is(.wco, .desktop-shell):has(.app-menu-popup:not([hidden]))\n  :is(.wco-chrome, [data-pane-top-row-tabs])",
  );
  expect(css).not.toContain("html.wco:has(.app-menu-popup) .wco-chrome");
  // The floating back/forward cluster shows in the shell whether or not the
  // overlay is reported, and opts out of the drag region itself.
  expect(titleBar).toContain(
    '":is(html:is(.wco, .desktop-shell) .app-body.sidebar-collapsed .detail-pane *)"',
  );
  expect(titleBar).toContain('WebkitAppRegion: "no-drag"');
  // The sign-in scene is the window's handle; the card opts back out.
  expect(userPicker).toContain('WebkitAppRegion: "drag"');
  expect(userPicker).toContain('WebkitAppRegion: "no-drag"');
  // The header stays draggable with the sidebar collapsed; the floating
  // controls carve themselves out by following it in document order.
  expect(css).not.toMatch(/\.sidebar-collapsed\s+\.wco-chrome\s*\{/);
  expect(appShell.indexOf("{children}")).toBeLessThan(
    appShell.indexOf("<TitleBar pane />"),
  );
  expect(firstMile).toContain('{...sx(styles.progress, "wco-chrome")}');
  // Settings is a modal inset under the titlebar row, so the window stays
  // draggable above it; base-platform.css reads the plain class hook.
  expect(settingsClasses).toContain('cn("settings-modal", sx(styles.modal))');
  expect(settingsClasses).toMatch(
    /paddingTop: \{\s*default: null,\s*":is\(html:is\(\.wco, \.desktop-shell\) \*\)": platform\.headerHeight,/,
  );
  // The full-height minibar must not swallow the scrim's outside click.
  expect(css).toMatch(
    /html:is\(\.wco, \.desktop-shell\):has\(\.settings-modal\) \[data-minibar\]\.wco-chrome \{\s*-webkit-app-region: no-drag;/,
  );
});
