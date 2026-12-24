import { expect, test } from "bun:test";
import {
  auditCounts,
  countButtonRestyles,
  countSmallIconLabelButtons,
  countHoverReveals,
  countStateRestyles,
  countContentLoadingMarks,
  countCustomDialogClose,
  countChartsOutsideKit,
  countStatsOutsideKit,
  countHandLargeTitles,
  countHandRolledErrors,
  stringConstants,
  countStylexRawValues,
  countUtilityClasses,
  countGlobalCssLines,
  countStylexBackgroundShorthands,
} from "./ui-audit";

/**
 * The ratchet. Each count may fall freely and never rise: a new raw `<button>`
 * or a new `text-[13px]` fails here rather than being noticed a year later on
 * a screen that reads subtly unlike the rest of the app.
 *
 * Failing this is not a request to edit the budget upward. Use the primitive
 * the message names, or — if the case genuinely needs something the system
 * does not have — add the variant to `src/frontend/ui/` and land it there.
 */
test("design-system drift stays under budget", () => {
  for (const { id, count, budget } of auditCounts()) {
    expect(
      count,
      `${id}: ${count} exceeds ${budget}. See bun scripts/ui-audit.ts --files ${id}`,
    ).toBeLessThanOrEqual(budget);
  }
});

test("dialog close icons use the shared ghost button", () => {
  expect(
    countCustomDialogClose(
      '<BaseDialog.Close aria-label="Close"><IconX size={20} /></BaseDialog.Close>',
    ),
  ).toBe(1);
  expect(
    countCustomDialogClose(
      "<Modal.Close render={<ModalCloseButton />} /><Modal.Close>Cancel</Modal.Close><button><IconX /></button>",
    ),
  ).toBe(0);
});

test("utility-class counts utilities in class strings, not declared hooks", () => {
  const src = `
    <div className="flex items-center gap-2 hover:bg-hover">x</div>
    <div className="msg-body app-body">x</div>
    const c = cn("w-[12px]", on && "rounded-lg", "msg-body");
    const label = "flex items-center";
  `;
  expect(countUtilityClasses(src, new Set(["msg-body"]))).toBe(6);
});

/*
 * There is deliberately no companion test asserting the budget EQUALS the
 * count. One existed for a few hours and was wrong for this repo: Open Session
 * develops itself out of a single shared checkout, so `src/frontend` almost
 * always holds another session's half-finished work, including its deletions.
 * A count that dips below the budget is usually somebody else mid-edit, not
 * progress waiting to be banked, and failing everyone's test run over it
 * teaches people to edit the budget file — the one thing this guard exists to
 * prevent.
 *
 * Banking progress stays a deliberate act: `bun scripts/ui-audit.ts --save`,
 * measured against HEAD in a detached worktree (the CLI refuses a dirty tree).
 */

test("stylex-raw-value flags raw lengths and colours, not tokens", () => {
  const bad = `
    const s = stylex.create({
      a: { height: 31, paddingInline: "9px", color: "#fff", gap: 0 },
      b: { backgroundColor: { default: "rgb(0 0 0 / 0.5)", ":hover": color.hover } },
    });
  `;
  expect(countStylexRawValues(bad)).toBe(4);
  const good = `
    const s = stylex.create({
      a: { minHeight: controlHeight.md, paddingInline: space.s12, color: color.fg, flexShrink: 0 },
    });
  `;
  expect(countStylexRawValues(good)).toBe(0);
});

test("button-restyle counts look-changing utilities, not placement", () => {
  const src = `
    <Button className="ml-auto shrink-0 w-full phone:min-h-11 text-faint" />
    <Button variant="ghost" className={cn("self-start", open && "bg-pressed")}>x</Button>
    <Button className="hidden max-[900px]:inline-flex phone:flex desktop:hidden" />
    <Button className="flex" />
    <Button className="absolute top-1/2 -translate-y-1/2 translate-x-1" />
    <Button className="w-full justify-start" />
    <Button icon={<IconChevronDown className="rotate-180" />} />
    <Button icon={<IconX className="size-3" />} className="text-faint" />
  `;
  // The nested icon's className is the glyph's, never the Button's: the
  // last two tags count only the Button's own text-faint. Centering with
  // translate-1/2 is placement; any other translate nudges the look.
  // Aligning a full-width Button's content to one edge is layout too.
  expect(countButtonRestyles(src)).toBe(6);
});

test("button-restyle follows class strings kept in constants", () => {
  const src = `
    const BOX = "rounded-md px-2";
    const ROW = "flex " + BOX + " text-dim";
    const LIT = \`\${BOX} bg-selected\`;
    <Button className={ROW} />
    <Button className={cn(LIT, open && "w-full")} />
    <Button className={SHARED} />
    <Button className={layoutOnly} />
  `;
  // ROW: flex, rounded-md, px-2, text-dim; LIT: rounded-md, px-2,
  // bg-selected; SHARED from another file: bg-control. layoutOnly is not a
  // constant this file or the shared map knows.
  expect(
    countButtonRestyles(src, new Map([["SHARED", "shrink-0 bg-control"]])),
  ).toBe(8);
  expect(stringConstants(src).get("ROW")).toBe("flex rounded-md px-2 text-dim");
});

test("button-restyle skips a Button that carries a reasoned keep marker", () => {
  const kept = `
    <Button
      // ui-audit-keep: the two halves of a split button share one plate.
      className="rounded-r-none"
    />
    <Button /* ui-audit-keep: a standing choice. */ className="bg-red-soft" />
  `;
  expect(countButtonRestyles(kept)).toBe(0);
  const bare = `
    <Button
      // ui-audit-keep:
      className="rounded-r-none"
    />
    <Button
      // a plain comment
      className="bg-red-soft"
    />
  `;
  expect(countButtonRestyles(bare)).toBe(2);
});

test("sm-icon-label counts small Buttons with both an icon and a label", () => {
  const src = `
    <Button size="sm" icon={<IconPlus size={20} />}>Add</Button>
    <Button size="sm" icon={<IconPlus size={20} />} aria-label="Add" />
    <Button size="sm">Add</Button>
    <Button size="md" icon={<IconPlus size={20} />}>Add</Button>
    <Button icon={<Dot tone="green" size="sm" />}>#12</Button>
    <Button
      size="sm"
      // ui-audit-keep: a dense property chip
      icon={<IconPlus size={20} />}
    >
      Add
    </Button>
  `;
  expect(countSmallIconLabelButtons(src)).toBe(1);
});

test("hover-reveal counts styles that wait for an ancestor's hover", () => {
  const src = `
    const styles = stylex.create({
      reveal: {
        opacity: {
          default: 0,
          [stylex.when.ancestor(":hover", rowMarker)]: 1,
        },
      },
      focusReveal: {
        visibility: {
          default: "hidden",
          [stylex.when.ancestor(":focus-within")]: "visible",
        },
      },
      dimOnHover: {
        opacity: { default: 1, ":hover": 0.8 },
      },
      kept: {
        // ui-audit-keep: a tab's close button, as browser tabs have it.
        opacity: {
          default: 0,
          [stylex.when.ancestor(":hover", tabMarker)]: 1,
        },
      },
    });
  `;
  expect(countHoverReveals(src)).toBe(2);
});

test("state-restyle counts async states that patch their own frame", () => {
  const src = `
    <EmptyState placement="page" title="No reports yet" />
    <EmptyState className="py-12" title="No rows" />
    <LoadingState
      placement="row"
      className={cn("px-2", wide && "max-w-full")}
    >
      Checking…
    </LoadingState>
    <ListSkeleton rows={3} className="mt-4" />
    <ListSkeleton rows={3} />
    <EmptyStateIcon className="size-8" />
  `;
  expect(countStateRestyles(src)).toBe(3);
});

test("content-loading-mark counts a mark where a skeleton would say what is coming", () => {
  const src = `
    <LoadingState>Loading reports…</LoadingState>
    <LoadingState />
    <LoadingState placement="row">{\`Loading \${name}…\`}</LoadingState>
    <LoadingState placement="row">Checking Claude…</LoadingState>
    <LoadingState>{\`Opening #\${n}…\`}</LoadingState>
  `;
  expect(countContentLoadingMarks(src)).toBe(3);
});

test("hand-rolled-error counts an error message drawn beside InlineAlert", () => {
  const src = `
    <p {...stylex.props(styles.error)} role="alert">{error}</p>
    <div role="alert">
      {call.error}
    </div>
    <span>{item.error || "Not delivered."}</span>
    <SettingsHint>{saveError}</SettingsHint>
    <InlineAlert appearance="plain">{error}</InlineAlert>
    <InlineAlert appearance="plain"><span title={error}>{error}</span></InlineAlert>
    <span {...stylex.props(styles.bar)} title={error}>{error}</span>
    <p>{errorCount} errors</p>
    // <p>{error}</p> in a comment does not count
  `;
  expect(countHandRolledErrors(src)).toBe(4);
});

test("chart-outside-kit counts charts drawn outside components/viz", () => {
  const src = `
    import { LineChart } from "./viz/trend-charts";
    import { AreaChart, Area } from "recharts";
    const path = roundedBar(0, 0, 4, 10, 2, 2);
    const { ticks } = niceRange(0, 10);
    // niceTicks(10) in a comment does not count
  `;
  expect(countChartsOutsideKit(src)).toBe(3);
});

test("stat-outside-kit counts figures set in the stat type by hand", () => {
  const src = `
    const tile = stylex.create({ value: { fontSize: text.stat } });
    <span className="text-stat font-semibold">{n}</span>
    <span className="text-status text-stats">{n}</span>
    // text.stat in a comment does not count
  `;
  expect(countStatsOutsideKit(src)).toBe(2);
});

test("hand-large-title counts large titles drawn outside PageTitle", () => {
  const src = `
    <h1 data-large-title {...stylex.props(styles.title)}>Support</h1>
    const styles = stylex.create({ title: { fontSize: text.pageDisplay } });
    // data-large-title and text.pageDisplay in a comment do not count
    <PageLargeHead title="Support" />
    const LARGE_TITLE_SELECTOR = "[data-large-title]";
  `;
  expect(countHandLargeTitles(src)).toBe(2);
});

test("global-css-line counts rule lines, not comments or blank lines", () => {
  const css = `/* tokens
     spread over lines */
:root {

  --bg: #000; /* inline */
}
`;
  expect(countGlobalCssLines(css)).toBe(3);
});

test("stylex-background-shorthand finds background in create and keyframes only", () => {
  const src = `
    const styles = stylex.create({
      band: { background: fill, backgroundColor: color.bg },
      tile: (fill: string) => ({ "background": fill }),
    });
    const fade = stylex.keyframes({ from: { background: "red" } });
    const inline = { background: "red" };
  `;
  expect(countStylexBackgroundShorthands(src)).toBe(3);
});
