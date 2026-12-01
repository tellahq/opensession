import { expect, test } from "bun:test";
import { hasNewSessionOpeningInput } from "../lib/new-session-input";

test("a long phone prompt scrolls without moving the title bar or send button", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const layoutStart = source.indexOf(
    "stylex.props(ns.body)",
    source.indexOf("const card ="),
  );
  const promptStart = source.indexOf("<NewSessionPrompt", layoutStart);
  const layout = source.slice(layoutStart, promptStart);

  expect(layoutStart).toBeGreaterThan(-1);
  expect(layout).toContain("stylex.props(ns.bodyInner)");
});

test("the phone footer drops the covered safe-area inset while the keyboard is open", async () => {
  const source = await Bun.file(
    new URL("../lib/new-session-classes.ts", import.meta.url),
  ).text();
  const footerStart = source.indexOf("  footer: {");
  const footerEnd = source.indexOf("  },", footerStart);
  const footer = source.slice(footerStart, footerEnd);
  const keyboard = source.slice(source.indexOf("  footerKeyboard: {"));
  const geometry = await Bun.file(
    new URL("../lib/composer.stylex.ts", import.meta.url),
  ).text();

  expect(footerStart).toBeGreaterThan(-1);
  expect(footer).toContain("[media.phone]: newSession.footerPadPhone");
  expect(geometry).toContain(
    'footerPadPhone: "calc(0.75rem + env(safe-area-inset-bottom))"',
  );
  // With the keyboard up the home indicator is covered, so the plain pad
  // takes over.
  expect(keyboard).toContain("[media.phone]: space.s12");
});

test("the phone title bar's project trigger carries no surface of its own", async () => {
  const source = await Bun.file(
    new URL("./PaletteSelect.tsx", import.meta.url),
  ).text();
  // A ghost button: no fill or edge at rest, and Button is a 44px target on
  // a phone without being told.
  expect(source).toContain('variant="ghost"');
  expect(source).not.toContain("phone:bg-");
});

test("the new composer keeps the full model name ahead of its effort suffix", async () => {
  const source = await Bun.file(
    new URL("../lib/new-session-classes.ts", import.meta.url),
  ).text();
  const pillStart = source.indexOf("  modelPill: {");
  const pillEnd = source.indexOf("  },", pillStart);
  const pill = source.slice(pillStart, pillEnd);
  const sheet = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();

  expect(pillStart).toBeGreaterThan(-1);
  expect(pill).toContain('maxWidth: "none"');
  // On a phone the effort suffix steps aside first.
  expect(sheet).toContain("hideEffortOnPhone: true");
});

test("the new composer uses the shared model settings component with every axis", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const pickerStart = source.indexOf("<ModelEffortSelect");
  const pickerEnd = source.indexOf("/>", pickerStart);
  const picker = source.slice(pickerStart, pickerEnd);

  expect(pickerStart).toBeGreaterThan(-1);
  expect(picker).toContain("effort,");
  expect(picker).toContain("changeEffort: setEffort");
  expect(picker).toContain("speed,");
  expect(picker).toContain("changeSpeed: setSpeed");
  expect(picker).toContain("accounts,");
  expect(picker).toContain("accountId,");
  expect(picker).toContain("changeAccount: setAccountId");
});

test("the new session payload persists its speed", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf('type: "create_session"');
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createPayload = source.slice(createStart, createEnd);

  expect(createStart).toBeGreaterThan(-1);
  expect(createEnd).toBeGreaterThan(createStart);
  // fastMode stays beside speed for servers that predate the enum.
  expect(createPayload).toContain("createMessage.fastMode = true;");
  expect(createPayload).toContain("createMessage.speed = speed;");
});

test("a new session sends the person's checkout preference", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf('type: "create_session"');
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createPayload = source.slice(createStart, createEnd);

  expect(createPayload).toContain(
    'checkoutMode: startPoint.kind === "new" ? checkoutPref : "worktree"',
  );
  expect(source).toContain("!startsInLocalCheckout");
});

test("a pull request start checks out its existing branch and adopts its workspace", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf("function handleCreate()");
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createHandler = source.slice(createStart, createEnd);

  expect(source).toContain("<NewSessionPrPicker");
  expect(createHandler).toContain("findPrWorkspaceId(workspaces, sessions");
  expect(createHandler).toContain("startPoint.pullRequest.branch");
  expect(createHandler).toContain(
    "selectedPullRequest ? { fromPr: true } : {}",
  );
  expect(createHandler).toContain("PR #${selectedPullRequest.number}");
});

test("the default create exposes its deterministic session id immediately", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf("function handleCreate()");
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createHandler = source.slice(createStart, createEnd);

  expect(createHandler).toContain(
    "const clientSessionId = newClientSessionId()",
  );
  expect(createHandler).toContain("id: clientSessionId");
  expect(createHandler).toContain("optimisticCreate.openImmediately = true");
  expect(createHandler).toContain("onCreateStarted?.(optimisticCreate)");
});

test("immediate create consumes the sent draft before opening the session", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf("function handleCreate()");
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createHandler = source.slice(createStart, createEnd);

  const sent = createHandler.indexOf("send(createMessage)");
  const drop = createHandler.indexOf("dropPendingDraftWrite()");
  const clear = createHandler.indexOf("clearDraft(DRAFT_KEY)");
  const empty = createHandler.indexOf('setText("")');
  const handoff = createHandler.indexOf("onCreateStarted?.(optimisticCreate)");
  expect(sent).toBeGreaterThan(-1);
  expect(sent).toBeLessThan(drop);
  expect(drop).toBeLessThan(clear);
  expect(clear).toBeLessThan(empty);
  expect(empty).toBeLessThan(handoff);
  expect(createHandler).not.toContain("saveDraft(DRAFT_KEY, { text: prompt })");
});

test("a failed immediate create restores the submitted composer payload", async () => {
  const source = await Bun.file(
    new URL("../AppContent.tsx", import.meta.url),
  ).text();
  const errorStart = source.indexOf('if (msg.type === "error")');
  const errorEnd = source.indexOf(
    'if (msg.type === "pins_changed")',
    errorStart,
  );
  const recovery = source.slice(errorStart, errorEnd);

  expect(recovery).toContain("saveDraft(NEW_SESSION_DRAFT_KEY, {");
  expect(recovery).toContain("text: draft.prompt");
  expect(recovery).toContain("images: draft.images ?? []");
  expect(recovery).toContain("files: draft.files ?? []");
  expect(recovery).toContain("restorePalette()");
  expect(recovery.indexOf("saveDraft(NEW_SESSION_DRAFT_KEY")).toBeLessThan(
    recovery.indexOf("restorePalette()"),
  );
});

test("the new session title uses the visible names of pasted session links", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf('type: "create_session"');
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createPayload = source.slice(createStart, createEnd);

  expect(createPayload).toContain(
    "titlePrompt: projectComposerSessions(prompt).displayText",
  );
});

test("the floating composer owns app-wide file drops", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();

  expect(source).toContain('data-global-file-composer="new-session"');
  expect(source).toContain("foregroundFileComposerOwns(composer)");
  expect(source).toContain("const addDroppedAttachments = useEffectEvent");
  expect(source).toContain("addDroppedAttachments(dropped)");
  expect(source).toContain(
    "<FullPageFileDropOverlay active={fileDragActive} />",
  );
});

test("dismissing a nonempty composer parks it without an explicit draft action", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const closeStart = source.indexOf("onOpenChange={(next) =>");
  const closeEnd = source.indexOf('modal="trap-focus"', closeStart);
  const closeHandler = source.slice(closeStart, closeEnd);

  expect(closeStart).toBeGreaterThan(-1);
  expect(closeHandler).toContain("if (next || busy) return;");
  expect(closeHandler).toContain("void parkDraftOnExit();");
  expect(closeHandler.indexOf("void parkDraftOnExit();")).toBeLessThan(
    closeHandler.indexOf("onBack();"),
  );
  const createStart = source.indexOf("function handleCreate()");
  const sendStart = source.indexOf("send({", createStart);
  const createHandler = source.slice(createStart, sendStart);
  expect(createHandler).toContain(
    "consumePendingDraftParks(prompt, workspaceId, createWorkspaceId);",
  );
  expect(source).not.toContain('action: "draft"');
  expect(source).not.toContain("Save as draft");
});

test("the phone composer keeps its buttons concentric with the sheet corner", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const classes = await Bun.file(
    new URL("../lib/new-session-classes.ts", import.meta.url),
  ).text();

  expect(source).toContain("<PhoneTopBar");
  expect(source).toContain("<PhoneTopBarAction");
  expect(classes).toContain(
    "borderTopLeftRadius: { default: null, [media.phone]: radius.sheet }",
  );
  expect(classes).toContain(
    "paddingInline: { default: space.s16, [media.phone]: newSession.sheetInset }",
  );
  expect(classes).toContain(
    "paddingTop: { default: space.s16, [media.phone]: newSession.sheetInset }",
  );
});

test("a parked draft keeps the composer copy and carries its attachments", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const parkStart = source.indexOf("async function parkDraftOnExit()");
  const parkEnd = source.indexOf("const createRef", parkStart);
  const park = source.slice(parkStart, parkEnd);

  expect(parkStart).toBeGreaterThan(-1);
  // Leaving copies the draft, it never empties the composer.
  expect(park).not.toContain('saveDraft(DRAFT_KEY, { text: "" })');
  // The workspace composer reads staged files from its own draft key.
  expect(park).toContain("saveDraft(workspaceDraftKey(workspace.id), {");
  expect(park).toContain("images: staged.images,");
  expect(park).toContain("files: staged.files,");
  // Closing twice updates the workspace the first close made, only in its repo.
  expect(park).toContain("getParkedNewSessionWorkspace()");
  expect(park).toContain(
    "previousPark?.repo === repo ? previousPark.id : null",
  );
  expect(park).toContain(
    "rememberParkedNewSessionWorkspace(workspace.id, repo)",
  );
});

test("creating a reopened composer consumes its parked draft workspace", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const createStart = source.indexOf("function handleCreate()");
  const createEnd = source.indexOf("const canCreate =", createStart);
  const createHandler = source.slice(createStart, createEnd);
  const successStart = source.indexOf("const handleCreationMessage");
  const successEnd = source.indexOf(
    "// Re-send the same client-minted id",
    successStart,
  );
  const successHandler = source.slice(successStart, successEnd);

  expect(createHandler).toContain("getParkedNewSessionWorkspaceId(repo)");
  expect(createHandler).toContain(
    "{ workspaceId: createWorkspaceId, worktreeMode }",
  );
  expect(createHandler).toContain("{ workspaceId: createWorkspaceId }");
  expect(successHandler).toContain(
    "consumeNewSessionWorkspaceDraft(consumedWorkspaceId)",
  );
});

test("a late re-park clears rather than deletes an adopted workspace", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const parkStart = source.indexOf("async function parkDraftOnExit()");
  const parkEnd = source.indexOf("function handleCreate()", parkStart);
  const park = source.slice(parkStart, parkEnd);

  expect(park).toContain("operation.consumedIntoWorkspaceId === workspace.id");
  expect(
    park.indexOf("updateWorkspaceApi(workspace.id, { draft: null })"),
  ).toBeLessThan(park.indexOf("deleteWorkspaceApi(workspace.id)"));
});

test("workspace composers offer repository creation and release the old source on adoption", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  expect(source).toContain('label: "New repository…"');
  expect(source).toContain(
    "refreshedNewSessionRepo(current, repos, configuredDefaultRepo, forceRepo)",
  );
  expect(source).toContain(
    "const { workspaceId, forceBranch } = newSessionWorkspaceScope(repo,",
  );
  const adoption = source.slice(
    source.indexOf("function adoptCreatedRepo"),
    source.indexOf("// Which edges"),
  );
  expect(adoption).toContain("setRepo(created.id)");
  expect(adoption).toContain('setStartPoint({ kind: "new" })');
  // A new project must not pick up an unrelated parked global composer either.
  expect(source).toContain(
    "!selectedPullRequest && !sourceWorkspaceId && !forceRepo",
  );
});

test("empty creation is enabled without bypassing upload and connection guards", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const gate = source.slice(
    source.indexOf("const canCreate ="),
    source.indexOf("const createRef ="),
  );
  expect(gate).toContain("!busy");
  expect(gate).toContain("!isStaging(staging)");
  expect(gate).toContain("connected");
  expect(gate).toContain("!!repo");
  expect(gate).toContain("!sandboxModelWarning");
  expect(gate).not.toContain("hasPromptText");
  // The label stays "Create" whether or not the composer has text.
  expect(source).not.toContain("Create empty session");
  // A shared placeholder branch would adopt the previous empty workspace.
  expect(source).toContain("`session-${clientSessionId.slice(-12)}`");
  expect(source).toContain('aria-label="Create"');
});

test("empty creates are idle but any opening input starts a turn", () => {
  expect(hasNewSessionOpeningInput({ prompt: "  \n " })).toBe(false);
  expect(hasNewSessionOpeningInput({ prompt: "Fix uploads" })).toBe(true);
  expect(
    hasNewSessionOpeningInput({
      prompt: "",
      images: ["data:image/png;base64,AA=="],
    }),
  ).toBe(true);
  expect(
    hasNewSessionOpeningInput({
      prompt: "",
      files: [{ name: "notes.txt", type: "text/plain" }],
    }),
  ).toBe(true);
  expect(
    hasNewSessionOpeningInput({ prompt: "", pastedTexts: ["Task notes"] }),
  ).toBe(true);
});

test("re-parking across repositories retires the old draft without deleting its workspace", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  const start = source.indexOf(
    "if (previousPark && previousPark.id !== workspace.id)",
  );
  const cleanup = source.slice(
    start,
    source.indexOf("if (operation.consumed)", start),
  );
  expect(start).toBeGreaterThan(-1);
  expect(cleanup).toContain(
    "updateWorkspaceApi(previousPark.id, { draft: null })",
  );
  expect(cleanup).toContain("consumeNewSessionWorkspaceDraft(previousPark.id)");
  expect(cleanup).not.toContain("deleteWorkspaceApi");
});

test("a rejected optimistic join still sends the source for server-owned context inheritance", async () => {
  const source = await Bun.file(
    new URL("./NewSession.tsx", import.meta.url),
  ).text();
  expect(source).toContain("if (candidateWorkspaceId && !createWorkspaceId)");
  expect(source).toContain("createMessage.workspaceId = candidateWorkspaceId");
  expect(source).toContain(
    "if (createWorkspaceId) optimisticCreate.workspaceId = createWorkspaceId",
  );
});
