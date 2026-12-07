import { describe, expect, test } from "bun:test";
import * as Y from "yjs";
import {
  applyDocToYDoc,
  docsSchema,
  loadMarkdown,
  plainText,
  seedYDoc,
  toMarkdown,
  yDocFrontmatter,
  yDocJSON,
} from "./model";
import { serializeMarkdown } from "../../shared/docs/markdown";

const CORPUS = `---
icon: 🚀
tags: [plan]
---

# Roadmap &amp; plans

Intro with **bold**, *italic*, ~~strike~~, \`code\`, <u>under</u> and a [link](https://example.test "Title").
Second line after a soft break, $E=mc^2$ and [[Other page|alias]] and [[Plain]].

- one
- two
  - nested **b**
- three

1. first
2. second

3) loose start

- [ ] todo
- [x] done

> A quote
> over lines

> [!WARNING] Careful
> Body of the callout

\`\`\`ts
const a = 1;
\`\`\`

\`\`\`mermaid
graph TD; A-->B
\`\`\`

---

| Name | Value |
| :--- | ---: |
| a \\| b | **x** |

![Alt text](Roadmap/photo.png)

![[diagram.png|320]]

<img src="Roadmap/wide.png" width="480">

<details>
<summary>More</summary>

Hidden **content**

</details>

$$
\\int_0^1 x\\,dx
$$

[ref]: https://example.test/ref

<div class="custom">html</div>

Escapes: \\*not italic\\* and snake_case_word and 1\\. not a list
`;

describe("docs markdown model", () => {
  test("every block fits the schema", () => {
    const page = loadMarkdown(CORPUS);
    const node = docsSchema().nodeFromJSON(page.doc);
    node.check();
    expect(page.frontmatter).toBe("icon: 🚀\ntags: [plan]");
    const types = page.doc.content!.map((n) => n.type);
    expect(types).toContain("callout");
    expect(types).toContain("taskList");
    expect(types).toContain("table");
    expect(types).toContain("details");
    expect(types).toContain("blockMath");
    expect(types).toContain("image");
    expect(types.filter((t) => t === "rawBlock").length).toBe(2);
  });

  test("an unchanged page writes back byte for byte", () => {
    const page = loadMarkdown(CORPUS);
    expect(toMarkdown(page.doc, page.frontmatter, page.preserved)).toBe(CORPUS);
  });

  test("an unchanged page survives the Yjs round trip byte for byte", () => {
    const page = loadMarkdown(CORPUS);
    const ydoc = new Y.Doc();
    seedYDoc(ydoc, page);
    const back = toMarkdown(
      yDocJSON(ydoc),
      yDocFrontmatter(ydoc),
      page.preserved,
    );
    expect(back).toBe(CORPUS);
  });

  test("serialized Markdown parses back to the same document", () => {
    const page = loadMarkdown(CORPUS);
    const fresh = serializeMarkdown(page.doc, {
      frontmatter: page.frontmatter,
    });
    const again = loadMarkdown(fresh);
    expect(
      docsSchema()
        .nodeFromJSON(again.doc)
        .eq(docsSchema().nodeFromJSON(page.doc)),
    ).toBe(true);
    // And the fresh form is a fixed point.
    expect(
      serializeMarkdown(again.doc, { frontmatter: again.frontmatter }),
    ).toBe(fresh);
  });

  test("editing one block leaves the others as written", () => {
    const source = "Para   with  spaces\n\n* star bullet\n* two\n\nEdit me\n";
    const page = loadMarkdown(source);
    const doc = structuredClone(page.doc);
    doc.content![2].content![0].text = "Edited";
    expect(toMarkdown(doc, page.frontmatter, page.preserved)).toBe(
      "Para   with  spaces\n\n* star bullet\n* two\n\nEdited\n",
    );
  });

  test("text that looks like Markdown is escaped", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "# not a heading *x* [y] <b> $z$ 1. a_b _c_",
            },
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "- not a list" }],
        },
      ],
    };
    const md = serializeMarkdown(doc);
    const back = loadMarkdown(md);
    expect(back.doc.content!.map((n) => n.type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
    expect(plainText(back.doc)).toBe(
      "# not a heading *x* [y] <b> $z$ 1. a_b _c_\n- not a list",
    );
    expect(md).toContain("a_b");
  });

  test("marks with edge whitespace and nesting", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a " },
            { type: "text", text: "bold ", marks: [{ type: "bold" }] },
            {
              type: "text",
              text: "both",
              marks: [{ type: "bold" }, { type: "italic" }],
            },
            { type: "text", text: " end" },
            {
              type: "text",
              text: "code",
              marks: [
                { type: "code" },
                { type: "link", attrs: { href: "https://x.test" } },
              ],
            },
          ],
        },
      ],
    };
    const md = serializeMarkdown(doc);
    expect(md).toBe("a **bold *both*** end[`code`](https://x.test)\n");
    const back = loadMarkdown(md);
    expect(serializeMarkdown(back.doc)).toBe(md);
  });

  test("a file changed under a live document updates it in place", () => {
    const page = loadMarkdown("# Title\n\nFirst\n\nSecond\n");
    const ydoc = new Y.Doc();
    seedYDoc(ydoc, page);
    const next = loadMarkdown("# Title\n\nFirst changed\n\nSecond\n\nThird\n");
    applyDocToYDoc(ydoc, next);
    expect(toMarkdown(yDocJSON(ydoc), yDocFrontmatter(ydoc))).toBe(
      "# Title\n\nFirst changed\n\nSecond\n\nThird\n",
    );
  });

  test("empty files and bare frontmatter", () => {
    expect(toMarkdown(loadMarkdown("").doc, null)).toBe("");
    const page = loadMarkdown("---\nicon: x\n---\n");
    expect(toMarkdown(page.doc, page.frontmatter)).toBe("---\nicon: x\n---\n");
  });
});
