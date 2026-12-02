import { describe, expect, test } from "bun:test";
import {
  activityBandFor,
  holdOpenRowBand,
  type ActivityRow,
} from "./sidebar-activity";

const TODAY = Date.parse("2026-08-22T00:00:00Z");

function row(patch: Partial<ActivityRow> = {}): ActivityRow {
  return {
    lastActivity: "2026-08-20T12:00:00Z",
    running: false,
    status: "pending",
    ...patch,
  };
}

describe("activity sidebar bands", () => {
  test("separates running work from idle recent work", () => {
    expect(activityBandFor(row({ running: true }), TODAY, false)).toBe(
      "inprogress",
    );
    expect(
      activityBandFor(
        row({ lastActivity: "2026-08-22T09:00:00Z" }),
        TODAY,
        false,
      ),
    ).toBe("recent");
  });

  test("keeps drafts and blocked work in their higher-priority bands", () => {
    expect(activityBandFor(row({ running: true }), TODAY, true)).toBe("drafts");
    expect(
      activityBandFor(
        row({ running: true, status: "needsinput" }),
        TODAY,
        false,
      ),
    ).toBe("needsaction");
  });

  test("keeps idle work in its activity-day band", () => {
    expect(
      activityBandFor(
        row({ lastActivity: "2026-08-21T09:00:00Z" }),
        TODAY,
        false,
      ),
    ).toBe("yesterday");
    expect(activityBandFor(row(), TODAY, false)).toBe("earlier");
  });

  test("collects idle merged work in Merged, whatever its day", () => {
    expect(
      activityBandFor(
        row({ lastActivity: "2026-08-22T09:00:00Z" }),
        TODAY,
        false,
        true,
      ),
    ).toBe("merged");
    expect(activityBandFor(row(), TODAY, false, true)).toBe("merged");
  });

  test("keeps live, blocked, and draft merged rows in their own bands", () => {
    expect(activityBandFor(row({ running: true }), TODAY, false, true)).toBe(
      "inprogress",
    );
    expect(
      activityBandFor(row({ status: "needsinput" }), TODAY, false, true),
    ).toBe("needsaction");
    expect(activityBandFor(row(), TODAY, true, true)).toBe("drafts");
  });
});

describe("Needs you", () => {
  test("holds finished work you have not checked", () => {
    expect(
      activityBandFor(
        row({ unread: true, lastActivity: "2026-08-22T09:00:00Z" }),
        TODAY,
        false,
        true,
      ),
    ).toBe("needsaction");
  });

  test("unread work older than yesterday stays in its date band", () => {
    expect(activityBandFor(row({ unread: true }), TODAY, false)).toBe(
      "earlier",
    );
  });

  test("running work is in progress, read or not", () => {
    expect(
      activityBandFor(row({ unread: true, running: true }), TODAY, false),
    ).toBe("inprogress");
  });

  test("the row you open stays put until you open another", () => {
    expect(holdOpenRowBand("ws-hold", "needsaction", false)).toBe(
      "needsaction",
    );
    expect(holdOpenRowBand("ws-hold", "recent", true)).toBe("needsaction");
    expect(holdOpenRowBand("ws-hold", "inprogress", true)).toBe("inprogress");
    expect(holdOpenRowBand("ws-hold", "recent", false)).toBe("recent");
  });
});
