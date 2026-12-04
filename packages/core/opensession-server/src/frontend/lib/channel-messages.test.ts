import { describe, expect, test } from "bun:test";
import type { ChannelMessage } from "./api/slack-channels";
import {
  firstUnread,
  layoutMessages,
  alsoJoined,
  peopleLine,
  reactedLabel,
  shortWhen,
  toggledReactions,
  tsBefore,
  unreadBannerLabel,
} from "./channel-messages";

const at = (date: string, user = "UADA"): ChannelMessage => ({
  ts: String(new Date(date).getTime() / 1000),
  userId: user,
  userName: user,
  text: "hi",
  isBot: false,
});

test("groups a run from one person and divides days", () => {
  const items = layoutMessages(
    [
      at("2026-11-26T10:00:00"),
      at("2026-11-26T10:02:00"),
      at("2026-11-26T10:30:00"),
      at("2026-11-26T10:31:00", "UGRACE"),
      at("2026-11-27T09:00:00", "UGRACE"),
    ],
    new Date("2026-11-27T12:00:00"),
  );
  expect(
    items.map((item) =>
      item.kind === "day"
        ? item.label
        : item.kind === "message" && item.head
          ? "head"
          : "follow",
    ),
  ).toEqual(["Yesterday", "head", "follow", "head", "head", "Today", "head"]);
});

test("toggles the person's own reaction", () => {
  const message = {
    ...at("2026-11-27T09:00:00"),
    reactions: [{ name: "eyes", count: 1, emoji: "👀" }],
  };
  expect(toggledReactions(message, "eyes")).toEqual([
    { name: "eyes", count: 2, emoji: "👀", mine: true },
  ]);
  const mine = {
    ...message,
    reactions: [{ name: "eyes", count: 1, mine: true }],
  };
  expect(toggledReactions(mine, "eyes")).toEqual([]);
  // A workspace emoji draws its image until Slack's copy arrives.
  expect(
    toggledReactions(message, "partyparrot", {
      url: "https://emoji.example.test/partyparrot.gif",
    }).at(-1),
  ).toMatchObject({
    name: "partyparrot",
    url: "https://emoji.example.test/partyparrot.gif",
    mine: true,
  });
  expect(toggledReactions(message, "+1", { emoji: "👍" }).at(-1)).toEqual({
    name: "+1",
    count: 1,
    emoji: "👍",
    mine: true,
  });
});

test("names who is in a thread, briefly", () => {
  expect(peopleLine(["Ada", "Ada", "Grace"])).toBe("Ada and Grace");
  expect(peopleLine(["Ada", "Grace", "Alan"])).toBe("Ada, Grace and Alan");
  expect(peopleLine(["Ada", "Grace", "Alan", "Linus"])).toBe(
    "Ada, Grace and 2 others",
  );
});

test("a list row's time: today's clock, then Yesterday, then the date", () => {
  const now = new Date(2026, 10, 27, 15, 0);
  expect(shortWhen(new Date(2026, 10, 26, 9, 0), now)).toBe("Yesterday");
  expect(shortWhen(new Date(2026, 10, 27, 9, 5), now)).toMatch(/9.05/);
  expect(shortWhen(new Date(2025, 0, 3), now)).toMatch(/2025/);
});

describe("editing your own messages", () => {
  const base = { userName: "You", isBot: false };
  test("Up edits the latest message that is yours", async () => {
    const { lastEditable } = await import("./channel-messages");
    const messages = [
      { ...base, ts: "1.0", text: "one", mine: true, source: "one" },
      { ...base, ts: "2.0", text: "two", mine: true, source: "two" },
      { ...base, ts: "3.0", text: "theirs", userName: "Ada" },
    ];
    expect(lastEditable(messages)?.ts).toBe("2.0");
    expect(lastEditable(messages.slice(2))).toBeUndefined();
  });
});

test("the New line starts at the first message from someone else after the read cursor", () => {
  const messages: ChannelMessage[] = [
    { ...at("2026-11-27T09:00:00"), ts: "100.000100" },
    { ...at("2026-11-27T09:01:00"), ts: "200.000100", mine: true },
    { ...at("2026-11-27T09:02:00", "UGRACE"), ts: "300.000100" },
  ];
  expect(firstUnread(messages, "100.000100")).toBe("300.000100");
  expect(firstUnread(messages, null)).toBeUndefined();
  expect(firstUnread(messages, "300.000100")).toBeUndefined();
  const items = layoutMessages(messages, new Date(300_000), "300.000100");
  const at300 = items.findIndex((item) => item.key === "300.000100");
  expect(items[at300 - 1]?.kind).toBe("new");
  expect(items[at300]).toMatchObject({ head: true });
});

test("marking unread moves the cursor just before the message", () => {
  expect(tsBefore("1795.000100")).toBe("1795.000099");
  expect(tsBefore("1795.000000")).toBe("1794.999999");
  expect(tsBefore("1795.5")).toBe("1795.499999");
});

test("the time's tooltip names the whole date, the jump counts new messages", async () => {
  const { fullDate, newSince } = await import("./channel-messages");
  const ts = String(new Date(2026, 11, 1, 15, 5).getTime() / 1000);
  const label = fullDate(ts, new Date(2026, 11, 2));
  expect(label).toContain("December 1");
  expect(label).not.toContain("2026");
  expect(fullDate(ts, new Date(2027, 0, 2))).toContain("2026");
  const m = (t: string, extra = {}) => ({
    ts: t,
    text: "",
    userName: "Ada",
    isBot: false,
    ...extra,
  });
  const list = [m("1.0"), m("2.0"), m("3.0", { mine: true }), m("4.0")];
  expect(newSince(list, "1.0")).toBe(2);
  expect(newSince(list, undefined)).toBe(0);
});

test("+:emoji: reads as a reaction to the latest message", async () => {
  const { plusReaction } = await import("./channel-messages");
  expect(plusReaction("+:thumbsup:")).toBe("thumbsup");
  expect(plusReaction(" +:ship-it: ")).toBe("ship-it");
  expect(plusReaction("+:wave::skin-tone-3:")).toBe("wave::skin-tone-3");
  expect(plusReaction(":thumbsup:")).toBeUndefined();
  expect(plusReaction("+:thumbsup: nice")).toBeUndefined();
  expect(plusReaction("+1")).toBeUndefined();
  expect(plusReaction("+🎉")).toBe("tada");
  expect(plusReaction("+🎉🎉")).toBeUndefined();
});

test("the unread bar counts others' messages from the New line", () => {
  const now = new Date(2026, 11, 2, 12, 0);
  const ts = (h: number, m: number) =>
    String(new Date(2026, 11, 2, h, m).getTime() / 1000);
  const messages = [
    { ...at("2026-12-02T08:00:00"), ts: ts(8, 0) },
    { ...at("2026-12-02T09:41:00"), ts: ts(9, 41) },
    { ...at("2026-12-02T09:50:00"), ts: ts(9, 50), mine: true },
    { ...at("2026-12-02T10:00:00"), ts: ts(10, 0) },
  ];
  const label = unreadBannerLabel(messages, ts(9, 41), now);
  expect(label).toStartWith("2 new messages since ");
  expect(label).toContain("41");
  const yesterday = String(new Date(2026, 11, 1, 9, 0).getTime() / 1000);
  expect(unreadBannerLabel(messages, yesterday, now)).toMatch(
    /^3 new messages since \D*1\D*$/,
  );
});

test("a run of joins folds into one line that never heads a group", () => {
  const at = (ts: number, userName: string, joined = false) => ({
    ts: `${ts}.000100`,
    userName,
    text: joined ? "" : "hi",
    isBot: false,
    joined,
  });
  const heads = layoutMessages(
    [
      at(100, "Ada", true),
      at(110, "Grace", true),
      at(120, "Ada"),
      at(130, "Ada"),
    ],
    new Date(200_000),
  ).flatMap((item) => (item.kind === "message" ? [item.head] : []));
  expect(heads).toEqual([false, true, false]);
});

test("a run of joins folds its names into the first", () => {
  const join = (ts: number, userName: string) => ({
    ts: `${ts}.000100`,
    userName,
    text: "",
    isBot: false,
    joined: true,
  });
  const items = layoutMessages(
    [join(100, "Ada"), join(110, "Grace"), join(120, "Sam")],
    new Date(200_000),
  ).flatMap((item) => (item.kind === "message" ? [item.message] : []));
  expect(items).toHaveLength(1);
  expect(items[0]?.joinedOthers).toEqual(["Grace", "Sam"]);
});

test("the folded joins read like Slack's", () => {
  expect(alsoJoined([])).toBe("");
  expect(alsoJoined(["Grace"])).toBe("Also, Grace joined.");
  expect(alsoJoined(["Grace", "Sam"])).toBe("Also, Grace and Sam joined.");
  expect(alsoJoined(["Grace", "Sam", "Alan"])).toBe(
    "Also, Grace, Sam and Alan joined.",
  );
  expect(alsoJoined(["Grace", "Sam", "Alan", "Morgan", "Jamie"])).toBe(
    "Also, Grace, Sam and 3 others joined.",
  );
});

test("a channel event is one line that never heads a group", () => {
  const heads = layoutMessages(
    [
      { ts: "100.000100", userName: "Ada", text: "hi", isBot: false },
      {
        ts: "110.000100",
        userName: "Ada",
        text: "",
        isBot: false,
        event: "renamed the channel",
      },
      { ts: "120.000100", userName: "Ada", text: "again", isBot: false },
    ],
    new Date(200_000),
  ).flatMap((item) => (item.kind === "message" ? [item.head] : []));
  expect(heads).toEqual([true, false, true]);
});

describe("reactedLabel", () => {
  test("names who reacted, you first, as Slack's hover does", () => {
    expect(
      reactedLabel({
        name: "tada",
        count: 3,
        mine: true,
        people: ["Ada", "Alan"],
      }),
    ).toBe("You, Ada and Alan reacted");
    expect(reactedLabel({ name: "+1", count: 1, people: ["Ada"] })).toBe(
      "Ada reacted",
    );
    expect(reactedLabel({ name: "eyes", count: 1, mine: true })).toBe(
      "You reacted",
    );
  });

  test("counts the people Slack did not list", () => {
    expect(reactedLabel({ name: "eyes", count: 2, people: ["Ada"] })).toBe(
      "Ada and 1 other reacted",
    );
    expect(reactedLabel({ name: "eyes", count: 5, mine: true })).toBe(
      "You and 4 others reacted",
    );
  });

  test("names the emoji for a screen reader", () => {
    expect(
      reactedLabel({ name: "tada", count: 2, mine: true }, { withEmoji: true }),
    ).toBe("You and 1 other reacted with :tada:");
  });

  test("falls back to the emoji's name when nobody is named", () => {
    expect(reactedLabel({ name: "heavy_plus_sign", count: 3 })).toBe(
      ":heavy_plus_sign:",
    );
  });
});
