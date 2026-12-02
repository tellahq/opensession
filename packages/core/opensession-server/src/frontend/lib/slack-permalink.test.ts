import { expect, test } from "bun:test";
import { parseSlackPermalink } from "./slack-permalink";

test("message, reply and conversation links", () => {
  expect(
    parseSlackPermalink(
      "https://acme.slack.com/archives/C0123ABC/p1700000000123456",
    ),
  ).toEqual({ channelId: "C0123ABC", ts: "1700000000.123456" });
  expect(
    parseSlackPermalink(
      "https://acme.slack.com/archives/C0123ABC/p1700000500000100?thread_ts=1700000000.123456&cid=C0123ABC",
    ),
  ).toEqual({
    channelId: "C0123ABC",
    ts: "1700000500.000100",
    thread: "1700000000.123456",
  });
  // A thread's first message links to itself: no thread to open.
  expect(
    parseSlackPermalink(
      "https://acme.slack.com/archives/C1/p1700000000123456?thread_ts=1700000000.123456",
    ),
  ).toEqual({ channelId: "C1", ts: "1700000000.123456" });
  expect(parseSlackPermalink("https://acme.slack.com/archives/D42")).toEqual({
    channelId: "D42",
  });
});

test("anything else is left to the browser", () => {
  expect(
    parseSlackPermalink("https://example.test/archives/C1"),
  ).toBeUndefined();
  expect(
    parseSlackPermalink("https://acme.slack.com.example.test/archives/C1"),
  ).toBeUndefined();
  expect(
    parseSlackPermalink("http://acme.slack.com/archives/C1"),
  ).toBeUndefined();
  expect(parseSlackPermalink("https://acme.slack.com/team/U1")).toBeUndefined();
  expect(parseSlackPermalink("not a url")).toBeUndefined();
});
