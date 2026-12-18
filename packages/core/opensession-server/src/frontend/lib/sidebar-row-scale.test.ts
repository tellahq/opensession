import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Every sidebar steps down its column at the Sessions sidebar's rhythm
// (docs/design-system.md, Patterns, Sidebar and chrome). A place that gets a
// tighter or looser row scale of its own is drift, so the scales are pinned
// here: the rail's own (SIDEBAR_DENSITY_VARS) and the one every place's list
// shares (SIDEBAR_PLACE_DENSITY_VARS).

const frontend = join(import.meta.dir, "..");
const read = (path: string) => readFile(join(frontend, path), "utf8");

describe("sidebar row scale", () => {
  test("sidebar-classes defines only the rail's scale and the places' scale", async () => {
    const source = await read("lib/sidebar-classes.ts");
    const scales = [
      ...source.matchAll(/export const (SIDEBAR_\w*DENSITY_VARS)\b/g),
    ].map((match) => match[1]);
    expect(scales).toEqual([
      "SIDEBAR_DENSITY_VARS",
      "SIDEBAR_PLACE_DENSITY_VARS",
    ]);
  });

  test("every place's own list takes the places' scale", async () => {
    for (const path of [
      "components/shell/PlaceNav.tsx",
      "components/channels/ChannelsSidebar.tsx",
    ]) {
      expect(await read(path)).toContain("SIDEBAR_PLACE_DENSITY_VARS");
    }
  });

  test("a sidebar row carries the row title's type itself", async () => {
    const source = await read("lib/sidebar-classes.ts");
    const row = source.match(/\n {2}row: \{\n([\s\S]*?)\n {2}\},\n/);
    expect(row?.[1]).toContain(
      "fontSize: { default: text.body, [media.desktop]: text.itemTitle }",
    );
  });
});
