import { describe, expect, test } from "bun:test";
import { slackTitleSource } from "./slack-origin-title";

describe("slackTitleSource", () => {
  const threadPrompt =
    "Ada asked in a Slack thread:\n\n---\n**Bo**: do we need a rotate button?\n---\n\nAdd a rotate button to the crop settings";

  test("leads with the request for a thread mention", () => {
    const source = slackTitleSource(
      threadPrompt,
      "Add a rotate button to the crop settings",
    );
    expect(source.split("\n")[0]).toBe(
      "Add a rotate button to the crop settings",
    );
    expect(source).toContain(threadPrompt);
  });

  test("keeps a prompt that already starts with the request", () => {
    const prompt = "Fix the login test\n\nInvestigate and answer the question.";
    expect(slackTitleSource(prompt, "Fix the login test")).toBe(prompt);
  });

  test("keeps the prompt without a request", () => {
    expect(slackTitleSource(threadPrompt, "  ")).toBe(threadPrompt);
    expect(slackTitleSource(threadPrompt)).toBe(threadPrompt);
  });
});
