import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderRoadmap } from "../agents/slack/roadmap-tools";
import {
  ideaDemand,
  ideaSessionPrompt,
  initiativeSessionPrompt,
  rankIdeas,
  productsForRepos,
  roadmapContextNote,
} from "../shared/roadmap";
import {
  createInitiative,
  createProduct,
  deleteInitiative,
  deleteProduct,
  getRoadmap,
  linkWork,
  postInitiativeUpdate,
  setDirection,
  suggestIdea,
  updateIdea,
  updateInitiative,
  updateProduct,
} from "./roadmap";
import {
  __resetRoadmapNotesForTest,
  roadmapNoteForTurn,
} from "./roadmap-context";

let root: string;
let previousRoot: string | undefined;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "roadmap-"));
  previousRoot = process.env.OPENSESSION_STATE_DIR;
  process.env.OPENSESSION_STATE_DIR = root;
  __resetRoadmapNotesForTest();
});
afterEach(async () => {
  if (previousRoot === undefined) delete process.env.OPENSESSION_STATE_DIR;
  else process.env.OPENSESSION_STATE_DIR = previousRoot;
  await rm(root, { recursive: true, force: true });
});

describe("roadmap store", () => {
  test("starts empty and adds nothing to a prompt", async () => {
    const roadmap = await getRoadmap();
    expect(roadmap.initiatives).toEqual([]);
    expect(roadmapContextNote(roadmap)).toBe("");
    expect(await roadmapNoteForTurn("os-a", [])).toBe("");
  });

  test("initiatives move between horizons and keep their health", async () => {
    const a = await createInitiative(
      { title: "  Faster exports ", horizon: "now", target: "Q1" },
      "Ada",
    );
    expect(a.title).toBe("Faster exports");
    expect(a.createdBy).toBe("Ada");
    const b = await createInitiative({ title: "Teams", horizon: "bogus" });
    expect(b.horizon).toBe("next");

    await postInitiativeUpdate(a.id, { text: "Half done", health: "at-risk" });
    const moved = await updateInitiative(a.id, { horizon: "done" });
    expect(moved.completedAt).toBeDefined();
    expect(moved.health).toBe("at-risk");
    const roadmap = await getRoadmap();
    expect(roadmap.initiatives.map((i) => i.id)).toEqual([b.id, a.id]);
    expect(roadmap.initiatives[1]!.updates[0]!.text).toBe("Half done");

    await expect(createInitiative({ title: " " })).rejects.toThrow("title");
    await expect(updateInitiative("ini-nope", {})).rejects.toThrow("unknown");
  });

  test("a repeated ask lands on the same idea and adds to its demand", async () => {
    const first = await suggestIdea({
      title: "Export as GIF",
      signal: { source: "customer", text: "Can I get a GIF?", who: "Acme" },
    });
    expect(first.merged).toBe(false);
    const again = await suggestIdea({
      title: "export as gif!",
      signal: { source: "customer", text: "GIF please", who: "acme" },
    });
    expect(again.merged).toBe(true);
    expect(again.idea.id).toBe(first.idea.id);
    // Same asker twice is one ask.
    expect(ideaDemand(again.idea)).toBe(1);
    const byId = await suggestIdea({
      ideaId: first.idea.id,
      signal: { source: "team", text: "Sales keeps hearing this", who: "Bo" },
    });
    expect(ideaDemand(byId.idea)).toBe(2);
    expect((await getRoadmap()).ideas).toHaveLength(1);

    const other = await suggestIdea({
      title: "Dark mode",
      signal: { source: "agent", text: "x" },
    });
    expect(rankIdeas([other.idea, byId.idea])[0]!.id).toBe(first.idea.id);
  });

  test("links keep only http(s) URLs and recognise pull requests", async () => {
    const i = await createInitiative({ title: "Plan" });
    const pr = await linkWork(i.id, {
      url: "https://github.com/acme/app/pull/12",
    });
    expect(pr.kind).toBe("pr");
    const session = await linkWork(i.id, { sessionId: "os-1", title: "Spike" });
    expect(session.kind).toBe("session");
    const same = await linkWork(i.id, { sessionId: "os-1" });
    expect(same.id).toBe(session.id);
    await expect(
      linkWork(i.id, { url: "javascript:alert(1)" }),
    ).rejects.toThrow("http");
    const idea = await suggestIdea({
      title: "Thing",
      signal: { source: "customer", text: "t", url: "javascript:alert(1)" },
    });
    expect(idea.idea.signals[0]!.url).toBeUndefined();
  });

  test("planning an idea, and deleting its initiative, keep both in step", async () => {
    const i = await createInitiative({ title: "Sharing" });
    const { idea } = await suggestIdea({ title: "Share links" });
    const planned = await updateIdea(idea.id, { initiativeId: i.id });
    expect(planned.status).toBe("planned");
    await deleteInitiative(i.id);
    const after = (await getRoadmap()).ideas[0]!;
    expect(after.status).toBe("new");
    expect(after.initiativeId).toBeUndefined();
    const dismissed = await updateIdea(idea.id, { status: "dismissed" });
    expect(dismissed.status).toBe("dismissed");
  });
});

describe("roadmap context", () => {
  test("names the direction and the Now and Next initiatives", async () => {
    await setDirection("Make every recording effortless.", "Ada");
    await createInitiative({ title: "Instant edits", horizon: "now" });
    const late = await createInitiative({
      title: "Later bet",
      horizon: "later",
    });
    const risky = await createInitiative({
      title: "AI captions",
      horizon: "next",
    });
    await postInitiativeUpdate(risky.id, { text: "slow", health: "off-track" });
    const note = roadmapContextNote(await getRoadmap());
    expect(note).toContain("Direction: Make every recording effortless.");
    expect(note).toContain("Now: Instant edits");
    expect(note).toContain("Next: AI captions (Off track)");
    expect(note).not.toContain(late.title);
  });

  test("reaches a session once, then again only when it changed", async () => {
    await setDirection("North star");
    expect(await roadmapNoteForTurn("os-a", [])).toContain("North star");
    expect(await roadmapNoteForTurn("os-a", [])).toBe("");
    expect(await roadmapNoteForTurn("os-b", [])).toContain("North star");
    await setDirection("New north star");
    expect(await roadmapNoteForTurn("os-a", [])).toContain("New north star");
  });

  test("session prompts carry the initiative and the evidence", async () => {
    const i = await createInitiative({
      title: 'Say "hi"',
      summary: "Greet people.",
      target: "Q2",
    });
    const { idea } = await suggestIdea({
      title: "Wave",
      problem: "People feel ignored.",
      signal: { source: "customer", text: "Nobody waves", who: "Acme" },
    });
    const prompt = initiativeSessionPrompt(i, [idea]);
    expect(prompt).toContain(`initiative ${i.id}`);
    expect(prompt).toContain(`title="Say 'hi'"`);
    expect(prompt).toContain("- Wave: People feel ignored. (1 ask)");
    expect(ideaSessionPrompt(idea)).toContain("Customer (Acme): Nobody waves");
  });
});

describe("products", () => {
  test("a session reads the company and its own product's plan", async () => {
    await setDirection("One company direction.");
    const video = await createProduct({
      name: "Acme Video",
      repos: ["acme-video-app"],
    });
    const os = await createProduct({
      name: "Open Session",
      repos: ["opensession", "opensession"],
    });
    expect(video.id).toBe("acme-video");
    expect(os.id).toBe("open-session");
    expect(os.repos).toEqual(["opensession"]);
    await expect(createProduct({ name: "acme video" })).rejects.toThrow(
      "already",
    );

    await setDirection("Video that explains itself.", "Ada", "Acme Video");
    await createInitiative({ title: "Shared billing", horizon: "now" });
    await createInitiative({
      title: "Faster exports",
      horizon: "now",
      product: "acme-video",
    });
    await createInitiative({
      title: "Agent factory",
      horizon: "now",
      product: "Open Session",
    });

    const roadmap = await getRoadmap();
    expect(roadmap.direction.text).toBe("One company direction.");
    expect(roadmap.products[0]!.direction.text).toBe(
      "Video that explains itself.",
    );

    const inVideo = roadmapContextNote(
      roadmap,
      productsForRepos(roadmap, ["acme-video-app"]),
    );
    expect(inVideo).toContain("Direction: One company direction.");
    expect(inVideo).toContain("Now: Shared billing");
    expect(inVideo).toContain("Acme Video (product this session works on):");
    expect(inVideo).toContain("Direction: Video that explains itself.");
    expect(inVideo).toContain("Now: Faster exports");
    expect(inVideo).not.toContain("Agent factory");

    // No product's repository: the company level, and the products named.
    const scratch = roadmapContextNote(roadmap, []);
    expect(scratch).toContain("Now: Shared billing");
    expect(scratch).not.toContain("Faster exports");
    expect(scratch).toContain(
      "Products: Acme Video (acme-video), Open Session (open-session)",
    );

    // A session across both products reads both.
    const both = roadmapContextNote(
      roadmap,
      productsForRepos(roadmap, ["acme-video-app", "opensession"]),
    );
    expect(both).toContain("Faster exports");
    expect(both).toContain("Agent factory");

    expect(await roadmapNoteForTurn("os-t", ["acme-video-app"])).toContain(
      "Faster exports",
    );

    const tools = renderRoadmap(roadmap, "acme-video");
    expect(tools).toContain("# Acme Video");
    expect(tools).toContain("Company direction: One company direction.");
    expect(tools).not.toContain("Agent factory");
  });

  test("items follow their product, and fall back to the company", async () => {
    const video = await createProduct({ name: "Acme Video", repos: [] });
    await expect(
      createInitiative({ title: "x", product: "nope" }),
    ).rejects.toThrow("unknown product");
    const i = await createInitiative({
      title: "Exports",
      product: "Acme Video",
    });
    expect(i.product).toBe("acme-video");

    // An idea planned into an initiative takes its product.
    const { idea } = await suggestIdea({ title: "GIF", initiativeId: i.id });
    expect(idea.product).toBe("acme-video");
    const moved = await updateIdea(idea.id, { product: null });
    expect(moved.product).toBeUndefined();
    await updateIdea(idea.id, { product: "acme-video" });

    await updateProduct(video.id, { name: "Acme Clips", repos: ["a", "b"] });
    expect((await getRoadmap()).products[0]).toMatchObject({
      name: "Acme Clips",
      repos: ["a", "b"],
    });

    await deleteProduct(video.id);
    const after = await getRoadmap();
    expect(after.products).toEqual([]);
    expect(after.initiatives[0]!.product).toBeUndefined();
    expect(after.ideas[0]!.product).toBeUndefined();
  });
});
