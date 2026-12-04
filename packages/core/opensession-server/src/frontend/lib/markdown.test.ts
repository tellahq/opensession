import { sessionAgentName } from "./markdown";
import { afterEach, beforeAll, describe, expect, it } from "bun:test";
import {
  markdownAffordable,
  renderMarkdown as renderMarkdownStyled,
  renderPrCommentMarkdown as renderPrCommentMarkdownStyled,
  onSessionTitleResolutionRequested,
  resetResolvedSessionTitles,
  setKnownPeople,
  setKnownRepoPrStates,
  setKnownRepos,
  setKnownPrStates,
  setResolvedSessionTitles,
  setSessionTitles,
} from "./markdown";
import { stripStylexClasses } from "./strip-stylex-classes";

// The assertions read the markup's structure and hook classes; the StyleX
// classes beside them are lib/markdown-classes.ts's business.
const renderMarkdown = (...args: Parameters<typeof renderMarkdownStyled>) =>
  stripStylexClasses(renderMarkdownStyled(...args));
const renderPrCommentMarkdown = (
  ...args: Parameters<typeof renderPrCommentMarkdownStyled>
) => stripStylexClasses(renderPrCommentMarkdownStyled(...args));

afterEach(() => {
  setSessionTitles([]);
  resetResolvedSessionTitles();
  setKnownRepos([]);
  setKnownPrStates([]);
  setKnownRepoPrStates([]);
});

describe("renderMarkdown session links", () => {
  it("turns a session-id codespan into a link", () => {
    const html = renderMarkdown(
      "Delegated to `bks-019f24b5-f31d-7000-a48f-31a9e829c4ae` reporting back.",
    );
    expect(html).toContain('class="session-link"');
    expect(html).toContain(
      'data-session-id="bks-019f24b5-f31d-7000-a48f-31a9e829c4ae"',
    );
    // not rendered as a plain <code> chip
    expect(html).not.toContain(
      "<code>bks-019f24b5-f31d-7000-a48f-31a9e829c4ae</code>",
    );
  });

  it("links a bare (un-backticked) uuidv7 session id in prose", () => {
    const html = renderMarkdown(
      "Started session bks-019f24b5-daa6-7000-8231-6c7ff13672ae as a worker.",
    );
    expect(html).toContain('class="session-link"');
    expect(html).toContain(
      'data-session-id="bks-019f24b5-daa6-7000-8231-6c7ff13672ae"',
    );
  });

  it("links an `os-` id, the prefix minted since the rename", () => {
    const codespan = renderMarkdown(
      "Delegated to `os-019fd30a-785b-7000-ad89-9c2fb5b74a19` reporting back.",
    );
    expect(codespan).toContain(
      'data-session-id="os-019fd30a-785b-7000-ad89-9c2fb5b74a19"',
    );
    const bare = renderMarkdown(
      "Started session os-019fd30a-785b-7000-ad89-9c2fb5b74a19 as a worker.",
    );
    expect(bare).toContain(
      'data-session-id="os-019fd30a-785b-7000-ad89-9c2fb5b74a19"',
    );
    const url = renderMarkdown(
      "See [it](http://127.0.0.1:3850/session/os-019fd30a-785b-7000-ad89-9c2fb5b74a19).",
    );
    expect(url).toContain(
      'data-session-id="os-019fd30a-785b-7000-ad89-9c2fb5b74a19"',
    );
    expect(url).not.toContain("target=");
  });

  it("keeps `os-` strict: only a uuid-shaped id, never a codespan that starts with it", () => {
    // `bks-` was distinctive enough for the loose slug shape; `os-` is two
    // letters, so anything but the minted `os-<uuidv7>` stays a code chip.
    const html = renderMarkdown("Tagged `os-release-2026` for the cut.");
    expect(html).toContain("<code>os-release-2026</code>");
    expect(html).not.toContain("session-link");
  });

  it("still resolves a legacy /backstage-prefixed session URL in-app", () => {
    // Pre-rename links live on in old transcripts; the server 301s them, but
    // the chip has to recognize the path to keep the click client-side.
    const html = renderMarkdown(
      "See [this](http://127.0.0.1:3850/backstage/session/bks-019f9608-ab20-7000-b98e-4de52d5fe436).",
    );
    expect(html).toContain(
      'data-session-id="bks-019f9608-ab20-7000-b98e-4de52d5fe436"',
    );
    expect(html).not.toContain("target=");
  });

  it("leaves ordinary codespans as code", () => {
    const html = renderMarkdown("Run `bun test` to check.");
    expect(html).toContain("<code>bun test</code>");
    expect(html).not.toContain("session-link");
  });

  it("does not misfire on non-session text", () => {
    const html = renderMarkdown("The bks-abbreviation is fine here.");
    expect(html).not.toContain("session-link");
  });

  it("renders an OS1 session URL as an in-app session link (no new tab)", () => {
    const html = renderMarkdown(
      "See [this session](http://127.0.0.1:3850/session/bks-019f9608-ab20-7000-b98e-4de52d5fe436).",
    );
    expect(html).toContain('class="session-link"');
    expect(html).toContain(
      'data-session-id="bks-019f9608-ab20-7000-b98e-4de52d5fe436"',
    );
    expect(html).toContain(
      '<span class="session-link-label">this session</span>',
    );
    expect(html).not.toContain("target=");
  });

  it("labels a pasted session URL with the agent name", () => {
    const url =
      "http://127.0.0.1:3850/workspace/ws-28712580-a369-4d58-996b-f8c23e523ed1/session/bks-019f9608-ab20-7000-b98e-4de52d5fe436";
    const html = renderMarkdown(`${url} shows no right sidebar.`);
    expect(html).toContain(
      'data-session-id="bks-019f9608-ab20-7000-b98e-4de52d5fe436"',
    );
    // the ~90-char URL is the href, never the chip's (nowrap) label
    expect(html).toContain(
      `<span class="session-link-label">${sessionAgentName("bks-019f9608-ab20-7000-b98e-4de52d5fe436")}</span>`,
    );
    expect(html).toContain(`href="${url}"`);
    expect(html).not.toContain(`>${url}</a>`);
  });

  it("keeps an explicit link label on a session URL", () => {
    const html = renderMarkdown(
      "See [the worker](http://127.0.0.1:3850/session/bks-019f9608-ab20-7000-b98e-4de52d5fe436).",
    );
    expect(html).toContain(
      '<span class="session-link-label">the worker</span>',
    );
  });

  it("keeps other internal OS1 links same-tab without a chip", () => {
    const html = renderMarkdown(
      "Open [automations](http://127.0.0.1:3850/automations).",
    );
    expect(html).not.toContain("target=");
    expect(html).not.toContain("session-link");
  });

  it("still opens external links in a new tab", () => {
    const html = renderMarkdown("See [GitHub](https://github.com/tella/x).");
    expect(html).toContain('target="_blank"');
  });

  it("opens a portal on the app hostname but another port in a new tab", () => {
    const html = renderMarkdown(
      "[Open Tella local preview](http://127.0.0.1:25779/videos)",
    );
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe("renderMarkdown automation links", () => {
  const id = "auto-019fffbe-997a-7000-8d11-a27c0b1d8452";

  it("turns codespan and bare automation ids into settings links", () => {
    for (const source of [`Ran \`${id}\`.`, `Ran ${id}.`]) {
      const html = renderMarkdown(source);
      expect(html).toContain('class="automation-link"');
      expect(html).toContain(`data-automation-id="${id}"`);
      expect(html).toContain(`href="/automations/${id}"`);
      expect(html).toContain("auto-019fffbe…");
    }
  });

  it("turns an internal automation URL into the same chip", () => {
    const url = `http://127.0.0.1:3850/automations/${id}`;
    const html = renderMarkdown(`[Production Watchdog](${url})`);
    expect(html).toContain(`data-automation-id="${id}"`);
    expect(html).toContain(
      '<span class="automation-link-label">Production Watchdog</span>',
    );
    expect(html).not.toContain("target=");
  });

  it("keeps ordinary auto-prefixed code as code", () => {
    const html = renderMarkdown("Run `auto-fix` next.");
    expect(html).toContain("<code>auto-fix</code>");
    expect(html).not.toContain("automation-link");
  });

  it("does not link an id embedded in another word or path", () => {
    for (const source of [`not${id}`, `/tmp/${id}`]) {
      expect(renderMarkdown(source)).not.toContain("automation-link");
    }
  });
});

describe("session chip labels", () => {
  const id = "bks-019f24b5-f31d-7000-a48f-31a9e829c4ae";

  it("labels a chip with the session's title once registered", () => {
    setSessionTitles([[id, "Fix the sidebar hover states"]]);
    const html = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(html).toContain(
      '<span class="session-link-label">Fix the sidebar hover states</span>',
    );
    expect(html).toContain(`data-session-id="${id}"`);
    // Human labels stay readable; the target retains the canonical ID.
    expect(html).toContain(`title="Open Fix the sidebar hover states"`);
    expect(html).not.toContain("data-session-label");
  });

  it("labels an alias with the canonical session's title", () => {
    const canonical = "os-019f24b5-f31d-7000-a48f-31a9e829c4ae";
    setSessionTitles([
      [canonical, "Fix the sidebar hover states", "idle", null, [id]],
    ]);
    expect(renderMarkdown(`Delegated to \`${id}\`.`)).toContain(
      '<span class="session-link-label">Fix the sidebar hover states</span>',
    );
  });

  it("requests an unknown reference for on-demand resolution", async () => {
    const requested: string[][] = [];
    const unsubscribe = onSessionTitleResolutionRequested((ids) =>
      requested.push(ids),
    );
    try {
      renderMarkdown(`Delegated to \`${id}\`.`);
      await Promise.resolve();
      expect(requested).toEqual([[id]]);
    } finally {
      unsubscribe();
    }
  });

  it("names archived references and replaces the conversation glyph", () => {
    setResolvedSessionTitles([
      {
        requestedId: id,
        title: "Fix the sidebar hover states",
        archived: true,
      },
    ]);
    const html = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(html).toContain(
      '<span class="session-link-label">Fix the sidebar hover states</span>',
    );
    expect(html).toContain('data-session-state="archived"');
    expect(html).toContain('<rect x="4" y="4.75" width="16" height="4"');
    expect(html).toContain(` · archived`);
  });

  it("keeps the agent name when the referenced session was deleted", async () => {
    setResolvedSessionTitles([{ requestedId: id, title: null }]);
    const requested: string[][] = [];
    const unsubscribe = onSessionTitleResolutionRequested((ids) =>
      requested.push(ids),
    );
    try {
      const html = renderMarkdown(`Delegated to \`${id}\`.`);
      await Promise.resolve();
      expect(html).toContain(
        `<span class="session-link-label">${sessionAgentName(id)}</span>`,
      );
      expect(requested).toEqual([]);
    } finally {
      unsubscribe();
    }
  });

  it("corrects an id chip that mounted before titles arrived", () => {
    const label = { textContent: "bks-019f24b5…" };
    const anchor = {
      dataset: { sessionId: id, sessionLabel: "id" },
      title: `Open session ${id}`,
      querySelector: () => label,
    };
    const previousDocument = Object.getOwnPropertyDescriptor(
      globalThis,
      "document",
    );
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: { querySelectorAll: () => [anchor] },
    });
    try {
      setSessionTitles([[id, "Fix the sidebar hover states"]]);
      expect(label.textContent).toBe("Fix the sidebar hover states");
      expect(anchor.dataset.sessionLabel).toBeUndefined();
      expect(anchor.title).toBe("Open Fix the sidebar hover states");
    } finally {
      if (previousDocument)
        Object.defineProperty(globalThis, "document", previousDocument);
      else Reflect.deleteProperty(globalThis, "document");
    }
  });

  it("keeps the session's own title in the tooltip when it differs", () => {
    // The label names the workspace, so two chips into one workspace read the
    // same; the tip is where they come apart.
    setSessionTitles([
      [
        id,
        "Ship the movavi comparison page",
        "idle",
        "Review · PR #5778 Alternatives",
      ],
    ]);
    const html = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(html).toContain(
      '<span class="session-link-label">Ship the movavi comparison page</span>',
    );
    expect(html).toContain(
      `title="Open Ship the movavi comparison page · Alternatives"`,
    );
  });

  it("leaves the tooltip alone when the session's title is the workspace's", () => {
    setSessionTitles([
      [
        id,
        "Fix the sidebar hover states",
        "idle",
        "Fix the sidebar hover states",
      ],
    ]);
    expect(renderMarkdown(`Delegated to \`${id}\`.`)).toContain(
      `title="Open Fix the sidebar hover states"`,
    );
  });

  it("falls back to an agent name without monospace styling", () => {
    const html = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(html).toContain(
      `<span class="session-link-label">${sessionAgentName(id)}</span>`,
    );
    expect(html).not.toContain('data-session-label="id"');
    expect(html).toContain(`title="Open ${sessionAgentName(id)}"`);
  });

  it("names a current session ID", () => {
    const html = renderMarkdown(
      "Delegated to `os-019fd30a-785b-7000-ad89-9c2fb5b74a19`.",
    );
    expect(html).toContain(
      `<span class="session-link-label">${sessionAgentName("os-019fd30a-785b-7000-ad89-9c2fb5b74a19")}</span>`,
    );
  });

  it("names legacy slug IDs too", () => {
    const html = renderMarkdown("Delegated to `bks-worker-two`.");
    expect(html).toContain(
      `<span class="session-link-label">${sessionAgentName("bks-worker-two")}</span>`,
    );
  });

  it("truncates a long title", () => {
    setSessionTitles([
      [id, "A very long session title that would eat the whole sentence"],
    ]);
    const html = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(html).toContain(
      '<span class="session-link-label">A very long session title that would…</span>',
    );
  });

  it("re-labels already-rendered markdown when titles arrive", () => {
    const src = `Delegated to \`${id}\`.`;
    expect(renderMarkdown(src)).toContain(
      `<span class="session-link-label">${sessionAgentName(id)}</span>`,
    );
    setSessionTitles([[id, "Late title"]]);
    expect(renderMarkdown(src)).toContain(
      '<span class="session-link-label">Late title</span>',
    );
  });

  it("drops the automation prefix a session was named after", () => {
    setSessionTitles([
      [id, "Simplify · PR #5517 Give floating surfaces a rounder corner"],
    ]);
    const html = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(html).toContain(
      '<span class="session-link-label">Give floating surfaces a rounder corn…</span>',
    );
  });

  it("leads with a state dot, not a glyph, and follows the session's state", () => {
    setSessionTitles([[id, "Fix the sidebar hover states"]]);
    const idle = renderMarkdown(`Delegated to \`${id}\`.`);
    expect(idle).toContain(
      'class="session-link-icon" aria-hidden="true"></span>',
    );
    expect(idle).toContain('data-session-state="idle"');
    expect(idle).not.toContain("· working");

    // Each a different sentence, so it is a fresh render rather than the
    // cached one above: a state change deliberately does not clear the cache,
    // and already-rendered chips are corrected in the DOM instead.
    setSessionTitles([[id, "Fix the sidebar hover states", "working"]]);
    const running = renderMarkdown(`Worker \`${id}\` is up.`);
    expect(running).toContain('data-session-state="working"');
    expect(running).toContain("· working");

    setSessionTitles([[id, "Fix the sidebar hover states", "blocked"]]);
    const blocked = renderMarkdown(`Answer in \`${id}\`.`);
    expect(blocked).toContain('data-session-state="blocked"');
    expect(blocked).toContain("· needs you");

    setSessionTitles([[id, "Fix the sidebar hover states", "shipped"]]);
    const authored = renderMarkdown(
      `See [the sidebar work](http://127.0.0.1:3850/session/${id}).`,
    );
    expect(authored).toContain('data-session-label="authored"');
    expect(authored).toContain('data-session-state="shipped"');
  });

  it("names a link whose label is only the session id", () => {
    setSessionTitles([[id, "Move shared sessions into PR branches"]]);
    const url = `http://127.0.0.1:3850/session/${id}`;
    // A label that repeats the id says nothing the chip does not already say,
    // at 39 characters. Both spellings agents write get the name instead.
    expect(renderMarkdown(`Session: [${id}](${url})`)).toContain(
      '<span class="session-link-label">Move shared sessions into PR branches</span>',
    );
    expect(renderMarkdown(`Session: [\`${id}\`](${url}) is done.`)).toContain(
      '<span class="session-link-label">Move shared sessions into PR branches</span>',
    );
  });

  it("names an id-only link label when no title is known", () => {
    const url = `http://127.0.0.1:3850/session/${id}`;
    const html = renderMarkdown(`Session: [${id}](${url})`);
    expect(html).toContain(
      `<span class="session-link-label">${sessionAgentName(id)}</span>`,
    );
    expect(html).not.toContain('data-session-label="id"');
  });

  it("ignores blank titles and unrelated sessions", () => {
    setSessionTitles([
      [id, "   "],
      ["bks-someone-else", "Other"],
    ]);
    expect(renderMarkdown(`Delegated to \`${id}\`.`)).toContain(
      `<span class="session-link-label">${sessionAgentName(id)}</span>`,
    );
  });
});

describe("renderMarkdown asset references", () => {
  const assets = {
    sessionId: "os-assets-test",
    assetPaths: ["report.html", "viz/index.html", "shots/before.png"],
  };

  it("links a current asset named directly in prose", () => {
    const html = renderMarkdown("Open `report.html` to inspect it.", assets);
    expect(html).toContain('class="asset-ref"');
    expect(html).toContain('data-asset-path="report.html"');
    expect(html).toContain('class="asset-ref-icon" aria-hidden="true"');
    expect(html).toContain(
      '<span class="asset-ref-label"><code>report.html</code></span>',
    );
    expect(html).toContain(
      'href="/api/sessions/os-assets-test/assets/raw/report.html"',
    );
  });

  it("resolves an unambiguous trailing filename to its nested asset", () => {
    const html = renderMarkdown("Compare before.png with the result.", assets);
    expect(html).toContain('data-asset-path="shots/before.png"');
    expect(html).toContain(
      '<span class="asset-ref-label">before.png</span></a>',
    );
  });

  it("leaves unknown and ambiguous names as plain text", () => {
    const ambiguous = {
      sessionId: "os-assets-test",
      assetPaths: ["first/index.html", "second/index.html"],
    };
    expect(renderMarkdown("Open summary.html.", assets)).not.toContain(
      "asset-ref",
    );
    expect(renderMarkdown("Open index.html.", ambiguous)).not.toContain(
      "asset-ref",
    );
    expect(renderMarkdown("Open first/index.html.", ambiguous)).toContain(
      'data-asset-path="first/index.html"',
    );
  });

  it("keeps an explicit markdown link as the destination", () => {
    const html = renderMarkdown(
      "Read [`report.html`](https://example.com/report.html).",
      assets,
    );
    expect(html).toContain('href="https://example.com/report.html"');
    expect(html).toContain("<code>report.html</code>");
    expect(html).not.toContain("asset-ref");
  });

  it("chips an explicit link that points at one of the session's assets", () => {
    const html = renderMarkdown(
      "Open the [interactive preview](shadow-preview.html).",
      { sessionId: "os-assets-test", assetPaths: ["shadow-preview.html"] },
    );
    expect(html).toContain('class="asset-ref"');
    expect(html).toContain('data-asset-path="shadow-preview.html"');
    expect(html).toContain(
      '<span class="asset-ref-label">interactive preview</span>',
    );
    expect(html).toContain(
      'href="/api/sessions/os-assets-test/assets/raw/shadow-preview.html"',
    );
  });

  it("chips a link written as the asset's own raw URL", () => {
    const html = renderMarkdown(
      "See [before.png](/api/sessions/os-assets-test/assets/raw/shots/before.png).",
      assets,
    );
    expect(html).toContain('data-asset-path="shots/before.png"');
  });

  it("leaves a link to another session's asset alone", () => {
    const html = renderMarkdown(
      "See [x](/api/sessions/os-other/assets/raw/report.html).",
      assets,
    );
    expect(html).not.toContain("asset-ref");
  });

  it("leaves a relative link that names no asset alone", () => {
    const html = renderMarkdown("See [docs](docs/setup.md).", assets);
    expect(html).not.toContain("asset-ref");
    expect(html).toContain('href="docs/setup.md"');
  });

  it("does not link a matching filename inside a larger path or address", () => {
    const html = renderMarkdown(
      "See https://example.com/report.html or mail@report.html.",
      assets,
    );
    expect(html).not.toContain("asset-ref");
  });

  it("does not treat an @-prefixed unknown name as an asset", () => {
    expect(
      renderMarkdown("Ask @report.html for details.", assets),
    ).not.toContain("asset-ref");
  });

  it("keeps exact asset names linkable past the former alias cap", () => {
    const paths = Array.from(
      { length: 601 },
      (_, index) => `asset-${String(index).padStart(4, "0")}.txt`,
    );
    const html = renderMarkdown("Open asset-0600.txt.", {
      sessionId: "os-many-assets",
      assetPaths: paths,
    });
    expect(html).toContain('data-asset-path="asset-0600.txt"');
  });

  it("does not reuse cached plain markdown once asset context is available", () => {
    const source = "Open report.html.";
    expect(renderMarkdown(source)).not.toContain("asset-ref");
    expect(renderMarkdown(source, assets)).toContain(
      'data-asset-path="report.html"',
    );
  });
});

describe("renderMarkdown PR mentions", () => {
  const fusion = { repo: "tella-fusion" };

  it("links a bare #number to the review page for the rendering repo", () => {
    const html = renderMarkdown("Fixed in #5528, ready to merge.", fusion);
    expect(html).toContain('class="pr-ref"');
    expect(html).toContain('href="/pr/tella-fusion/5528"');
    expect(html).toContain('data-pr-repo="tella-fusion"');
    expect(html).toContain('data-pr-number="5528"');
    expect(html).toContain('class="pr-ref-icon" aria-hidden="true"');
    expect(html).toContain('<span class="pr-ref-label">#5528</span>');
  });

  it("carries the GitHub name for the cmd-click escape, when known", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    expect(renderMarkdown("Fixed in #5528.", fusion)).toContain(
      'data-pr-gh="tellahq/tella-fusion"',
    );
    // A repo with no GitHub name still links here; there is just nowhere to
    // escape to, so the chip carries no target.
    setKnownRepos([{ id: "tella-fusion" }]);
    const local = renderMarkdown("Fixed in #5528.", fusion);
    expect(local).toContain('href="/pr/tella-fusion/5528"');
    expect(local).not.toContain("data-pr-gh");
  });

  it("shows live open, draft, merged, and closed state", () => {
    for (const [state, isDraft, label, tone] of [
      ["OPEN", false, "Open", "green"],
      ["OPEN", true, "Draft", "muted"],
      ["MERGED", false, "Merged", "purple"],
      ["CLOSED", false, "Closed", "muted"],
    ] as const) {
      setKnownPrStates([
        { repo: "tella-fusion", number: 5528, state, isDraft },
      ]);
      const html = renderMarkdown("Fixed in #5528.", fusion);
      expect(html).toContain(`data-pr-tone="${tone}"`);
      expect(html).toContain(`· ${label}`);
      expect(html).not.toContain("pr-ref-state");
    }
  });

  it("uses mergeability, reviews, and checks to color the whole chip", () => {
    for (const [input, label, state, tone] of [
      [
        { state: "OPEN", mergeable: "MERGEABLE" },
        "Mergeable",
        "mergeable",
        "green",
      ],
      [
        { state: "OPEN", reviewDecision: "APPROVED" },
        "Approved",
        "approved",
        "green",
      ],
      [
        { state: "OPEN", mergeable: "CONFLICTING" },
        "Conflicts",
        "conflicts",
        "red",
      ],
      [
        { state: "OPEN", checks: { failed: 1 } },
        "Checks failing",
        "checks-failing",
        "red",
      ],
      [
        { state: "OPEN", checks: { pending: 2 } },
        "Checks running",
        "checks-running",
        "yellow",
      ],
    ] as const) {
      setKnownPrStates([{ repo: "tella-fusion", number: 5528, ...input }]);
      const html = renderMarkdown("Fixed in #5528.", fusion);
      expect(html).toContain(`data-pr-state="${state}"`);
      expect(html).toContain(`data-pr-tone="${tone}"`);
      expect(html).toContain(`· ${label}`);
      expect(html).not.toContain("pr-ref-state");
    }
  });

  it("shows open state for a PR no loaded session owns", () => {
    setKnownRepoPrStates([
      {
        repo: "tella-fusion",
        number: 5528,
        state: "OPEN",
        checks: { failed: 0, pending: 0 },
      },
    ]);
    const html = renderMarkdown("Fixed in #5528.", fusion);
    expect(html).toContain('data-pr-state="open"');
    expect(html).toContain('data-pr-tone="green"');
  });

  it("repairs a bare cross-repo number when exactly one known PR matches", () => {
    setKnownRepos([
      { id: "opensession", ghRepo: "tellahq/opensession" },
      { id: "tella-fusion", ghRepo: "tellahq/tella-fusion" },
    ]);
    setKnownRepoPrStates([
      {
        repo: "tella-fusion",
        number: 5596,
        state: "OPEN",
        mergeable: "CONFLICTING",
      },
    ]);
    const html = renderMarkdown("PR #5596 has conflicts.", {
      repo: "opensession",
    });
    expect(html).toContain('href="/pr/tella-fusion/5596"');
    expect(html).toContain('data-pr-repo="tella-fusion"');
    expect(html).toContain('data-pr-context-repo="opensession"');
    expect(html).toContain('data-pr-state="conflicts"');
  });

  it("does not guess a cross-repo number when several known PRs match", () => {
    setKnownRepoPrStates([
      { repo: "tella-fusion", number: 5596, state: "OPEN" },
      { repo: "tella-web", number: 5596, state: "MERGED" },
    ]);
    const html = renderMarkdown("PR #5596 changed.", { repo: "opensession" });
    expect(html).toContain('href="/pr/opensession/5596"');
    expect(html).toContain('data-pr-repo="opensession"');
    expect(html).not.toContain("data-pr-tone");
  });

  it("never rewrites an explicitly qualified PR", () => {
    setKnownRepos([
      { id: "opensession", ghRepo: "tellahq/opensession" },
      { id: "tella-fusion", ghRepo: "tellahq/tella-fusion" },
    ]);
    setKnownRepoPrStates([
      { repo: "tella-fusion", number: 5596, state: "OPEN" },
    ]);
    const html = renderMarkdown("opensession#5596 changed.", {
      repo: "opensession",
    });
    expect(html).toContain('href="/pr/opensession/5596"');
    expect(html).not.toContain("data-pr-context-repo");
  });

  it("prefers richer session state over the repo-wide open list", () => {
    setKnownRepoPrStates([
      { repo: "tella-fusion", number: 5528, state: "OPEN" },
    ]);
    setKnownPrStates([{ repo: "tella-fusion", number: 5528, state: "MERGED" }]);
    const html = renderMarkdown("Fixed in #5528.", fusion);
    expect(html).toContain('data-pr-state="merged"');
    expect(html).toContain('data-pr-tone="purple"');
  });

  it("does not let stale session state resurrect an archived PR", () => {
    setKnownPrStates([{ repo: "tella-fusion", number: 5528, state: "OPEN" }]);
    setKnownRepoPrStates([
      { repo: "tella-fusion", number: 5528, state: "MERGED" },
    ]);
    const html = renderMarkdown("Fixed in #5528.", fusion);
    expect(html).toContain('data-pr-state="merged"');
    expect(html).toContain('data-pr-tone="purple"');
  });

  it("drops stale state when the PR cache no longer contains the reference", () => {
    setKnownPrStates([{ repo: "tella-fusion", number: 5528, state: "OPEN" }]);
    expect(renderMarkdown("Fixed in #5528.", fusion)).toContain(
      'data-pr-state="open"',
    );
    setKnownPrStates([]);
    expect(renderMarkdown("Fixed in #5528.", fusion)).not.toContain(
      "data-pr-tone",
    );
  });

  it("keeps the newest state when several sessions reference the same PR", () => {
    setKnownPrStates([
      { repo: "tella-fusion", number: 5528, state: "MERGED" },
      { repo: "tella-fusion", number: 5528, state: "OPEN" },
    ]);
    const html = renderMarkdown("Fixed in #5528.", fusion);
    expect(html).toContain('data-pr-state="merged"');
    expect(html).toContain("· Merged");
  });

  it("leaves a mention plain when the caller renders without a repo", () => {
    const html = renderMarkdown("Fixed in #5528, ready to merge.");
    expect(html).not.toContain("pr-ref");
    expect(html).toContain("#5528");
  });

  it("places a qualified mention by its own repo, registered ones only", () => {
    setKnownRepos([
      { id: "tella-fusion", ghRepo: "tellahq/tella-fusion" },
      { id: "opensession", ghRepo: "tellahq/opensession" },
    ]);
    const qualified = renderMarkdown("See opensession#128 and #5528.", fusion);
    expect(qualified).toContain('href="/pr/opensession/128"');
    expect(qualified).toContain(
      '<span class="pr-ref-label">opensession#128</span>',
    );
    // the bare one still belongs to the rendering repo
    expect(qualified).toContain('href="/pr/tella-fusion/5528"');
    // owner/repo is the same repo, addressed the GitHub way
    expect(renderMarkdown("tellahq/opensession#128", fusion)).toContain(
      'href="/pr/opensession/128"',
    );
    // a name this instance doesn't serve stays text — the route can't resolve it
    const unknown = renderMarkdown("vercel/next.js#1234 is upstream.", fusion);
    expect(unknown).not.toContain("pr-ref");
  });

  it("does not fire on the things that merely look like a PR mention", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    for (const src of [
      "the colour is #123456 in both themes", // 6+ digits: never a mention
      "em dash entity &#8212; here",
      "issue ##12 double hash",
      "`#5528` stays a code chip",
      "    #5528 in an indented code block",
      "# 5528 is a heading",
    ]) {
      expect(renderMarkdown(src, fusion)).not.toContain("pr-ref");
    }
  });

  it("keeps a short number that only has its digits to go on as prose", () => {
    setKnownRepos([{ id: "backstage", ghRepo: "tellahq/backstage" }]);
    const backstage = { repo: "backstage" };
    for (const src of [
      "step #3 is the tricky one",
      "take #2 of the recording",
      "stream #0 carries the audio",
      "the border reads #333 in both themes",
      "that page ranks #29 for the term",
    ]) {
      expect(renderMarkdown(src, backstage)).not.toContain("pr-ref");
    }
  });

  it("links a short number the text vouches for, however small", () => {
    setKnownRepos([{ id: "backstage", ghRepo: "tellahq/backstage" }]);
    const backstage = { repo: "backstage" };
    // The word in front of it. The chip stays `#92` — the cue is prose, and
    // the chip already carries a PR icon.
    const cued = renderMarkdown("Landed in PR #92 last night.", backstage);
    expect(cued).toContain('href="/pr/backstage/92"');
    expect(cued).toContain("PR <a");
    expect(cued).toContain('<span class="pr-ref-label">#92</span>');
    for (const src of ["see PRs #92 and #14", "pr #92", "PR#92"]) {
      expect(renderMarkdown(src, backstage)).toContain('data-pr-number="92"');
    }
    // A qualifier says the same thing, and is the only form that crosses repos.
    expect(renderMarkdown("follows backstage#92 closely", fusion)).toContain(
      'href="/pr/backstage/92"',
    );
    // So does a PR the session list already knows for this repo.
    setKnownPrStates([{ repo: "backstage", number: 92, state: "OPEN" }]);
    expect(renderMarkdown("follows #92 closely", backstage)).toContain(
      'href="/pr/backstage/92"',
    );
  });

  it("does not read a repo id starting with `pr` as the cue", () => {
    setKnownRepos([
      { id: "prisma", ghRepo: "tellahq/prisma" },
      { id: "tella-fusion", ghRepo: "tellahq/tella-fusion" },
    ]);
    // `pr` + `isma` would be a cue plus an unknown qualifier; it is one repo.
    expect(renderMarkdown("prisma#12 is green", fusion)).toContain(
      'href="/pr/prisma/12"',
    );
    // And an unregistered repo stays text rather than borrowing the cue path.
    expect(renderMarkdown("press#12 is upstream", fusion)).not.toContain(
      "pr-ref",
    );
  });

  it("reads an `issue` cue as the issue it names, not a PR", () => {
    setKnownRepos([
      { id: "tella-fusion", ghRepo: "tellahq/tella-fusion" },
      { id: "opensession", ghRepo: "tellahq/opensession" },
    ]);
    const html = renderMarkdown("Tracked in issue #12 for now.", fusion);
    expect(html).toContain('class="issue-ref"');
    expect(html).toContain(
      'href="https://github.com/tellahq/tella-fusion/issues/12"',
    );
    expect(html).toContain('target="_blank"');
    // The cue stays prose and the chip carries the number, like `PR #92`.
    expect(html).toContain("issue <a");
    expect(html).toContain('<span class="issue-ref-label">#12</span>');
    expect(html).not.toContain("pr-ref");
    expect(html).not.toContain("/pr/");
    // Every spelling of the cue, and a four-digit number that would
    // otherwise chip as a PR on its digits alone.
    for (const src of ["Issue #1234", "issues #12 and", "issue#12"]) {
      const out = renderMarkdown(src, fusion);
      expect(out).toContain('data-issue-number="12');
      expect(out).not.toContain("pr-ref");
    }
    // A qualifier picks the repo, same as it does for a PR.
    expect(renderMarkdown("see issue opensession#7", fusion)).toContain(
      'href="https://github.com/tellahq/opensession/issues/7"',
    );
    // Inside an explicit link the mention is that link's text.
    expect(
      renderMarkdown("[issue #12](https://example.com/x)", fusion),
    ).not.toContain("issue-ref");
  });

  it("leaves an issue mention as text when the repo has no GitHub page", () => {
    setKnownRepos([{ id: "local" }]);
    const html = renderMarkdown("issue #1234 is open", { repo: "local" });
    expect(html).not.toContain("issue-ref");
    expect(html).not.toContain("pr-ref");
    expect(html).toContain("issue #1234 is open");
  });

  it("labels a pasted GitHub issue URL as the issue it is", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const url = "https://github.com/tellahq/tella-fusion/issues/12";
    const bare = renderMarkdown(`Filed ${url}.`, fusion);
    expect(bare).toContain('class="issue-ref"');
    expect(bare).toContain('<span class="issue-ref-label">issue #12</span>');
    expect(bare).not.toContain("pr-ref");
    // A labelled link keeps its label.
    const labelled = renderMarkdown(`[the flicker bug](${url})`, fusion);
    expect(labelled).toContain(
      '<span class="issue-ref-label">the flicker bug</span>',
    );
    // An issue in a repo this instance doesn't serve is an ordinary link.
    const foreign = renderMarkdown(
      "https://github.com/vercel/next.js/issues/12",
      fusion,
    );
    expect(foreign).not.toContain("issue-ref");
  });

  it("collapses an issue written twice on one line to one chip", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const url = "https://github.com/tellahq/tella-fusion/issues/12";
    // The cued mention is kept, as the PR form is.
    const cued = renderMarkdown(`issue #12 — ${url}`, fusion);
    expect(cued.match(/class="issue-ref"/g)?.length).toBe(1);
    expect(cued).toContain("issue <a");
    // An uncued mention would chip as a PR, so the URL is the form that stays.
    const uncued = renderMarkdown(
      `#1234 (${url.replace("12", "1234")})`,
      fusion,
    );
    expect(uncued.match(/class="issue-ref"/g)?.length).toBe(1);
    expect(uncued).not.toContain("pr-ref");
    // Cued the other way, both readings show.
    const contradicted = renderMarkdown(`PR #12 — ${url}`, fusion);
    expect(contradicted).toContain('class="pr-ref"');
    expect(contradicted).toContain('class="issue-ref"');
  });

  it("reads mentions as they are actually written in prose", () => {
    // Sentence-final, parenthesised, inside emphasis, at the start of a line,
    // and in a list — all the same reference.
    for (const src of [
      "Shipped in #5528.",
      "Shipped (#5528) yesterday",
      "**#5528** is the one",
      "#5528 is the one",
      "- reverts #5528\n- keeps #42",
    ]) {
      expect(renderMarkdown(src, fusion)).toContain('data-pr-number="');
    }
  });

  it("leaves a URL fragment alone", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "https://github.com/tellahq/tella-fusion/pull/5528#issuecomment-12345",
      fusion,
    );
    expect(html).not.toContain("pr-ref");
  });

  it("turns an explicit GitHub PR link into the same in-app chip", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "[PR #5528](https://github.com/tellahq/tella-fusion/pull/5528)",
      fusion,
    );
    expect(html).toContain('class="pr-ref"');
    expect(html).toContain('href="/pr/tella-fusion/5528"');
    expect(html).toContain('data-pr-gh="tellahq/tella-fusion"');
    expect(html).toContain('<span class="pr-ref-label">PR #5528</span>');
  });

  it("labels a pasted GitHub PR URL without showing the whole URL", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const url = "https://github.com/tellahq/tella-fusion/pull/5528";
    const html = renderMarkdown(`Open ${url}.`, fusion);
    expect(html).toContain('href="/pr/tella-fusion/5528"');
    expect(html).toContain('<span class="pr-ref-label">PR #5528</span>');
    expect(html).not.toContain(`>${url}</a>`);
  });

  it("collapses a qualified mention and its own pasted URL to one chip", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const sources = [
      "## PR **tella-fusion#5832** — https://github.com/tellahq/tella-fusion/pull/5832",
      "tella-fusion#5832 https://github.com/tellahq/tella-fusion/pull/5832",
      "tella-fusion#5832 (https://github.com/tellahq/tella-fusion/pull/5832)",
      "PR #5832: https://github.com/tellahq/tella-fusion/pull/5832",
    ];
    for (const src of sources) {
      const html = renderMarkdown(src, fusion);
      expect(html.match(/class="pr-ref"/g)?.length).toBe(1);
      expect(html).toContain('data-pr-number="5832"');
      expect(html).not.toContain("github.com/tellahq/tella-fusion/pull");
    }
  });

  it("draws only the first mention of a PR as a chip", () => {
    const html = renderMarkdown(
      "#5528 fixes it. **#5832** depends on #5528, and #5528 lands first.",
      fusion,
    );
    expect(html.match(/class="pr-ref"/g)?.length).toBe(2);
    expect(html.match(/class="pr-ref pr-ref-repeat"/g)?.length).toBe(2);
    expect(html.match(/class="pr-ref-icon"/g)?.length).toBe(2);
    expect(html.match(/href="\/pr\/tella-fusion\/5528"/g)?.length).toBe(3);
    // A fresh render starts over: the next message gets its own chip.
    expect(renderMarkdown("Merged #5528.", fusion)).toContain('class="pr-ref"');
  });

  it("links the conversation's own PR plainly, without a chip", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const own = { ...fusion, ownPrs: [{ repo: "tella-fusion", number: 5528 }] };
    const html = renderMarkdown(
      "Fix the checks on PR #5528, then tella-fusion#5528, " +
        "https://github.com/tellahq/tella-fusion/pull/5528 and #5832.",
      own,
    );
    expect(html).toContain(
      '<a href="/pr/tella-fusion/5528" data-pr-repo="tella-fusion" data-pr-number="5528" data-pr-gh="tellahq/tella-fusion"',
    );
    expect(html).toContain("PR <a ");
    expect(html).toContain(">#5528</a>, then <a ");
    expect(html).toContain(">tella-fusion#5528</a>");
    expect(html).not.toMatch(
      /class="pr-ref[^"]*" data-pr-repo="tella-fusion" data-pr-number="5528"/,
    );
    // Any other PR keeps its chip.
    expect(html).toMatch(/class="pr-ref"[^>]*data-pr-number="5832"/);
    // The same text in another conversation still chips.
    expect(renderMarkdown("Fix the checks on PR #5528", fusion)).toMatch(
      /class="pr-ref"[^>]*data-pr-number="5528"/,
    );
  });

  it("keeps two different pull requests as two chips", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "tella-fusion#5832 — https://github.com/tellahq/tella-fusion/pull/5528",
      fusion,
    );
    expect(html.match(/class="pr-ref"/g)?.length).toBe(2);
  });

  it("leaves a mention alone when the URL is a different repo", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "tella-fusion#5832 — https://github.com/vercel/next.js/pull/5832",
      fusion,
    );
    expect(html.match(/class="pr-ref"/g)?.length).toBe(1);
    expect(html).toContain("vercel/next.js/pull/5832");
  });

  it("leaves a code-span mention and its URL alone", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "`tella-fusion#5832`: https://github.com/tellahq/tella-fusion/pull/5832",
      fusion,
    );
    // The code span never chips, so the URL is the only reference that can
    // open anything and has to survive.
    expect(html).toContain("<code>tella-fusion#5832</code>");
    expect(html.match(/class="pr-ref"/g)?.length).toBe(1);
  });

  it("leaves a duplicate inside a code fence verbatim", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "```\ntella-fusion#5832 — https://github.com/tellahq/tella-fusion/pull/5832\n```",
      fusion,
    );
    expect(html).toContain("github.com/tellahq/tella-fusion/pull/5832");
  });

  it("keeps links to unregistered GitHub PRs external", () => {
    setKnownRepos([{ id: "tella-fusion", ghRepo: "tellahq/tella-fusion" }]);
    const html = renderMarkdown(
      "[upstream PR](https://github.com/vercel/next.js/pull/1234)",
      fusion,
    );
    expect(html).not.toContain("pr-ref");
    expect(html).toContain('target="_blank"');
  });

  it("renders the same source differently per repo (cache is repo-keyed)", () => {
    const src = "Landed #4242.";
    expect(renderMarkdown(src, { repo: "tella-fusion" })).toContain(
      'href="/pr/tella-fusion/4242"',
    );
    expect(renderMarkdown(src, { repo: "opensession" })).toContain(
      'href="/pr/opensession/4242"',
    );
  });
});

describe("renderMarkdown commit references", () => {
  const os = { repo: "opensession" };
  const withGithub = () =>
    setKnownRepos([{ id: "opensession", ghRepo: "tellahq/opensession" }]);

  it("turns a sha codespan into a hoverable reference", () => {
    withGithub();
    const html = renderMarkdown(
      "This is reverting `4ed1ef09` + `437cba77`.",
      os,
    );
    expect(html).toContain('class="commit-ref"');
    expect(html).toContain('data-commit-sha="4ed1ef09"');
    expect(html).toContain('data-commit-sha="437cba77"');
    expect(html).toContain('data-commit-repo="opensession"');
    expect(html).toContain(
      'href="https://github.com/tellahq/opensession/commit/4ed1ef09"',
    );
    expect(html).toContain(">4ed1ef09</a>");
    // Not a chip: the sha keeps the shape it was written in.
    expect(html).not.toContain("commit-ref-icon");
  });

  it("reads a full sha and an upper-case one", () => {
    withGithub();
    const full = "a".repeat(39) + "1";
    expect(renderMarkdown(`Pinned at \`${full}\`.`, os)).toContain(
      `data-commit-sha="${full}"`,
    );
    expect(renderMarkdown("Pinned at `4ED1EF09`.", os)).toContain(
      'data-commit-sha="4ed1ef09"',
    );
  });

  it("links a bare sha a cue word vouches for, keeping the cue as prose", () => {
    withGithub();
    const html = renderMarkdown("Fixed in commit 4ed1ef09 last night.", os);
    expect(html).toContain("commit <a");
    expect(html).toContain('data-commit-sha="4ed1ef09"');
    for (const src of ["commits 4ed1ef09 and 437cba77", "sha 4ed1ef09"]) {
      expect(renderMarkdown(src, os)).toContain('data-commit-sha="4ed1ef09"');
    }
  });

  it("leaves bare hex in prose alone", () => {
    withGithub();
    // Measured at 18% real commits, against 98% for the codespan form: prose
    // is full of ids, hashes and timestamps that are hex by accident.
    const html = renderMarkdown("The id 4ed1ef09 came back from the API.", os);
    expect(html).not.toContain("commit-ref");
    expect(html).toContain("4ed1ef09");
    expect(renderMarkdown("precommit 4ed1ef09 hook", os)).not.toContain(
      "commit-ref",
    );
  });

  it("does not fire on the things that merely look like a sha", () => {
    withGithub();
    for (const src of [
      "`1786042878` is epoch milliseconds", // all digits: a number, not a sha
      "`3625732127` names the CI run",
      "`f6f8fa` is the code well fill", // 6 hex: a colour
      "`120a8d94363c2d90b7b92710f58cf9ce` is an md5", // 32 hex: never a commit
      "`b43e9281b96037e3` is a 16-hex id",
      "`4ed1ef09g` is not hex at all",
    ]) {
      const html = renderMarkdown(src, os);
      expect(html).not.toContain("commit-ref");
      // and it still renders as the code it was written as
      expect(html).toContain("<code>");
    }
  });

  it("stays plain when the caller renders without a repo", () => {
    withGithub();
    const html = renderMarkdown("This is reverting `4ed1ef09`.");
    expect(html).not.toContain("commit-ref");
    expect(html).toContain("<code>4ed1ef09</code>");
  });

  it("is a focusable term, not a dead link, without a GitHub name", () => {
    setKnownRepos([{ id: "opensession" }]);
    const html = renderMarkdown("Reverting `4ed1ef09`.", os);
    expect(html).toContain('<span class="commit-ref"');
    expect(html).toContain('tabindex="0"');
    expect(html).not.toContain("href=");
  });

  it("turns a pasted GitHub commit URL into the same reference", () => {
    withGithub();
    const url =
      "https://github.com/tellahq/opensession/commit/4ed1ef09aa11bb22cc33dd44ee55ff6600778899";
    const html = renderMarkdown(url, os);
    expect(html).toContain('class="commit-ref"');
    expect(html).toContain(">4ed1ef09</a>");
    // A labelled link is the author's prose and keeps its words.
    const labelled = renderMarkdown(`[the revert](${url})`, os);
    expect(labelled).not.toContain("commit-ref");
    expect(labelled).toContain("the revert");
    // Another org's commit is not ours to resolve.
    expect(
      renderMarkdown("https://github.com/vercel/next.js/commit/4ed1ef09", os),
    ).not.toContain("commit-ref");
  });

  it("degrades inside an explicit link instead of nesting anchors", () => {
    withGithub();
    const html = renderMarkdown("[see `4ed1ef09`](https://example.com/x)", os);
    expect(html).not.toContain("commit-ref");
    expect(html).toContain("<code>4ed1ef09</code>");
    expect(html).toContain('href="https://example.com/x"');
    // The same guard covers the chips the codespan renderer makes.
    const session = renderMarkdown(
      "[the worker](https://example.com/x) and `bks-019f24b5-f31d-7000-a48f-31a9e829c4ae`",
      os,
    );
    expect(session).toContain("session-link");
    expect(
      renderMarkdown(
        "[worker `bks-019f24b5-f31d-7000-a48f-31a9e829c4ae`](https://example.com/x)",
        os,
      ),
    ).not.toContain("session-link");
  });
});

describe("renderMarkdown strikethrough (double-tilde only)", () => {
  it("does not strike through single tildes in code-ish content", () => {
    // ReScript labeled args, approximate numbers, home paths — all bare tildes.
    for (const src of [
      "updateUpdatedAt(~storyID=query.id, ~sceneID=scene.id)",
      "call foo(~storyID) then bar(~sceneID) next",
      "That leaves ~352 across ~165 files",
      "edit ~/.config and ~/.bashrc",
    ]) {
      expect(renderMarkdown(src)).not.toContain("<del>");
    }
  });

  it("still renders real ~~strikethrough~~", () => {
    expect(renderMarkdown("this is ~~struck~~ text")).toContain(
      "<del>struck</del>",
    );
  });
});

describe("renderPrCommentMarkdown GitHub details", () => {
  it("renders collapsible reviews and subtext", () => {
    const html =
      renderPrCommentMarkdown(`<details> <summary>Outdated review</summary>
**Ada review** · request changes

<sub>Reviewed 3147253 · open session</sub>
</details>`);

    expect(html).toContain('<details class="md-details">');
    expect(html).toContain("<summary>Outdated review</summary>");
    expect(html).toContain("<strong>Ada review</strong>");
    expect(html).toContain("<sub>Reviewed 3147253 · open session</sub>");
  });

  it("continues to escape untrusted HTML", () => {
    const html = renderPrCommentMarkdown(
      "<details><summary>Safe</summary><script>alert(1)</script></details>",
    );
    expect(html).toContain('<details class="md-details">');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("still builds the card when the tags carry attributes", () => {
    const html = renderPrCommentMarkdown(
      '<details open><summary class="x">Logs</summary>\n\nfirst\n\nsecond\n</details>',
    );
    expect(html).toContain('<details class="md-details" open>');
    expect(html).toContain("<summary>Logs</summary>");
    expect(html).toContain('<div class="md-details-body">');
    expect(html).toContain("<p>first</p>");
    // One card, not a summary followed by loose paragraphs.
    expect(html.match(/<details/g)?.length).toBe(1);
  });

  it("gives a nested details its own card", () => {
    const html = renderPrCommentMarkdown(
      "<details><summary>Outer</summary>\n\nbefore\n\n<details><summary>Inner</summary>\n\ninside\n</details>\n</details>",
    );
    expect(html.match(/<details class="md-details">/g)?.length).toBe(2);
    expect(html).toContain("<summary>Inner</summary>");
    // Balanced: every card closes.
    expect(html.match(/<details/g)?.length).toBe(
      html.match(/<\/details>/g)?.length,
    );
  });

  it("keeps a placeholder-looking comment intact", () => {
    const html = renderPrCommentMarkdown(
      "OPENSESSIONDETAILSTOKEN0END\n\n<details><summary>S</summary>\n\nbody\n</details>",
    );
    expect(html).toContain("OPENSESSIONDETAILSTOKEN0END");
    expect(html).toContain("<summary>S</summary>");
    expect(html).toContain("<p>body</p>");
  });

  it("drops the attributes a tag is not allowed to keep", () => {
    const html = renderPrCommentMarkdown(
      '<details open onclick="alert(1)"><summary>Unsafe</summary>Body</details>',
    );
    expect(html).toContain('<details class="md-details" open>');
    expect(html).not.toContain("onclick");
  });
});

describe("renderPrCommentMarkdown bot markup", () => {
  // Vercel writes the project avatar as raw HTML inside a markdown table cell,
  // which markdown has no syntax for.
  const row =
    '| <a href="https://vercel.com/tella/internal"><sup><img src="https://vercel.com/api/www/avatar?projectId=prj_x&teamId=team_y&s=32" width="16" height="16" align="middle" alt="" /></sup></a> [internal](https://vercel.com/tella/internal) | Ready |';
  const table = `| Project | Deployment |\n| :--- | :--- |\n${row}`;

  it("renders the avatar link instead of showing its tags", () => {
    const html = renderPrCommentMarkdown(table);
    expect(html).toContain('<sup><img src="https://vercel.com/api/www/avatar');
    expect(html).toContain('<a href="https://vercel.com/tella/internal"');
    expect(html).not.toContain("&lt;a href");
    expect(html).not.toContain("&lt;sup&gt;");
  });

  it("renders Vercel's relative timestamp instead of showing its tags", () => {
    const html = renderPrCommentMarkdown(
      '| Updated |\n| :--- |\n| <relative-time datetime="2026-09-01T09:52:50.595Z">Sep 1, 2026 9:52am UTC</relative-time> |',
    );
    expect(html).toContain(
      '<relative-time datetime="2026-09-01T09:52:50.595Z">Sep 1, 2026 9:52am UTC</relative-time>',
    );
    expect(html).not.toContain("&lt;relative-time");
  });

  it("opens a hand-written link in a new tab", () => {
    expect(renderPrCommentMarkdown(table)).toContain(
      '<a href="https://vercel.com/tella/internal" target="_blank" rel="noopener noreferrer">',
    );
  });

  it("leaves session markdown escaping alone", () => {
    // The sanitizer is asked for per call, so a transcript rendered right
    // after a PR comment still escapes its raw HTML.
    renderPrCommentMarkdown("<kbd>K</kbd>");
    expect(renderMarkdown("<kbd>K</kbd>")).toContain("&lt;kbd&gt;");
  });
});

/**
 * The markup with its StyleX classes taken out (the test build names them
 * `<file>__styles.<key>`), leaving the hook classes and the structure.
 */
function withoutStylex(html: string): string {
  return html.replace(/ class="([^"]*)"/g, (_, classes: string) => {
    const hooks = classes
      .split(" ")
      .filter((name) => name && !name.includes("__styles."));
    return hooks.length ? ` class="${hooks.join(" ")}"` : "";
  });
}

describe("renderMarkdown callouts", () => {
  it("renders a GitHub admonition as a titled callout", () => {
    const html = withoutStylex(
      renderMarkdown("> [!NOTE]\n> Body with **bold**."),
    );
    expect(html).toContain(
      '<div class="md-callout md-callout-note"><span><svg',
    );
    expect(html).toContain('stroke-width="2"');
    expect(html).toContain('<div class="md-callout-body"><div>Note</div>');
    expect(html).toContain("<p>Body with <strong>bold</strong>.</p>");
    expect(html).not.toContain("[!NOTE]");
    expect(html).not.toContain("<blockquote>");
  });

  it("knows every kind, in any case", () => {
    for (const [marker, kind, title] of [
      ["[!TIP]", "tip", "Tip"],
      ["[!IMPORTANT]", "important", "Important"],
      ["[!Warning]", "warning", "Warning"],
      ["[!caution]", "caution", "Caution"],
    ]) {
      const html = withoutStylex(renderMarkdown(`> ${marker}\n> Text`));
      expect(html).toContain(`md-callout-${kind}"`);
      expect(html).toContain(
        `<div class="md-callout-body"><div>${title}</div>`,
      );
      expect(html).toContain("<p>Text</p>");
    }
  });

  it("keeps the body as ordinary markdown, lists included", () => {
    const html = renderMarkdown(
      "> [!WARNING]\n> First line.\n>\n> - one\n> - two\n>\n> ```ts\n> x\n> ```",
    );
    expect(html).toContain("<p>First line.</p>");
    expect(html).toContain("<li>one</li>");
    expect(html).toContain('<code class="language-ts">x');
  });

  it("renders a marker with no body as just the title", () => {
    const html = withoutStylex(renderMarkdown("> [!TIP]"));
    expect(html).toBe(
      '<div class="md-callout md-callout-tip"><span>' +
        html.slice(
          html.indexOf("<svg"),
          html.indexOf("</svg>") + "</svg>".length,
        ) +
        '</span><div class="md-callout-body"><div>Tip</div></div></div>\n',
    );
  });

  it("renders a body that starts on the marker line with a list", () => {
    const html = renderMarkdown("> [!NOTE]\n> - a\n> - b");
    expect(html).toContain("<li>a</li>");
    expect(html).not.toContain("<p></p>");
  });

  it("leaves ordinary blockquotes alone", () => {
    expect(renderMarkdown("> Just a quote")).toBe(
      "<blockquote>\n<p>Just a quote</p>\n</blockquote>\n",
    );
    // The marker has to be the whole first line, as on GitHub.
    const inline = renderMarkdown("> [!NOTE] inline text\n> more");
    expect(inline).toContain("<blockquote>");
    expect(inline).toContain("[!NOTE] inline text");
    expect(inline).not.toContain("md-callout");
    // Nor is a marker anywhere but first.
    const late = renderMarkdown("> Intro\n>\n> [!NOTE]\n> more");
    expect(late).toContain("<blockquote>");
    expect(late).not.toContain("md-callout");
    // An unknown kind is prose.
    expect(renderMarkdown("> [!DANGER]\n> x")).not.toContain("md-callout");
  });

  it("renders inside PR prose, with the sanitizer still on the body", () => {
    const html = renderPrCommentMarkdown(
      "> [!IMPORTANT]\n> Press <kbd>K</kbd> <script>alert(1)</script>",
    );
    expect(html).toContain("md-callout-important");
    expect(html).toContain("<kbd>K</kbd>");
    expect(html).not.toContain("<script>");
  });

  it("escapes raw HTML in a transcript callout", () => {
    const html = renderMarkdown("> [!CAUTION]\n> <b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});

describe("renderMarkdown @-mentions", () => {
  // The roster is module state, so publish it once for this block. The
  // renderer's cache is keyed on the source text, and setKnownPeople clears
  // it, so this cannot leak a stale render into the assertions below.
  beforeAll(() => {
    setKnownPeople([
      { name: "Kent", github: "kentdebruin" },
      { name: "Nolan" },
    ]);
  });

  const persons = (html: string) =>
    [...html.matchAll(/data-person="([^"]+)"/g)].map((m) => m[1]);

  it("renders a roster name as that person's chip", () => {
    const html = renderMarkdown("@Kent can you look?");
    expect(persons(html)).toEqual(["Kent"]);
    expect(html).toContain("https://github.com/kentdebruin.png");
  });

  it("falls back to an initial for somebody with no GitHub login", () => {
    const html = renderMarkdown("@Nolan too");
    expect(persons(html)).toEqual(["Nolan"]);
    expect(html).toContain("person-chip-initial");
    expect(html).not.toContain('<img class="person-chip-face"');
  });

  it("matches case-insensitively and reports the roster spelling", () => {
    expect(persons(renderMarkdown("@kent"))).toEqual(["Kent"]);
  });

  it("leaves trailing punctuation in the sentence", () => {
    const html = renderMarkdown("ping @Kent, please");
    expect(persons(html)).toEqual(["Kent"]);
    expect(html).toContain(", please");
  });

  it("does not fire on the things that merely look like a mention", () => {
    // An email address, another service's handle, quoted CSS, a name nobody
    // has. Turning any of these into a person invents a teammate.
    for (const src of [
      "mail me@example.com",
      "@media (hover: hover)",
      "@nobody here",
      "`@Kent` in code",
    ])
      expect(persons(renderMarkdown(src))).toEqual([]);
  });

  it("still links an email while chipping a real mention beside it", () => {
    const html = renderMarkdown("mail alex@example.com and tag @Kent");
    expect(persons(html)).toEqual(["Kent"]);
    expect(html).toContain('href="mailto:alex@example.com"');
  });

  it("mentions nobody once the roster is empty", () => {
    setKnownPeople([]);
    expect(persons(renderMarkdown("@Kent"))).toEqual([]);
  });
});

describe("GitHub user-attachment media", () => {
  const id = "d087b2cd-9724-4d3d-8b0e-8c25700395e1";
  const url = `https://github.com/user-attachments/assets/${id}`;
  const proxied = `/gh-asset/${id}?repo=opensession`;

  it("proxies image syntax through /gh-asset", () => {
    const html = renderPrCommentMarkdown(`![shot](${url})`, {
      repo: "opensession",
    });
    expect(html).toContain(`<img class="md-image" src="${proxied}"`);
    expect(html).toContain(`<a href="${proxied}"`);
  });

  it("renders a bare attachment URL as an inline video on PR surfaces", () => {
    const html = renderPrCommentMarkdown(url, { repo: "opensession" });
    expect(html).toContain(`<video class="md-video" src="${proxied}"`);
  });

  it("keeps a labelled link a link, pointed at the proxy", () => {
    const html = renderPrCommentMarkdown(`[demo](${url})`, {
      repo: "opensession",
    });
    expect(html).toContain(`<a href="${proxied}"`);
    expect(html).toContain(">demo</a>");
    expect(html).not.toContain("<video");
  });

  it("rewrites an expired signed URL onto the same proxy", () => {
    const signed = `https://private-user-images.githubusercontent.com/213769834/636480332-${id}.png?jwt=eyJ0`;
    const html = renderPrCommentMarkdown(`![shot](${signed})`, {
      repo: "opensession",
    });
    expect(html).toContain(`src="${proxied}"`);
  });

  it("leaves the URL alone without a repo to authorize through", () => {
    const html = renderPrCommentMarkdown(`![shot](${url})`);
    expect(html).toContain(`src="${url}"`);
  });

  it("links rather than video-ifies a bare attachment URL in transcript prose", () => {
    const html = renderMarkdown(url, { repo: "opensession" });
    expect(html).not.toContain("<video");
    expect(html).toContain(`<a href="${proxied}"`);
  });
});

describe("renderMarkdown hex colour codespans", () => {
  it("puts a swatch chip before a six or eight digit hex codespan", () => {
    expect(withoutStylex(renderMarkdown("Use `#FF0080` here."))).toContain(
      '<code><span class="md-color-chip" style="background:#ff0080"></span>#FF0080</code>',
    );
    expect(renderMarkdown("`#ff0080cc`")).toContain(
      'style="background:#ff0080cc"></span>#ff0080cc</code>',
    );
  });

  it("leaves short hashes and anything that is not exactly a hex alone", () => {
    for (const span of [
      "#123",
      "#abcd",
      "#5528",
      "#ff0080 brand",
      "#ff0080;",
      "gg0080",
      "#ff008",
    ]) {
      const html = renderMarkdown(`See \`${span}\`.`);
      expect(html).not.toContain("md-color-chip");
      expect(html).toContain(`<code>${span}</code>`);
    }
  });

  it("never lets raw span text reach the style attribute", () => {
    const html = renderMarkdown('`#ff0080" onmouseover="x`');
    expect(html).not.toContain("md-color-chip");
    expect(html).not.toContain("style=");
    expect(html).toContain("<code>#ff0080&quot; onmouseover=&quot;x</code>");
  });
});

describe("renderMarkdown math", () => {
  it("emits an inline placeholder carrying the escaped source", () => {
    const html = withoutStylex(renderMarkdown("The area is $\\pi r^2$ here."));
    expect(html).toContain(
      '<span class="md-math" data-math="\\pi r^2">$\\pi r^2$</span>',
    );
  });

  it("typesets a one-line $$...$$ as display math", () => {
    const html = renderMarkdown("Then $$E = mc^2$$ follows.");
    expect(html).toContain('data-display="" data-math="E = mc^2"');
  });

  it("turns a $$ block on its own lines into a math fence", () => {
    const html = renderMarkdown("Before\n$$\n\\sum_{i=1}^n i\n$$\nAfter");
    expect(html).toContain(
      '<pre><code class="language-math">\\sum_{i=1}^n i\n</code></pre>',
    );
    expect(html).toContain("<p>Before</p>");
    expect(html).toContain("<p>After</p>");
    expect(html).not.toContain("md-math");
  });

  it("leaves a ```math fence as the fence the upgrader claims", () => {
    const html = renderMarkdown("```math\nx^2\n```");
    expect(html).toContain('<code class="language-math">x^2\n</code>');
  });

  it("keeps prices as prose", () => {
    for (const prose of [
      "It costs $1.84 today.",
      "Between $5 to $10 each.",
      "Pay $5, $10 or $20.",
      "A range of $5-$10.",
      "It costs $3",
      "Roughly $5 and up to $10 more",
    ]) {
      const html = renderMarkdown(prose);
      expect(html).not.toContain("md-math");
      expect(html).toContain("$");
    }
  });

  it("never matches across lines or inside code", () => {
    expect(renderMarkdown("costs $5\nand $10")).not.toContain("md-math");
    expect(renderMarkdown("run `echo $x$`")).toContain("<code>echo $x$</code>");
    expect(renderMarkdown("```sh\necho $x$\n```")).not.toContain("md-math");
    const fenced = renderMarkdown("```txt\n$$\nx\n$$\n```");
    expect(fenced).toContain('class="language-txt"');
    expect(fenced).not.toContain("language-math");
  });

  it("escapes a dollar written as \\$", () => {
    const html = renderMarkdown("costs \\$x\\$ now");
    expect(html).not.toContain("md-math");
    expect(html).toContain("$x$");
  });
});

describe("session media placed in the body", () => {
  const shot = "/media?path=%2Ftmp%2Fshot.png";
  const clip = "/media?path=%2Ftmp%2Fclip.mp4";

  it("renders a paragraph that is one /media image as a captioned figure", () => {
    const html = renderMarkdown(
      `## Proof\n\n![The login page](${shot})\n\nDone.`,
    );
    expect(html).toContain(
      `<figure class="md-figure"><a href="${shot}" target="_blank" rel="noopener noreferrer" class="md-image-link">` +
        `<img class="md-image" src="${shot}" alt="The login page" loading="lazy" /></a>` +
        `<figcaption class="md-figcaption">The login page</figcaption></figure>`,
    );
    expect(html).toContain("<p>Done.</p>");
    expect(html).not.toContain(`<p><a href="${shot}"`);
  });

  it("lays out a run of /media images as a grid of figures", () => {
    const other = "/media?path=%2Ftmp%2Fother.png";
    const html = renderMarkdown(
      `### Sign-in\n\n![One](${shot})\n\n![Two](${other})\n\n![](${shot})\n\n### Home\n\n![Solo](${other})`,
    );
    const grids = html.match(/<div class="md-figure-grid">/g) ?? [];
    expect(grids).toHaveLength(1);
    const grid = html.slice(
      html.indexOf('<div class="md-figure-grid">'),
      html.indexOf("<h3", html.indexOf("md-figure-grid")),
    );
    expect(grid.match(/<figure class="md-figure">/g)).toHaveLength(3);
    expect(grid).toContain(
      '<figcaption class="md-figcaption">Two</figcaption>',
    );
    // A lone image after the heading stays a full-width figure.
    expect(html).toMatch(/<\/h3>\n?<figure class="md-figure">.*Solo/s);
  });

  it("ends an image grid at prose or a video", () => {
    const html = renderMarkdown(
      `![A](${shot})\n\nBetween.\n\n![B](${shot})\n\n![C](${clip})`,
    );
    expect(html).not.toContain("md-figure-grid");
  });

  it("leaves the caption off when the alt is empty", () => {
    const html = renderMarkdown(`![](${shot})`);
    expect(html).toContain('<figure class="md-figure">');
    expect(html).not.toContain("figcaption");
  });

  it("plays a /media video in the figure with an expand button", () => {
    const html = renderMarkdown(`![The whole flow](${clip})`);
    expect(html).toContain(
      `<figure class="md-figure"><div class="md-video-wrap"><video class="md-video" src="${clip}" controls playsinline preload="metadata"></video>` +
        `<button type="button" class="md-video-expand" data-md-expand="video"`,
    );
    expect(html).toContain(
      '<figcaption class="md-figcaption">The whole flow</figcaption>',
    );
  });

  it("keeps any other image, and an image beside text, inline", () => {
    expect(renderMarkdown("![shot](https://example.com/a.png)")).toContain(
      '<p><a href="https://example.com/a.png"',
    );
    expect(renderMarkdown(`See ![x](${shot})`)).toContain("<p>See <a href");
  });
});

describe("Tella video links", () => {
  const pretty = "https://www.tella.tv/video/my-demo-3592";
  const player = "https://www.tella.tv/video/my-demo-3592/embed";
  const frame =
    `<iframe class="md-embed-frame" src="${player}" title="Tella video"` +
    ` allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;

  it("frames a pasted link as its player, captioned by the link", () => {
    const html = renderMarkdown(`Here it is.\n\n${pretty}\n\nDone.`);
    expect(html).toContain(
      `<figure class="md-figure">${frame}` +
        `<figcaption class="md-figcaption"><a href="${pretty}" target="_blank" rel="noopener noreferrer">www.tella.tv/video/my-demo-3592</a></figcaption></figure>`,
    );
    expect(html).not.toContain(`<p><a href="${pretty}"`);
    expect(html).toContain("<p>Done.</p>");
  });

  it("captions a labelled link with its label", () => {
    const html = renderMarkdown(`[Watch the demo](${pretty}/view)`);
    expect(html).toContain(frame);
    expect(html).toContain(
      `<figcaption class="md-figcaption"><a href="${pretty}/view" target="_blank" rel="noopener noreferrer">Watch the demo</a></figcaption>`,
    );
  });

  it("keeps a link in a sentence in place and plays it after", () => {
    const html = renderMarkdown(`Recorded at ${pretty}/view for you.`);
    expect(html).toContain(
      `<p>Recorded at <a href="${pretty}/view" target="_blank" rel="noopener noreferrer">${pretty}/view</a> for you.</p>\n` +
        `<figure class="md-figure">${frame}</figure>`,
    );
    expect(html).not.toContain("figcaption");
  });

  it("plays a link from a tight list item inside the item", () => {
    const html = renderMarkdown(`- Demo: ${pretty}\n- Notes`);
    expect(html).toContain(
      `<li>Demo: <a href="${pretty}" target="_blank" rel="noopener noreferrer">${pretty}</a>` +
        `<figure class="md-figure">${frame}</figure>\n</li>`,
    );
    expect(html).toContain("<li>Notes</li>");
  });

  it("plays each video once however often it is linked", () => {
    const html = renderMarkdown(
      `See ${pretty} and again ${pretty}/view, plus https://www.tella.tv/video/other-1/view.\n\n` +
        `- Again: ${pretty}/embed?title=0\n\n${pretty}`,
    );
    expect(html.split("<iframe").length - 1).toBe(2);
    expect(html.indexOf(player)).toBeLessThan(
      html.indexOf("https://www.tella.tv/video/other-1/embed"),
    );
    // The repeats stay links, the last one a plain paragraph.
    expect(html).toContain(`<li>Again: <a href="${pretty}/embed?title=0"`);
    expect(html).toContain(`<p><a href="${pretty}"`);
  });

  it("starts each message afresh", () => {
    renderMarkdown(`${pretty}?x=1`);
    expect(renderMarkdown(`${pretty}?x=2`)).toContain("<iframe");
  });

  it("leaves other Tella pages and other hosts as links", () => {
    for (const href of [
      "https://www.tella.tv/pricing",
      "https://tella.example/video/x-1",
      "http://www.tella.tv/video/x-1",
    ]) {
      const html = renderMarkdown(href);
      expect(html).not.toContain("<iframe");
      expect(html).toContain(`<p><a href="${href}"`);
    }
  });
});

describe("markdownAffordable", () => {
  const fill = (kb: number, piece: string) => {
    let out = "";
    while (out.length < kb * 1024) out += piece;
    return out;
  };

  it("affords a long report made of short blocks", () => {
    const table = `| # | Title |\n|---|---|\n${fill(
      100,
      "| [#6593](https://github.com/tellahq/tella-fusion/issues/6593) | Popping sound in the **editor** |\n",
    )}`;
    expect(markdownAffordable(table)).toBe(true);
    expect(
      markdownAffordable(
        fill(100, "A paragraph with `code` and _emphasis_.\n\n"),
      ),
    ).toBe(true);
  });

  it("affords a giant fenced block", () => {
    expect(
      markdownAffordable(
        `\`\`\`diff\n${fill(400, "+ const x = 1;\n")}\`\`\`\n`,
      ),
    ).toBe(true);
  });

  it("refuses one huge inline run, even hard-wrapped", () => {
    expect(markdownAffordable(fill(40, "word **bold** `code` "))).toBe(false);
    expect(markdownAffordable(fill(40, "word **bold** `code`\n"))).toBe(false);
    expect(markdownAffordable(`Intro.\n\n${fill(40, '{"id":1},')}`)).toBe(
      false,
    );
  });

  it("skips the lexer for anything within one run's budget", () => {
    expect(markdownAffordable(fill(30, "x"))).toBe(true);
  });

  it("refuses past the whole-document ceiling", () => {
    expect(markdownAffordable(fill(600, "- item\n"))).toBe(false);
  });
});

describe("renderMarkdown tables", () => {
  it("marks the columns that hold prose, counting link labels not URLs", () => {
    const html = renderMarkdown(
      "| PR | What it does | Status |\n|---|---|---|\n" +
        "| [#412](https://github.com/acme/web/pull/412) | Fixes the login redirect loop | Merged |\n" +
        "| [#415](https://github.com/acme/web/pull/415) | CSV export | Draft |\n",
    );
    const cells = html.match(/<t[dh](?: [^>]*)?>/g);
    expect(cells).toEqual([
      "<th>",
      '<th class="md-prose-cell">',
      "<th>",
      "<td>",
      '<td class="md-prose-cell">',
      "<td>",
      "<td>",
      '<td class="md-prose-cell">',
      "<td>",
    ]);
  });
});
