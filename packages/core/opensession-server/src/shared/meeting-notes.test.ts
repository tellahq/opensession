import { describe, expect, test } from "bun:test";
import {
  actionItems,
  gistOf,
  isMeetingOrigin,
  meetingSessionPrompt,
  readableNotes,
  splitSummary,
  withoutActionItems,
} from "./meeting-notes";

const SUMMARY = `We agreed to ship the new checkout on Friday.

**Decisions**
- Ship behind a flag

**Action items**
- Ada: write the migration
- [ ] Grace: tell support`;

describe("meeting notes", () => {
  test("origins are the places a huddle runs in", () => {
    expect(isMeetingOrigin("channel:C123")).toBe(true);
    expect(isMeetingOrigin("session:os-1")).toBe(true);
    expect(isMeetingOrigin("channel:")).toBe(false);
    expect(isMeetingOrigin("file:/etc/passwd")).toBe(false);
  });

  test("the title line comes off the summary", () => {
    expect(splitSummary("# Checkout **launch**\n\nGist here")).toEqual({
      title: "Checkout launch",
      body: "Gist here",
    });
    expect(splitSummary("Gist only")).toEqual({
      title: null,
      body: "Gist only",
    });
  });

  test("the gist skips headings and section labels", () => {
    expect(gistOf(SUMMARY)).toBe(
      "We agreed to ship the new checkout on Friday.",
    );
    expect(gistOf("## Decisions\n- **Ship** it")).toBe("Ship it");
    expect(gistOf("Action items:\n- one")).toBe("one");
  });

  test("action items are the bullets in their section only", () => {
    expect(actionItems(SUMMARY)).toEqual([
      "Ada: write the migration",
      "Grace: tell support",
    ]);
    expect(
      actionItems("## Action items\n1. First\n## Decisions\n- No"),
    ).toEqual(["First"]);
    expect(actionItems("Just a gist")).toEqual([]);
  });

  test("the summary drops its action items section", () => {
    expect(withoutActionItems(SUMMARY)).toBe(
      "We agreed to ship the new checkout on Friday.\n\n**Decisions**\n- Ship behind a flag",
    );
    expect(withoutActionItems("## Action items\n- a\n## Decisions\n- b")).toBe(
      "## Decisions\n- b",
    );
  });

  test("a session prompt carries the summary and the picked item", () => {
    const prompt = meetingSessionPrompt(
      {
        title: 'Checkout "v2"',
        startedAt: Date.UTC(2026, 11, 1, 9, 30),
        attendees: ["Ada", "Grace"],
        summary: SUMMARY,
      },
      "Ada: write the migration",
    );
    expect(prompt).toStartWith(
      "Pick up this action item from a meeting: Ada: write the migration",
    );
    expect(prompt).toContain(
      `<meeting-notes title="Checkout 'v2'" date="2026-12-01 09:30 UTC" people="Ada, Grace">`,
    );
    expect(prompt).toContain("- Ship behind a flag");
  });
});

describe("readableNotes", () => {
  test("names people without the @ and drops transcript marks", () => {
    expect(
      readableNotes(
        "- @Ada Lovelace wants Friday [0:53]\n- Use cases [1:49], [2:08].\n- (@Linus) at [1:02:10]",
      ),
    ).toBe("- Ada Lovelace wants Friday\n- Use cases.\n- (Linus) at");
  });

  test("leaves other @ and brackets alone", () => {
    expect(readableNotes("mail ops@example.test, see [docs] @here")).toBe(
      "mail ops@example.test, see [docs] @here",
    );
  });
});
