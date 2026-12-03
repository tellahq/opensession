import { describe, expect, test } from "bun:test";
import { docsPagePath } from "./docs-tools";

describe("docs tools", () => {
  test("a page path is spelled as the service spells it", () => {
    // A read and a write of one page key the agent's merge base alike.
    expect(docsPagePath("./Roadmap")).toBe("Roadmap.md");
    expect(docsPagePath("/Plans/./Q1.md")).toBe("Plans/Q1.md");
    expect(docsPagePath(" Roadmap ")).toBe("Roadmap.md");
    expect(() => docsPagePath("../user-ada/Pay")).toThrow("not a page path");
  });
});
