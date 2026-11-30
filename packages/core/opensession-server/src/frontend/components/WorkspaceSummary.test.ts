import { expect, test } from "bun:test";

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
const apiSource = await Bun.file(
  new URL("../lib/api/workspaces.ts", import.meta.url),
).text();

test("workspace surfaces keep committed and uncommitted work separate", () => {
  expect(apiSource).toContain("commits?: WorkspaceCommit[]");
  expect(summarySource).toContain("function workRow()");
  expect(summarySource).toContain("function uncommittedRow()");
  expect(summarySource).toContain("{uncommittedRow()}");
  expect(summarySource).not.toContain(">Uncommitted</div>");
  expect(summarySource).toContain("commits.map(committedRow)");
  expect(infoSource).toContain("commits.map((commit)");
  expect(infoSource).toContain(
    "<CommitRow key={commit.sha} commit={commit} />",
  );
});

test("the work row expands to files with hover diff previews", () => {
  expect(summarySource).toContain(
    "onClick={() => setWorkOpen((open) => !open)}",
  );
  expect(summarySource).toContain("changeFiles.map(fileChangeRow)");
  expect(summarySource).toContain("openOnHover={Boolean(file.patch)}");
  expect(summarySource).toContain("<PatchFileDiff");
  expect(summarySource).toContain("useSessionPrDiffResource(");
  expect(summarySource).not.toContain("files committed");
});

test("the Changes row lists files, and commits only when there is no file diff", () => {
  expect(summarySource).toContain("const prCommits = pr?.commits ?? []");
  expect(summarySource).toContain(
    "const commitCount = prCommits.length || commits.length",
  );
  expect(summarySource).toContain("aria-expanded={workOpen}");
  expect(summarySource).not.toContain('aria-label="Show files or commits"');
  expect(summarySource).not.toContain('["commits", "Commits", commitCount]');
  expect(summarySource).toContain("(showDiffChanges ? (");
  expect(summarySource).not.toContain("<Segmented");
  expect(summarySource).toContain(
    "<span className={WS_SUMMARY_LABEL}>Changes</span>",
  );
  expect(summarySource).toContain("prCommits.map(prCommittedRow)");
  expect(summarySource).toContain("commits.map(committedRow)");
  expect(summarySource).not.toContain("<span>Committed</span>");
  expect(summarySource).not.toContain(">Changes</div>");
});

test("a commit opens its details and code changes in a nested overlay", () => {
  expect(summarySource).toContain("function setCommitDetailsOpen(");
  expect(summarySource).toContain(
    "fetchCommit(sha, repo, { includeChanges: true })",
  );
  expect(summarySource).toContain("function commitDetailsPopup(");
  expect(summarySource).toContain("(workOpen || Boolean(openCommit))");
  expect(summarySource).toContain("prCommits.length === 1");
  expect(summarySource).toContain("{rawPatch?.trim() && (");
  expect(summarySource).toContain("<PatchDiffs");
  expect(summarySource).toContain("Some large changes aren’t shown.");
  expect(summarySource).toContain("exclusive={false}");
  expect(summarySource).toContain('side={embedded ? "top" : "left"}');
  expect(summarySource).not.toContain("href={commit.url}");
});

test("uncommitted work opens Changes without using the separate commit action", () => {
  expect(summarySource).toContain("function openUncommittedChanges()");
  expect(summarySource).toContain('onOpenPanelTab("changes")');
  expect(summarySource).toContain("onClick={openUncommittedChanges}");
  expect(summarySource).toContain("onClick={askCommit}");
  expect(summarySource).toContain('title="View uncommitted changes"');
});

test("reviewers stay hidden until a pull request is connected", () => {
  expect(summarySource).toContain(
    "const hasConnectedPr = sessionHasConnectedPr(session)",
  );
  expect(summarySource).toContain('!hasConnectedPr && "hidden!"');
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
  expect(summarySource).toContain('reviewEmpty && "hidden"');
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
  expect(summarySource).toContain('"[&>.ws-summary-band:last-child]:mb-0"');
  expect(summarySource).toContain(
    '"[.ws-summary-pr-group:has(>.ws-summary-band:last-child)+.ws-summary-review-group_&]:mt-1"',
  );
});

test("an empty section's add row keeps a gap only right under the PR band", () => {
  // Flush under the PR band, an empty Collaborators row read as part of it.
  expect(addSource).toContain('render={<WorkspaceSummaryRow kind="add" />}');
  expect(rowSource).toContain('kind === "add" && "ws-summary-add-row"');
  expect(summarySource).toContain(
    '"[&_.ws-summary-pr-group:has(>.ws-summary-band)+div_.ws-summary-add-row]:mt-2"',
  );
  expect(summarySource).toContain(
    '"[&_.ws-summary-pr-group:has(>.ws-summary-band)+.ws-summary-review-off+div_.ws-summary-add-row]:mt-2"',
  );
  // After Review's rows it is one more row of the list, not a new gap.
  expect(summarySource).not.toContain("~div_.ws-summary-add-row]");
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
  expect(summarySource).not.toContain("group-hover/review:translate-x-0.5");
  expect(summarySource).not.toContain("w-[calc(100%+16px)]");
  expect(summarySource).not.toContain(
    ">\n              Open\n            </Button>",
  );
});

test("pull request page navigation stays in the review toolbar", () => {
  expect(summarySource).not.toContain('aria-label="Pull request pages"');
  expect(summarySource).not.toContain("onReviewPageChange");
});
