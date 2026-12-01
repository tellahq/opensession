import { expect, test } from "bun:test";
import { listMarker, richDate, richStyleClass } from "./slack-richtext-view";

test("list markers change with depth, as Slack's do", () => {
  expect(listMarker("bullet", 0)).toBe("disc");
  expect(listMarker("bullet", 1)).toBe("circle");
  expect(listMarker("bullet", 3)).toBe("disc");
  expect(listMarker("ordered", 1)).toBe("lower-alpha");
});

test("styled runs map to classes", () => {
  expect(richStyleClass({ bold: true, italic: true })).toBe(
    "font-semibold italic",
  );
  expect(richStyleClass({ code: true })).toContain("font-mono");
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
