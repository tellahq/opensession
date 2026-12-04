import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { docs } from "../../server/docs/client";
import {
  dispatchRunRpc,
  registerInteractiveMcpBuilder,
  registerRunToken,
  unregisterRunToken,
} from "../../server/run-rpc";
import { createDocsMcpServer, docsPagePath } from "./docs-tools";

describe("docs tools", () => {
  test("a page path is spelled as the service spells it", () => {
    // A read and a write of one page key the agent's merge base alike.
    expect(docsPagePath("./Roadmap")).toBe("Roadmap.md");
    expect(docsPagePath("/Plans/./Q1.md")).toBe("Plans/Q1.md");
    expect(docsPagePath(" Roadmap ")).toBe("Roadmap.md");
    expect(() => docsPagePath("../user-ada/Pay")).toThrow("not a page path");
  });
});

/**
 * The tools as a run on a runner reaches them: every call goes through
 * `dispatchRunRpc`, which builds a new server for it. What a read left
 * behind must still be there for the write that follows.
 */
describe("docs tools over the runner RPC", () => {
  const TOKEN = "docs-tools-test-token";
  const previousDir = process.env.OPENSESSION_DOCS_DIR;
  let base = "";

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "docs-tools-"));
    process.env.OPENSESSION_DOCS_DIR = base;
    registerInteractiveMcpBuilder((sessionId, user) => ({
      "opensession-docs": createDocsMcpServer({ sessionId, user }),
    }));
  });

  afterAll(async () => {
    if (previousDir === undefined) delete process.env.OPENSESSION_DOCS_DIR;
    else process.env.OPENSESSION_DOCS_DIR = previousDir;
    await rm(base, { recursive: true, force: true });
  });

  /** One tool call from the session's run; the tool's reply text. */
  async function callTool(
    sessionId: string,
    tool: string,
    args: {
      path?: string;
      title?: string;
      markdown?: string;
      create?: boolean;
    },
  ): Promise<string> {
    registerRunToken(TOKEN, { sessionId, user: "Ada" });
    try {
      const dispatched = await dispatchRunRpc("/mcp/call", {
        token: TOKEN,
        server: "opensession-docs",
        tool,
        args,
      });
      if (dispatched.kind !== "call")
        throw new Error(JSON.stringify(dispatched.body));
      const reply = await dispatched.done;
      return JSON.stringify(reply);
    } finally {
      unregisterRunToken(TOKEN);
    }
  }

  test("a write after a read is refused when the page moved in between", async () => {
    await docs.call("createPage", "team", {
      title: "Plan",
      markdown: "Launch in March.\n",
    });
    expect(
      await callTool("s-move", "read_page", { path: "Plan.md" }),
    ).toContain("Launch in March.");
    await docs.call("move", "team", "Plan.md", "Roadmap.md");
    const reply = await callTool("s-move", "write_page", {
      path: "Plan.md",
      markdown: "Launch in April.\n",
    });
    expect(reply).toContain("moved to Roadmap.md");
    // No new page at the old path, and the moved page is as it was. (The
    // worker's answer is awaited here, not inside the matcher: bun's
    // `rejects` waits without letting a worker's message through.)
    const old = await docs.call("read", "team", "Plan.md").then(
      () => "found",
      (error: Error) => error.message,
    );
    expect(old).toBe("Page not found.");
    const moved = await docs.call("read", "team", "Roadmap.md");
    expect(moved.markdown).toBe("Launch in March.\n");
  }, 60_000);

  test("a write after a read keeps what people changed in between", async () => {
    await docs.call("createPage", "team", {
      title: "Notes",
      markdown: "One.\n\nTwo.\n",
    });
    await callTool("s-merge", "read_page", { path: "Notes.md" });
    await docs.call("writePage", "team", "Notes.md", "One.\n\nTwo, by hand.\n");
    const reply = await callTool("s-merge", "write_page", {
      path: "Notes.md",
      markdown: "One, by agent.\n\nTwo.\n",
    });
    expect(reply).toContain("People changed the page since you read it");
    const page = await docs.call("read", "team", "Notes.md");
    expect(page.markdown).toBe("One, by agent.\n\nTwo, by hand.\n");
  }, 60_000);

  test("a write with no read behind it does not replace a page", async () => {
    await docs.call("createPage", "team", {
      title: "Charter",
      markdown: "The first charter.\n",
    });
    // The page this run knew of moved, and another took its path. The run
    // no longer has its read (here: it never had one), so nothing says
    // which page its text was meant for.
    await docs.call("move", "team", "Charter.md", "Charter 2023.md");
    await docs.call("createPage", "team", {
      title: "Charter",
      markdown: "The new charter.\n",
    });
    const reply = await callTool("s-unread", "write_page", {
      path: "Charter.md",
      markdown: "The first charter, revised.\n",
    });
    expect(reply).toContain("you have not read it in this session");
    // Nor when it asks for a new page there.
    const made = await callTool("s-unread", "write_page", {
      path: "Charter.md",
      markdown: "The first charter, revised.\n",
      create: true,
    });
    expect(made).toContain("A page is already at this path. Read it");
    const page = await docs.call("read", "team", "Charter.md");
    expect(page.markdown).toBe("The new charter.\n");
    // Once read, it can be written.
    await callTool("s-unread", "read_page", { path: "Charter.md" });
    const again = await callTool("s-unread", "write_page", {
      path: "Charter.md",
      markdown: "The new charter, revised.\n",
    });
    expect(again).toContain("Saved");
    const revised = await docs.call("read", "team", "Charter.md");
    expect(revised.markdown).toBe("The new charter, revised.\n");
  }, 60_000);

  test("a write with no read behind it does not bring back a deleted page", async () => {
    await docs.call("createPage", "team", {
      title: "Retro",
      markdown: "What went well.\n",
    });
    // The run's read is gone (here: it never had one) and the page was
    // deleted meanwhile. Its update is not a request for a new page.
    await docs.call("remove", "team", "Retro.md");
    const reply = await callTool("s-stale", "write_page", {
      path: "Retro.md",
      markdown: "What went well, revised.\n",
    });
    expect(reply).toContain("you have not read it in this session");
    const gone = await docs.call("read", "team", "Retro.md").then(
      () => "found",
      (error: Error) => error.message,
    );
    expect(gone).toBe("Page not found.");
    // Asked for by name, a new page is made there.
    const made = await callTool("s-stale", "write_page", {
      path: "Retro.md",
      markdown: "A new retro.\n",
      create: true,
    });
    expect(made).toContain("Saved");
    const page = await docs.call("read", "team", "Retro.md");
    expect(page.markdown).toBe("A new retro.\n");
  }, 60_000);

  test("one session's read is not another's", async () => {
    await docs.call("createPage", "team", {
      title: "Brief",
      markdown: "First.\n",
    });
    await callTool("s-one", "read_page", { path: "Brief.md" });
    await docs.call("move", "team", "Brief.md", "Brief 2.md");
    // This session never read the page: it can only make one at the path.
    const reply = await callTool("s-two", "write_page", {
      path: "Brief.md",
      markdown: "Fresh.\n",
      create: true,
    });
    expect(reply).toContain("Saved");
    const page = await docs.call("read", "team", "Brief.md");
    expect(page.markdown).toBe("Fresh.\n");
  }, 60_000);
});
