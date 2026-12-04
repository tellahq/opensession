import { describe, expect, test } from "bun:test";
import { loopName } from "./session-loop";

describe("loopName", () => {
  test("uses the title the agent gave the loop", () => {
    expect(loopName({ title: "Review score", prompt: "anything" })).toBe(
      "Review score",
    );
  });

  test("shortens an agent's note to itself", () => {
    expect(
      loopName({
        prompt:
          "Check-back for Kent: does the OS review score on acme/app PR #576 move off 2/5 after the fix lands? If so, report it.",
      }),
    ).toBe("OS review score on #576 move off 2/5…");
  });

  test("keeps a short prompt whole", () => {
    expect(loopName({ prompt: "Check whether CI on #12 passed." })).toBe(
      "CI on #12 passed",
    );
  });

  test("never comes back empty", () => {
    expect(loopName({ prompt: "Reminder:" }).length).toBeGreaterThan(0);
  });
});
