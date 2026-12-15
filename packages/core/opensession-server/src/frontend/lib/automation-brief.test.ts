import { describe, expect, test } from "bun:test";
import {
  automationBriefFor,
  briefPrStatus,
  leadParagraph,
} from "./automation-brief";

const run = {
  automation: "UI pattern sweep (nightly)",
  automationId: "auto-sweep",
  createdAt: "2026-12-15T05:00:00.000Z",
  prNumber: 131,
  prUrl: "https://github.com/acme/acme-todo/pull/131",
  prTitle: "Empty: rest every page empty state at one height",
  prState: "OPEN" as const,
  prReviewRequested: ["alex"],
  walkthrough: {
    summary:
      "Empty pages now rest in the middle.\nSo they look finished.\n\nChecked at both widths.",
    publishedAt: "2026-12-15T05:20:00.000Z",
  },
};

describe("automationBriefFor", () => {
  test("briefs an automation run with the walkthrough's opening paragraph", () => {
    const brief = automationBriefFor(run, "Alex Smith");
    expect(brief?.automation).toBe("UI pattern sweep (nightly)");
    expect(brief?.href).toBe("/automations/auto-sweep");
    expect(brief?.lead).toBe(
      "Empty pages now rest in the middle.\nSo they look finished.",
    );
    expect(brief?.pr?.waitingOnYou).toBe(true);
  });

  test("is nothing for a person's session or a run with nothing to review", () => {
    expect(automationBriefFor({ ...run, automation: undefined }, "Alex")).toBe(
      null,
    );
    expect(
      automationBriefFor(
        { ...run, walkthrough: undefined, prNumber: undefined },
        "Alex",
      ),
    ).toBe(null);
  });

  test("says where the PR stands for whoever is reading", () => {
    const sam = automationBriefFor(run, "Sam")!;
    expect(briefPrStatus(sam.pr!)).toBe("Open");
    expect(briefPrStatus(automationBriefFor(run, "Alex")!.pr!)).toBe(
      "Waiting on your review",
    );
    const merged = automationBriefFor({ ...run, prState: "MERGED" }, "Alex")!;
    expect(merged.pr?.waitingOnYou).toBe(false);
    expect(briefPrStatus(merged.pr!)).toBe("Merged");
  });

  test("keeps the PR line when no walkthrough was published", () => {
    const brief = automationBriefFor(
      { ...run, walkthrough: undefined },
      "Alex",
    );
    expect(brief?.lead).toBe("");
    expect(brief?.pr?.title).toBe(run.prTitle);
  });
});

test("leadParagraph skips leading blank lines", () => {
  expect(leadParagraph("\n\n  First.\n\nSecond.")).toBe("First.");
  expect(leadParagraph("")).toBe("");
});
