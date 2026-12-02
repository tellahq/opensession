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
        url_private: "https://files.slack.com/f/shot.png",
        permalink: "https://acme.slack.com/files/1",
      },
      { title: "notes.pdf", mimetype: "application/pdf" },
      { mode: "tombstone" },
      {
        name: "clip.mp4",
        mimetype: "video/mp4",
        mp4: "https://files.slack.com/t/clip.mp4",
        thumb_video: "https://files.slack.com/t/clip_thumb_video.jpg",
        thumb_video_w: 1080,
        thumb_video_h: 1920,
        duration_ms: 68068,
      },
    ]);
    expect(files).toEqual([
      {
        name: "shot.png",
        thumb: `/api/slack/file?url=${encodeURIComponent("https://files.slack.com/t/shot.png")}`,
        width: 720,
        height: 400,
        full: `/api/slack/file?url=${encodeURIComponent("https://files.slack.com/f/shot.png")}`,
        permalink: "https://acme.slack.com/files/1",
        download: `/api/slack/file?url=${encodeURIComponent("https://files.slack.com/f/shot.png")}&download=1&name=shot.png`,
      },
      { name: "notes.pdf" },
      {
        name: "clip.mp4",
        video: `/api/slack/file?url=${encodeURIComponent("https://files.slack.com/t/clip.mp4")}`,
        thumb: `/api/slack/file?url=${encodeURIComponent("https://files.slack.com/t/clip_thumb_video.jpg")}`,
        width: 1080,
        height: 1920,
        durationMs: 68068,
      },
    ]);
  });
});

describe("audio, documents and downloads", () => {
  test("a voice memo plays with its waveform, a PDF shows its first page", async () => {
    const { messageFiles } = await import("./slack-channels");
    const { waveformBars } = await import("../../agents/slack/message-view");
    const enc = (u: string) => `/api/slack/file?url=${encodeURIComponent(u)}`;
    const [memo, pdf] = messageFiles([
      {
        name: "audio_message.m4a",
        title: "Voice memo",
        mimetype: "audio/mp4",
        subtype: "slack_audio",
        aac: "https://files.slack.com/f/memo.aac",
        duration_ms: 4200,
        audio_wave_samples: [0, 50, 120, 30],
      },
      {
        name: "plan.pdf",
        mimetype: "application/pdf",
        pretty_type: "PDF",
        size: 52000,
        thumb_pdf: "https://files.slack.com/t/plan_thumb_pdf.png",
        thumb_pdf_w: 909,
        thumb_pdf_h: 1286,
        url_private_download: "https://files.slack.com/d/plan.pdf",
      },
    ]);
    expect(memo).toMatchObject({
      name: "Voice memo",
      audio: enc("https://files.slack.com/f/memo.aac"),
      durationMs: 4200,
      waveform: [0, 50, 100, 30],
    });
    expect(memo?.preview).toBeUndefined();
    expect(pdf).toMatchObject({
      preview: enc("https://files.slack.com/t/plan_thumb_pdf.png"),
      width: 909,
      height: 1286,
      kind: "PDF",
      size: 52000,
      download: `${enc("https://files.slack.com/d/plan.pdf")}&download=1&name=plan.pdf`,
    });
    expect(
      waveformBars(Array.from({ length: 200 }, (_, i) => i % 100)),
    ).toHaveLength(48);
    expect(waveformBars([5])).toBeUndefined();
  });
});

describe("streaming a Slack video", () => {
  test("passes the browser's range to Slack and the partial answer back", async () => {
    const { handleSlackChannelRoutes } = await import("./slack-channels");
    const realFetch = globalThis.fetch;
    const realToken = process.env.SLACK_BOT_TOKEN;
    process.env.SLACK_BOT_TOKEN = "xoxb-test";
    const sentRanges: (string | null)[] = [];
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      sentRanges.push(new Headers(init?.headers).get("range"));
      return new Response("0123456789", {
        status: 206,
        headers: {
          "content-type": "video/mp4",
          "content-range": "bytes 0-9/5000",
          "content-length": "10",
          "accept-ranges": "bytes",
        },
      });
    }) as typeof fetch;
    const target = "https://files.slack.com/files-tmb/T1-F1/clip.mp4";
    const url = new URL(
      `https://os.example.test/api/slack/file?url=${encodeURIComponent(target)}`,
    );
    const res = await handleSlackChannelRoutes({
      req: new Request(url, { headers: { range: "bytes=0-9" } }),
      url,
      path: "/api/slack/file",
      publicPrefix: "/opensession",
      authUser: { login: "someone-without-a-grant", name: "Someone" },
    }).finally(() => {
      globalThis.fetch = realFetch;
      if (realToken === undefined) delete process.env.SLACK_BOT_TOKEN;
      else process.env.SLACK_BOT_TOKEN = realToken;
    });
    expect(sentRanges).toEqual(["bytes=0-9"]);
    expect(res?.status).toBe(206);
    expect(res?.headers.get("content-type")).toBe("video/mp4");
    expect(res?.headers.get("content-range")).toBe("bytes 0-9/5000");
    expect(res?.headers.get("accept-ranges")).toBe("bytes");
    expect(await res?.text()).toBe("0123456789");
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
      "Reconnect Slack in Settings, Connections to delete from here",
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

test("scheduling refusals read as one plain sentence", async () => {
  const { scheduleError } = await import("./slack-channels");
  expect(scheduleError("time_in_past")).toBe("Pick a time in the future");
  expect(scheduleError("weird")).toBe("Couldn't schedule the message");
});

test("channel creation refusals read as one plain sentence", async () => {
  const { createChannelError } = await import("./slack-channels");
  expect(createChannelError("name_taken")).toBe("That name is taken");
  expect(createChannelError("weird")).toBe("Couldn't create the channel");
});
