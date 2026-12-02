import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  SidePanelDockable,
  SidePanelPage,
  SidePanelTab,
} from "../../lib/side-panel-open";
import { SidePanelHost } from "./SidePanelHost";

const noop = () => {};

function render(
  page: SidePanelPage,
  tabs: SidePanelTab[],
  availableTabs: SidePanelTab[] = tabs,
  movableTabs: SidePanelDockable[] = ["review", "browser", "portals"],
) {
  return renderToStaticMarkup(
    <SidePanelHost
      hidden={false}
      isPhone={false}
      available
      open
      onOpenChange={noop}
      onResizeStart={() => {}}
      hasWorkspace
      page={page}
      onPageChange={noop}
      tabs={tabs}
      availableTabs={availableTabs}
      onCloseTab={noop}
      onMoveToMain={noop}
      movableTabs={movableTabs}
      portalsLabel="ios-simulator"
      livePortals={1}
      runningAgents={0}
      terminalMounted={false}
      onTerminalMount={noop}
      sessionId="session-1"
      changes={<div>Changes page</div>}
      review={<div>Review page</div>}
      browser={<div>Browser page</div>}
      portals={
        <iframe title="Pinned portal" src="https://portal.example.test" />
      }
      agents={<div>Agents page</div>}
    />,
  );
}

test("the panel shows its open tabs and the selected page", () => {
  const html = render("portals", ["changes", "portals"]);
  expect(html).toContain('title="Pinned portal"');
  // The Portals tab is named after the app it shows.
  expect(html).toContain("ios-simulator");
  expect(html).toContain("Changes");
  expect(html).not.toContain("Changes page");
  expect(html).toContain('aria-label="Move to main tabs"');
});

test("Changes opens full width when it can, and stays in the strip", () => {
  const html = render("changes", ["changes"], ["changes"], ["changes"]);
  expect(html).toContain('aria-label="Open full width"');
  expect(render("changes", ["changes"], ["changes"], [])).not.toContain(
    "Open full width",
  );
});

test("a tab the session cannot show stays out and its page falls back", () => {
  const html = render("review", ["changes", "review"], ["changes"]);
  expect(html).not.toContain("Review page");
  expect(html).toContain("Changes page");
  expect(html).not.toContain('aria-label="Move to main tabs"');
});

test("the new-tab page lists what the panel can open", () => {
  const html = render("new", [], ["changes", "review", "terminal"]);
  expect(html).toContain("New tab");
  expect(html).toContain("Review");
  expect(html).toContain("Terminal");
  expect(html).not.toContain("Changes page");
});

test("the new-tab page keeps the panel at its narrowest", () => {
  const html = render("new", [], ["changes", "review"]);
  expect(html).toContain("--panel-w:320px");
});
