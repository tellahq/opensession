import { describe, expect, test } from "bun:test";
import type { NotificationThread } from "./api/notifications";
import { inboxLeadPerson } from "./inbox-lead";

const thread = (over: Partial<NotificationThread>): NotificationThread => ({
  id: "session:s1",
  subject: { type: "session", id: "s1", title: "A session" },
  kind: "mention",
  reason: "Ada mentioned you",
  body: "",
  url: "/session/s1",
  updatedAt: 0,
  unread: true,
  done: false,
  ...over,
});

describe("inboxLeadPerson", () => {
  test("uses the actor, as a login on a pull request", () => {
    expect(inboxLeadPerson(thread({ actor: "Ada" }), "Me")).toEqual({
      name: "Ada",
    });
    expect(
      inboxLeadPerson(
        thread({
          actor: "octocat",
          subject: { type: "pr", id: "acme#1", title: "PR" },
        }),
        "Me",
      ),
    ).toEqual({ name: "octocat", login: "octocat" });
  });

  test("an older review request names its author in the body", () => {
    expect(
      inboxLeadPerson(
        thread({
          kind: "review_requested",
          subject: { type: "pr", id: "acme#1", title: "PR" },
          body: "Opened by octocat",
        }),
        "Me",
      ),
    ).toEqual({ name: "octocat", login: "octocat" });
  });

  test("a bot author is a robot, never its app logo", () => {
    const pr = { type: "pr" as const, id: "acme#1", title: "PR" };
    expect(
      inboxLeadPerson(thread({ actor: "acme-agent[bot]", subject: pr }), "Me"),
    ).toEqual({ name: "acme-agent[bot]", bot: true });
    expect(
      inboxLeadPerson(
        thread({
          kind: "review_requested",
          subject: pr,
          body: "Opened by app/acme-agent",
        }),
        "Me",
      ),
    ).toEqual({ name: "app/acme-agent", bot: true });
  });

  test("a reminder is your own, and nobody else is invented", () => {
    expect(
      inboxLeadPerson(
        thread({
          kind: "reminder",
          subject: { type: "reminder", id: "r", title: "R" },
        }),
        "Kent",
      ),
    ).toEqual({ name: "Kent" });
    expect(inboxLeadPerson(thread({ kind: "huddle" }), "Kent")).toBeNull();
  });
});
