import { expect, test } from "bun:test";
import { readBaseCss } from "../styles/base-css-test-support";

const source = await Bun.file(
  new URL("./WorkspacePane.tsx", import.meta.url),
).text();
const viewerSource = await Promise.all([
  Bun.file(new URL("./SessionViewer.tsx", import.meta.url)).text(),
  Bun.file(
    new URL("./session-viewer/SessionViewerChrome.tsx", import.meta.url),
  ).text(),
  Bun.file(
    new URL("./session-viewer/SessionViewerSidePanel.tsx", import.meta.url),
  ).text(),
  Bun.file(
    new URL("./session-viewer/SessionViewerMainRegion.tsx", import.meta.url),
  ).text(),
  Bun.file(
    new URL("../hooks/useSessionReviewController.ts", import.meta.url),
  ).text(),
]).then((parts) => parts.join("\n"));
const prPanelSource = await Bun.file(
  new URL("./PrPanel.tsx", import.meta.url),
).text();
const prOverviewPageSource = await Bun.file(
  new URL("./pr/PrOverviewPage.tsx", import.meta.url),
).text();
const prFilesPageSource = await Bun.file(
  new URL("./pr/PrFilesPage.tsx", import.meta.url),
).text();
const prDataSource = await Bun.file(
  new URL("../hooks/usePrData.ts", import.meta.url),
).text();
const diffPanelSource = await Bun.file(
  new URL("./DiffPanel.tsx", import.meta.url),
).text();
const codeDisplaySource = await Bun.file(
  new URL("./CodeDisplaySettings.tsx", import.meta.url),
).text();
const commentableDiffSource = await Bun.file(
  new URL("./CommentableDiff.tsx", import.meta.url),
).text();
const pendingCommentsSource = await Bun.file(
  new URL("../hooks/usePendingComments.ts", import.meta.url),
).text();
const reviewToolbarSource = await Bun.file(
  new URL("./pr/ReviewToolbar.tsx", import.meta.url),
).text();
const summarySource = await Bun.file(
  new URL("./WorkspaceSummary.tsx", import.meta.url),
).text();
const baseCssSource = await readBaseCss();

test("workspace draft composers accept and persist attachments", () => {
  const composerStart = source.lastIndexOf("<Composer");
  const composerEnd = source.indexOf("/>", composerStart);
  const composer = source.slice(composerStart, composerEnd);
  const configStart = composer.indexOf("config={{");
  const configEnd = composer.indexOf("actions={{", configStart);
  const config = composer.slice(configStart, configEnd);

  expect(composerStart).toBeGreaterThan(-1);
  expect(configStart).toBeGreaterThan(-1);
  expect(configEnd).toBeGreaterThan(configStart);
  expect(config).toContain("images,");
  expect(config).toContain("files,");
  expect(composer).toContain("actions={{");
  expect(composer).toContain("onImagesChange: setImages,");
  expect(composer).toContain("onFilesChange: setFiles,");
  expect(composer).toContain("onAddAttachments: addWorkspaceAttachments,");
  expect(source).toContain('window.addEventListener("drop", handleDrop, true)');
  expect(source).toContain(
    "saveDraft(draftKey, { text: prompt, images, files })",
  );
});

test("the first workspace session receives its draft attachments", () => {
  const sendStart = source.indexOf('type: "create_session"');
  const sendEnd = source.indexOf("// App navigates", sendStart);
  const payload = source.slice(sendStart, sendEnd);

  expect(sendStart).toBeGreaterThan(-1);
  expect(payload).toContain("if (images.length) message.images = images;");
  expect(payload).toContain("message.files = files.map");
  expect(source).toContain("dropStagingAttachments(draftKey)");
});

test("workspace Review keeps metadata without resizing the canvas", () => {
  expect(source).toContain("sessionCarriesPr(s, reviewTarget)");
  expect(source).toContain("s.workspaceId === workspace.id");
  expect(source).toContain("fetchWorkspaceOverview(workspace.id)");
  expect(source).toContain("<WorkspaceSummary");
  expect(source).toContain("session={presentationSession}");
  expect(source).not.toContain("compactToolbar={reviewSummaryVisible}");
  expect(source).not.toContain("hideWideOverviewRail={");
  expect(viewerSource).not.toContain('compactToolbar={reviewPage !== "files"');
  expect(viewerSource).not.toContain("WS_SUMMARY_REVIEW_CLEARANCE");
  expect(source).toContain("walkthrough={presentationSession?.walkthrough}");
});

test("reviews with and without a PR share the review toolbar", () => {
  expect(prPanelSource.match(/<ReviewToolbar/g)?.length).toBe(2);
  expect(prPanelSource).toMatch(
    /<ReviewToolbar\s+compact=\{compactToolbar\}\s*>\s*<div \{\.\.\.stylex\.props\(styles\.noPrBar\)\}>/,
  );
  expect(reviewToolbarSource).not.toContain("maskStickyFileHeaders");
  // Desktop: a 10px step above the bar, an 8px gutter below it, and a
  // clipped, rounded plate drawn by a ring shadow rather than a border.
  expect(reviewToolbarSource).toContain(
    "paddingTop: {\n      default: null,\n      [media.desktop]: {\n        default: space.s10,",
  );
  expect(reviewToolbarSource).not.toContain("marginTop");
  expect(reviewToolbarSource).not.toContain("linear-gradient");
  expect(reviewToolbarSource).toContain(
    "marginBottom: {\n      default: null,\n      [media.desktop]: {\n        default: space.s8,",
  );
  expect(reviewToolbarSource).toContain(
    'overflow: { default: null, [media.desktop]: "hidden" }',
  );
  expect(reviewToolbarSource).toContain("default: radius.lg");
  expect(reviewToolbarSource).toContain("default: shadow.ringSm");
  expect(reviewToolbarSource).not.toContain("borderStyle");
  expect(prPanelSource).toContain("{phoneLayout ? (");
  expect(prPanelSource).toContain("<PhoneReviewHeader");
  expect(prPanelSource).not.toContain("const reviewBar");
  expect(prPanelSource).toContain('"Files changed",');
  expect(prPanelSource).toContain('label="Code view"');
  expect(prPanelSource).toContain(
    '<SegmentedOption value="all">Changes</SegmentedOption>',
  );
  expect(prPanelSource).toContain("showViewedProgress: false");
  expect(prPanelSource).not.toContain("<ActiveCodeViewIcon");
});

test("a review without a PR combines and aligns its controls", () => {
  expect(prPanelSource).toContain("ref={setWorktreeToolbarTarget}");
  expect(prPanelSource).toContain("toolbarTarget={worktreeToolbarTarget}");
  expect(
    prPanelSource.match(
      /\[styles\.canvas, compactToolbar \? styles\.canvasScroll : styles\.clip\]/g,
    )?.length,
  ).toBe(2);
  expect(prPanelSource).toContain(
    "compactToolbar ? styles.mainVisible : styles.mainScroll",
  );
  expect(prPanelSource).toContain(
    "? [styles.worktreeDiffCompact, styles.canvasClearance]\n                  : styles.worktreeDiffCentred",
  );
  expect(diffPanelSource).toContain("toolbarTarget === undefined");
  expect(diffPanelSource).toContain(
    "createPortal(toolbarContents, toolbarTarget)",
  );
  expect(diffPanelSource).toContain(
    "toolbarTarget === undefined && styles.diffUnderToolbar",
  );
  expect(diffPanelSource).toContain("flush: toolbarTarget === undefined");
});

test("sidebar Changes shares Review's code display options", () => {
  expect(prPanelSource).toContain(
    "<CodeDisplaySettings {...codeDisplaySettings} />",
  );
  expect(diffPanelSource).toContain(
    "<CodeDisplaySettings {...codeDisplaySettings} />",
  );
  expect(diffPanelSource).toContain('<SettingRow label="Code view">');
  expect(diffPanelSource).toContain("<CodeOrganizationSettings");
  expect(prPanelSource).toContain("<CodeOrganizationSettings");
  expect(viewerSource.match(/showFileList=\{false\}/g)?.length).toBe(2);
  expect(diffPanelSource).toMatch(
    /\{showFileList &&\s*fileListMode !== "hidden"/,
  );
  expect(diffPanelSource).toContain("showFileListSetting={showFileList}");
  expect(codeDisplaySource).toContain("{showFileListSetting && (");
  expect(prPanelSource).toContain("<DiffSourceSetting");
  expect(diffPanelSource).toContain("<DiffSourceSetting");
  expect(viewerSource).toContain('if (next === "pull-request") openReview?.()');
  expect(diffPanelSource).toContain("showGroupsStatus: false");
  expect(diffPanelSource).toContain('aria-label="Organizing files"');
  expect(diffPanelSource).toContain("diffStyle: codeDisplaySettings.diffStyle");
  expect(diffPanelSource).toContain("wrapLines: codeDisplaySettings.wrapLines");
  expect(diffPanelSource).toMatch(
    /structuralHighlighting:\s*codeDisplaySettings\.structuralHighlighting/,
  );
  expect(diffPanelSource).toContain(
    "showFileStats: codeDisplaySettings.showFileStats",
  );
  expect(diffPanelSource).toContain("codeTheme: codeDisplaySettings.codeTheme");
  expect(diffPanelSource).toContain(
    "stickyFileHeaders: toolbarTarget === undefined",
  );
  expect(diffPanelSource).toContain("--review-file-header-top");
  expect(commentableDiffSource).toContain("top: reviewSize.fileHeaderTop");
  expect(commentableDiffSource).toContain(
    "stickyFileHeaders && styles.stickyHeader",
  );
  expect(commentableDiffSource).toContain(": styles.fileHeaderWell");
  expect(commentableDiffSource).toContain("? styles.fileHeaderFlush");
  expect(commentableDiffSource).toContain(
    "borderColor: reviewColor.fileBorder",
  );
  expect(commentableDiffSource).not.toContain("codeWell");
  expect(commentableDiffSource).toContain(
    "(flush || !stickyFileHeaders) && styles.fileBodyJoined",
  );
  expect(commentableDiffSource).toContain(
    "style={stickyFileHeaders ? undefined : surfaceStyle}",
  );
  expect(commentableDiffSource).toContain(
    "stickyFileHeaders ? styles.gap10 : styles.gap16",
  );
  expect(commentableDiffSource).toContain(
    "? DIFF_SCROLLBAR_CSS + FLAT_SEPARATOR_CSS",
  );
  expect(commentableDiffSource).toContain(": DIFF_SCROLLBAR_CSS,");
  expect(commentableDiffSource).toContain(
    "stickyFileHeaders ? styles.gap8 : styles.gap16",
  );
  expect(commentableDiffSource).toContain(
    'from "../lib/commentable-diff-appearance"',
  );
  expect(commentableDiffSource).toContain(
    "...diffAppearanceOptions(theme, structuralHighlighting)",
  );
  expect(commentableDiffSource).toContain(
    "diffSurfaceStyle(theme, resolvedTheme)",
  );
  expect(commentableDiffSource).toContain("style={surfaceStyle}");
  expect(baseCssSource).toContain("--review-code-light: #ffffff");
  expect(baseCssSource).toContain("--review-code-dark: #1c1c1c");
  expect(viewerSource).toContain("--diff-panel-top");
  expect(codeDisplaySource).toContain('label="Wrap lines"');
  expect(codeDisplaySource).toContain('value="split"');
  expect(codeDisplaySource).toContain('value="unified"');
  expect(codeDisplaySource).toContain('value="system"');
});

test("CommentableDiff delegates pending-comment state behind one options prop", () => {
  expect(commentableDiffSource).toContain("options: CommentableDiffOptions");
  expect(commentableDiffSource).toContain("usePendingComments({");
  expect(pendingCommentsSource).toContain("const [draft, setDraft]");
  expect(pendingCommentsSource).toContain("const annotationsByFile = new Map");
});

test("wide Review keeps page navigation in the identity bar", () => {
  expect(source).toContain("page={reviewPage}");
  expect(source).not.toContain("onReviewPageChange={setReviewPage}");
  expect(source).not.toContain("compactToolbar={reviewSummaryVisible}");
  expect(source).toContain("ref={setReviewSessionActionTarget}");
  expect(source).toContain("sessionActionTarget={");
  expect(prPanelSource).toContain(
    "createPortal(sessionActionButton, sessionActionTarget)",
  );
  expect(prPanelSource).toContain("sessionActionTarget === undefined");
  expect(prPanelSource).toContain('label="Pull request pages"');
  expect(prPanelSource).toContain("<UnderlineTabs.Root");
  expect(prPanelSource).toContain(
    "<div {...stylex.props(styles.desktopOnly)}>",
  );
  expect(prPanelSource).toContain("<PhoneReviewHeader");
  expect(prPanelSource).toContain('aria-label="Back to overview"');
  expect(prPanelSource).toContain("phoneNavigation");
  expect(prPanelSource).not.toContain("phonePageTabs");
  expect(prPanelSource).toContain("{pageTabs}");
  expect(prPanelSource).toMatch(/\{pageTabs\}[\s\S]{0,600}fileControls/);
  expect(summarySource).not.toContain('aria-label="Pull request pages"');
  expect(summarySource).not.toContain("onReviewPageChange");
  expect(prPanelSource).toContain(
    "compactToolbar ? styles.canvasScroll : styles.clip",
  );
  expect(reviewToolbarSource).toContain('position: "sticky",\n    top: 0,');
  expect(reviewToolbarSource).toContain(
    "marginBottom: { default: null, [media.desktop]: 0 }",
  );
  expect(reviewToolbarSource).toContain(
    "paddingBottom: {\n      default: null,\n      [media.desktop]: {\n        default: space.s8,",
  );
  expect(reviewToolbarSource).not.toContain("-mb-2.5");
  expect(reviewToolbarSource).toContain("prScale.summaryClearance");
  expect(prFilesPageSource).not.toContain("canvasClearance");
  expect(prOverviewPageSource).toContain("prScale.canvasClearance");
  expect(prFilesPageSource).toContain('overflowY: "auto"');
  expect(prOverviewPageSource).toContain(
    "compactToolbar ? styles.mainVisible : styles.mainScroll",
  );
  expect(prPanelSource).toContain("stickyFileHeaders: true");
  expect(prPanelSource).not.toContain("--review-file-header-top");
  expect(prFilesPageSource).not.toContain("1500px");
});

test("Review data and pages keep their extracted ownership", () => {
  expect(prPanelSource).toContain("usePrData({");
  expect(prPanelSource).toContain("<PrOverviewPage");
  expect(prPanelSource).toContain("<PrFilesPage");
  expect(prPanelSource).not.toContain("fetchPrPreviewGuide");
  expect(prPanelSource).not.toContain("fetchPrPreviewCodeFlow");
  expect(prDataSource).toContain("activeLoadTargetRef");
  expect(prDataSource).toContain("loadGenerationRef");
  expect(prDataSource).toContain("guideGenerationRef");
  expect(prDataSource).toContain("codeFlowGenerationRef");
  expect(prOverviewPageSource).toContain("<ConversationView");
  expect(prFilesPageSource).toContain("<CommentableDiff");
});

test("Review loading and errors stay centered beside the summary", () => {
  expect(prPanelSource).toContain(
    "const reviewState = [styles.grow1, compactToolbar && styles.canvasClearance];",
  );
  expect(prPanelSource).toContain(
    "<LoadingState xstyle={[reviewState, styles.loadingLift]}>",
  );
  expect(prPanelSource).toContain(
    'role={loadRateLimited ? "status" : "alert"}',
  );
  expect(prPanelSource).toContain(': "Couldn’t load pull request"');
  expect(prPanelSource).toContain("xstyle={reviewState}");
});

test("a lone Review hides the tab strip, closes the toolbar gap, and keeps New tab in the header", () => {
  expect(source).toContain("tabStripVisible: TabStripPlacement");
  expect(source).toContain("!tabStripVisible && onNewSession");
  expect(source).toContain("tabStripVisible={tabStripVisible}");
  expect(source).toContain("flushToolbarTop={!tabStripVisible}");
  expect(viewerSource).toContain("flushToolbarTop={!tabStripVisible}");
  expect(source).toContain('aria-label="New tab"');
});

test("the PR top bar leaves merge to the summary and actions menu", () => {
  const headerStart = prPanelSource.indexOf(
    "<header {...stylex.props(styles.header)}>",
  );
  const menuStart = prPanelSource.indexOf(
    "<Menu.Root>",
    prPanelSource.indexOf("const prActions"),
  );
  const menuEnd = prPanelSource.indexOf("</Menu.Root>", menuStart);

  expect(headerStart).toBeGreaterThan(-1);
  expect(menuStart).toBeGreaterThan(-1);
  const headerEnd = prPanelSource.indexOf("</header>", headerStart);
  expect(prPanelSource.slice(headerStart, headerEnd)).toContain("{barActions}");
  const barActionsStart = prPanelSource.indexOf("const barActions");
  expect(
    prPanelSource.slice(
      barActionsStart,
      prPanelSource.indexOf("</>", barActionsStart),
    ),
  ).toContain("{prActions}");
  expect(prPanelSource.slice(headerStart, headerEnd)).not.toContain(
    "Squash and merge",
  );
  expect(prPanelSource.slice(menuStart, menuEnd)).toContain("Squash and merge");
});

test("Files uses the full workspace canvas with summary available on request", () => {
  expect(source).toContain("forcePopover\n");
  expect(source).not.toContain('forcePopover={reviewPage === "files"}');
  expect(summarySource).toContain(
    "!forcePopover && (forceOpen || workspaceSummaryCanStand(hasRoom))",
  );
  expect(summarySource).toContain(
    '(details.reason === "escape-key" && !forcePopover)',
  );
});

test("Review reserves the file-control slot and only labels actual pending comments", () => {
  expect(prPanelSource).toContain('inert={page !== "files"}');
  expect(prPanelSource).toContain('aria-hidden={page !== "files"}');
  expect(prPanelSource).toContain('page !== "files" && styles.invisible');
  expect(prFilesPageSource).not.toContain("Sent to");
  expect(prFilesPageSource).toContain("pendingCount > 0 &&");
});
