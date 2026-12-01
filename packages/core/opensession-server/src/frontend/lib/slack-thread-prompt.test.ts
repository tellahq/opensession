import { describe, expect, test } from "bun:test";
import {
  parseSlackThreadPrompt,
  placeThreadVideos,
  sessionSlackThread,
  stripSlackDeliveryNotes,
} from "./slack-thread-prompt";

const PROMPT = [
  "Ada Lovelace asked in a Slack thread:",
  "",
  "---",
  "",
  "**Grace Hopper**: when I double-click the text it doesn't let me edit cc **@Ada Lovelace** [attached: Recording 14.38.mp4]",
  "",
  "**Ada Lovelace**: **@Agent** investigate",
  "",
  "---",
  "",
  "investigate",
  "",
  "Attached files:",
  "- Recording 14.38.mp4 (video/quicktime) — saved to disk, path below",
].join("\n");

describe("parseSlackThreadPrompt", () => {
  test("splits the thread from the ask and drops the plumbing", () => {
    const parsed = parseSlackThreadPrompt(PROMPT);
    expect(parsed).toEqual({
      asker: "Ada Lovelace",
      request: "investigate",
      // The mention itself repeats the ask, so the card leaves it out.
      messages: [
        {
          author: "Grace Hopper",
          text: "when I double-click the text it doesn't let me edit cc **@Ada Lovelace**",
          files: ["Recording 14.38.mp4"],
        },
      ],
    });
  });

  test("keeps the mention when it says more than the ask", () => {
    const parsed = parseSlackThreadPrompt(
      PROMPT.replace(
        "**@Agent** investigate",
        "**@Agent** investigate, start with Safari",
      ),
    );
    expect(parsed?.messages.map((m) => m.author)).toEqual([
      "Grace Hopper",
      "Ada Lovelace",
    ]);
  });

  test("reads unresolved ids, multi-paragraph messages and the ask note", () => {
    const parsed = parseSlackThreadPrompt(
      [
        "Ada asked in a Slack thread:",
        "",
        "---",
        "[U0123ABC]: first line",
        "",
        "second paragraph",
        "---",
        "",
        "why?",
        "",
        "Investigate and answer the question. Do not change repository code unless asked. Runtime verification is allowed when needed.",
      ].join("\n"),
    );
    expect(parsed?.request).toBe("why?");
    expect(parsed?.messages).toEqual([
      {
        author: "U0123ABC",
        text: "first line\n\nsecond paragraph",
        files: [],
      },
    ]);
  });

  test("leaves ordinary messages alone", () => {
    expect(parseSlackThreadPrompt("Fix the build\n\n---\n\nthanks")).toBeNull();
  });
});

test("stripSlackDeliveryNotes drops only a trailing attachment note", () => {
  expect(
    stripSlackDeliveryNotes(
      "look at this\n\nAttached files:\n- a.pdf (application/pdf) — saved to disk, path below",
    ),
  ).toBe("look at this");
  expect(stripSlackDeliveryNotes("Attached files: none yet")).toBe(
    "Attached files: none yet",
  );
});

test("sessionSlackThread prefers the mention's origin", () => {
  expect(
    sessionSlackThread({
      slackOrigin: { channel: "C1", threadTs: "1.2" },
      slackThread: { channel: "C2", threadTs: "3.4" },
    }),
  ).toEqual({ channel: "C1", threadTs: "1.2" });
  expect(
    sessionSlackThread({ slackThread: { channel: "C2", threadTs: "" } }),
  ).toBeNull();
  expect(sessionSlackThread(null)).toBeNull();
});

test("placeThreadVideos plays a video in the message that posted it", () => {
  const thread = parseSlackThreadPrompt(PROMPT)!;
  const staged =
    "/media?path=%2Fdata%2Fuploads%2Fos-1%2Fab12-Recording_14.38.mp4";
  const other = "/media?path=%2Ftmp%2Fother.mp4";
  expect(placeThreadVideos(thread, [staged, other])).toEqual({
    placed: { "Recording 14.38.mp4": staged },
    rest: [other],
  });
});
