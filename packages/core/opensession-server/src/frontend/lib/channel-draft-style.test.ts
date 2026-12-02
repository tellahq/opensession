import { expect, test } from "bun:test";
import { highlightRuns } from "./channel-draft-style";

const kinds = (draft: string) =>
  highlightRuns(draft).map((run) => `${run.kind}:${run.text}`);

test("every character of the draft comes back once, in order", () => {
  const draft =
    "Hi @ada, *ship* it _now_ ~not~ `x = 1`\n> quoted *bit*\n```\ncode *no*\n```\nend #design";
  expect(
    highlightRuns(draft)
      .map((run) => run.text)
      .join(""),
  ).toBe(draft);
});

test("wrapped runs, mentions and quotes are styled with faded markers", () => {
  expect(kinds("a *b c* d")).toEqual([
    "plain:a ",
    "marker:*",
    "bold:b c",
    "marker:*",
    "plain: d",
  ]);
  expect(kinds("hey @ada")).toEqual(["plain:hey ", "mention:@ada"]);
  expect(kinds("> hi")).toEqual(["marker:> ", "quote:hi"]);
  expect(kinds("```\n*x*\n```")).toEqual([
    "marker:```",
    "code:\n",
    "code:*x*",
    "code:\n",
    "marker:```",
  ]);
});

test("markers inside words or around spaces stay plain", () => {
  expect(kinds("2*3*4")).toEqual(["plain:2*3*4"]);
  expect(kinds("a * b *")).toEqual(["plain:a * b *"]);
  expect(kinds("snake_case_name")).toEqual(["plain:snake_case_name"]);
});
