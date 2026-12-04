import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const summarySource = await Bun.file(
  new URL("./WorkspaceSummary.tsx", import.meta.url),
).text();
const infoSource = await Bun.file(
  new URL("./WorkspaceInfo.tsx", import.meta.url),
).text();
const collaboratorsSource = await Bun.file(
  new URL("./WorkspaceCollaborators.tsx", import.meta.url),
).text();
const addSource = await Bun.file(
  new URL("./WorkspaceSummaryAdd.tsx", import.meta.url),
).text();
const rowSource = await Bun.file(
  new URL("./WorkspaceSummaryRow.tsx", import.meta.url),
).text();
const classesSource = await Bun.file(
  new URL("../lib/workspace-summary-classes.ts", import.meta.url),
).text();
const apiSource = await Bun.file(
  new URL("../lib/api/workspaces.ts", import.meta.url),
).text();

test("workspace surfaces keep committed and uncommitted work separate", () => {
  expect(apiSource).toContain("commits?: WorkspaceCommit[]");
  expect(summarySource).toContain("function workRow()");
  expect(summarySource).toContain("function uncommittedRow()");
  expect(summarySource).toContain("{uncommittedRow()}");
  expect(summarySource).not.toContain(">Uncommitted</div>");
  expect(infoSource).toContain("commits.map((commit)");
  expect(infoSource).toContain(
    "<CommitRow key={commit.sha} commit={commit} />",
  );
});

test("the Changes row opens the side panel instead of unfolding in the card", () => {
  expect(summarySource).toContain(
    "<span {...stylex.props(wsSummary.label)}>Changes</span>",
  );
  expect(summarySource).toContain(
    'onClick={() => go(() => onOpenPanelTab("changes"))}',
  );
  expect(summarySource).toContain(
    "const commitCount = (pr?.commits ?? []).length || commits.length",
  );
  expect(summarySource).not.toContain("aria-expanded={workOpen}");
  expect(summarySource).not.toContain("fileChangeRow");
  expect(summarySource).not.toContain("function committedRow(");
  expect(summarySource).not.toContain("prCommittedRow");
  expect(summarySource).not.toContain("<PatchFileDiff");
  expect(summarySource).not.toContain("useSessionPrDiffResource(");
  expect(summarySource).not.toContain("<Segmented");
});

test("bot reviewers stay off the card next to the automated review row", () => {
  expect(summarySource).not.toContain("otherReviewers");
  expect(summarySource).not.toContain("GITHUB_BOT_LOGINS");
  expect(summarySource).toContain(
    "const reviewEmpty = !showOsReview && humanReviewers.length === 0;",
  );
});

test("uncommitted work opens Changes without using the separate commit action", () => {
  expect(summarySource).toContain("function openUncommittedChanges()");
  expect(summarySource).toContain('onOpenPanelTab("changes")');
  expect(summarySource).toContain("onClick={openUncommittedChanges}");
  expect(summarySource).toContain("onClick={askCommit}");
  expect(summarySource).toContain('title="View uncommitted changes"');
});

test("uncommitted files show only once a turn ends, and never in the side panel", () => {
  expect(summarySource).toContain(
    "const leftover = dirty > 0 && !running && !hideUncommitted;",
  );
  expect(summarySource).toContain("if (!leftover) return null;");
  const sidePanelSource = readFileSync(
    new URL("./session-viewer/SessionViewerSidePanel.tsx", import.meta.url),
    "utf8",
  );
  expect(sidePanelSource).toContain("hideUncommitted");
});

test("reviewers stay hidden until a pull request is connected", () => {
  expect(summarySource).toContain(
    "const hasConnectedPr = sessionHasConnectedPr(session)",
  );
  expect(summarySource).toContain("!hasConnectedPr && styles.hidden");
});

test("an assigned reviewer can be changed or cleared from the summary", () => {
  expect(summarySource).toContain("reviewRequestSessionId?: string");
  expect(summarySource).toContain("Clear review request");
  expect(summarySource).toContain(
    "const owner = (previous && reviewRequestSessionId) || session.id",
  );
  expect(summarySource).toContain("onReviewChange?.(owner, next)");
  expect(summarySource).toContain("onReviewChange?.(owner, previous)");
});

test("submitted review facts stay separate from the reviewer picker", () => {
  expect(summarySource).toContain("const pickerReviewer =");
  expect(summarySource).toContain("{passiveReviewers.map((reviewer) => (");
});

test("adding a reviewer is a + on the Review heading", () => {
  expect(summarySource).not.toContain('"No reviewers"');
  expect(summarySource).not.toContain(">Ask for review</span>");
  expect(summarySource).toContain(
    '<WorkspaceSummaryAdd label="Ask for review" disabled={reviewBusy}>',
  );
  expect(collaboratorsSource).not.toContain("No collaborators");
  // An empty section is one row with its own glyph, never a bare heading.
  expect(summarySource).toContain('action="Ask for review"');
  expect(summarySource).toContain("reviewEmpty && styles.hidden");
});

test("collaborators are added from the ⋯ menu, and the summary card lists them once there are any", () => {
  expect(summarySource).toContain("<WorkspaceSummaryCollaborators");
  expect(collaboratorsSource).toContain(
    '<WorkspaceSummaryAdd label="Add collaborator">',
  );
  // With nobody added the card has no Collaborators row; the ⋯ menu adds one.
  expect(collaboratorsSource).not.toContain('action="Add collaborator"');
  expect(collaboratorsSource).toContain(
    "if (!collaborators.length) return null;",
  );
  expect(collaboratorsSource).not.toContain("export function HeaderPeople(");
  expect(collaboratorsSource).toContain(
    "export function CollaboratorsSubmenu(",
  );
});

test("popup review heading keeps a small gap after a lone PR band", () => {
  // The band drops its bottom margin as the flush group's last child
  // (lib/workspace-summary-classes), and Review right under it keeps 4px.
  expect(classesSource).toMatch(
    /\[stylex\.when\.ancestor\(":is\(\[data-flush\]\)", wsGroupMarker\)\]: \{\s*default: space\.s4,\s*":last-child": space\.s0,/,
  );
  expect(summarySource).toContain(
    '":is(.ws-summary-pr-group[data-band-alone] + .ws-summary-review-group)"',
  );
});

test("an empty section's add row keeps a gap only right under the PR band", () => {
  // Flush under the PR band, an empty Collaborators row read as part of it.
  expect(addSource).toContain('render={<WorkspaceSummaryRow kind="add" />}');
  expect(rowSource).toContain('kind === "add" && styles.add');
  expect(rowSource).toContain(
    '":is(.ws-summary-pr-group[data-band] + div, .ws-summary-pr-group[data-band] + .ws-summary-review-off + div)"',
  );
  // After Review's rows it is one more row of the list, not a new gap.
  expect(rowSource).not.toContain("~ div");
});

test("a stale automated review offers an inline re-review action", () => {
  expect(summarySource).toContain(
    'const canRerunOsReview = pr?.state === "OPEN" && Boolean(osReview?.stale)',
  );
  expect(summarySource).toContain("async function rerunOsReview()");
  expect(summarySource).toContain('session.id,\n        "review",');
  expect(summarySource).toContain("{ ...pr, reviewActive: true }");
  expect(summarySource).toContain("New commits");
  expect(summarySource).toContain("Re-review");
});

test("the review label opens the review with an adjacent arrow", () => {
  expect(summarySource).toContain('aria-label="Open review"');
  // A plain ghost Button with a trailing chevron: no restyle that strips
  // its padding, wash or press to pass for text.
  expect(summarySource).toContain("trailing={<IconChevronRight size={20} />}");
  expect(summarySource).not.toContain(
    ">\n              Open\n            </Button>",
  );
});

test("pull request page navigation stays in the review toolbar", () => {
  expect(summarySource).not.toContain('aria-label="Pull request pages"');
  expect(summarySource).not.toContain("onReviewPageChange");
});

test("the Assets strip has no captions and no list view", () => {
  expect(summarySource).not.toContain("AssetViewToggle");
  expect(summarySource).not.toContain("useAssetViewMode");
  expect(summarySource).not.toContain("frameCaption");
  expect(summarySource).not.toContain('aria-label="Open assets"');
  expect(summarySource).toContain("aria-label={entryName(entry)}");
});

test("the Assets strip expands into a grid that shows more at once", () => {
  expect(summarySource).toContain("useSummaryAssetsLayout()");
  expect(summarySource).toContain(
    "assetsGrid ? wsSummary.grid : wsSummary.strip",
  );
  expect(summarySource).toContain(
    'aria-label={assetsGrid ? "Show as row" : "Show as grid"}',
  );
  // Past the grid's cap, the full Assets tab holds the rest.
  expect(summarySource).toContain("Show all {assetEntries.length}");
});

test("only the side panel and the phone page offer the Assets grid", () => {
  expect(summarySource).toContain("assetsGridAllowed = embedded,");
  expect(summarySource).toContain(
    'assetsGridAllowed && assetsLayout === "grid"',
  );
  const sidePanel = readFileSync(
    new URL("./session-viewer/SessionViewerSidePanel.tsx", import.meta.url),
    "utf8",
  );
  expect(sidePanel).toContain("assetsGridAllowed");
});
