import { expect, test } from "bun:test";

const read = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

test("the session composer's field is left to the browser while typing", async () => {
  const [composer, field] = await Promise.all([
    read("../Composer.tsx"),
    read("./DraftTextarea.tsx"),
  ]);
  // A controlled field cannot paint a key until the whole composer has
  // re-rendered. The draft field renders DraftTextarea, never `value=` on a
  // textarea of its own.
  expect(composer).toContain("<DraftTextarea");
  expect(composer).not.toMatch(/<(Textarea|textarea)\b/);
  // Only the first draft seeds the field; a live defaultValue would rewrite
  // the textarea's text node on every change.
  expect(field).toContain("const [initial] = useState(value);");
  expect(field).toContain("defaultValue={initial}");
  expect(field).not.toMatch(/\svalue=\{/);
  // Typing reaches React state after the paint, and anything acting on the
  // draft catches it up first.
  expect(composer).toContain("typedCommit.current = afterNextPaint(");
  expect(composer).toContain('"beforeinput",');
  expect(composer).toMatch(/function fireSend\([\s\S]*?flushTyping\(\);/);
});
