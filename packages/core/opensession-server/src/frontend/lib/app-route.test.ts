import { describe, expect, test } from "bun:test";
import { BASE_PATH } from "./base";
import {
  firstMileRequested,
  isSettingsRoute,
  parseRoute,
  routePath,
  samePanel,
  type Route,
} from "./app-route";

describe("docs routes", () => {
  test("a page's link reopens the same file, whatever its extension's case", () => {
    for (const path of ["Plan.md", "Plan.MD", "Roadmap/Q1 plan.Md"]) {
      const route: Route = { view: "docs", space: "team", path };
      expect(parseRoute(routePath(route).slice(BASE_PATH.length))).toEqual(
        route,
      );
    }
    expect(parseRoute("/docs/team/Plan")).toEqual({
      view: "docs",
      space: "team",
      path: "Plan.md",
    });
  });
});

describe("parseRoute", () => {
  test("parses workspace, session, and sub-agent routes", () => {
    expect(parseRoute("/workspace/work%201/review")).toEqual({
      view: "workspace",
      id: "work 1",
      tab: "review",
    });
    expect(
      parseRoute("/workspace/work-1/session/os-1/subagent/agent-a"),
    ).toEqual({
      view: "session",
      id: "os-1",
      subagent: ["agent-a"],
    });
    expect(
      parseRoute("/workspace/work-1/session/os-1/asset/report.html"),
    ).toEqual({ view: "session", id: "os-1", asset: "report.html" });
    expect(parseRoute("/session/legacy/slashed-id")).toEqual({
      view: "session",
      id: "legacy/slashed-id",
    });
  });

  test("distinguishes pull request numbers from branches", () => {
    expect(parseRoute("/pr/tellahq%2Fopensession/123")).toEqual({
      view: "pr",
      repo: "tellahq/opensession",
      number: 123,
    });
    expect(parseRoute("/pr/tellahq%2Fopensession/feature%2Froute")).toEqual({
      view: "pr",
      repo: "tellahq/opensession",
      branch: "feature/route",
    });
  });

  test("keeps aliases and legacy settings links working", () => {
    expect(parseRoute("/people")).toEqual({ view: "feed" });
    expect(parseRoute("/connections")).toEqual({
      view: "settings",
      section: "connections",
    });
    expect(parseRoute("/settings/modelProviders")).toEqual({
      view: "settings",
      section: "providers",
    });
    expect(parseRoute("/settings/automations")).toEqual({
      view: "automations",
    });
    expect(parseRoute("/unknown")).toEqual({ view: "prs" });
  });
});

describe("routePath", () => {
  const routes: Route[] = [
    { view: "channels" },
    { view: "channels", id: "C0123ABCD" },
    { view: "channels", id: "C0123ABCD", thread: "1700000000.000100" },
    { view: "channels", id: "C0123ABCD", meetings: true },
    { view: "meetings" },
    { view: "meetings", id: "a1-b2" },
    { view: "library" },
    { view: "roadmap" },
    { view: "roadmap", tab: "ideas" },
    { view: "roadmap", id: "ini-0193" },
    { view: "roadmap", tab: "ideas", id: "idea-0193" },
    { view: "channels", id: "C0123ABCD", meetings: true, note: "a1-b2" },
    { view: "channels", page: "threads" },
    { view: "channels", page: "drafts" },
    { view: "channels", page: "search" },
    { view: "channels", page: "activity" },
    { view: "channels", page: "browse" },
    { view: "channels", page: "search", query: "in:#design onboarding/v2" },
    { view: "session", id: "os/1", subagent: ["agent/a"] },
    { view: "session", id: "os-1", asset: "reports/summary.html" },
    { view: "workspace", id: "workspace 1", tab: "conversation" },
    { view: "pr", repo: "tellahq/opensession", branch: "feature/route" },
    { view: "pr", repo: "tellahq/opensession", number: 42 },
    { view: "support", threadId: "thread/1" },
    { view: "plain", threadId: "thread/1" },
    { view: "reports", automationId: "daily check", reportId: "report/1" },
    { view: "databases", databaseId: "tickets-4f3a", table: "open/tickets" },
    { view: "automations", id: "daily check" },
    { view: "goals", id: "goal/1" },
    { view: "settings", section: "preferences" },
    { view: "settings", section: "repos", repo: "acme/web app" },
    { view: "reviews", id: "review/1" },
  ];

  test("round-trips every parameterized route", () => {
    for (const route of routes) {
      expect(parseRoute(routePath(route))).toEqual(route);
    }
  });

  test("writes the root and prompt routes", () => {
    expect(routePath({ view: "prs" })).toBe(`${BASE_PATH}/`);
    expect(routePath({ view: "new", prompt: "Fix this" })).toBe(
      `${BASE_PATH}/new?prompt=Fix%20this`,
    );
  });
});

describe("route helpers", () => {
  test("recognizes first-mile requests", () => {
    expect(firstMileRequested("/welcome", "")).toBe(true);
    expect(firstMileRequested("/", "?firstmile=1")).toBe(true);
    expect(firstMileRequested("/", "?firstmile=0")).toBe(false);
  });

  test("recognizes settings surfaces and refinements of the same panel", () => {
    expect(isSettingsRoute({ view: "settings" })).toBe(true);
    expect(isSettingsRoute({ view: "automations" })).toBe(true);
    expect(isSettingsRoute({ view: "session", id: "one" })).toBe(false);
    expect(
      samePanel(
        { view: "workspace", id: "one" },
        { view: "workspace", id: "one", tab: "review" },
      ),
    ).toBe(true);
    expect(
      samePanel(
        { view: "workspace", id: "one" },
        { view: "workspace", id: "two" },
      ),
    ).toBe(false);
  });
});

describe("issues route", () => {
  test("round-trips the Issues page", () => {
    expect(parseRoute("/issues")).toEqual({ view: "issues" });
    expect(routePath({ view: "issues" })).toBe(`${BASE_PATH}/issues`);
  });
});

test("the retired Needs you and Board pages open a new session", () => {
  expect(parseRoute("/needs-you")).toEqual({ view: "new" });
  expect(parseRoute("/board")).toEqual({ view: "new" });
});

test("Search keeps its tab in the path", () => {
  expect(parseRoute("/channels/search/launch%20plan/files")).toEqual({
    view: "channels",
    page: "search",
    query: "launch plan",
    searchTab: "files",
  });
  expect(parseRoute("/channels/search/launch")).toEqual({
    view: "channels",
    page: "search",
    query: "launch",
  });
  expect(parseRoute("/channels/search")).toEqual({
    view: "channels",
    page: "search",
  });
  expect(
    routePath({
      view: "channels",
      page: "search",
      query: "a b",
      searchTab: "people",
    }),
  ).toBe(`${BASE_PATH}/channels/search/a%20b/people`);
});
