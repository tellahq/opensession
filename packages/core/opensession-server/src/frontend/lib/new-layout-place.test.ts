import { describe, expect, test } from "bun:test";
import {
  conversationExists,
  knownPlaceOverride,
  workspaceReopens,
  placeOfRoute,
  placeOverride,
  sidebarDepthChange,
  sessionToOpen,
} from "./new-layout-place";

test("sidebar motion only signals a change in depth", () => {
  expect(sidebarDepthChange("sessions", "channels")).toBe(1);
  expect(sidebarDepthChange("library", "sessions")).toBe(-1);
  expect(sidebarDepthChange("channels", "support")).toBe(0);
  expect(sidebarDepthChange("sessions", "sessions")).toBe(0);
  expect(sidebarDepthChange(null, "team")).toBe(0);
  expect(sidebarDepthChange("support", null)).toBe(0);
});

test("a route that names its place ignores where you were", () => {
  expect(placeOfRoute({ view: "feed" }, "sessions")).toBe("team");
  expect(placeOfRoute({ view: "prs" }, "team")).toBe("library");
  expect(placeOfRoute({ view: "plain" }, "library")).toBe("support");
  expect(placeOfRoute({ view: "archived" }, "team")).toBe("sessions");
});

test("Notifications, Tasks and Catch up show beside your sessions", () => {
  expect(placeOfRoute({ view: "inbox" }, "team")).toBe("sessions");
  expect(placeOfRoute({ view: "tasks" }, "library")).toBe("sessions");
  expect(placeOfRoute({ view: "catchup" }, "sessions")).toBe("sessions");
});

test("a session stays in Team and otherwise belongs to Sessions", () => {
  const session = { view: "session", id: "s1" } as const;
  expect(placeOfRoute(session, "team")).toBe("team");
  expect(placeOfRoute(session, "sessions")).toBe("sessions");
  expect(placeOfRoute(session, "library")).toBe("sessions");
  expect(placeOfRoute(session, "support")).toBe("sessions");
});

describe("placeOverride", () => {
  test("records only a place the route does not give", () => {
    expect(placeOverride({ view: "session", id: "a" }, "sessions")).toBe(
      undefined,
    );
    expect(placeOverride({ view: "session", id: "a" }, "team")).toBe("team");
    expect(placeOverride({ view: "issues" }, "library")).toBe(undefined);
    expect(placeOverride({ view: "issues" }, "sessions")).toBe("sessions");
  });

  test("a stored place this build does not know is dropped", () => {
    expect(knownPlaceOverride("team")).toBe("team");
    expect(knownPlaceOverride("activity")).toBe(undefined);
  });
});

const GONE = { exists: false, liveSessions: 0, archivedSessions: 0 };

describe("workspaceReopens", () => {
  const there = { ...GONE, exists: true };

  test("a deleted workspace does not", () => {
    expect(workspaceReopens(GONE)).toBe(false);
  });

  test("an archived one does not: every session it has is archived", () => {
    expect(workspaceReopens({ ...there, archivedSessions: 3 })).toBe(false);
  });

  test("one with live work does, whatever else was archived", () => {
    expect(
      workspaceReopens({ ...there, liveSessions: 1, archivedSessions: 3 }),
    ).toBe(true);
  });

  test("an empty one does", () => {
    expect(workspaceReopens(there)).toBe(true);
  });
});

describe("conversationExists", () => {
  const sessions = [{ id: "live" }, { id: "old", archived: true }];
  const workspaces = [{ id: "ws-1" }];

  test("a session has to be listed and not archived", () => {
    const exists = (id: string) =>
      conversationExists({ view: "session", id }, sessions, workspaces);
    expect(exists("live")).toBe(true);
    expect(exists("old")).toBe(false);
    expect(exists("deleted")).toBe(false);
  });

  test("an unlisted session is looked up, not taken as gone", async () => {
    const server = new Map([
      ["hidden", { archived: false }],
      ["shelved", { archived: true }],
    ]);
    const exists = (id: string) =>
      conversationExists({ view: "session", id }, sessions, workspaces, {
        session: (key) => Promise.resolve(server.get(key) ?? null),
        workspace: () => Promise.resolve(GONE),
      });
    expect(exists("live")).toBe(true);
    expect(await exists("hidden")).toBe(true);
    expect(await exists("shelved")).toBe(false);
    expect(await exists("deleted")).toBe(false);
  });

  test("a workspace has to exist", () => {
    const exists = (id: string) =>
      conversationExists({ view: "workspace", id }, sessions, workspaces);
    expect(exists("ws-1")).toBe(true);
    expect(exists("ws-deleted")).toBe(false);
  });

  test("a workspace is asked about, listed or not", async () => {
    const server = new Map([
      // Listed here, but another tab archived it since.
      ["ws-1", { ...GONE, exists: true, archivedSessions: 2 }],
      // A ticket's workspace with no session: real, but off the list.
      ["ws-quiet", { ...GONE, exists: true }],
    ]);
    const exists = (id: string) =>
      conversationExists({ view: "workspace", id }, sessions, workspaces, {
        session: () => Promise.resolve(null),
        workspace: (key) => Promise.resolve(server.get(key) ?? GONE),
      });
    expect(await exists("ws-1")).toBe(false);
    expect(await exists("ws-quiet")).toBe(true);
    expect(await exists("ws-deleted")).toBe(false);
  });

  test("a failed lookup rejects, so the conversation is not forgotten", async () => {
    const down = () => Promise.reject(new Error("offline"));
    const exists = (route: Parameters<typeof conversationExists>[0]) =>
      conversationExists(route, sessions, workspaces, {
        session: down,
        workspace: down,
      });
    await expect(exists({ view: "workspace", id: "ws-x" })).rejects.toThrow();
    await expect(exists({ view: "session", id: "s-x" })).rejects.toThrow();
  });
});

describe("sessionToOpen", () => {
  const at = (id: string, lastActivity: string, extra = {}) => ({
    id,
    lastActivity,
    ...extra,
  });

  test("the most recent session you opened that is still live", () => {
    const sessions = [
      at("a", "2026-01-03"),
      at("b", "2026-01-01", { archived: true }),
      at("c", "2026-01-02"),
    ];
    expect(sessionToOpen(sessions, ["gone", "b", "c", "a"])).toEqual({
      view: "session",
      id: "c",
    });
  });

  test("else the most recently active top-level session", () => {
    const sessions = [
      at("old", "2026-01-01"),
      at("worker", "2026-01-05", { parentSessionId: "old" }),
      at("new", "2026-01-04"),
      at("shelved", "2026-01-06", { archived: true }),
    ];
    expect(sessionToOpen(sessions, [])).toEqual({ view: "session", id: "new" });
  });

  test("nothing on an empty list", () => {
    expect(sessionToOpen([], ["a"])).toBeNull();
  });
});
