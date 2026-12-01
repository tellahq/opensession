import { expect, test } from "bun:test";
import { pasteMarkup, richPaste, type PasteNode } from "./channel-paste";

const t = (text: string): PasteNode => ({
  nodeType: 3,
  nodeName: "#text",
  textContent: text,
  childNodes: [],
});
const el = (
  name: string,
  kids: PasteNode[] = [],
  attrs: ReadonlyMap<string, string> = new Map(),
): PasteNode => ({
  nodeType: 1,
  nodeName: name,
  textContent: kids.map((k) => k.textContent ?? "").join(""),
  childNodes: kids,
  getAttribute: (n) => attrs.get(n) ?? null,
});

test("inline formatting and links become Slack markup", () => {
  const root = el("BODY", [
    el("P", [
      t("Ship "),
      el("STRONG", [t("today ")]),
      el("EM", [t("please")]),
      t(", see "),
      el("A", [t("the doc")], new Map([["href", "https://example.test/d"]])),
      t(" and "),
      el("CODE", [t("npm i")]),
    ]),
    el("P", [
      el(
        "SPAN",
        [t("old")],
        new Map([["style", "text-decoration: line-through"]]),
      ),
    ]),
  ]);
  expect(pasteMarkup(root)).toBe(
    "Ship *today* _please_, see <https://example.test/d|the doc> and `npm i`\n\n~old~",
  );
});

test("lists, quotes and code blocks keep their shape", () => {
  const root = el("BODY", [
    el("UL", [el("LI", [t("one")]), el("LI", [t("two")])]),
    el("OL", [el("LI", [t("first")])]),
    el("BLOCKQUOTE", [t("quoted")]),
    el("PRE", [t("a = 1\nb = 2\n")]),
  ]);
  expect(pasteMarkup(root)).toBe(
    "• one\n• two\n\n1. first\n\n> quoted\n\n```\na = 1\nb = 2\n```",
  );
});

test("a Google Docs wrapper is not bold, plain text pastes as is", () => {
  const root = el(
    "B",
    [el("SPAN", [t("Plain")])],
    new Map([["style", "font-weight:normal;"]]),
  );
  expect(pasteMarkup(root)).toBe("Plain");
  expect(richPaste("Plain", "Plain")).toBeNull();
  expect(richPaste("*Bold*", "Bold")).toBe("*Bold*");
});
