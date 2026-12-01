import { expect, test } from "bun:test";
import {
  isRichTextOnly,
  namesInText,
  richTextBlocks,
  richTextIds,
  type RichTextNames,
} from "./rich-text";

const names: RichTextNames = {
  users: new Map([["U1", "Ada Lovelace"]]),
  channels: new Map([["C1", "design"]]),
  groups: new Map([["S1", "@platform"]]),
  custom: new Map([["shipit", "https://example.test/shipit.png"]]),
};

const message = [
  {
    type: "rich_text",
    elements: [
      {
        type: "rich_text_section",
        elements: [
          { type: "text", text: "Hey " },
          { type: "broadcast", range: "here" },
          { type: "text", text: ", see ", style: { bold: true } },
          { type: "channel", channel_id: "C1" },
          { type: "user", user_id: "U1" },
          { type: "usergroup", usergroup_id: "S1" },
          { type: "emoji", name: "wave", unicode: "1f44b" },
          { type: "emoji", name: "shipit" },
          { type: "date", timestamp: 1700000000, fallback: "Nov 14" },
          { type: "text", text: "\n" },
        ],
      },
      {
        type: "rich_text_list",
        style: "ordered",
        indent: 1,
        offset: 2,
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "link", url: "https://example.test", text: "docs" },
            ],
          },
        ],
      },
      {
        type: "rich_text_quote",
        elements: [{ type: "text", text: "quoted\n" }],
      },
      {
        type: "rich_text_preformatted",
        elements: [{ type: "text", text: "const a = 1;\n" }],
      },
    ],
  },
];

test("rich text converts to blocks with names in place of ids", () => {
  const blocks = richTextBlocks(message, names);
  expect(blocks.map((b) => b.type)).toEqual([
    "section",
    "list",
    "quote",
    "code",
  ]);
  const section = blocks[0]!;
  if (section.type !== "section") throw new Error("section");
  expect(section.inlines).toEqual([
    { type: "text", text: "Hey " },
    { type: "broadcast", range: "here" },
    { type: "text", text: ", see ", style: { bold: true } },
    { type: "channel", id: "C1", name: "design" },
    { type: "user", id: "U1", name: "Ada Lovelace" },
    { type: "usergroup", name: "@platform" },
    { type: "emoji", name: "wave", char: "\u{1F44B}" },
    { type: "emoji", name: "shipit", url: "https://example.test/shipit.png" },
    { type: "date", ts: 1700000000, fallback: "Nov 14" },
  ]);
  expect(blocks[1]).toEqual({
    type: "list",
    style: "ordered",
    indent: 1,
    offset: 2,
    items: [[{ type: "link", url: "https://example.test", text: "docs" }]],
  });
  expect(blocks[2]).toEqual({
    type: "quote",
    inlines: [{ type: "text", text: "quoted" }],
  });
  expect(blocks[3]).toEqual({ type: "code", text: "const a = 1;" });
});

test("ids are collected for lookup, and names Slack wrote are reused", () => {
  expect(richTextIds(message)).toEqual({
    users: ["U1"],
    channels: ["C1"],
    groups: ["S1"],
  });
  const found = namesInText("ping <!subteam^S2|@design> in <#C2|launches>");
  expect(found.groups.get("S2")).toBe("@design");
  expect(found.channels.get("C2")).toBe("launches");
  expect(isRichTextOnly(message)).toBe(true);
  expect(isRichTextOnly([{ type: "section" }])).toBe(false);
});

test("unknown names fall back to readable words", () => {
  const blocks = richTextBlocks(
    [
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "channel", channel_id: "C9" },
              { type: "emoji", name: "nope" },
            ],
          },
        ],
      },
    ],
    { ...names, channels: new Map() },
  );
  expect(blocks[0]).toEqual({
    type: "section",
    inlines: [
      { type: "channel", id: "C9", name: "private-channel" },
      { type: "text", text: ":nope:" },
    ],
  });
});
