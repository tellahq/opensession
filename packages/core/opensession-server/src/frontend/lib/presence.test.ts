import { describe, expect, test } from "bun:test";
import {
  dedupeViewers,
  facepileAvatarStyle,
  facepileCutStyle,
  otherViewers,
  workspacePeople,
} from "./presence";

describe("otherViewers", () => {
  test("your own devices come out: all of them, not just the first", () => {
    expect(otherViewers(["Kent", "Kent", "Michiel"], "Kent")).toEqual([
      "Michiel",
    ]);
  });

  test("alone on a session is an empty pile, not a face of yourself", () => {
    expect(otherViewers(["Kent"], "Kent")).toEqual([]);
  });

  test("a full display name still matches the first-name form presence sends", () => {
    expect(otherViewers(["Kent", "Michiel"], "Kent de Bruin")).toEqual([
      "Michiel",
    ]);
  });

  test("teammates are kept", () => {
    expect(otherViewers(["Michiel", "Johnny"], "Kent")).toEqual([
      "Michiel",
      "Johnny",
    ]);
  });

  test("without a known identity nobody is filtered: better a face too many than a wrong one", () => {
    expect(otherViewers(["Kent", "Michiel"], "")).toEqual(["Kent", "Michiel"]);
  });
});

describe("dedupeViewers", () => {
  test("one face per person, carrying their device count", () => {
    expect(dedupeViewers(["Michiel", "Johnny", "Michiel"])).toEqual([
      { name: "Michiel", count: 2 },
      { name: "Johnny", count: 1 },
    ]);
  });
});

describe("facepileAvatarStyle", () => {
  test("keeps the leftmost face on top and rings the full avatar", () => {
    expect(facepileAvatarStyle(0, 3, "var(--bg)")).toEqual({
      zIndex: 3,
      boxShadow: "var(--avatar-edge), 0 0 0 2px var(--bg)",
    });
    expect(facepileAvatarStyle(2, 3, "var(--bg)").zIndex).toBe(1);
  });
});

describe("facepileCutStyle", () => {
  test("leaves the first face whole", () => {
    expect(facepileCutStyle(0, 24, 8)).toEqual({});
  });

  test("cuts the face before it, grown by the gap, out of each later face", () => {
    const style = facepileCutStyle(1, 24, 8);
    // The whole face, minus two rects and two corner discs.
    expect(style.maskComposite).toBe("subtract, add, add, add, add");
    const mask = String(style.mask);
    expect(mask.split("gradient(").length - 1).toBe(5);
    // The cut's corner is the face's own (32% of 24px) plus the 2px gap,
    // and its edge sits at the 8px overlap plus that gap.
    expect(mask).toContain("calc(7.68px * var(--rp, 1) + 2px)");
    expect(mask).toContain("calc(10px - calc(7.68px");
  });
});

describe("workspacePeople", () => {
  test("people here lead, the workspace's others follow as away", () => {
    expect(workspacePeople(["Jaap"], ["Alex", "Jaap", "Sam"], "Kent")).toEqual([
      { name: "Jaap", here: true },
      { name: "Alex", here: false },
      { name: "Sam", here: false },
    ]);
  });

  test("a person with two devices is one face, and you are never one", () => {
    expect(
      workspacePeople(["Jaap", "Jaap"], ["Kent", "Jaap"], "Kent de Bruin"),
    ).toEqual([{ name: "Jaap", here: true }]);
  });

  test("a workspace nobody was added to shows presence only", () => {
    expect(workspacePeople(["Sam"], [], "Kent")).toEqual([
      { name: "Sam", here: true },
    ]);
  });

  test("a blank creator adds no face", () => {
    expect(workspacePeople([], ["", "Sam"], "Kent")).toEqual([
      { name: "Sam", here: false },
    ]);
  });
});
