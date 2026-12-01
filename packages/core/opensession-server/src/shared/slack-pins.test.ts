import { expect, test } from "bun:test";
import { bookmarkView, pinnedMessages } from "./slack-pins";

test("a bookmark keeps its title and link, and drops non-links", () => {
  expect(
    bookmarkView({
      id: "Bk1",
      title: "Roadmap",
      link: "https://example.test/roadmap",
      icon_url: "https://example.test/i.png",
    }),
  ).toEqual({
    id: "Bk1",
    title: "Roadmap",
    link: "https://example.test/roadmap",
    icon: "https://example.test/i.png",
  });
  expect(bookmarkView({ id: "Bk2", link: "https://example.test" })?.title).toBe(
    "https://example.test",
  );
  expect(bookmarkView({ id: "Bk3", link: "javascript:alert(1)" })).toBeNull();
  expect(bookmarkView(null)).toBeNull();
});

test("pinned messages come newest pin first, files left out", () => {
  const items = [
    { type: "message", created: 10, message: { ts: "1.0" } },
    { type: "file", created: 30, file: {} },
    { type: "message", created: 20, message: { ts: "2.0" } },
  ];
  expect(pinnedMessages(items)).toEqual([{ ts: "2.0" }, { ts: "1.0" }]);
  expect(pinnedMessages(undefined)).toEqual([]);
});
