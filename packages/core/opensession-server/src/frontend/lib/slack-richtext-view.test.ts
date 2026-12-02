import { expect, test } from "bun:test";
import * as stylex from "@stylexjs/stylex";
import { listMarker, richDate, richStyles } from "./slack-richtext-view";

const richStyleClass = (style: Parameters<typeof richStyles>[0]) =>
  stylex.props(richStyles(style)).className ?? "";

test("list markers change with depth, as Slack's do", () => {
  expect(listMarker("bullet", 0)).toBe("disc");
  expect(listMarker("bullet", 1)).toBe("circle");
  expect(listMarker("bullet", 3)).toBe("disc");
  expect(listMarker("ordered", 1)).toBe("lower-alpha");
});

test("styled runs map to their styles", () => {
  const boldItalic = richStyleClass({ bold: true, italic: true });
  expect(boldItalic).toContain("slack-richtext-view__styles.bold");
  expect(boldItalic).toContain("slack-richtext-view__styles.italic");
  expect(richStyleClass({ code: true })).toContain(
    "slack-richtext-view__styles.code",
  );
  expect(richStyleClass({ strike: true, underline: true })).toContain(
    "slack-richtext-view__styles.strikeUnderline",
  );
  expect(richStyleClass(undefined)).toBe("");
});

test("a date this year leaves the year out", () => {
  const now = new Date(2026, 5, 1);
  expect(richDate(new Date(2026, 2, 3).getTime() / 1000, now)).not.toContain(
    "2026",
  );
  expect(richDate(new Date(2024, 2, 3).getTime() / 1000, now)).toContain(
    "2024",
  );
});
