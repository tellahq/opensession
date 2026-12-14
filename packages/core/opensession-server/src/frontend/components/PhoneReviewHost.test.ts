import { expect, test } from "bun:test";

const app = await Bun.file(
  new URL("../AppContent.tsx", import.meta.url),
).text();
const workspace = await Bun.file(
  new URL("./WorkspacePane.tsx", import.meta.url),
).text();
const session = await Bun.file(
  new URL("./session-viewer/SessionViewerMainRegion.tsx", import.meta.url),
).text();

test("focused phone Review replaces the title chrome and the workspace tabs", () => {
  const condition = app.slice(
    app.indexOf("const focusedPhoneReview ="),
    app.indexOf("const content ="),
  );
  expect(condition).toContain("isPhone &&");
  expect(condition).toContain('route.view === "session" && !!currentSession');
  expect(condition).toContain("routeWorkspace &&");
  expect(condition).toContain("reviewActive &&");
  expect(condition).toContain(
    'route.view === "pr" && route.branch !== undefined',
  );
  expect(app).toContain("focusedPhoneReview && shell.topbarPhoneHidden");
  expect(condition).toContain("routeWorkspace.branch || reviewFocusPr?.branch");
  expect(app).toMatch(
    /!focusedPhoneReview\s*&&\s*\(!calmLayout \|\| !isPhone \|\| mobileDetail \|\| borrowedSidebar\) && \(\s*<AppMobileHeader/,
  );
  // The review header's back button replaces the strip, like GitHub's app.
  expect(app).toContain(
    "const tabStripShown = !focusedPhoneReview && tabStripVisible;",
  );
  // The shared bar is handed to the pane's top row; a split draws one bar per
  // column instead, which renderTabBar(null) answers with nothing.
  expect(app).toContain("strip={tabStripShown && renderTabBar(null)}");
  expect(app).toContain("tabStripVisible: tabStripShown,");
  expect(app).toContain("tabStripVisible={tabStripShown}");
  expect(app).toContain("{renderTabBar(side)}");
  expect(app).not.toContain("{!focusedPhoneReview && renderTabBar(side)}");
  expect(app).toContain("onBack={() => setActiveViewTab(null)}");
});

test("both Review hosts supply a visible workspace exit and preserve safe-area clearance", () => {
  for (const source of [workspace, session]) {
    expect(source).toContain("phoneNavigation={");
    expect(source).toContain("<PhoneTopBarAction");
    // The StyleX hosts that pad only the status bar: the session's shared
    // class, or the workspace pane's own style.
    expect(source).toMatch(
      /isPhone &&\s*!tabStripVisible\s*(?:&&\s*styles\.viewMainNoStrip|\?\s*VIEWER_REVIEW_MAIN_SAFE_TOP)/,
    );
  }
  expect(workspace).toContain('aria-label="Back to workspace"');
  expect(session).toContain('aria-label="Back to session"');
  expect(workspace).toContain("onClick={onBack}");
  // A session-less PR workspace's home is an empty composer, so back leaves.
  expect(app).toContain("onLeave={goBack}");
  expect(workspace).toContain("onLeave && workspaceSessions.length === 0 ? (");
  expect(workspace).toContain("onClick={onLeave}");
  expect(session).toContain("onClick={openCurrentWorkspace}");
});

test("direct PR preview retains a phone back action and safe-area inset", async () => {
  const preview = await Bun.file(
    new URL("./PrQueuePreview.tsx", import.meta.url),
  ).text();
  expect(app).toContain("onBack={goBack}");
  expect(preview).toContain("phoneNavigation={");
  expect(preview).toContain("onClick={onBack}");
  expect(preview).toContain('aria-label="Back"');
  expect(preview).toContain("[media.phone]: geometry.headerSafeTop");
});

test("PR route adapter keeps unresolved links outside the review canvas", async () => {
  const preview = await Bun.file(
    new URL("./PrQueuePreview.tsx", import.meta.url),
  ).text();
  expect(app).toContain("<PrRoutePreview");
  expect(app).toContain("missing={prRefMissing}");
  expect(preview).toContain("if (route.branch === undefined)");
  expect(preview).toContain("return missing ? (");
  expect(preview).toContain("key={`${route.repo}:${route.branch}`}");
  expect(preview).toContain("await refreshWorkspaces()");
  expect(preview).toContain('navigate({ view: "workspace", id: workspaceId })');
});
