import { describe, expect, test } from "bun:test";
import {
  docsPageLink,
  docsPathFromLink,
  docsPageResultLine,
  docsPagesFromResult,
  mayBeDocsPageTool,
} from "./docs-page";

describe("docs page references", () => {
  test("a result line reads back as its page", () => {
    const line = docsPageResultLine("Created", "team", "Roadmap/Q1 plan.md");
    expect(line).toBe(
      "Created team:Roadmap/Q1 plan.md. People open it at /docs/team/Roadmap/Q1%20plan.",
    );
    expect(docsPagesFromResult(line)).toEqual([
      { space: "team", path: "Roadmap/Q1 plan.md" },
    ]);
  });

  test("a save whose result goes on with the merged page still names it", () => {
    const text = `${docsPageResultLine("Saved", "team", "Plan.md")}\n\nPeople changed the page since you read it.\n\nSaved team:Other.md is not a line it wrote`;
    expect(docsPagesFromResult(text)).toEqual([
      { space: "team", path: "Plan.md" },
    ]);
  });

  test("a script's output names each page once", () => {
    const text = [
      docsPageResultLine("Created", "team", "A.md"),
      docsPageResultLine("Saved", "team", "B.md"),
      docsPageResultLine("Saved", "team", "A.md"),
    ].join("\n");
    expect(docsPagesFromResult(text).map((p) => p.path)).toEqual([
      "A.md",
      "B.md",
    ]);
  });

  test("a versioned line reads back with its version", () => {
    const line = docsPageResultLine(
      "Saved",
      "team",
      "Plan.md",
      "0123456789abcdef0123456789abcdef01234567",
    );
    expect(line).toBe(
      "Saved team:Plan.md (version 0123456789ab). People open it at /docs/team/Plan.",
    );
    expect(docsPagesFromResult(line)).toEqual([
      { space: "team", path: "Plan.md", version: "0123456789ab" },
    ]);
  });

  test("reads, failures and paths that climb out are not pages", () => {
    expect(
      docsPagesFromResult("team:Plan.md (/docs/team/Plan)\n\n# Plan"),
    ).toEqual([]);
    expect(
      docsPagesFromResult("Failed to write the page: Not a page."),
    ).toEqual([]);
    expect(
      docsPagesFromResult(
        "Created team:../x.md. People open it at /docs/team/../x.",
      ),
    ).toEqual([]);
    expect(docsPagesFromResult(undefined)).toEqual([]);
  });

  test("page tools and dispatchers may carry one; other tools do not", () => {
    expect(mayBeDocsPageTool("mcp__opensession-docs__create_page")).toBe(true);
    expect(mayBeDocsPageTool("mcp__opensession-docs__write_page")).toBe(true);
    expect(mayBeDocsPageTool("mcp__opensession-docs__read_page")).toBe(false);
    expect(mayBeDocsPageTool("mcp__oc__mcp_call")).toBe(true);
    expect(mayBeDocsPageTool("Bash")).toBe(false);
  });

  test("a link names the exact file, whatever its extension's case", () => {
    for (const path of [
      "Plan.md",
      "Plan.MD",
      "Roadmap/Q1 plan.Md",
      "Notes.md.md",
      "Notes.MD.md",
      "A & B/Plan.md",
    ]) {
      const link = docsPageLink("team", path);
      expect(link.startsWith("/docs/team/")).toBe(true);
      expect(docsPathFromLink(link.slice("/docs/team/".length))).toBe(path);
    }
    expect(docsPageLink("team", "Plan.md")).toBe("/docs/team/Plan");
    expect(docsPageLink("team", "Plan.MD")).toBe("/docs/team/Plan.MD");
    expect(
      docsPagesFromResult(docsPageResultLine("Saved", "team", "Plan.MD")),
    ).toEqual([{ space: "team", path: "Plan.MD" }]);
  });

  test("links encode each part of the path", () => {
    expect(docsPageLink("user-ada", "Notes/A & B.md")).toBe(
      "/docs/user-ada/Notes/A%20%26%20B",
    );
  });
});
