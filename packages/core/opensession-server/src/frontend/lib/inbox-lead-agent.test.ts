import { expect, test } from "bun:test";

// brand.ts reads the instance blob once at import, so it is set first.
if (typeof window === "undefined") Reflect.set(globalThis, "window", {});
window.__OPENSESSION_INSTANCE__ = { githubBotLogins: ["acme-agent[bot]"] };
const { inboxLeadPerson } = await import("./inbox-lead");

const pr = { type: "pr" as const, id: "acme#1", title: "PR" };
const thread = (actor: string) => ({
  id: "pr:1",
  subject: pr,
  kind: "review_requested" as const,
  reason: "Review requested from you",
  body: "",
  actor,
  url: "/pr/acme/b",
  updatedAt: 0,
  unread: true,
  done: false,
});

test("the instance's own agent wears its picture, under either login form", () => {
  expect(inboxLeadPerson(thread("acme-agent[bot]"), "Me")).toEqual({
    name: "acme-agent[bot]",
    agent: true,
  });
  expect(inboxLeadPerson(thread("app/acme-agent"), "Me")?.agent).toBe(true);
});

test("someone else's bot is still a robot", () => {
  expect(inboxLeadPerson(thread("dependabot[bot]"), "Me")).toEqual({
    name: "dependabot[bot]",
    bot: true,
  });
});
