import { describe, expect, test } from "bun:test";
import { AppRouteController, type AppRouteBrowser } from "./useAppRoute";
import type { Route } from "../lib/app-route";

type HistoryCall =
  | { type: "push" | "replace"; state: unknown; path: string }
  | { type: "go"; delta: number };

type FakeBrowser = {
  browser: AppRouteBrowser;
  calls: HistoryCall[];
  recent: string[];
  scheduledDelays: number[];
  storage: Map<string, string>;
  emitPop(path: string, state?: AppRouteBrowser["history"]["state"]): void;
  emitPush(url: string): void;
  emitDeleted(route: Route): void;
  runTimers(): void;
  setAutoPop(value: boolean): void;
};

function fakeBrowser({
  path = "/",
  state = null,
  user = "Ada",
  stored = {},
  singleHistoryEntry = false,
}: {
  path?: string;
  state?: unknown;
  user?: string;
  stored?: Record<string, string>;
  singleHistoryEntry?: boolean;
} = {}): FakeBrowser {
  const origin = "https://app.test";
  const calls: HistoryCall[] = [];
  const recent: string[] = [];
  const storage = new Map(Object.entries(stored));
  const popListeners = new Set<() => void>();
  const timers: Array<{ callback: () => void; delay: number }> = [];
  let pushListener: ((url: string) => void) | undefined;
  const deletedListeners = new Set<(route: Route) => void>();
  let autoPop = false;
  let entries = [{ url: new URL(path, origin), state }];
  let index = 0;

  const location = {
    get href() {
      return entries[index]!.url.href;
    },
    get origin() {
      return origin;
    },
    get pathname() {
      return entries[index]!.url.pathname;
    },
    get search() {
      return entries[index]!.url.search;
    },
    get hash() {
      return entries[index]!.url.hash;
    },
  };
  const applyUrl = (value?: string | URL | null) =>
    value === undefined || value === null
      ? new URL(location.href)
      : new URL(String(value), origin);
  const emitCurrentPop = () => {
    for (const listener of [...popListeners]) listener();
  };

  const history = {
    get state() {
      return entries[index]!.state;
    },
    pushState(
      nextState: AppRouteBrowser["history"]["state"],
      _unused: string,
      value?: string | URL | null,
    ) {
      const url = applyUrl(value);
      calls.push({
        type: "push",
        state: nextState,
        path: `${url.pathname}${url.search}${url.hash}`,
      });
      entries = entries.slice(0, index + 1);
      entries.push({ url, state: nextState });
      index += 1;
    },
    replaceState(
      nextState: AppRouteBrowser["history"]["state"],
      _unused: string,
      value?: string | URL | null,
    ) {
      const url = applyUrl(value);
      calls.push({
        type: "replace",
        state: nextState,
        path: `${url.pathname}${url.search}${url.hash}`,
      });
      entries[index] = { url, state: nextState };
    },
    go(delta = 0) {
      calls.push({ type: "go", delta });
      const target = index + delta;
      if (!autoPop || target < 0 || target >= entries.length) return;
      index = target;
      emitCurrentPop();
    },
  };

  const browser: AppRouteBrowser = {
    location,
    history,
    singleHistoryEntry,
    storage: {
      getItem(key) {
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        storage.set(key, value);
      },
      removeItem(key) {
        storage.delete(key);
      },
    },
    currentUser: () => user,
    recordRecent: (sessionId) => recent.push(sessionId),
    listenForPopState(listener) {
      popListeners.add(listener);
      return () => {
        popListeners.delete(listener);
      };
    },
    listenForPushNavigate(listener) {
      pushListener = listener;
      return () => {
        if (pushListener === listener) pushListener = undefined;
      };
    },
    listenForConversationDeleted(listener) {
      deletedListeners.add(listener);
      return () => {
        deletedListeners.delete(listener);
      };
    },
    schedule(callback, delay) {
      timers.push({ callback, delay });
    },
  };

  return {
    browser,
    calls,
    recent,
    get scheduledDelays() {
      return timers.map((timer) => timer.delay);
    },
    storage,
    emitPop(nextPath, nextState = null) {
      const url = new URL(nextPath, origin);
      entries[index] = { url, state: nextState };
      emitCurrentPop();
    },
    emitPush(url) {
      pushListener?.(url);
    },
    emitDeleted(route) {
      for (const listener of [...deletedListeners]) listener(route);
    },
    runTimers() {
      for (const timer of timers.splice(0)) timer.callback();
    },
    setAutoPop(value) {
      autoPop = value;
    },
  };
}

const remembered = {
  "opensession-last-session": "session-last",
  "opensession-last-session-user": "Ada",
};

describe("initial route", () => {
  test("stamps an unremembered home landing at depth zero", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);

    expect(controller.snapshot()).toEqual({
      route: { view: "prs" },
      forceFirstMile: false,
    });
    expect(fake.calls).toEqual([
      { type: "replace", state: { d: 0 }, path: "/" },
    ]);
  });

  test("keeps home beneath a same-user cold restore", () => {
    const fake = fakeBrowser({ stored: remembered });
    const controller = new AppRouteController(fake.browser);

    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "session-last",
    });
    expect(fake.calls).toEqual([
      { type: "replace", state: { d: 0 }, path: "/" },
      {
        type: "push",
        state: { d: 1, restoredSession: "session-last" },
        path: "/session/session-last",
      },
    ]);
    expect(controller.restoredSessionId).toBe("session-last");
  });

  test("does not restore another user's session", () => {
    const fake = fakeBrowser({ user: "Grace", stored: remembered });
    const controller = new AppRouteController(fake.browser);

    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });
    expect(fake.calls).toHaveLength(1);
  });

  test.each([
    ["/welcome", true],
    ["/?firstmile=1", true],
  ])("preserves first-mile landing %s", (path, forceFirstMile) => {
    const fake = fakeBrowser({ path, stored: remembered });
    const controller = new AppRouteController(fake.browser);

    expect(controller.snapshot()).toEqual({
      route: { view: "prs" },
      forceFirstMile,
    });
    expect(fake.calls).toEqual([]);
  });

  test("treats an unknown path that parses as home as a restorable landing", () => {
    const fake = fakeBrowser({ path: "/unknown", stored: remembered });
    const controller = new AppRouteController(fake.browser);

    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "session-last",
    });
    expect(fake.calls[0]).toEqual({
      type: "replace",
      state: { d: 0 },
      path: "/unknown",
    });
  });

  test.each([
    "/session/explicit",
    "/workspace/work-1/review",
    "/pr/repo/42",
    "/support/thread-1",
    "/settings/preferences",
    "/archived",
  ])("never replaces explicit deep link %s", (path) => {
    const fake = fakeBrowser({ path, stored: remembered });
    new AppRouteController(fake.browser);
    expect(fake.calls).toEqual([]);
  });
});

describe("navigation history", () => {
  test("pushes different panels and replaces an exact route", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    fake.calls.length = 0;

    controller.navigate({ view: "session", id: "one" });
    controller.navigate({ view: "session", id: "two" });
    controller.navigate({ view: "session", id: "two" });

    expect(fake.calls).toEqual([
      { type: "push", state: { d: 1 }, path: "/session/one" },
      { type: "push", state: { d: 2 }, path: "/session/two" },
      { type: "replace", state: { d: 2 }, path: "/session/two" },
    ]);
  });

  test("replaces canonical sessions and same-panel refinements", () => {
    const sessionFake = fakeBrowser({
      path: "/workspace/work-1/session/one",
      state: { d: 3 },
    });
    const sessionController = new AppRouteController(sessionFake.browser);
    sessionController.navigate({ view: "session", id: "one" });
    sessionController.navigate({
      view: "session",
      id: "one",
      subagent: ["agent-a"],
    });

    expect(sessionFake.calls).toEqual([
      { type: "replace", state: { d: 3 }, path: "/session/one" },
      {
        type: "replace",
        state: { d: 3 },
        path: "/session/one/subagent/agent-a",
      },
    ]);

    const workspaceFake = fakeBrowser({ path: "/workspace/work-1" });
    const workspaceController = new AppRouteController(workspaceFake.browser);
    workspaceController.navigate({
      view: "workspace",
      id: "work-1",
      tab: "review",
    });
    expect(workspaceFake.calls.at(-1)?.type).toBe("replace");
  });

  test("honors explicit replacement and records root depth zero", () => {
    const fake = fakeBrowser({ path: "/session/one", state: { d: 4 } });
    const controller = new AppRouteController(fake.browser);

    controller.navigate({ view: "session", id: "two" }, { replace: true });
    controller.navigate({ view: "prs" });

    expect(fake.calls).toEqual([
      { type: "replace", state: { d: 4 }, path: "/session/two" },
      { type: "push", state: { d: 0 }, path: "/" },
    ]);
  });

  test("keeps null depth for panels entered without an app root", () => {
    const fake = fakeBrowser({ path: "/session/one" });
    const controller = new AppRouteController(fake.browser);

    controller.navigate({ view: "session", id: "two" });
    expect(fake.calls).toEqual([
      { type: "push", state: null, path: "/session/two" },
    ]);

    controller.goBack();
    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: { d: 0 },
      path: "/",
    });
  });

  test("treats malformed history metadata as a cold deep link", () => {
    const fake = fakeBrowser({
      path: "/session/one",
      state: { d: "3", restoredSession: "one" },
    });
    const controller = new AppRouteController(fake.browser);

    expect(controller.restoredSessionId).toBeUndefined();
    controller.navigate({ view: "session", id: "two" });
    expect(fake.calls.at(-1)).toEqual({
      type: "push",
      state: null,
      path: "/session/two",
    });
  });
});

describe("settings history", () => {
  test("carries the exact opening URL and counts section entries", () => {
    const fake = fakeBrowser({ path: "/session/one?mode=review#reply" });
    const controller = new AppRouteController(fake.browser);

    controller.navigate({ view: "settings" });
    expect(fake.browser.history.state).toEqual({
      d: null,
      settingsReturn: {
        path: "/session/one?mode=review#reply",
        depth: null,
        steps: 1,
      },
    });
    controller.navigate({ view: "settings", section: "preferences" });
    expect(fake.browser.history.state).toEqual({
      d: null,
      settingsReturn: {
        path: "/session/one?mode=review#reply",
        depth: null,
        steps: 2,
      },
    });
    controller.navigate({ view: "settings", section: "preferences" });
    expect(fake.browser.history.state).toEqual({
      d: null,
      settingsReturn: {
        path: "/session/one?mode=review#reply",
        depth: null,
        steps: 2,
      },
    });
  });

  test("restores a settings run in one multi-step pop", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    controller.navigate({ view: "session", id: "one" });
    controller.navigate({ view: "settings" });
    controller.navigate({ view: "settings", section: "preferences" });
    fake.setAutoPop(true);

    controller.leaveSettings();
    fake.runTimers();

    expect(fake.calls.at(-1)).toEqual({ type: "go", delta: -2 });
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
  });

  test("restores exact search and hash immediately after a replaced entry", () => {
    const fake = fakeBrowser({ path: "/session/one?mode=review#reply" });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "settings" }, { replace: true });

    controller.leaveSettings();

    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: null,
      path: "/session/one?mode=review#reply",
    });
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
  });
});

describe("back behavior", () => {
  test("opens a worker session's parent before considering the root", () => {
    const fake = fakeBrowser({ path: "/session/worker", state: { d: 2 } });
    const controller = new AppRouteController(fake.browser);

    controller.goBack("parent");

    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "parent",
    });
    expect(fake.calls).toEqual([
      { type: "push", state: { d: 3 }, path: "/session/parent" },
    ]);
  });

  test("pops the complete depth to root while leaveDeck pops one entry", () => {
    const rootFake = fakeBrowser();
    const rootController = new AppRouteController(rootFake.browser);
    rootController.start(false);
    rootController.navigate({ view: "session", id: "one" });
    rootController.navigate({ view: "session", id: "two" });
    rootFake.setAutoPop(true);
    rootController.goBack();
    rootFake.runTimers();
    expect(rootFake.calls.at(-1)).toEqual({ type: "go", delta: -2 });
    expect(rootController.getCurrentRoute()).toEqual({ view: "prs" });

    const deckFake = fakeBrowser();
    const deckController = new AppRouteController(deckFake.browser);
    deckController.start(false);
    deckController.navigate({ view: "session", id: "one" });
    deckController.navigate({ view: "catchup" });
    deckFake.setAutoPop(true);
    deckController.leaveDeck();
    deckFake.runTimers();
    expect(deckFake.calls.at(-1)).toEqual({ type: "go", delta: -1 });
    expect(deckController.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
  });

  test("falls back after 150 ms when a pruned target does not pop", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "one" });
    fake.calls.length = 0;

    controller.goBack();
    expect(fake.calls).toEqual([{ type: "go", delta: -1 }]);
    expect(fake.scheduledDelays).toEqual([150]);
    fake.runTimers();

    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: { d: 0 },
      path: "/",
    });
  });
});

describe("back inside Channels", () => {
  test("steps out of a conversation to the Channels list, not home", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    controller.navigate({ view: "channels" });
    controller.navigate({ view: "channels", id: "C1" });
    fake.calls.length = 0;

    fake.setAutoPop(true);
    controller.goBack();
    fake.runTimers();

    expect(fake.calls.at(-1)).toEqual({ type: "go", delta: -1 });
    expect(controller.getCurrentRoute()).toEqual({ view: "channels" });
  });

  test("a page opened cold goes back to the Channels list", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.navigate(
      { view: "channels", page: "activity" },
      { replace: true },
    );

    controller.goBack();

    expect(controller.getCurrentRoute()).toEqual({ view: "channels" });
  });
});

describe("back from an open database or report", () => {
  test("steps out to the list, which the selection replaced in place", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    controller.navigate({ view: "databases" });
    controller.navigate(
      { view: "databases", databaseId: "acme", table: "rows" },
      { replace: true },
    );

    controller.goBack();

    expect(controller.getCurrentRoute()).toEqual({ view: "databases" });
  });

  test("a report opened cold goes back to the Reports list", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.navigate(
      { view: "reports", automationId: "auto", reportId: "r1" },
      { replace: true },
    );

    controller.goBack();

    expect(controller.getCurrentRoute()).toEqual({ view: "reports" });
  });
});

describe("returning from a PR link", () => {
  test("back pops to the session through the PR's redirects", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    controller.navigate({ view: "session", id: "one" });
    controller.navigate({ view: "pr", repo: "acme", number: 7 });
    controller.navigate(
      { view: "workspace", id: "ws-pr", tab: "review" },
      { replace: true },
    );
    // The review back drops the pane suffix, leaving the bare workspace.
    controller.navigate({ view: "workspace", id: "ws-pr" }, { replace: true });
    expect(fake.browser.history.state).toEqual({
      d: 2,
      sessionReturn: { path: "/session/one", depth: 1, steps: 1 },
    });
    expect(controller.returnsToSession).toBe(true);

    fake.setAutoPop(true);
    controller.goBack();
    fake.runTimers();

    expect(fake.calls.at(-1)).toEqual({ type: "go", delta: -1 });
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
    expect(controller.returnsToSession).toBe(false);
  });

  test("returns to the session, not the pane its URL was canonicalized to", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "one" });
    controller.canonicalizePath("/workspace/ws-one/review");
    controller.navigate({ view: "workspace", id: "ws-pr", tab: "review" });
    // The PR's workspace has a live session: the landing replaces into it.
    controller.navigate({ view: "session", id: "two" }, { replace: true });

    controller.goBack();

    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: { d: 0 },
      path: "/session/one",
    });
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
    controller.goBack();
    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });
  });

  test("opening a session or going home ends the trip", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "one" });
    controller.navigate({ view: "workspace", id: "ws-pr", tab: "review" });
    controller.navigate({ view: "session", id: "two" });
    expect(controller.returnsToSession).toBe(false);

    controller.navigate({ view: "workspace", id: "ws-pr", tab: "review" });
    controller.navigate({ view: "prs" });
    expect(controller.returnsToSession).toBe(false);
  });
});

describe("single-entry history", () => {
  test("restores the last session in place at depth zero", () => {
    const fake = fakeBrowser({ stored: remembered, singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);

    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "session-last",
    });
    expect(controller.restoredSessionId).toBe("session-last");
    expect(fake.calls.map((call) => call.type)).toEqual(["replace", "replace"]);
    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: { d: 0, restoredSession: "session-last" },
      path: "/session/session-last",
    });
  });

  test("never pushes, and goes back to the root without popping", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    fake.calls.length = 0;

    controller.navigate({ view: "session", id: "one" });
    controller.navigate({ view: "session", id: "two" });
    controller.goBack("parent");
    controller.goBack();

    expect(fake.calls).toEqual([
      { type: "replace", state: { d: 0 }, path: "/session/one" },
      { type: "replace", state: { d: 0 }, path: "/session/two" },
      { type: "replace", state: { d: 0 }, path: "/session/parent" },
      { type: "replace", state: { d: 0 }, path: "/" },
    ]);
    expect(fake.scheduledDelays).toEqual([]);
    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });
  });

  test("leaves settings and the deck in place", () => {
    const fake = fakeBrowser({
      path: "/session/one?mode=review",
      singleHistoryEntry: true,
    });
    const controller = new AppRouteController(fake.browser);
    controller.start(false);

    controller.navigate({ view: "settings" });
    controller.navigate({ view: "settings", section: "preferences" });
    controller.leaveSettings();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
    expect(fake.browser.location.search).toBe("?mode=review");

    controller.openFirstMile();
    expect(controller.snapshot().forceFirstMile).toBe(true);
    controller.finishFirstMileNavigation();
    controller.navigate({ view: "catchup" });
    controller.leaveDeck();
    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });

    expect(fake.calls.every((call) => call.type === "replace")).toBe(true);
    expect(fake.scheduledDelays).toEqual([]);
  });
});

describe("external navigation and canonicalization", () => {
  test("reparses popstate and toggles first-mile visibility", () => {
    const fake = fakeBrowser({ path: "/session/one" });
    const controller = new AppRouteController(fake.browser);
    controller.start(false);

    fake.emitPop("/welcome", { d: 0 });
    expect(controller.snapshot()).toEqual({
      route: { view: "prs" },
      forceFirstMile: true,
    });
    fake.emitPop("/workspace/work-1/review", { d: 7 });
    expect(controller.snapshot()).toEqual({
      route: { view: "workspace", id: "work-1", tab: "review" },
      forceFirstMile: false,
    });
    expect(fake.browser.history.state).toEqual({ d: 7 });
  });

  test("routes valid push URLs by pathname and ignores malformed URLs", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(true);

    fake.emitPush("https://notify.test/session/pushed?ignored=1");
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "pushed",
    });
    const callCount = fake.calls.length;
    fake.emitPush("http://[");
    expect(fake.calls).toHaveLength(callCount);
  });

  test("does not subscribe to push routing when disabled", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    fake.emitPush("/session/pushed");
    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });
  });

  test("canonicalizes without replacing the history state object", () => {
    const state = { d: 4, restoredSession: "one", extra: { keep: true } };
    const fake = fakeBrowser({ path: "/session/one", state });
    const controller = new AppRouteController(fake.browser);

    controller.canonicalizePath("/workspace/work-1/session/one");

    expect(fake.browser.history.state).toBe(state);
    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state,
      path: "/workspace/work-1/session/one",
    });
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
  });

  test("leaves the address to Settings while it is open over a page", () => {
    const fake = fakeBrowser({ path: "/session/one" });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "settings", section: "keychain" });
    const calls = fake.calls.length;

    controller.canonicalizePath("/workspace/work-1/session/one");

    expect(fake.calls.length).toBe(calls);
    expect(fake.browser.location.pathname).toBe("/settings/keychain");
  });
});

describe("first-mile transitions", () => {
  test("required onboarding replaces a deep link and cannot be escaped", () => {
    const fake = fakeBrowser({ path: "/session/one" });
    const controller = new AppRouteController(fake.browser);

    controller.requireFirstMile();

    expect(fake.calls).toEqual([
      { type: "replace", state: { d: 0 }, path: "/welcome" },
    ]);
    expect(controller.snapshot()).toEqual({
      route: { view: "session", id: "one" },
      forceFirstMile: true,
    });
  });

  test("settings-launched onboarding preserves the entry below it", () => {
    const state = { d: 2, settingsReturn: { path: "/", depth: 0, steps: 2 } };
    const fake = fakeBrowser({ path: "/settings", state });
    const controller = new AppRouteController(fake.browser);

    controller.openFirstMile();

    expect(fake.calls).toEqual([{ type: "push", state, path: "/welcome" }]);
    expect(fake.browser.history.state).toBe(state);
  });

  test("completion removes firstmile while preserving other search and hash", () => {
    const fake = fakeBrowser({
      path: "/welcome?firstmile=1&keep=yes#done",
    });
    const controller = new AppRouteController(fake.browser);

    controller.finishFirstMileNavigation();

    expect(fake.calls).toEqual([
      {
        type: "replace",
        state: { d: 0 },
        path: "/?keep=yes#done",
      },
    ]);
    expect(controller.snapshot()).toEqual({
      route: { view: "prs" },
      forceFirstMile: false,
    });
  });

  test("completion keeps a non-welcome route and unrelated URL data", () => {
    const fake = fakeBrowser({
      path: "/session/one?firstmile=1&keep=yes#done",
    });
    const controller = new AppRouteController(fake.browser);

    controller.finishFirstMileNavigation();

    expect(fake.calls).toEqual([
      {
        type: "replace",
        state: { d: 0 },
        path: "/session/one?keep=yes#done",
      },
    ]);
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "one",
    });
  });
});

describe("session memory", () => {
  test("records open sessions and clears both keys on home", () => {
    const fake = fakeBrowser({ path: "/session/one" });
    const controller = new AppRouteController(fake.browser);

    controller.rememberRoute();
    expect(fake.storage.get("opensession-last-session")).toBe("one");
    expect(fake.storage.get("opensession-last-session-user")).toBe("Ada");
    expect(fake.recent).toEqual(["one"]);

    controller.navigate({ view: "prs" }, { replace: true });
    controller.rememberRoute();
    expect(fake.storage.has("opensession-last-session")).toBe(false);
    expect(fake.storage.has("opensession-last-session-user")).toBe(false);
  });

  test("distinguishes an automatic archived restore from an explicit link", () => {
    const automaticFake = fakeBrowser({ stored: remembered });
    const automatic = new AppRouteController(automaticFake.browser);
    expect(automatic.restoredSessionId).toBe("session-last");
    automatic.forgetLastSession();
    automatic.navigate({ view: "prs" }, { replace: true });
    expect(automaticFake.storage.has("opensession-last-session")).toBe(false);

    const explicitFake = fakeBrowser({
      path: "/session/session-last",
      stored: remembered,
    });
    const explicit = new AppRouteController(explicitFake.browser);
    expect(explicit.restoredSessionId).toBeUndefined();
    expect(explicit.getCurrentRoute()).toEqual({
      view: "session",
      id: "session-last",
    });
    expect(explicitFake.storage.get("opensession-last-session")).toBe(
      "session-last",
    );
  });

  test("only forgets an archived session when it matches memory", () => {
    const fake = fakeBrowser({ path: "/session/one", stored: remembered });
    const controller = new AppRouteController(fake.browser);

    controller.forgetLastSession(["another"]);
    expect(fake.storage.get("opensession-last-session")).toBe("session-last");
    controller.forgetLastSession(["session-last", "another"]);
    expect(fake.storage.has("opensession-last-session")).toBe(false);
    expect(fake.storage.has("opensession-last-session-user")).toBe(false);
  });
});

describe("places", () => {
  test("a route that names its place decides it", () => {
    const fake = fakeBrowser({ path: "/feed" });
    const controller = new AppRouteController(fake.browser);
    expect(controller.place).toBe("team");

    controller.navigate({ view: "issues" });
    expect(controller.place).toBe("library");
  });

  test("Notifications, Tasks and Catch up show beside your sessions", () => {
    const fake = fakeBrowser({ path: "/inbox" });
    const controller = new AppRouteController(fake.browser);
    expect(controller.place).toBe("sessions");
    controller.navigate({ view: "tasks" });
    expect(controller.place).toBe("sessions");
    controller.navigate({ view: "catchup" });
    expect(controller.place).toBe("sessions");
  });

  test("an entry naming the removed Activity place opens in Sessions", () => {
    const fake = fakeBrowser({
      path: "/session/theirs",
      state: { d: 0, place: "activity" },
    });
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    expect(controller.place).toBe("sessions");
  });

  test("a session opened from Team keeps Team, on its entry too", () => {
    const fake = fakeBrowser({ path: "/feed", state: { d: 0 } });
    fake.setAutoPop(true);
    const controller = new AppRouteController(fake.browser);
    controller.start(false);

    controller.navigate({ view: "session", id: "theirs" });
    expect(controller.place).toBe("team");
    expect(fake.calls.at(-1)).toMatchObject({
      type: "push",
      state: { d: 1, place: "team" },
    });

    // Leave for another place and come Back: the entry restores Team.
    controller.navigate({ view: "issues" });
    expect(controller.place).toBe("library");
    fake.browser.history.go(-1);
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "theirs",
    });
    expect(controller.place).toBe("team");
  });

  test("a place returns to the page last open in it", () => {
    const fake = fakeBrowser({ path: "/channels/C1", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "goals" });
    controller.navigate({ view: "session", id: "mine" });
    let defaults = 0;

    controller.openPlace("library", () => defaults++);
    expect(controller.getCurrentRoute()).toEqual({ view: "goals" });
    expect(controller.place).toBe("library");

    controller.openPlace("channels", () => defaults++);
    expect(controller.getCurrentRoute()).toEqual({
      view: "channels",
      id: "C1",
    });
    expect(defaults).toBe(0);

    // Never visited: its first page.
    controller.openPlace("support", () => defaults++);
    expect(defaults).toBe(1);
  });

  test("already in the place, its button changes nothing", () => {
    const fake = fakeBrowser({ path: "/issues", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    const calls = fake.calls.length;
    let defaults = 0;
    controller.openPlace("library", () => defaults++);
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
    expect(fake.calls.length).toBe(calls);
    expect(defaults).toBe(0);
  });

  test("Team returns to the session opened from it, in Team", () => {
    const fake = fakeBrowser({ path: "/feed", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "theirs" });
    controller.navigate({ view: "issues" });

    controller.openPlace("team", () => {});
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "theirs",
    });
    expect(controller.place).toBe("team");
    expect(fake.calls.at(-1)).toMatchObject({
      state: { place: "team" },
    });

    // Deleted since: back to Team's first page instead.
    controller.navigate({ view: "issues" });
    controller.forgetConversation({ view: "session", id: "theirs" });
    let defaults = 0;
    controller.openPlace("team", () => defaults++);
    expect(defaults).toBe(1);
  });

  test("a session opened anywhere else belongs to Sessions", () => {
    const fake = fakeBrowser({ path: "/issues", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);

    controller.navigate({ view: "session", id: "mine" });
    expect(controller.place).toBe("sessions");
    expect(fake.calls.at(-1)).toMatchObject({ state: { d: 1 } });
    expect(fake.calls.at(-1)).not.toMatchObject({
      state: { place: "team" },
    });
  });

  test("Sessions keeps the conversation on screen and changes only the list", () => {
    const fake = fakeBrowser({ path: "/feed", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "theirs" });
    let published = 0;
    controller.subscribe(() => published++);

    controller.openSessions();
    expect(controller.place).toBe("sessions");
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "theirs",
    });
    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: { d: 1 },
      path: "/session/theirs",
    });
    expect(published).toBe(1);
  });

  test("Sessions returns to the conversation last open there", () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "feed" });
    controller.navigate({ view: "session", id: "theirs" });
    expect(controller.place).toBe("team");
    controller.navigate({ view: "issues" });

    controller.openSessions();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "mine",
    });
    expect(controller.place).toBe("sessions");
  });

  test("closing Settings restores the place it was opened from, without history to pop", () => {
    const fake = fakeBrowser({
      path: "/feed",
      state: { d: 0 },
      singleHistoryEntry: true,
    });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "theirs" });
    expect(controller.place).toBe("team");

    controller.navigate({ view: "settings" });
    // A section with a page of its own moves the place while Settings is open.
    controller.navigate({ view: "goals" });
    expect(controller.place).toBe("library");

    controller.leaveSettings();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "theirs",
    });
    expect(controller.place).toBe("team");
    expect(fake.calls.at(-1)).toMatchObject({
      type: "replace",
      state: { place: "team" },
      path: "/session/theirs",
    });
  });

  test("Back from a drill-in restores the session's place, without history to pop", () => {
    const fake = fakeBrowser({
      path: "/feed",
      state: { d: 0 },
      singleHistoryEntry: true,
    });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "theirs" });
    controller.navigate({ view: "support", threadId: "T-1" });
    expect(controller.place).toBe("support");

    controller.goBack();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "theirs",
    });
    expect(controller.place).toBe("team");
  });

  test("Sessions does not reopen a conversation that is gone", () => {
    const fake = fakeBrowser({ path: "/workspace/ws-1", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "issues" });

    // The workspace was deleted meanwhile: only the list changes.
    controller.openSessions(() => false);
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
    expect(controller.place).toBe("sessions");

    // And it stays forgotten once asked about.
    controller.navigate({ view: "issues" });
    controller.openSessions(() => true);
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
  });

  test("Sessions asks the server about a conversation the list leaves out", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "feed" });

    // Live, just not listed: the list shows at once, the session once known.
    controller.openSessions(() => Promise.resolve(true));
    expect(controller.getCurrentRoute()).toEqual({ view: "feed" });
    expect(controller.place).toBe("sessions");
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "mine",
    });
  });

  test("a server lookup that finds nothing forgets it, and one you left behind does nothing", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "feed" });

    let answer!: (there: boolean) => void;
    controller.openSessions(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
    );
    controller.navigate({ view: "issues" });
    answer(true);
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });

    controller.navigate({ view: "feed" });
    controller.openSessions(() => Promise.resolve(false));
    await Promise.resolve();
    controller.navigate({ view: "feed" });
    controller.openSessions(() => true);
    expect(controller.getCurrentRoute()).toEqual({ view: "feed" });
  });

  test("a failed lookup is asked again on the next click", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "issues" });

    controller.openSessions(() => Promise.reject(new Error("offline")));
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
    expect(controller.place).toBe("sessions");

    // Sessions is already selected: the click still retries.
    controller.openSessions(() => Promise.resolve(true));
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "mine",
    });
    expect(controller.place).toBe("sessions");
  });

  test("clicks while a lookup is pending do not ask again", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "issues" });

    let asked = 0;
    let answer!: (there: boolean) => void;
    const lookUp = () => {
      asked += 1;
      return new Promise<boolean>((resolve) => (answer = resolve));
    };
    controller.openSessions(lookUp);
    controller.openSessions(lookUp);
    controller.openSessions(lookUp);
    expect(asked).toBe(1);

    answer(true);
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "mine",
    });
  });

  test("a page opened from the list while a lookup is pending stays open", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "issues" });

    let answer!: (there: boolean) => void;
    controller.openSessions(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
    );
    // Archived is in the Sessions list, so the place does not change.
    controller.navigate({ view: "archived" });
    expect(controller.place).toBe("sessions");

    answer(true);
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({ view: "archived" });
  });

  test("clicking Sessions there while the lookup is pending returns from it", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "issues" });

    let asked = 0;
    let answer!: (there: boolean) => void;
    const lookUp = () => {
      asked += 1;
      return new Promise<boolean>((resolve) => (answer = resolve));
    };
    controller.openSessions(lookUp);
    controller.navigate({ view: "archived" });
    controller.openSessions(lookUp);
    expect(asked).toBe(1);

    answer(true);
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "mine",
    });
  });

  test("Sessions already selected with nothing to return to does nothing", () => {
    const fake = fakeBrowser({ path: "/issues", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.openSessions();
    const calls = fake.calls.length;
    let published = 0;
    controller.subscribe(() => published++);

    controller.openSessions(() => {
      throw new Error("nothing to look up");
    });
    expect(fake.calls.length).toBe(calls);
    expect(published).toBe(0);
  });

  test("Sessions forgets a conversation deleted before the lists refresh", () => {
    const fake = fakeBrowser({ path: "/workspace/ws-1", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.forgetConversation({ view: "workspace", id: "ws-1" });
    controller.navigate({ view: "prs" });

    // The stale lists still hold it, but it is not reopened.
    controller.openSessions(() => true);
    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });
    expect(controller.place).toBe("sessions");
  });

  test("a delete announced while running is forgotten, until stopped", () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    const stop = controller.start(false);
    controller.navigate({ view: "prs" });

    // Any delete path: the viewer's menu, a tab, a discarded empty tab.
    fake.emitDeleted({ view: "session", id: "mine" });
    controller.openSessions(() => true);
    expect(controller.getCurrentRoute()).toEqual({ view: "prs" });
    expect(controller.place).toBe("sessions");

    stop();
    controller.navigate({ view: "session", id: "next" });
    controller.navigate({ view: "prs" });
    fake.emitDeleted({ view: "session", id: "next" });
    controller.openSessions(() => true);
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "next",
    });
  });

  test("forgetting another conversation keeps the one to return to", () => {
    const fake = fakeBrowser({ path: "/workspace/ws-1", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.forgetConversation({ view: "workspace", id: "ws-2" });
    controller.navigate({ view: "prs" });
    controller.openSessions(() => true);
    expect(controller.getCurrentRoute()).toEqual({
      view: "workspace",
      id: "ws-1",
    });
  });

  test("Pull requests keeps the Sessions list chosen beside it across a reload", () => {
    const fake = fakeBrowser({ path: "/", state: { d: 0 } });
    new AppRouteController(fake.browser).openSessions();
    const chosen = fake.calls.at(-1);
    expect(chosen).toEqual({
      type: "replace",
      state: { d: 0, place: "sessions" },
      path: "/",
    });

    const reloaded = new AppRouteController(
      fakeBrowser({ path: "/", state: { d: 0, place: "sessions" } }).browser,
    );
    expect(reloaded.getCurrentRoute()).toEqual({ view: "prs" });
    expect(reloaded.place).toBe("sessions");
  });

  test("a page keeps the Sessions list chosen beside it across Settings", () => {
    const fake = fakeBrowser({ path: "/issues", state: { d: 0 } });
    fake.setAutoPop(true);
    const controller = new AppRouteController(fake.browser);
    controller.start(false);

    controller.openSessions();
    expect(fake.calls.at(-1)).toEqual({
      type: "replace",
      state: { d: 0, place: "sessions" },
      path: "/issues",
    });

    controller.navigate({ view: "settings" });
    controller.leaveSettings();
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
    expect(controller.place).toBe("sessions");
  });

  test("and when closing Settings has no history to pop", () => {
    const fake = fakeBrowser({
      path: "/issues",
      state: { d: 0 },
      singleHistoryEntry: true,
    });
    const controller = new AppRouteController(fake.browser);
    controller.openSessions();

    controller.navigate({ view: "settings" });
    controller.leaveSettings();
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
    expect(controller.place).toBe("sessions");
    expect(fake.calls.at(-1)).toMatchObject({
      type: "replace",
      state: { place: "sessions" },
      path: "/issues",
    });
  });

  test("Sessions opens a session from Support on a fresh load", () => {
    const fake = fakeBrowser({ path: "/plain/T-1", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    expect(controller.place).toBe("support");

    controller.openSessions(
      () => true,
      () => ({ view: "session", id: "recent" }),
    );
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "recent",
    });
    expect(controller.place).toBe("sessions");
  });

  test("Sessions opens a session instead of one that is gone", async () => {
    const fake = fakeBrowser({ path: "/session/mine", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    const fallback = () => ({ view: "session", id: "recent" }) as const;
    controller.navigate({ view: "support", threadId: "T-1" });

    controller.openSessions(() => false, fallback);
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "recent",
    });

    // Gone by the server's answer: the same, once it is known.
    controller.navigate({ view: "plain", threadId: "T-2" });
    controller.openSessions(() => Promise.resolve(false), fallback);
    expect(controller.getCurrentRoute()).toEqual({
      view: "plain",
      threadId: "T-2",
    });
    await Promise.resolve();
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "recent",
    });
  });

  test("Sessions on a conversation keeps it rather than the fallback", () => {
    const fake = fakeBrowser({ path: "/feed", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "session", id: "theirs" });

    controller.openSessions(
      () => true,
      () => ({ view: "session", id: "recent" }),
    );
    expect(controller.getCurrentRoute()).toEqual({
      view: "session",
      id: "theirs",
    });
    expect(controller.place).toBe("sessions");
  });

  test("Sessions shows the list on a fresh load with no conversation to return to", () => {
    const fake = fakeBrowser({ path: "/issues", state: { d: 0 } });
    const controller = new AppRouteController(fake.browser);
    let published = 0;
    controller.subscribe(() => published++);

    controller.openSessions();
    expect(controller.place).toBe("sessions");
    expect(controller.getCurrentRoute()).toEqual({ view: "issues" });
    expect(published).toBe(1);

    // Picking a session from that list stays in Sessions.
    controller.navigate({ view: "session", id: "mine" });
    expect(controller.place).toBe("sessions");
    // Going back to the page restores its own place.
    controller.navigate({ view: "issues" });
    expect(controller.place).toBe("library");
  });
});

describe("back from an open item of a Library page", () => {
  test("an open goal goes back to the Goals list", () => {
    const fake = fakeBrowser();
    const controller = new AppRouteController(fake.browser);
    controller.start(false);
    controller.navigate({ view: "goals" });
    controller.navigate({ view: "goals", id: "g1" });

    controller.goBack();

    expect(controller.getCurrentRoute()).toEqual({ view: "goals" });
  });

  test("an automation opened cold goes back to the Automations list", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.navigate({ view: "automations", id: "a1" }, { replace: true });

    controller.goBack();

    expect(controller.getCurrentRoute()).toEqual({ view: "automations" });
  });

  test("a repository's page goes back to Repositories", () => {
    const fake = fakeBrowser({ singleHistoryEntry: true });
    const controller = new AppRouteController(fake.browser);
    controller.navigate(
      { view: "settings", section: "repos", repo: "acme" },
      { replace: true },
    );

    controller.goBack();

    expect(controller.getCurrentRoute()).toEqual({
      view: "settings",
      section: "repos",
    });
  });
});
