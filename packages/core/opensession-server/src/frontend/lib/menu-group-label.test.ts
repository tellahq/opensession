// Base UI throws when a menu's group label is not inside a group, which
// takes the whole page down the moment the menu opens. Read every component
// outside the ui/ primitives and check each `<X.GroupLabel>` sits inside an open `<X.Group>` or
// `<X.RadioGroup>` of the same menu.
import { expect, test } from "bun:test";
import { Glob } from "bun";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

test("every menu group label sits inside a group", async () => {
  const offenders: string[] = [];
  for await (const file of new Glob("**/*.tsx").scan(ROOT)) {
    // The primitives themselves wrap the label part.
    if (file.startsWith("ui/")) continue;
    const source = await Bun.file(join(ROOT, file)).text();
    for (const match of source.matchAll(/<(\w+)\.GroupLabel\b/g)) {
      const name = match[1]!;
      const before = source.slice(0, match.index);
      const opens = before.match(
        new RegExp(`<${name}\\.(Radio)?Group[\\s>]`, "g"),
      );
      const closes = before.match(
        new RegExp(`</${name}\\.(Radio)?Group>`, "g"),
      );
      if ((opens?.length ?? 0) <= (closes?.length ?? 0)) {
        const line = before.split("\n").length;
        offenders.push(`${file}:${line}`);
      }
    }
  }
  expect(offenders).toEqual([]);
});
