import { expect, test } from "bun:test";
import { aimsAtRect } from "./hover-aim";

// A sidebar row ends at x 280; its card sits right of it, from y 100 to 500.
const card = { left: 288, right: 608, top: 100, bottom: 500 };
const leftRow = { x: 200, y: 120 };

test("a diagonal path toward the card stays inside the triangle", () => {
  // Down and right across the next rows, still heading for the card.
  expect(aimsAtRect(leftRow, { x: 230, y: 150 }, card)).toBe(true);
  expect(aimsAtRect(leftRow, { x: 270, y: 300 }, card)).toBe(true);
});

test("moving straight down the list leaves the triangle", () => {
  expect(aimsAtRect(leftRow, { x: 200, y: 160 }, card)).toBe(false);
  expect(aimsAtRect(leftRow, { x: 180, y: 200 }, card)).toBe(false);
});

test("moving away from the card leaves the triangle", () => {
  expect(aimsAtRect(leftRow, { x: 230, y: 90 }, card)).toBe(false);
  expect(aimsAtRect(leftRow, { x: 270, y: 520 }, card)).toBe(false);
});

test("a pointer over the card has arrived", () => {
  expect(aimsAtRect(leftRow, { x: 400, y: 450 }, card)).toBe(true);
});

test("a card flipped to the left aims at its right edge", () => {
  const flipped = { left: 0, right: 180, top: 100, bottom: 500 };
  expect(aimsAtRect(leftRow, { x: 190, y: 250 }, flipped)).toBe(true);
  expect(aimsAtRect(leftRow, { x: 210, y: 250 }, flipped)).toBe(false);
});

test("an origin level with the card has no triangle", () => {
  expect(aimsAtRect({ x: 400, y: 50 }, { x: 400, y: 80 }, card)).toBe(false);
});
