import { expect, test } from "bun:test";
import {
  CreateChannelBody,
  ForwardBody,
  channelNameProblem,
  forwardText,
  slackChannelName,
} from "./slack-share";

test("a forward is your note, then the message link", () => {
  expect(forwardText("  fyi ", "https://example.test/p1")).toBe(
    "fyi\nhttps://example.test/p1",
  );
  expect(forwardText("", "https://example.test/p1")).toBe(
    "https://example.test/p1",
  );
  expect(ForwardBody.safeParse({ from: "C1", ts: "nope" }).success).toBe(false);
  expect(ForwardBody.parse({ from: "C1", ts: "1.2" }).comment).toBe("");
});

test("a channel name reads the way Slack writes it", () => {
  expect(slackChannelName("#Q4 Launch Plan!")).toBe("q4-launch-plan");
  expect(slackChannelName("design.crit  -- notes")).toBe("design-crit-notes");
  expect(slackChannelName("x".repeat(90))).toHaveLength(80);
});

test("an empty or taken name is refused", () => {
  expect(channelNameProblem("--")).toBe("Give it a name");
  expect(channelNameProblem("design", ["design"])).toBe("That name is taken");
  expect(channelNameProblem("launch-plan")).toBeNull();
  expect(CreateChannelBody.parse({ name: "x" }).private).toBe(false);
});
