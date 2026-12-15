import { describe, expect, test } from "bun:test";
import { pinnedClipTargets } from "../hooks/useSidebarStickyHeadings";
import { sidebarHeader } from "../lib/sidebar-classes";

test("the single sidebar gives lane labels their own caption scale", async () => {
  const [buttons, styles] = await Promise.all(
    ["SidebarRowButton.tsx", "calm-rows.ts"].map((name) =>
      Bun.file(new URL(`./sidebar/${name}`, import.meta.url)).text(),
    ),
  );
  expect(buttons).toMatch(/header.kind === "lane"\s*\? calmRows.caption/);
  for (const name of ["group", "caption"]) {
    const heading = styles.split(`  ${name}: {`)[1]?.split("\n  },")[0];
    expect(heading).toContain("fontWeight: weight.medium");
  }
  expect(
    styles.match(
      /fontSize: \{ default: text\.itemTitle, \[media\.desktop\]: text\.body \}/g,
    ),
  ).toHaveLength(2);
  expect(styles).toMatch(
    /caption: \{\s*fontSize: \{ default: text\.label, \[media\.desktop\]: text\.itemTitle \}/,
  );
});

test("single sidebar uses weight for finished unread work, not selection", async () => {
  const styles = await Bun.file(
    new URL("./sidebar/calm-rows.ts", import.meta.url),
  ).text();
  const title = styles.slice(
    styles.indexOf("title: {"),
    styles.indexOf("group: {"),
  );
  const weight = title.slice(
    title.indexOf("fontWeight:"),
    title.indexOf("color:"),
  );
  expect(weight).toContain("default: weight.regular");
  expect(weight).toMatch(/data-finished-unread[^:]+:\s*weight\.heading/);
  expect(weight).not.toContain("data-selected");
});

test("heading actions reveal within the same hover media rule that hides them", async () => {
  const styles = await Bun.file(
    new URL("./sidebar/calm-rows.ts", import.meta.url),
  ).text();
  const action = styles.slice(styles.indexOf("action: {"));
  expect(action).toMatch(/opacity:\s*\{\s*default: 1,/);
  const hover = action.match(/\[media\.hover\]:\s*\{([^}]+)\}/)?.[1] ?? "";
  expect(hover).toContain("default: 0");
  expect(hover).toContain('":focus-within": 1');
  expect(hover).toContain(
    'ancestor(":hover", sidebarWorkspacesHeadMarker)]: 1',
  );
  expect(hover).toContain('ancestor(":hover", sidebarHeaderMarker)]: 1');
});

test("the single sidebar lifts a dark selection without an opaque plate", async () => {
  const styles = await Bun.file(
    new URL("./sidebar/calm-rows.ts", import.meta.url),
  ).text();
  expect(styles).toMatch(
    /selected: \{\s*backgroundColor: \{\s*default: color\.pressed,/,
  );
  expect(styles).toMatch(/elevation: \{\s*boxShadow: \{\s*default: "none",/);
});

const sidebarSource = await Bun.file(
  new URL("./Sidebar.tsx", import.meta.url),
).text();
const source = await Bun.file(
  new URL("../hooks/useSidebarStickyHeadings.ts", import.meta.url),
).text();
const workspaceRenderersSource = await Bun.file(
  new URL("./sidebar/sidebar-workspace-renderers.tsx", import.meta.url),
).text();
const classesSource = await Bun.file(
  new URL("../lib/sidebar-classes.ts", import.meta.url),
).text();
const projectBandsSource = await Bun.file(
  new URL("./sidebar/ProjectBands.tsx", import.meta.url),
).text();

describe("sidebar sticky headings", () => {
  test("only a session list with more rows below fades above the account bar", () => {
    expect(sidebarSource).toContain(
      "calm && listsSessions && styles.sessionFade",
    );
    expect(source).toContain(
      'root.toggleAttribute("data-more-below", moreBelow)',
    );
    expect(sidebarSource).toContain(
      ":is([data-more-below]):not(body.resizing-sidebar *)",
    );
  });

  test("keeps the stuck marker across React className updates", () => {
    // React replaces an element's managed className on any sidebar rerender.
    // The scroll position may not change afterward, so an imperative class
    // would disappear without another scroll event to restore it.
    expect(source).toContain('el.hasAttribute("data-stuck")');
    expect(source).toContain('el.toggleAttribute("data-stuck", stuck)');
    expect(source).not.toContain('classList.toggle("is-stuck"');
  });

  test("a pinned heading paints no fill over the chrome", () => {
    // Over the desktop shell's translucent material, a fill reads as a
    // shaded band; what scrolls under the heading is cut off at its edge.
    const sticky = sidebarHeader({ kind: "lane", sticky: true });
    expect(sticky).not.toContain("data-[stuck]:before");
    expect(sticky).not.toContain("data-[stuck]:after");
    expect(sticky).not.toContain("is-stuck");
  });

  test("cuts off everything after a pinned heading in its parent", () => {
    type Fake = { id: string; nextElementSibling: Fake | null };
    const chain = (...ids: string[]) => {
      const nodes: Fake[] = ids.map((id) => ({ id, nextElementSibling: null }));
      nodes.forEach((n, i) => (n.nextElementSibling = nodes[i + 1] ?? null));
      return nodes[0]!;
    };
    // A repo heading, then the block holding its lanes: the block is cut
    // as a whole, so a lane heading pushed out of its lane is cut too.
    expect(pinnedClipTargets(chain("repo", "lanes")).map((n) => n.id)).toEqual([
      "lanes",
    ]);
    expect(
      pinnedClipTargets(chain("lane", "r1", "r2")).map((n) => n.id),
    ).toEqual(["r1", "r2"]);
  });

  test("pins the first project heading and its lane where they rest", () => {
    // The list rests its first heading under its 1px top air, and the lanes
    // under a project heading sit past the rows block's top margin. Pinned
    // any higher, both hopped up as the list started to scroll.
    expect(sidebarSource).toMatch(
      /"--sidebar-band-slot": \{\s*default: null,\s*\[media\.desktop\]: sidebarScale\.listTop,?\s*\}/,
    );
    expect(projectBandsSource).toContain(
      "rows: { marginTop: sidebarScale.bandRowsTop }",
    );
    expect(classesSource).toContain(
      "calc(${scale.bandSlotVar} + ${scale.lineHeightVar} + ${scale.bandRowsTop})",
    );
  });

  test("reveals keyboard-selected rows below the sticky caption", () => {
    expect(sidebarSource).toMatch(
      /scrollPaddingTop: \{\s*default: null,\s*\[media\.desktop\]: sidebarScale\.captionVar,?\s*\}/,
    );
  });

  test("does not treat the loose scratch namespace as a nested repo lane", () => {
    const activeStart = workspaceRenderersSource.indexOf(
      "function renderActiveSection",
    );
    const activeEnd = workspaceRenderersSource.indexOf(
      "function renderWorkspaceGrouping",
      activeStart,
    );
    const activeSection = workspaceRenderersSource.slice(
      activeStart,
      activeEnd,
    );
    expect(activeSection).toContain("sticky: true, nested }}");
    expect(activeSection).not.toContain("nested: !!ns");
    expect(workspaceRenderersSource).toContain("const nested = !!laneRepo;");
    expect(projectBandsSource).toContain(
      'projects.scratchRows,\n            "scratch::",',
    );
  });
});
