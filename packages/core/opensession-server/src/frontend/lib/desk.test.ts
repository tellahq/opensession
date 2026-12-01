import { describe, expect, test } from "bun:test";
import { DESK_SUGGESTIONS, deskSuggestionText } from "./desk";

describe("Desk suggestions", () => {
  test("a finished question fills the composer as written", () => {
    expect(deskSuggestionText("What needs me?")).toBe("What needs me?");
  });

  test("an unfinished opening leaves the caret after a space", () => {
    expect(deskSuggestionText("Check on…")).toBe("Check on ");
  });

  test("every suggestion is short enough for one pill", () => {
    for (const suggestion of DESK_SUGGESTIONS)
      expect(suggestion.length).toBeLessThanOrEqual(24);
  });
});
