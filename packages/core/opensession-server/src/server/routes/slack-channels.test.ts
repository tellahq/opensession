import { describe, expect, test } from "bun:test";
import { defaultSlackChannel } from "./slack-channels";

describe("Slack channel selection", () => {
  test("prefers os regardless of configured order or case", () => {
    expect(
      defaultSlackChannel([
        { id: "C1", name: "product" },
        { id: "C2", name: "Engineering" },
        { id: "C3", name: "OS" },
      ]),
    ).toBe("C3");
  });

  test("falls back to engineering when os is not configured", () => {
    expect(
      defaultSlackChannel([
        { id: "C1", name: "product" },
        { id: "C2", name: "Engineering" },
      ]),
    ).toBe("C2");
  });

  test("falls back to the first configured channel", () => {
    expect(
      defaultSlackChannel([
        { id: "C1", name: "product" },
        { id: "C2", name: "general" },
      ]),
    ).toBe("C1");
    expect(defaultSlackChannel([])).toBeUndefined();
  });
});

describe("Slack files in the Channels place", () => {
  test("proxies only Slack's own file host over https", async () => {
    const { slackFileUrl } = await import("./slack-channels");
    expect(slackFileUrl("https://files.slack.com/files-tmb/T1/a.png")).toBe(
      "https://files.slack.com/files-tmb/T1/a.png",
    );
    expect(slackFileUrl("http://files.slack.com/a.png")).toBeUndefined();
    expect(slackFileUrl("https://example.test/a.png")).toBeUndefined();
    expect(
      slackFileUrl("https://files.slack.com.example.test/a"),
    ).toBeUndefined();
    expect(slackFileUrl(null)).toBeUndefined();
  });

  test("shows images through the proxy and other files as links", async () => {
    const { messageFiles } = await import("./slack-channels");
    const files = messageFiles([
      {
        name: "shot.png",
        mimetype: "image/png",
        thumb_720: "https://files.slack.com/t/shot.png",
        thumb_720_w: 720,
        thumb_720_h: 400,
        permalink: "https://acme.slack.com/files/1",
      },
      { title: "notes.pdf", mimetype: "application/pdf" },
      { mode: "tombstone" },
    ]);
    expect(files).toEqual([
      {
        name: "shot.png",
        thumb: `/api/slack/file?url=${encodeURIComponent("https://files.slack.com/t/shot.png")}`,
        width: 720,
        height: 400,
        permalink: "https://acme.slack.com/files/1",
      },
      { name: "notes.pdf" },
    ]);
  });
});

describe("editing and deleting in the Channels place", () => {
  test("an edit needs a Slack ts and some text", async () => {
    const { EditMessageBody } = await import("./slack-channels");
    expect(EditMessageBody.safeParse({ ts: "1.2", text: " hi " }).data).toEqual(
      { ts: "1.2", text: "hi" },
    );
    expect(EditMessageBody.safeParse({ ts: "1.2", text: "  " }).success).toBe(
      false,
    );
    expect(EditMessageBody.safeParse({ ts: "x", text: "hi" }).success).toBe(
      false,
    );
  });

  test("Slack's refusals read as one short sentence", async () => {
    const { messageChangeError } = await import("./slack-channels");
    expect(messageChangeError("cant_update_message", "edit")).toBe(
      "Slack doesn't let you edit this message",
    );
    expect(messageChangeError("edit_window_closed", "edit")).toBe(
      "The time to edit this message has passed",
    );
    expect(messageChangeError("missing_scope", "delete")).toBe(
      "Reconnect Slack in Settings, Account to delete from here",
    );
    expect(messageChangeError(undefined, "delete")).toBe(
      "Couldn't delete the message",
    );
  });

  test("an own message edits from its markup, entities decoded", async () => {
    const { editableSource } = await import("../../agents/slack/message-view");
    expect(editableSource("a &lt;b&gt; &amp; <@U1> <https://x.test|x>")).toBe(
      "a <b> & <@U1> <https://x.test|x>",
    );
  });
});

describe("sharing files in the Channels place", () => {
  test("a post needs text or files", async () => {
    const { PostMessageBody } = await import("./slack-channels");
    expect(PostMessageBody.safeParse({ text: "hi" }).success).toBe(true);
    expect(
      PostMessageBody.safeParse({ files: [{ id: "F123", title: "a.png" }] })
        .success,
    ).toBe(true);
    expect(PostMessageBody.safeParse({ text: " " }).success).toBe(false);
    expect(
      PostMessageBody.safeParse({ files: [{ id: "../x", title: "a" }] })
        .success,
    ).toBe(false);
  });

  test("an upload's name is the file's own, without a path", async () => {
    const { uploadFileName } = await import("./slack-channels");
    expect(uploadFileName(encodeURIComponent("Screen shot.png"))).toBe(
      "Screen shot.png",
    );
    expect(uploadFileName(encodeURIComponent("../../etc/passwd"))).toBe(
      "passwd",
    );
    expect(uploadFileName("%E0%A4%A")).toBeUndefined();
    expect(uploadFileName(null)).toBeUndefined();
  });
});

test("Activity asks Slack for mentions of you by others", async () => {
  const { mentionsQuery } = await import("./slack-channels");
  expect(mentionsQuery("U123")).toBe("<@U123> -from:<@U123>");
});

test("join and leave refusals read as one plain sentence", async () => {
  const { membershipError, MembershipBody } = await import("./slack-channels");
  expect(membershipError(false, "cant_leave_general")).toBe(
    "Everyone stays in the workspace's general channel",
  );
  expect(membershipError(true, "missing_scope")).toContain("Reconnect Slack");
  expect(membershipError(true, "weird")).toBe("Couldn't join the channel");
  expect(MembershipBody.safeParse({ join: "yes" }).success).toBe(false);
});

test("topic refusals read as one plain sentence", async () => {
  const { channelTextError } = await import("./slack-channels");
  expect(channelTextError("purpose", "not_in_channel")).toBe(
    "Join the channel to change its description",
  );
  expect(channelTextError("topic", "nope")).toBe("Couldn't change the topic");
});

test("starting a conversation takes one to eight Slack people", async () => {
  const { OpenConversationBody, openConversationError } =
    await import("./slack-channels");
  expect(OpenConversationBody.safeParse({ users: ["U1"] }).success).toBe(true);
  expect(OpenConversationBody.safeParse({ users: [] }).success).toBe(false);
  expect(OpenConversationBody.safeParse({ users: ["C1"] }).success).toBe(false);
  expect(openConversationError("missing_scope")).toContain("Reconnect Slack");
});
