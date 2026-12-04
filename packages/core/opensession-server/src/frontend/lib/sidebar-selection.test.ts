import { describe, expect, test } from "bun:test";
import { sidebarRevealScrollTop } from "./sidebar-selection";

const view = { top: 100, bottom: 500 };

describe("sidebarRevealScrollTop", () => {
  test("leaves a row that already shows", () => {
    expect(sidebarRevealScrollTop({ top: 100, bottom: 130 }, view, 40)).toBe(
      null,
    );
    expect(sidebarRevealScrollTop({ top: 470, bottom: 500 }, view, 40)).toBe(
      null,
    );
  });

  test("nudges a row cut off by an edge just into view", () => {
    expect(sidebarRevealScrollTop({ top: 90, bottom: 120 }, view, 40)).toBe(30);
    expect(sidebarRevealScrollTop({ top: 480, bottom: 510 }, view, 40)).toBe(
      50,
    );
  });

  test("centres a row wholly out of sight", () => {
    // Row middle 915, view middle 300: scroll down by 615.
    expect(sidebarRevealScrollTop({ top: 900, bottom: 930 }, view, 40)).toBe(
      655,
    );
    // Row middle -185: scroll up by 485.
    expect(sidebarRevealScrollTop({ top: -200, bottom: -170 }, view, 600)).toBe(
      115,
    );
  });
});
