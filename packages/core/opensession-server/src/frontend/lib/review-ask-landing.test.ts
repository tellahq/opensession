import { describe, expect, test } from "bun:test";
import { noteReviewAskLink, takeReviewAskLanding } from "./review-ask-landing";

describe("review ask landing", () => {
  test("is taken once, by the PR the notification named", () => {
    noteReviewAskLink("/pr/opensession/auto-rulings");
    expect(
      takeReviewAskLanding({
        view: "pr",
        repo: "opensession",
        branch: "other",
      }),
    ).toBe(false);
    expect(
      takeReviewAskLanding({
        view: "pr",
        repo: "opensession",
        branch: "auto-rulings",
      }),
    ).toBe(true);
    expect(
      takeReviewAskLanding({
        view: "pr",
        repo: "opensession",
        branch: "auto-rulings",
      }),
    ).toBe(false);
  });

  test("ignores a link that is not a PR", () => {
    noteReviewAskLink("/session/abc");
    expect(takeReviewAskLanding({ view: "session", id: "abc" })).toBe(false);
  });
});
