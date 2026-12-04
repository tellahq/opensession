import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OVERLAY_ACTION_HOST } from "../ui/overlay-action";
import type { TranscriptEntry } from "../lib/types";
import { MessageLinkProvider } from "../lib/message-link";
import { MessageCommentsSession } from "../lib/message-comments";
import {
  setThinkingMessagesPref,
  setTurnPrefs,
} from "./TranscriptBlocks.test-setup";
import { stripStylexClasses } from "../lib/strip-stylex-classes";

const { TranscriptBlocks } = await import("./TranscriptBlocks");

// A settled turn's fold title: "Worked for 12s", or "Worked" without timing.
const WORKED_TITLE = />Worked(?: for [^<]+)?<\/span>/;
const WORKED_TITLES = new RegExp(WORKED_TITLE.source, "g");

describe("history loading slot", () => {
  test("shows the loading status only while older entries load", () => {
    const idle = renderToStaticMarkup(
      <TranscriptBlocks entries={[]} sessionId="os-context-hidden" />,
    );
    expect(idle).not.toContain("data-history-loading");
    const loading = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[]}
        sessionId="os-context-hidden"
        historyLoading
      />,
    );
    expect(loading).toContain("Loading transcript…");
    expect(loading).not.toContain("Loading session context");
  });
});

const entries: TranscriptEntry[] = [
  {
    id: "merged-notice",
    type: "user",
    content:
      '[GitHub] PR #5606 "Improve the toggle" was merged into main by Kent.',
    timestamp: "2026-08-11T12:50:45Z",
    notice: { kind: "system", title: "PR merged", tone: "info" },
  },
  {
    id: "merged-answer",
    type: "assistant",
    content: "PR #5606 is merged into main by Kent.",
    timestamp: "2026-08-11T12:50:56Z",
  },
  {
    id: "deployment-notice",
    type: "user",
    content: "Deployment finished for PR #5606.",
    timestamp: "2026-08-11T12:56:31Z",
    notice: { kind: "system", title: "Deployment finished", tone: "info" },
  },
];

describe("TranscriptBlocks shipped change action", () => {
  test("places the Slack composer after the merged response", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={entries}
        slackShare={{
          prNumber: 5606,
          sessionId: "session-1",
          defaultMessage: "We updated the toggle style in Tella.",
          screenshot: "/tmp/toggle-after.png",
          status: "idle",
          onShare: () => {},
        }}
      />,
    );
    expect(html.indexOf("PR #5606 is merged")).toBeLessThan(
      html.indexOf("Send to Slack"),
    );
    expect(html.indexOf("Send to Slack")).toBeLessThan(
      html.indexOf("Deployment finished"),
    );
    expect(html).toContain("We updated the toggle style in Tella.");
    expect(html).toContain("Send to Slack");
    expect(html).toContain('data-brand="slack"');
    expect(html).toContain("%2Ftmp%2Ftoggle-after.png");
    expect(html).toContain('aria-label="Open image preview"');
    expect(html).toContain('aria-label="Remove image"');
    // The preview carries the marker the action reveals on, and the action
    // its white plate.
    expect(html).toContain(OVERLAY_ACTION_HOST);
    expect(html).toContain("overlay-action__styles.action");
    expect(html).toContain('aria-label="Add images"');
    expect(html).toContain('aria-label="Slack channel"');
    expect(html).toContain("field-styles__field.trigger");
    // The channel picker is the app's own searchable select (ui/combobox),
    // not a bare <select> with an overlaid chevron.
    expect(html).toContain("aria-haspopup=");
    expect(html).not.toContain("<select");
    // It is the composer itself, not a card around a form: its own box
    // (lib/composer-classes) around the field.
    expect(html).toContain("composer-classes__composerBoxStyles.box");
    expect(html).toContain("<textarea");
  });

  test("finds the PR in the short merge wording too", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={entries.map((e) =>
          e.id === "merged-notice"
            ? {
                ...e,
                content:
                  "[GitHub] PR #5606 merged by Kent. Deploying. No action needed.",
              }
            : e,
        )}
        slackShare={{
          prNumber: 5606,
          sessionId: "session-1",
          defaultMessage: "We updated the toggle style in Tella.",
          status: "idle",
          onShare: () => {},
        }}
      />,
    );
    expect(html).toContain("Send to Slack");
  });

  test("keeps image attachment explicit when no screenshot exists", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={entries}
        slackShare={{
          prNumber: 5606,
          sessionId: "session-1",
          defaultMessage: "Background names are now visible in tooltips.",
          status: "idle",
          onShare: () => {},
        }}
      />,
    );
    expect(html).toContain('aria-label="Add images"');
    expect(html).not.toContain("Capture screenshot");
    expect(html).not.toContain("Capturing screenshot");
  });

  test("confirms the send and offers another message", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={entries}
        slackShare={{
          prNumber: 5606,
          sessionId: "session-1",
          defaultMessage: "We updated the toggle style in Tella.",
          status: "idle",
          onShare: () => {},
          sent: { channelName: "chat" },
        }}
      />,
    );
    expect(html).toContain("Sent to");
    expect(html).toContain("#chat");
    expect(html).toContain("Send another");
    expect(html).not.toContain('aria-label="Slack message"');
  });

  test("does not show the action for a different merged PR", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={entries}
        slackShare={{
          prNumber: 5607,
          sessionId: "session-1",
          defaultMessage: "We shipped another update.",
          status: "idle",
          onShare: () => {},
        }}
      />,
    );
    expect(html).not.toContain("Send to Slack");
  });
});

describe("TranscriptBlocks sent message actions", () => {
  test("offers edit and send again only on the current viewer's messages", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        owner="Anonymous"
        onEditMessage={() => {}}
        entries={[
          {
            id: "mine",
            type: "user",
            content: "Fix the typo",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "theirs",
            type: "user",
            content: "A teammate's message",
            timestamp: "2026-08-12T12:01:00Z",
            sender: "Ada",
          },
        ]}
      />,
    );
    expect(html.match(/aria-label="Edit and send again"/g)).toHaveLength(1);
    expect(html.match(/aria-label="Copy message"/g)).toHaveLength(1);
  });

  test("offers a message link on every stored person turn", () => {
    const html = renderToStaticMarkup(
      <MessageLinkProvider value={(id) => `https://example.test/s#${id}`}>
        <TranscriptBlocks
          owner="Anonymous"
          entries={[
            {
              id: "mine",
              type: "user",
              content: "Fix the typo",
              timestamp: "2026-08-12T12:00:00Z",
            },
            {
              id: "theirs",
              type: "user",
              content: "A teammate's message",
              timestamp: "2026-08-12T12:01:00Z",
              sender: "Ada",
            },
          ]}
          optimisticEntries={[
            {
              id: "sending",
              type: "user",
              content: "Not stored yet",
              timestamp: "2026-08-12T12:02:00Z",
            },
          ]}
        />
      </MessageLinkProvider>,
    );
    expect(html.match(/aria-label="More message actions"/g)).toHaveLength(2);
  });

  test("puts Comment in the row only under a teammate's message", () => {
    const html = renderToStaticMarkup(
      <MessageCommentsSession value="s1">
        <TranscriptBlocks
          owner="Anonymous"
          entries={[
            {
              id: "mine",
              type: "user",
              content: "Fix the typo",
              timestamp: "2026-08-12T12:00:00Z",
            },
            {
              id: "theirs",
              type: "user",
              content: "A teammate's message",
              timestamp: "2026-08-12T12:01:00Z",
              sender: "Ada",
            },
          ]}
        />
      </MessageCommentsSession>,
    );
    expect(html.match(/aria-label="Comment"/g)).toHaveLength(1);
    expect(html.match(/aria-label="More message actions"/g)).toHaveLength(2);
  });

  test("does not animate a sent message when delivery settles", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "pending-message",
            type: "user",
            content: "Keep the handoff still",
            timestamp: "2026-08-12T12:00:00Z",
          },
        ]}
        pendingDeliveryIds={["pending-message"]}
      />,
    );
    expect(html).toContain("MessageBubble__styles.pending");
    // `pending` sets the dimmed opacity only, with no transition of its own.
  });

  test("reserves action clearance before the durable row arrives", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[]}
        onEditMessage={() => {}}
        optimisticEntries={[
          {
            id: "outbox-client-prompt",
            type: "user",
            content: "Keep this row still",
            timestamp: "2026-08-12T12:00:00Z",
          },
        ]}
      />,
    );
    const rowClass = html.match(
      /class="([^"]+)"[^>]*data-eid="outbox-client-prompt"/,
    )?.[1];
    expect(rowClass?.split(" ")).toContain("MessageBubble__styles.personTurn");
  });
});

describe("TranscriptBlocks compact tool runs", () => {
  const toolEntries: TranscriptEntry[] = [
    {
      id: "prompt",
      type: "user",
      content: "Check the repository",
      timestamp: "2026-08-13T06:00:00Z",
    },
    {
      id: "bash",
      type: "tool_use",
      toolUseId: "bash-call",
      toolName: "bash",
      toolInput: { command: "git status" },
      content: "Using bash",
      timestamp: "2026-08-13T06:00:01Z",
    },
    {
      id: "bash-result",
      type: "tool_result",
      toolUseId: "bash-call",
      content: "clean",
      timestamp: "2026-08-13T06:00:02Z",
    },
    {
      id: "read",
      type: "tool_use",
      toolUseId: "read-call",
      toolName: "read",
      toolInput: { filePath: "/tmp/package.json" },
      content: "Using read",
      timestamp: "2026-08-13T06:00:03Z",
    },
    {
      id: "read-result",
      type: "tool_result",
      toolUseId: "read-call",
      content: "{}",
      timestamp: "2026-08-13T06:00:04Z",
    },
  ];

  /** A second routine call and its result. Grouping starts at two, so a run
   *  that has to stay folded needs one of these beside the pair above. */
  const bashCall = (n: number, command: string): TranscriptEntry[] => [
    {
      id: `bash-${n}`,
      type: "tool_use",
      toolUseId: `bash-call-${n}`,
      toolName: "bash",
      toolInput: { command },
      content: "Using bash",
      timestamp: `2026-08-13T06:01:0${n}.000Z`,
    },
    {
      id: `bash-result-${n}`,
      type: "tool_result",
      toolUseId: `bash-call-${n}`,
      content: "ok",
      timestamp: `2026-08-13T06:01:0${n}.500Z`,
    },
  ];

  test("keeps tool-only live work to one summary row by default", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks live entries={toolEntries} />,
    );

    // Keep one disclosure until the agent writes a real update. Counts and
    // individual steps become visible together when someone opens it.
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(">Working</span>");
    expect(html).not.toContain("ran 1 command, read 1 file</span>");
    expect(html).not.toContain('data-tool-run="true"');
    expect(html).not.toContain("Show 2 grouped steps");
    expect(html).not.toContain("git status");
    expect(html).not.toContain("package.json");
  });

  test("opens tool-only work to the same closed group a narrated fold has", () => {
    setTurnPrefs("open", "folded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks live entries={toolEntries} />,
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain(">Working</span>");
    expect(html).toContain("Ran 1 command, read 1 file");
    expect(html).not.toContain("ran 1 command, read 1 file");
    expect(html.match(/data-tool-run="true"/g)).toHaveLength(1);
    expect(html).toContain("Show 2 grouped steps");
    setTurnPrefs(null);
  });

  describe("a message sent while a tool runs", () => {
    const runningTurn: TranscriptEntry[] = [
      {
        id: "ask",
        type: "user",
        content: "Measure it",
        timestamp: "2026-08-13T06:00:00Z",
      },
      {
        id: "narration",
        type: "assistant",
        content: "Timing the typed reads now.",
        timestamp: "2026-08-13T06:00:01Z",
      },
      {
        id: "cargo",
        type: "tool_use",
        toolUseId: "cargo-call",
        toolName: "bash",
        toolInput: { command: "cargo test --release zz_timing" },
        content: "Using bash",
        timestamp: "2026-08-13T06:00:02Z",
      },
      {
        id: "steer",
        type: "user",
        content: "Are you on option B?",
        timestamp: "2026-08-13T06:05:00Z",
      },
    ];

    test("keeps the turn above it working", () => {
      setTurnPrefs(null);
      const html = renderToStaticMarkup(
        <TranscriptBlocks live entries={runningTurn} />,
      );
      expect(html).toContain(">Working</span>");
      expect(html).not.toMatch(WORKED_TITLE);
      expect(html).toContain("Ran 1 command");
      expect(html.indexOf("Ran 1 command")).toBeLessThan(
        html.indexOf("Are you on option B?"),
      );
    });

    test("shimmers the running step's title, with no spinner or missing result", () => {
      setTurnPrefs("open", "open");
      const html = renderToStaticMarkup(
        <TranscriptBlocks live entries={runningTurn} />,
      );
      expect(html).toContain('data-text-shimmer=""');
      expect(html).not.toContain("spinner__styles");
      setTurnPrefs(null);
    });

    test("settles once the session stops", () => {
      setTurnPrefs(null);
      const html = renderToStaticMarkup(
        <TranscriptBlocks entries={runningTurn} />,
      );
      expect(html).toMatch(WORKED_TITLE);
    });

    test("settles once the tool returns", () => {
      setTurnPrefs(null);
      const html = renderToStaticMarkup(
        <TranscriptBlocks
          live
          entries={[
            ...runningTurn,
            {
              id: "cargo-result",
              type: "tool_result",
              toolUseId: "cargo-call",
              content: "ok",
              timestamp: "2026-08-13T06:06:00Z",
            },
          ]}
        />,
      );
      expect(html).toMatch(WORKED_TITLE);
    });
  });

  test("keeps a lone live call behind its Working row", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks live entries={toolEntries.slice(0, 3)} />,
    );

    expect(html).not.toContain('data-tool-run="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(">Working</span>");
    expect(html).not.toContain("ran 1 command</span>");
    expect(html).not.toContain("git status");
  });

  test("folds a settled lone call into its Worked group", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          {
            id: "answer",
            type: "assistant",
            content: "The repository is clean.",
            timestamp: "2026-08-13T06:00:03Z",
          },
        ]}
      />,
    );

    expect(html).toMatch(WORKED_TITLE);
    expect(html).not.toContain("git status");
    expect(html).toContain("The repository is clean.");
  });

  test("shows the reply to a message sent mid-turn outside the work fold", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          toolEntries[0]!,
          toolEntries[1]!,
          {
            id: "steer",
            type: "user",
            content: "How long is left?",
            timestamp: "2026-08-13T06:00:01.500Z",
          },
          toolEntries[2]!,
          {
            id: "steer-reply",
            type: "assistant",
            content: "About a minute: one more file to read.",
            timestamp: "2026-08-13T06:00:02.500Z",
          },
          ...toolEntries.slice(3),
          {
            id: "progress",
            type: "assistant",
            content: "Reading the lockfile next.",
            timestamp: "2026-08-13T06:00:04.500Z",
          },
          ...bashCall(2, "cat bun.lock"),
          {
            id: "answer",
            type: "assistant",
            content: "Finished both checks.",
            timestamp: "2026-08-13T06:00:09Z",
          },
        ]}
      />,
    );

    const steer = html.indexOf("How long is left?");
    const reply = html.indexOf("About a minute: one more file to read.");
    expect(steer).toBeGreaterThan(-1);
    expect(reply).toBeGreaterThan(steer);
    expect(html.indexOf("Finished both checks.")).toBeGreaterThan(reply);
    // Only the first reply leaves the fold; later narration is still work.
    expect(html).not.toContain("Reading the lockfile next.");
  });

  test("keeps one fold when the text after a mid-turn message follows a step", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          {
            id: "steer",
            type: "user",
            content: "How long is left?",
            timestamp: "2026-08-13T06:00:03.500Z",
          },
          ...bashCall(2, "git fetch"),
          {
            id: "progress",
            type: "assistant",
            content: "Writing the web side now.",
            timestamp: "2026-08-13T06:00:05.500Z",
          },
          ...bashCall(3, "bun test"),
          {
            id: "answer",
            type: "assistant",
            content: "Finished both checks.",
            timestamp: "2026-08-13T06:00:09Z",
          },
        ]}
      />,
    );

    // One fold above the message and one below it, not two below it.
    const below = html.slice(html.indexOf("How long is left?"));
    expect(below.match(WORKED_TITLES)).toHaveLength(1);
    expect(html).not.toContain("Writing the web side now.");
    expect(html).toContain("Finished both checks.");
  });

  test("keeps a mid-turn compaction inside one Worked group", () => {
    setTurnPrefs(null);
    const compaction: TranscriptEntry = {
      id: "compaction",
      type: "system",
      noticeKind: "compaction",
      content: "Handoff summary",
      timestamp: "2026-08-13T06:00:02.500Z",
    };
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          compaction,
          ...toolEntries.slice(3),
          {
            id: "answer",
            type: "assistant",
            content: "The repository is clean.",
            timestamp: "2026-08-13T06:03:07Z",
          },
        ]}
      />,
    );

    // One group, timed across the compaction from its first step to its last.
    expect(html.match(WORKED_TITLES)).toEqual([">Worked for 3s</span>"]);
    expect(html).toContain("The repository is clean.");
  });

  test("folds an automated event and its work into one row named by the event", () => {
    setTurnPrefs(null);
    const event: TranscriptEntry = {
      id: "conflict",
      type: "user",
      content:
        "[GitHub] PR #5682 “Add a toggle” now has merge conflicts with its base branch. https://github.com/acme/app/pull/5682 This session is assigned to handle it.",
      timestamp: "2026-08-13T05:50:00Z",
    };
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          event,
          ...toolEntries.slice(1),
          {
            id: "answer",
            type: "assistant",
            content: "PR #5682 is conflict-free.",
            timestamp: "2026-08-13T06:01:00Z",
          },
        ]}
      />,
    );
    expect(html).toContain(
      '>PR #5682 now has merge conflicts with its base branch</span><span class="ReviewLoopBlock__styles.meta">· 11m</span>',
    );
    // Neither the event's centered notice nor a second "Worked" row.
    expect(html).not.toContain("Add a toggle");
    expect(html).not.toMatch(WORKED_TITLE);
    expect(html).toContain("PR #5682 is conflict-free.");

    const open = renderToStaticMarkup(
      <TranscriptBlocks
        reviewLoopsOpen
        entries={[
          event,
          ...toolEntries.slice(1),
          {
            id: "answer",
            type: "assistant",
            content: "PR #5682 is conflict-free.",
            timestamp: "2026-08-13T06:01:00Z",
          },
        ]}
      />,
    );
    // Opened, no instructions meant for the agent and no link to the PR
    // the row already names.
    expect(open).not.toContain("assigned to handle it");
    expect(open).not.toContain("pull/5682");
  });

  test("an opened CI failure row lists each failed check as a short link", () => {
    setTurnPrefs(null);
    const open = renderToStaticMarkup(
      <TranscriptBlocks
        reviewLoopsOpen
        entries={[
          {
            id: "ci",
            type: "user",
            content:
              "[GitHub] CI failed on PR #563 at db9dba6729:\n- Secret scan (failure): https://github.com/acme/app/actions/runs/1\n\nThis session is assigned to handle it. Read the failing jobs' logs, fix the cause and push.",
            timestamp: "2026-08-13T05:50:00Z",
          },
          ...toolEntries.slice(1),
          {
            id: "answer",
            type: "assistant",
            content: "The failure is not from this PR.",
            timestamp: "2026-08-13T06:01:00Z",
          },
        ]}
      />,
    );
    expect(open).toContain(">CI failed on PR #563 at db9dba6729</span>");
    expect(open).toContain(
      'href="https://github.com/acme/app/actions/runs/1" target="_blank" rel="noopener">Secret scan · failure</a>',
    );
    expect(open).not.toContain("assigned to handle it");
    expect(open.match(/>CI failed on PR #563/g)).toHaveLength(1);
  });

  test("an automated event answered with a status is one status row", () => {
    setTurnPrefs(null);
    const entries: TranscriptEntry[] = [
      {
        id: "conflict",
        type: "user",
        content:
          "[GitHub] PR #5682 “Add a toggle” now has merge conflicts with its base branch. https://github.com/acme/app/pull/5682 This session is assigned to handle it.",
        timestamp: "2026-08-13T05:50:00Z",
      },
      ...toolEntries.slice(1),
      {
        id: "status",
        type: "assistant",
        content: "✓ **Merge conflicts**: Resolved",
        timestamp: "2026-08-13T06:01:00Z",
      },
    ];
    const html = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(html.match(/data-progress-topic=/g)).toHaveLength(1);
    expect(html).toContain("Merge conflicts: Resolved");
    expect(html).toContain(
      '<span class="ProgressStatusRow__styles.fixed">· 11m</span>',
    );
    // A quiet gray line: no glyph or bold topic.
    expect(html).not.toContain("<strong");
    // No event row, Worked row or answer footer beside it.
    expect(html).not.toContain("now has merge conflicts");
    expect(html).not.toMatch(WORKED_TITLE);
    expect(html).not.toContain('aria-label="Copy message"');

    const open = renderToStaticMarkup(
      <TranscriptBlocks reviewLoopsOpen entries={entries} />,
    );
    // Opened, no instructions meant for the agent and no link to the PR
    // the row already names.
    expect(open).not.toContain("assigned to handle it");
    expect(open).not.toContain("pull/5682");
    expect(open).toContain("Ran 1 command, read 1 file");
  });

  test("a reply that opens with a status shows only its prose", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries,
          {
            id: "answer",
            type: "assistant",
            content:
              "◷ **Native build**: Running\n\nI didn't start a new build: one is already queued.",
            timestamp: "2026-08-13T06:00:35Z",
          },
        ]}
      />,
    );
    expect(html).not.toContain("Native build");
    expect(html).toMatch(WORKED_TITLE);
    expect(html).toContain("one is already queued");
  });

  test("a status line opening a reply with no work above it is dropped too", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "answer",
            type: "assistant",
            content:
              "✓ **Header icons**: Live\n\nThe bigger header icons are deployed.",
            timestamp: "2026-08-13T06:00:35Z",
          },
        ]}
      />,
    );
    expect(html).not.toContain("Header icons</strong>");
    expect(html).toContain("The bigger header icons are deployed.");
  });

  test("a status line closing a reply is dropped as well", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "answer",
            type: "assistant",
            content:
              "The other session is publishing.\n\n◷ **Tab padding publish**: Waiting on the other session",
            timestamp: "2026-08-13T06:00:35Z",
          },
        ]}
      />,
    );
    expect(html).not.toContain("Tab padding publish");
    expect(html).toContain("The other session is publishing.");
  });

  test("keeps how long the turn worked on its row, ahead of the icons", () => {
    setTurnPrefs(null);
    // The duration leads the row, right before the copy button.
    const footerDuration =
      /TurnFooter__styles.duration[^"]*"[^>]*>3s<\/span><div[^>]*><button[^>]*aria-label="Copy message"/;
    const answer: TranscriptEntry = {
      id: "answer",
      type: "assistant",
      content: "The repository is clean.",
      timestamp: "2026-08-13T06:03:07Z",
    };
    const worked = renderToStaticMarkup(
      <TranscriptBlocks entries={[...toolEntries, answer]} />,
    );
    expect(worked).toContain("Worked for");
    expect(worked).toContain('aria-label="Copy message"');
    expect(worked).toMatch(footerDuration);
  });

  test("keeps a compaction between turns as its own line", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          {
            id: "answer",
            type: "assistant",
            content: "The repository is clean.",
            timestamp: "2026-08-13T06:00:03Z",
          },
          {
            id: "compaction",
            type: "system",
            noticeKind: "compaction",
            content: "Handoff summary",
            timestamp: "2026-08-13T06:00:04Z",
          },
          {
            id: "next",
            type: "user",
            content: "Now check the manifest",
            timestamp: "2026-08-13T06:00:05Z",
          },
        ]}
      />,
    );

    expect(html).toContain("Context compacted");
    expect(html.indexOf("The repository is clean.")).toBeLessThan(
      html.indexOf("Context compacted"),
    );
  });

  test("keeps narration folded after a message sent between turns", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          {
            id: "first-answer",
            type: "assistant",
            content: "The repository is clean.",
            timestamp: "2026-08-13T06:00:02.500Z",
          },
          {
            id: "next",
            type: "user",
            content: "Now check the manifest",
            timestamp: "2026-08-13T06:00:02.700Z",
          },
          {
            id: "narration",
            type: "assistant",
            content: "Opening package.json.",
            timestamp: "2026-08-13T06:00:02.800Z",
          },
          ...toolEntries.slice(3),
          {
            id: "answer",
            type: "assistant",
            content: "The manifest is empty.",
            timestamp: "2026-08-13T06:00:05Z",
          },
        ]}
      />,
    );

    expect(html).not.toContain("Opening package.json.");
    expect(html).toContain("The manifest is empty.");
  });

  test("keeps a worker report inside the same collapsed work block", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          {
            id: "worker-report",
            type: "user",
            content:
              "[worker os-worker] <!--os:worker-report-->\nFound the relevant file.",
            timestamp: "2026-08-13T06:00:02.500Z",
          },
          ...toolEntries.slice(3),
          {
            id: "answer",
            type: "assistant",
            content: "Finished both checks.",
            timestamp: "2026-08-13T06:00:05Z",
          },
        ]}
      />,
    );

    expect(html.match(WORKED_TITLES)).toHaveLength(1);
    expect(html).not.toContain("Found the relevant file.");
    expect(html).not.toContain("git status");
    expect(html).not.toContain("package.json");
    expect(html).toContain("Finished both checks.");
  });

  test("does not split work on a delivery row that renders nothing", () => {
    // Open, so the one header's counts show it holds both runs.
    setTurnPrefs("open", "folded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...toolEntries.slice(0, 3),
          {
            id: "empty-delivery",
            type: "user",
            content: "",
            timestamp: "2026-08-13T06:00:02.500Z",
            sender: "auto-continue",
          },
          ...toolEntries.slice(3),
          {
            id: "grouped-answer",
            type: "assistant",
            content: "Finished both checks.",
            timestamp: "2026-08-13T06:00:05Z",
          },
        ]}
      />,
    );

    expect(html.match(WORKED_TITLES)).toHaveLength(1);
    expect(html).toContain("Ran 1 command, read 1 file");
    setTurnPrefs(null);
  });

  test("keeps edit counts and line totals inside the work fold", () => {
    setTurnPrefs(null);
    const edit = (n: number, path: string): TranscriptEntry[] => [
      {
        id: `edit-${n}`,
        type: "tool_use",
        toolUseId: `edit-call-${n}`,
        toolName: "edit",
        toolInput: { filePath: path, oldString: "old", newString: "new" },
        content: "Using edit",
        timestamp: `2026-08-13T06:00:0${n}.000Z`,
      },
      {
        id: `edit-result-${n}`,
        type: "tool_result",
        toolUseId: `edit-call-${n}`,
        content: "updated",
        timestamp: `2026-08-13T06:00:0${n}.500Z`,
      },
    ];
    const render = () =>
      renderToStaticMarkup(
        <TranscriptBlocks
          live
          entries={[
            {
              id: "prompt",
              type: "user",
              content: "Rework the button",
              timestamp: "2026-08-13T06:00:00Z",
            },
            ...edit(1, "/tmp/button.tsx"),
            ...edit(2, "/tmp/button.tsx"),
            ...edit(3, "/tmp/other.tsx"),
            ...bashCall(1, "bun test"),
          ]}
        />,
      );

    const closed = render();
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain("edited 2 files, ran 1 command");
    expect(closed).not.toContain("+3");
    expect(closed).not.toContain('data-eid="edit-1"');
    setTurnPrefs("open");
    const html = render();

    // Open, the calls sit in one closed group that carries the counts.
    expect(html.match(/data-tool-run="true"/g)).toHaveLength(1);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("Edited 2 files, ran 1 command");
    expect(html).toContain("+3");
    expect(html).toContain("-3");
    expect(html).toContain("Show 4 grouped steps");
    expect(html).not.toContain('data-eid="edit-1"');
    setTurnPrefs(null);
  });

  test("keeps server-derived code totals inside the work fold", () => {
    setTurnPrefs(null);
    const render = () =>
      renderToStaticMarkup(
        <TranscriptBlocks
          live
          entries={[
            {
              id: "prompt",
              type: "user",
              content: "Implement it",
              timestamp: "2026-08-13T06:00:00Z",
            },
            {
              id: "remote-edit",
              type: "tool_use",
              toolUseId: "remote-edit-call",
              toolName: "remote_code_change",
              toolInput: {},
              content: "Editing",
              timestamp: "2026-08-13T06:00:01Z",
              presentation: {
                canonical: "Edit",
                name: "Edit",
                family: "edit",
                detail: { kind: "none" },
                lineStats: { additions: 400, deletions: 23 },
              },
            },
          ]}
        />,
      );

    const closed = render();
    expect(closed).not.toContain("edited 1 file");
    expect(closed).not.toContain("+400");
    setTurnPrefs("open");
    const html = render();

    expect(html).toContain(">Working</span>");
    expect(html).toContain("Edited 1 file");
    expect(html).toContain("+400");
    expect(html).toContain("-23");
    expect(html).toContain('data-tool-run="true"');
    setTurnPrefs(null);
  });

  test("shows every call in place under the always-expanded preference", () => {
    setTurnPrefs("expanded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks live entries={toolEntries} />,
    );

    // Nothing to disclose, so no grouped row.
    expect(html).not.toContain('data-tool-run="true"');
    expect(html).toContain("git status");
    expect(html).toContain("package.json");
    setTurnPrefs(null);
  });

  test("keeps intermediate messages and tool runs in one worker", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        live
        entries={[
          ...toolEntries,
          {
            id: "note",
            type: "assistant",
            content: "The repository is clean.",
            timestamp: "2026-08-13T06:00:05Z",
          },
          ...bashCall(1, "bun test"),
          ...bashCall(2, "git diff"),
        ]}
      />,
    );

    expect(html).toContain("The repository is clean.");
    expect(html).toContain('data-narration=""');
    expect(html.match(/>Working<\/span>/g)).toHaveLength(1);
    expect(html.match(/data-tool-run="true"/g)).toHaveLength(2);
    expect(html).not.toContain("git status");
    expect(html).not.toContain("bun test");
    expect(html).not.toContain("git diff");
  });

  test("keeps incidental media counts inside the work fold", () => {
    setTurnPrefs(null);
    const render = () =>
      renderToStaticMarkup(
        <TranscriptBlocks
          live
          entries={[
            {
              id: "prompt",
              type: "user",
              content: "Verify it",
              timestamp: "2026-08-13T06:00:00Z",
            },
            {
              id: "bash",
              type: "tool_use",
              toolUseId: "bash-call",
              toolName: "bash",
              toolInput: { command: "bun test" },
              content: "Using bash",
              timestamp: "2026-08-13T06:00:01Z",
            },
            {
              id: "bash-result",
              type: "tool_result",
              toolUseId: "bash-call",
              content: "failed",
              isError: true,
              timestamp: "2026-08-13T06:00:02Z",
            },
            {
              id: "read",
              type: "tool_use",
              toolUseId: "read-call",
              toolName: "read",
              toolInput: { filePath: "/tmp/after.png" },
              content: "Using read",
              timestamp: "2026-08-13T06:00:03Z",
            },
            {
              id: "read-result",
              type: "tool_result",
              toolUseId: "read-call",
              content: "Image read successfully",
              images: ["/media?path=after.png"],
              timestamp: "2026-08-13T06:00:04Z",
            },
          ]}
        />,
      );

    const closed = render();
    expect(closed).not.toContain("data-run-images");
    expect(closed).not.toContain("1 image");
    expect(closed).not.toContain("1 media");
    setTurnPrefs("open");
    const html = render();

    expect(html).not.toContain("1 failed");
    expect(html).not.toContain("failed step");
    // Open, the run shows the picture itself under its row, not a count.
    expect(html).toContain("data-run-images");
    expect(html).toContain('src="/media?path=after.png"');
    setTurnPrefs(null);
  });

  test("keeps featured media and subagents as direct rows", () => {
    setTurnPrefs("expanded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        live
        entries={[
          {
            id: "prompt",
            type: "user",
            content: "Show it",
            timestamp: "2026-08-13T06:00:00Z",
          },
          {
            id: "shot",
            type: "tool_use",
            toolUseId: "shot-call",
            toolName: "read",
            toolInput: { filePath: "/tmp/after.png" },
            content: "Using read",
            timestamp: "2026-08-13T06:00:01Z",
          },
          {
            id: "shot-result",
            type: "tool_result",
            toolUseId: "shot-call",
            content: "Image read successfully",
            images: ["/media?path=after.png"],
            featuredMedia: ["/media?path=after.png"],
            timestamp: "2026-08-13T06:00:02Z",
          },
          {
            id: "worker",
            type: "tool_use",
            toolUseId: "worker-call",
            toolName: "task",
            toolInput: { description: "Review it" },
            content: "Using task",
            timestamp: "2026-08-13T06:00:03Z",
          },
        ]}
      />,
    );

    expect(html).not.toContain('data-tool-run="true"');
    expect(html).toContain("after.png");
    expect(html).toContain("task");
    setTurnPrefs(null);
  });
});

describe("TranscriptBlocks turn work and tool call preferences", () => {
  /** A turn that narrates between its steps, so the two preferences have
   *  something to disagree about: notes to keep and calls to fold. */
  const narratedTurn: TranscriptEntry[] = [
    {
      id: "prompt",
      type: "user",
      content: "Check the repository",
      timestamp: "2026-08-19T06:00:00Z",
    },
    {
      id: "bash",
      type: "tool_use",
      toolUseId: "bash-call",
      toolName: "bash",
      toolInput: { command: "git status" },
      content: "Using bash",
      timestamp: "2026-08-19T06:00:01Z",
    },
    {
      id: "bash-result",
      type: "tool_result",
      toolUseId: "bash-call",
      content: "clean",
      timestamp: "2026-08-19T06:00:02Z",
    },
    {
      id: "read",
      type: "tool_use",
      toolUseId: "read-call",
      toolName: "read",
      toolInput: { filePath: "/tmp/package.json" },
      content: "Using read",
      timestamp: "2026-08-19T06:00:03Z",
    },
    {
      id: "read-result",
      type: "tool_result",
      toolUseId: "read-call",
      content: "{}",
      timestamp: "2026-08-19T06:00:04Z",
    },
    {
      id: "note",
      type: "assistant",
      content: "The repository is clean.",
      timestamp: "2026-08-19T06:00:05Z",
    },
    {
      id: "answer",
      type: "assistant",
      content: "All good.",
      timestamp: "2026-08-19T06:00:06Z",
    },
  ];
  // A live message remains inside the work only after another step follows it.
  // Until then it is the visible streaming tail outside the disclosure.
  const liveNarratedTurn: TranscriptEntry[] = [
    ...narratedTurn.slice(0, -1),
    {
      id: "verify",
      type: "tool_use",
      toolUseId: "verify-call",
      toolName: "bash",
      toolInput: { command: "bun test" },
      content: "Using bash",
      timestamp: "2026-08-19T06:00:06Z",
    },
    {
      id: "verify-result",
      type: "tool_result",
      toolUseId: "verify-call",
      content: "ok",
      timestamp: "2026-08-19T06:00:07Z",
    },
  ];

  test("keeps grouped calls folded inside open narrated work", () => {
    setTurnPrefs("open", "folded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks entries={narratedTurn} />,
    );

    expect(html).toContain("The repository is clean.");
    expect(html).toContain('data-tool-run="true"');
    expect(html).not.toContain("git status");
    expect(html).not.toContain("package.json");
    setTurnPrefs(null);
  });

  test("opens grouped calls independently of the step timing", () => {
    setTurnPrefs("running", "open");
    const html = renderToStaticMarkup(
      <TranscriptBlocks live entries={liveNarratedTurn} />,
    );

    expect(html).not.toContain('data-tool-run="true"');
    expect(html).toContain("git status");
    expect(html).toContain("package.json");
    setTurnPrefs(null);
  });

  test("reads the old always-expanded preference as both controls open", () => {
    setTurnPrefs("expanded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks entries={narratedTurn} />,
    );

    expect(html).toContain("The repository is clean.");
    expect(html).not.toContain('data-tool-run="true"');
    expect(html).toContain("git status");
    setTurnPrefs(null);
  });

  test("folds intermediate narration but never the final output", () => {
    setTurnPrefs("folded", "open");
    const html = renderToStaticMarkup(
      <TranscriptBlocks entries={narratedTurn} />,
    );

    expect(html.match(WORKED_TITLES)).toHaveLength(1);
    expect(html).not.toContain("The repository is clean.");
    expect(html).not.toContain("git status");
    expect(html).toContain("All good.");
    setTurnPrefs(null);
  });

  test("shows narration while working and folds it when the turn settles", () => {
    setTurnPrefs("running", "folded");
    const running = renderToStaticMarkup(
      <TranscriptBlocks live entries={liveNarratedTurn} />,
    );
    expect(running.match(/>Working<\/span>/g)).toHaveLength(1);
    expect(running).toContain("The repository is clean.");
    expect(running).toContain('data-narration=""');
    expect(running).toContain('data-tool-run="true"');
    expect(running).not.toContain("git status");
    expect(running).not.toContain("bun test");
    expect(running).toContain("Ran 1 command, read 1 file");

    const settled = renderToStaticMarkup(
      <TranscriptBlocks entries={narratedTurn} />,
    );
    expect(settled).not.toContain("The repository is clean.");
    expect(settled).toContain("All good.");
    expect(settled).not.toContain("git status");
    setTurnPrefs(null);
  });

  test("keeps a title-shaped final output outside the fold", () => {
    setTurnPrefs("folded", "folded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...narratedTurn.slice(0, -1),
          {
            id: "bold-answer",
            type: "assistant",
            content: "**All good**",
            timestamp: "2026-08-19T06:00:06Z",
          },
        ]}
      />,
    );

    expect(stripStylexClasses(html)).toContain("<strong>All good</strong>");
    expect(html).not.toContain("The repository is clean.");
    setTurnPrefs(null);
  });

  test("a background wake continues the same message", () => {
    setTurnPrefs("folded", "folded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "prompt",
            type: "user",
            content: "Ship it",
            timestamp: "2026-08-19T06:00:00Z",
          },
          {
            id: "first-tool",
            type: "tool_use",
            toolUseId: "first-call",
            toolName: "bash",
            toolInput: { command: "bun test" },
            content: "Using bash",
            timestamp: "2026-08-19T06:00:01Z",
          },
          {
            id: "status",
            type: "assistant",
            content: "Implemented and committed. Deployment is running.",
            timestamp: "2026-08-19T06:00:02Z",
          },
          {
            id: "wait-boundary",
            type: "user",
            content: "",
            timestamp: "2026-08-19T06:01:30Z",
            turnBoundary: true,
          },
          {
            id: "verify-tool",
            type: "tool_use",
            toolUseId: "verify-call",
            toolName: "bash",
            toolInput: { command: "curl /health" },
            content: "Using bash",
            timestamp: "2026-08-19T06:01:31Z",
          },
          {
            id: "final",
            type: "assistant",
            content: "Deployment verified.",
            timestamp: "2026-08-19T06:01:32Z",
          },
        ]}
      />,
    );

    // The agent picked the task back up itself, so both turns read as one
    // message: one work row above the answer that reports.
    expect(html).not.toContain(
      "Implemented and committed. Deployment is running.",
    );
    expect(html).toContain("Deployment verified.");
    expect(html.match(WORKED_TITLES)).toHaveLength(1);
    expect(html).toContain('aria-label="Worked for 1m"');
    expect(html).not.toContain("Checked back");
    expect(html).not.toContain("Working");
    expect(html).not.toContain('data-eid="wait-boundary"');
    setTurnPrefs(null);
  });

  test("coalesces consecutive reasoning revisions into their latest visible step", () => {
    setThinkingMessagesPref("all");
    const entries: TranscriptEntry[] = [
      {
        id: "prompt",
        type: "user",
        content: "Check it",
        timestamp: "2026-08-28T05:00:00Z",
      },
      {
        id: "reasoning-1",
        type: "assistant",
        content:
          "**Inspecting the current state**\n\nThe first probe found an older release.",
        isReasoning: true,
        timestamp: "2026-08-28T05:00:01Z",
      },
      {
        id: "reasoning-2",
        type: "assistant",
        content: "**Checking deployment status**",
        isReasoning: true,
        timestamp: "2026-08-28T05:00:02Z",
      },
      {
        id: "tool",
        type: "tool_use",
        toolUseId: "tool-call",
        toolName: "bash",
        toolInput: { command: "git status" },
        content: "Using bash",
        timestamp: "2026-08-28T05:00:03Z",
      },
      {
        id: "reasoning-3",
        type: "assistant",
        content: "**Verifying the release**",
        isReasoning: true,
        timestamp: "2026-08-28T05:00:04Z",
      },
      {
        id: "answer",
        type: "assistant",
        content: "Done.",
        timestamp: "2026-08-28T05:00:05Z",
      },
    ];
    setTurnPrefs("open", "folded");
    const html = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);

    expect(html.match(/data-reasoning=""/g)).toHaveLength(2);
    expect(html).not.toContain("Inspecting the current state");
    // A thinking step reads like a tool row: its latest heading, the trace
    // behind it one click away.
    expect(html).not.toContain("The first probe found an older release.");
    expect(html).toContain("Checking deployment status");
    expect(html).toContain("Verifying the release");
    setTurnPrefs("open", "open");
    const open = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(open).toContain("The first probe found an older release.");
    setTurnPrefs(null);
    setThinkingMessagesPref(null);
  });

  test("repairs fragmented reasoning inside open work", () => {
    const fragmented = [
      "The",
      "rule",
      "has",
      "10",
      "specificity",
      "bridges",
      "but",
      "the",
      "formatter",
      "split",
      "them",
      "across",
      "many",
      "summary",
      "parts",
      ".",
    ].join("\n\n");
    const entries: TranscriptEntry[] = [
      {
        id: "prompt",
        type: "user",
        content: "Check it",
        timestamp: "2026-08-28T05:30:00Z",
      },
      {
        id: "reasoning",
        type: "assistant",
        content: fragmented,
        isReasoning: true,
        timestamp: "2026-08-28T05:30:01Z",
      },
      {
        id: "tool",
        type: "tool_use",
        toolUseId: "tool-call",
        toolName: "bash",
        toolInput: { command: "git status" },
        content: "Using bash",
        timestamp: "2026-08-28T05:30:02Z",
      },
      {
        id: "answer",
        type: "assistant",
        content: "Done.",
        timestamp: "2026-08-28T05:30:03Z",
      },
    ];
    setTurnPrefs("open", "folded");
    setThinkingMessagesPref("all");
    const html = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);

    expect(html).toContain(
      "The rule has 10 specificity bridges but the formatter split them across many summary parts.",
    );
    expect(html).not.toContain("<br>");
    setTurnPrefs(null);
    setThinkingMessagesPref(null);
  });

  test("keeps reasoning quiet inside one work disclosure", () => {
    setThinkingMessagesPref("all");
    const entries: TranscriptEntry[] = [
      {
        id: "prompt",
        type: "user",
        content: "Check it",
        timestamp: "2026-08-28T06:00:00Z",
      },
      {
        id: "reasoning",
        type: "assistant",
        content: "**Checking deployment status**\n\n**Inspecting the release**",
        isReasoning: true,
        timestamp: "2026-08-28T06:00:01Z",
      },
      {
        id: "tool",
        type: "tool_use",
        toolUseId: "tool-call",
        toolName: "bash",
        toolInput: { command: "git status" },
        content: "Using bash",
        timestamp: "2026-08-28T06:00:02Z",
      },
      {
        id: "legacy-reasoning",
        type: "assistant",
        content: "**Verifying the release**",
        timestamp: "2026-08-28T06:00:03Z",
      },
      {
        id: "tool-2",
        type: "tool_use",
        toolUseId: "tool-call-2",
        toolName: "bash",
        toolInput: { command: "git diff" },
        content: "Using bash",
        timestamp: "2026-08-28T06:00:04Z",
      },
      {
        id: "answer",
        type: "assistant",
        content: "Done.",
        timestamp: "2026-08-28T06:00:05Z",
      },
    ];
    setTurnPrefs("folded", "folded");
    const folded = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(folded.match(WORKED_TITLES)).toHaveLength(1);
    // Shut and settled, the header is the title alone.
    expect(folded).not.toContain("ran 2 commands");
    expect(folded).not.toContain("Checking deployment status");

    setTurnPrefs("open", "folded");
    const html = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(html.match(/data-reasoning=""/g)).toHaveLength(2);
    expect(html).not.toContain("Checking deployment status");
    expect(html).toContain("Inspecting the release");
    expect(html).toContain("Verifying the release");
    expect(html).not.toContain("<strong>Checking deployment status</strong>");
    expect(html).not.toContain("<strong>Inspecting the release</strong>");
    expect(html).not.toContain("<strong>Verifying the release</strong>");

    // Thoughts and commands alone keep a live fold shut under the default:
    // its heading names the current step, and only a written update opens it.
    setTurnPrefs("running", "folded");
    const running = renderToStaticMarkup(
      <TranscriptBlocks live entries={entries} />,
    );
    expect(running).toContain('aria-expanded="false"');
    expect(running).not.toContain('aria-expanded="true"');

    setTurnPrefs("open", "folded");
    const proseReasoning = renderToStaticMarkup(
      <TranscriptBlocks
        live
        entries={[
          {
            id: "prompt-2",
            type: "user",
            content: "Check it",
            timestamp: "2026-08-28T07:00:00Z",
          },
          {
            id: "reasoning-2",
            type: "assistant",
            content: "I should inspect the current state first.",
            isReasoning: true,
            timestamp: "2026-08-28T07:00:01Z",
          },
          {
            id: "tool-3",
            type: "tool_use",
            toolUseId: "tool-call-3",
            toolName: "read",
            toolInput: { path: "README.md" },
            content: "Using read",
            timestamp: "2026-08-28T07:00:02Z",
          },
        ]}
      />,
    );
    // The running call after the thought is the newest step, so it alone
    // shimmers and the thought's title renders once, settled.
    expect(proseReasoning.match(/>Thinking<\/span>/g)).toHaveLength(1);
    expect(proseReasoning).toContain(
      "I should inspect the current state first.",
    );
    expect(proseReasoning.match(/data-text-shimmer=""/g)).toHaveLength(1);
    setTurnPrefs(null);
    setThinkingMessagesPref(null);
  });

  test("latest keeps one thought at the tail of the live turn", () => {
    setTurnPrefs("open", "folded");
    // Thought, step, thought, step: in transcript order each thought sits
    // above the step it produced.
    const entries: TranscriptEntry[] = [
      {
        id: "prompt",
        type: "user",
        content: "Check it",
        timestamp: "2026-08-28T08:00:00Z",
      },
      {
        id: "reasoning-1",
        type: "assistant",
        content: "**Reading the current state**",
        isReasoning: true,
        timestamp: "2026-08-28T08:00:01Z",
      },
      {
        id: "tool",
        type: "tool_use",
        toolUseId: "tool-call",
        toolName: "bash",
        content: "Using bash",
        timestamp: "2026-08-28T08:00:02Z",
      },
      {
        id: "reasoning-2",
        type: "assistant",
        content: "**Verifying the result**",
        isReasoning: true,
        timestamp: "2026-08-28T08:00:03Z",
      },
      {
        id: "tool-2",
        type: "tool_use",
        toolUseId: "tool-call-2",
        toolName: "bash",
        content: "Using bash again",
        timestamp: "2026-08-28T08:00:04Z",
      },
    ];

    // Live, the default shows the newest thought only, after the last step,
    // shimmering as the turn's current status.
    const latest = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} live />,
    );
    expect(latest).not.toContain("Reading the current state");
    expect(latest).toContain("Verifying the result");
    expect(latest.match(/data-reasoning=""/g)).toHaveLength(1);
    expect(latest.indexOf("Verifying the result")).toBeGreaterThan(
      latest.indexOf('data-eid="tool-2#sec"'),
    );
    expect(latest).toContain('data-text-shimmer=""');

    // Settled, the status has done its job and the rail keeps the steps.
    const settled = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} />,
    );
    expect(settled).not.toContain('data-reasoning=""');
    expect(settled).toContain('data-eid="tool-2#sec"');

    setThinkingMessagesPref("none");
    const none = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} live />,
    );
    expect(none).not.toContain('data-reasoning=""');
    expect(none).not.toContain("Verifying the result");

    // All is the trace: every thought stays where it happened, before the
    // step it led to, live or settled.
    setThinkingMessagesPref("all");
    for (const all of [
      renderToStaticMarkup(<TranscriptBlocks entries={entries} live />),
      renderToStaticMarkup(<TranscriptBlocks entries={entries} />),
    ]) {
      expect(all.match(/data-reasoning=""/g)).toHaveLength(2);
      expect(all.indexOf("Reading the current state")).toBeLessThan(
        all.indexOf('data-eid="tool#sec"'),
      );
      expect(all.indexOf("Verifying the result")).toBeGreaterThan(
        all.indexOf('data-eid="tool#sec"'),
      );
      expect(all.indexOf("Verifying the result")).toBeLessThan(
        all.indexOf('data-eid="tool-2#sec"'),
      );
    }

    setTurnPrefs(null);
    setThinkingMessagesPref(null);
  });
});

describe("TranscriptBlocks featured media outlives the fold", () => {
  /** A settled turn: one routine call, then a step that surfaced media. */
  const turn = (result: Partial<TranscriptEntry>): TranscriptEntry[] => [
    {
      id: "prompt",
      type: "user",
      content: "Show me",
      timestamp: "2026-08-15T06:00:00Z",
    },
    {
      id: "bash",
      type: "tool_use",
      toolUseId: "bash-call",
      toolName: "bash",
      toolInput: { command: "bun run capture" },
      content: "Using bash",
      timestamp: "2026-08-15T06:00:01Z",
    },
    {
      id: "bash-result",
      type: "tool_result",
      toolUseId: "bash-call",
      content: "captured",
      timestamp: "2026-08-15T06:00:02Z",
    },
    {
      id: "shot",
      type: "tool_use",
      toolUseId: "shot-call",
      toolName: "read",
      toolInput: { filePath: "/tmp/shot.png" },
      content: "Using read",
      timestamp: "2026-08-15T06:00:03Z",
    },
    {
      id: "shot-result",
      type: "tool_result",
      toolUseId: "shot-call",
      content: "Image read successfully",
      timestamp: "2026-08-15T06:00:04Z",
      ...result,
    },
    {
      id: "answer",
      type: "assistant",
      content: "Here it is.",
      timestamp: "2026-08-15T06:00:05Z",
    },
  ];

  test("keeps a marked screenshot on screen once the turn settles", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={turn({
          images: ["/media?path=featured.png"],
          featuredMedia: ["/media?path=featured.png"],
        })}
      />,
    );

    // The work is folded: no step rows, no command.
    expect(html).toContain("Worked");
    expect(html).not.toContain("bun run capture");
    // The picture the agent asked to show is not work, so it stays.
    expect(html).toContain('src="/media?path=featured.png"');
    expect(html).toContain("md-image");
  });

  test("leaves media the turn merely touched inside the fold", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={turn({ images: ["/media?path=incidental.png"] })}
      />,
    );

    // A Read of a PNG attaches its image without featuring it. Forty of
    // those in a verification loop must not land on the page.
    expect(html).toContain("Worked");
    expect(html).not.toContain("incidental.png");
  });

  test("shows a featured video with its player", () => {
    setTurnPrefs(null);
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={turn({
          videos: ["/media?path=demo.mp4"],
          featuredMedia: ["/media?path=demo.mp4"],
        })}
      />,
    );

    expect(html).toContain('src="/media?path=demo.mp4"');
    expect(html).toContain("md-player-video");
    expect(html).toContain('aria-label="Play demo.mp4"');
  });

  test("renders one tile for a loop that captured to the same path twice", () => {
    setTurnPrefs(null);
    const shot = (n: number): TranscriptEntry[] => [
      {
        id: `shot-${n}`,
        type: "tool_use",
        toolUseId: `shot-call-${n}`,
        toolName: "bash",
        toolInput: { command: "bun run capture" },
        content: "Using bash",
        timestamp: `2026-08-15T06:0${n}:00Z`,
      },
      {
        id: `shot-result-${n}`,
        type: "tool_result",
        toolUseId: `shot-call-${n}`,
        content: "OPENSESSION_IMAGE: /tmp/after.png",
        images: ["/media?path=after.png"],
        featuredMedia: ["/media?path=after.png"],
        timestamp: `2026-08-15T06:0${n}:01Z`,
      },
    ];
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "prompt",
            type: "user",
            content: "Iterate",
            timestamp: "2026-08-15T06:00:00Z",
          },
          ...shot(1),
          ...shot(2),
          {
            id: "answer",
            type: "assistant",
            content: "Done.",
            timestamp: "2026-08-15T06:03:00Z",
          },
        ]}
      />,
    );

    expect(html.match(/src="\/media\?path=after\.png"/g)).toHaveLength(1);
  });

  test("does not repeat the media that its own open row is already showing", () => {
    setTurnPrefs("expanded");
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={turn({
          images: ["/media?path=featured.png"],
          featuredMedia: ["/media?path=featured.png"],
        })}
      />,
    );

    expect(html).toContain("bun run capture");
    expect(html.match(/src="\/media\?path=featured\.png"/g)).toHaveLength(1);
    setTurnPrefs(null);
  });
});

describe("TranscriptBlocks check-backs", () => {
  const at = (second: number) =>
    `2026-10-08T10:00:${String(second).padStart(2, "0")}Z`;
  const wake = (id: string, second: number): TranscriptEntry => ({
    id,
    type: "user",
    content: "",
    timestamp: at(second),
    turnBoundary: true,
  });
  const tool = (id: string, second: number): TranscriptEntry => ({
    id,
    type: "tool_use",
    toolUseId: `${id}-call`,
    toolName: "bash",
    toolInput: { command: "gh pr checks" },
    content: "Using bash",
    timestamp: at(second),
  });
  const say = (
    id: string,
    content: string,
    second: number,
  ): TranscriptEntry => ({
    id,
    type: "assistant",
    content,
    timestamp: at(second),
  });

  test("folds a task the agent picked back up into one message", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "ask",
            type: "user",
            content: "Merge main",
            timestamp: at(0),
          },
          tool("push", 1),
          say("pushed", "Pushed; waiting on CI.", 2),
          wake("wake-1", 10),
          tool("look-1", 11),
          say("still-1", "Still waiting on the approval gate.", 12),
          wake("wake-2", 20),
          tool("look-2", 21),
          say("still-2", "Still waiting, nothing broken.", 22),
          {
            id: "scheduled",
            type: "user",
            content:
              "[Open Session (scheduled)] <!--os:scheduled-prompt:sched-1-->\nCheck CI again.",
            timestamp: at(30),
          },
          tool("look-3", 31),
          say("done", "CI finished: 52 passed.", 32),
        ]}
      />,
    );
    expect(html).not.toContain("Pushed; waiting on CI.");
    expect(html).not.toContain("Checked back");
    expect(html).toContain('aria-label="Worked for 31s"');
    expect(html).not.toContain("Still waiting on the approval gate.");
    expect(html).not.toContain("Still waiting, nothing broken.");
    expect(html).toContain("CI finished: 52 passed.");
  });

  test("a finished turn stops saying Working once the agent checks back", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        live
        entries={[
          { id: "ask", type: "user", content: "Open the PR", timestamp: at(0) },
          tool("push", 1),
          say("blocked", "Pushed; the PR opens on retry.", 2),
          wake("wake-1", 10),
          tool("retry", 11),
        ]}
      />,
    );
    // Until the check-back answers, the earlier answer is still the report.
    expect(html).toContain("Pushed; the PR opens on retry.");
    expect(html).toContain("Checking back");
    expect(html).not.toContain(">Working<");
    expect(html.match(WORKED_TITLES)).toHaveLength(1);
  });

  test("a human message ends the fold and stays visible", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        reviewLoopsOpen
        entries={[
          { id: "ask", type: "user", content: "Ship it", timestamp: at(0) },
          say("first", "Waiting on CI.", 1),
          wake("wake-1", 10),
          tool("look-1", 11),
          say("report", "CI is green.", 12),
          {
            id: "next",
            type: "user",
            content: "Now merge it",
            timestamp: at(20),
          },
          wake("wake-2", 30),
          tool("merge", 31),
          say("late", "Merged.", 32),
          wake("wake-3", 40),
          say("bare", "Nothing new.", 41),
        ]}
      />,
    );
    // Each person's request gets one message; the second takes in the later
    // wake, so its last answer reports.
    expect(html.match(/aria-label="Worked for /g)).toHaveLength(2);
    expect(html).not.toContain("Checked back");
    expect(html).toContain("Nothing new.");
    expect(html).toContain("CI is green.");
    expect(html).toContain("Now merge it");
    expect(html).toContain("Merged.");
  });
  test("the fold and its tool calls follow the Steps and Tool calls settings", () => {
    const checkBack = () =>
      renderToStaticMarkup(
        <TranscriptBlocks
          entries={[
            { id: "ask", type: "user", content: "Ship it", timestamp: at(0) },
            say("first", "Waiting on CI.", 1),
            wake("wake-1", 10),
            tool("look-1", 11),
            tool("look-2", 12),
            say("still", "Still waiting on CI.", 13),
            wake("wake-2", 20),
            say("report", "CI is green.", 21),
          ]}
        />,
      );
    try {
      setTurnPrefs(null);
      let html = checkBack();
      expect(html).toContain('aria-expanded="false"');
      expect(html).not.toContain("Still waiting on CI.");

      setTurnPrefs("open", "folded");
      html = checkBack();
      expect(html).toContain("Still waiting on CI.");
      expect(html).toContain('data-tool-run="true"');

      setTurnPrefs("open", "open");
      html = checkBack();
      expect(html).toContain("Still waiting on CI.");
      expect(html).not.toContain('data-tool-run="true"');
    } finally {
      setTurnPrefs(null);
    }
  });

  const nudge = (id: string, second: number): TranscriptEntry => ({
    ...wake(id, second),
    turnBoundaryKind: "nudge",
  });
  const ask: TranscriptEntry = {
    id: "ask",
    type: "user",
    content: "Ask the questions with more context",
    timestamp: at(0),
  };

  test("an answer stays visible when a nudge to continue starts the next turn", () => {
    const entries = [
      ask,
      tool("read-doc", 1),
      say("answer", "Here are the three open questions.", 2),
      nudge("nudge-1", 3),
      { ...say("think", "The nudge is a mistake.", 4), isReasoning: true },
      say("repeat", "Waiting on your answers to the three questions.", 5),
    ];
    const html = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(html).toContain("Here are the three open questions.");
    expect(html).toContain("Waiting on your answers to the three questions.");
    // The nudged turn is ordinary work, not a check-back, and the boundary
    // itself never renders.
    expect(html).not.toContain("Checked back");
    expect(html).not.toContain('data-eid="nudge-1"');

    // Without the boundary the two turns read as one, and the answer is
    // narration inside its fold.
    const merged = renderToStaticMarkup(
      <TranscriptBlocks
        entries={entries.filter((entry) => entry.id !== "nudge-1")}
      />,
    );
    expect(merged).not.toContain("Here are the three open questions.");
  });

  test("a nudge inside a task the agent picked back up folds with it", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ask,
          say("plan", "Research is done. Next: the doc.", 1),
          nudge("nudge-1", 2),
          tool("write-doc", 3),
          say("done", "The doc is written; CI is running.", 4),
          wake("wake-1", 10),
          tool("look-1", 11),
          say("green", "CI is green.", 12),
        ]}
      />,
    );
    expect(html).not.toContain("Research is done. Next: the doc.");
    expect(html).not.toContain("The doc is written; CI is running.");
    expect(html).toContain("CI is green.");
    expect(html).not.toContain("Checked back");
    expect(html.match(WORKED_TITLES)).toHaveLength(1);
  });

  test("a nudge between check-backs stays inside their fold", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ask,
          say("first", "Pushed; waiting on CI.", 1),
          wake("wake-1", 10),
          tool("look-1", 11),
          say("still", "Still running. More when it finishes.", 12),
          nudge("nudge-1", 13),
          say("repeat", "Nothing to do until CI finishes.", 14),
          wake("wake-2", 20),
          tool("look-2", 21),
          say("green", "CI is green.", 22),
        ]}
      />,
    );
    expect(html).not.toContain("Pushed; waiting on CI.");
    expect(html).not.toContain("Checked back");
    expect(html).not.toContain("Still running.");
    expect(html).not.toContain("Nothing to do until CI finishes.");
    expect(html).not.toContain('data-eid="nudge-1"');
    expect(html).toContain("CI is green.");
  });
});

describe("TranscriptBlocks review loops", () => {
  test("folds review tools but leaves model output and a following user request visible", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "review",
            type: "user",
            content:
              "[GitHub] <!--os:review-handoff-->\n🔍 This session's PR #42 was just reviewed and is not merge-ready.",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix",
            type: "assistant",
            content: "Fixed the review finding.",
            timestamp: "2026-08-12T12:01:00Z",
          },
          {
            id: "human",
            type: "user",
            content: "Please also update the empty state.",
            timestamp: "2026-08-12T12:02:00Z",
          },
        ]}
        reviewResult={{ status: "passed", confidence: 5, checksPassed: 8 }}
      />,
    );
    expect(html).toContain("Review loop");
    expect(html).toContain("PR #42");
    expect(html).toContain("Fixed the review finding.");
    expect(html).toContain("Please also update the empty state.");
    expect(html).not.toContain("Review outcome");
    expect(html).not.toContain("Ready to merge");
  });

  test("shows a passed state on the final settled review loop", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "review",
            type: "user",
            content:
              "[GitHub] <!--os:review-handoff-->\n🔍 This session's PR #42 was just reviewed and is not merge-ready.",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix",
            type: "assistant",
            content: "Fixed the review finding.",
            timestamp: "2026-08-12T12:01:00Z",
          },
        ]}
        reviewResult={{ status: "passed", confidence: 5, checksPassed: 8 }}
      />,
    );
    expect(html).toContain('aria-label="Review loop, Ready to merge, PR #42"');
    expect(html).toContain("Review loop");
    expect(html).toContain("Ready to merge");
    expect(html).not.toContain("5/5");
    expect(html).not.toContain("8 checks passed");
  });

  test("keeps the verdict when a legacy user-shaped status notice follows", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "review",
            type: "user",
            content: "[GitHub] <!--os:review-handoff-->\nReview PR #42",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix",
            type: "assistant",
            content: "Fixed the review finding.",
            timestamp: "2026-08-12T12:01:00Z",
          },
          {
            id: "deploy",
            type: "user",
            content: "[GitHub] Deployment finished for PR #42.",
            timestamp: "2026-08-12T12:02:00Z",
          },
        ]}
        reviewResult={{ status: "passed", confidence: 5, checksPassed: 8 }}
      />,
    );

    expect(html).toContain('aria-label="Review loop, Ready to merge, PR #42"');
    expect(html).toContain("Ready to merge");
  });

  test("opens to icon-led review steps and a final checked result", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        reviewLoopsOpen
        entries={[
          {
            id: "review",
            type: "user",
            content: "[GitHub] <!--os:review-handoff-->\nReview PR #42",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "read",
            type: "tool_use",
            toolUseId: "read-call",
            toolName: "Read",
            toolInput: { filePath: "/tmp/report.txt" },
            content: "Using Read",
            timestamp: "2026-08-12T12:00:01Z",
          },
          {
            id: "read-result",
            type: "tool_result",
            toolUseId: "read-call",
            content: "ok",
            timestamp: "2026-08-12T12:00:02Z",
          },
          {
            id: "read2",
            type: "tool_use",
            toolUseId: "read-call-2",
            toolName: "Read",
            toolInput: { filePath: "/tmp/notes.txt" },
            content: "Using Read",
            timestamp: "2026-08-12T12:00:03Z",
          },
          {
            id: "read2-result",
            type: "tool_result",
            toolUseId: "read-call-2",
            content: "ok",
            timestamp: "2026-08-12T12:00:04Z",
          },
        ]}
        reviewResult={{ status: "passed", confidence: 5, checksPassed: 8 }}
      />,
    );
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('data-tool-run="true"');
    expect(html).toContain(">Read 2 files<");
    expect(html).not.toContain("report.txt");
    expect(html).toContain('aria-label="Review passed"');
    expect(html).toContain("M4.75 12C4.75 7.99594");
    expect(html).toContain("M9.75 12.75L10.1837 13.6744");
    expect(html).toContain("ReviewLoopBlock__styles.resultPassed");
    expect(html).toContain("1 round · 5/5 · 8 checks passed");
    expect(html).toContain("ReviewLoopBlock__styles.work");
    expect(html).toContain('data-progress-work=""');
    expect(html).toContain("ReviewLoopBlock__styles.resultGlyph");
    expect(html).toContain("ReviewLoopBlock__styles.chevronOpen");
    expect(html).not.toMatch(WORKED_TITLE);
  });

  test("shows progress while a loop is still fixing feedback", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        live
        entries={[
          {
            id: "review",
            type: "user",
            content:
              "[GitHub] <!--os:review-handoff-->\n🔍 This session's PR #42 was just reviewed and is not merge-ready.",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix",
            type: "assistant",
            content: "Fixing the review finding.",
            timestamp: "2026-08-12T12:01:00Z",
          },
        ]}
        reviewResult={{ status: "passed", confidence: 5, checksPassed: 8 }}
      />,
    );
    expect(html).toContain("Working");
    expect(html).toContain('role="status">Review in progress');
    expect(html).toContain("data-text-shimmer");
    expect(html).not.toContain('aria-label="Review passed"');
  });

  test("shows pending review facts without a live shimmer after the worker settles", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "review",
            type: "user",
            content: "[GitHub] <!--os:review-handoff-->\nReview PR #42",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix",
            type: "assistant",
            content: "Waiting for checks.",
            timestamp: "2026-08-12T12:01:00Z",
          },
        ]}
        reviewResult={{ status: "pending", checksPassed: 7 }}
      />,
    );
    expect(html).toContain("Working");
    expect(html).not.toContain("Review in progress");
    expect(html).not.toContain("data-text-shimmer");
  });

  test("shows a failed state when review findings remain", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "review",
            type: "user",
            content: "[GitHub] <!--os:review-handoff-->\nReview PR #42",
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix",
            type: "assistant",
            content: "Could not resolve the finding.",
            timestamp: "2026-08-12T12:01:00Z",
          },
        ]}
        reviewResult={{
          status: "failed",
          confidence: 2,
          blocking: 1,
          checksFailed: 1,
        }}
      />,
    );
    expect(html).toContain('aria-label="Review loop, Needs changes, PR #42"');
    expect(html).toContain("Needs changes");
    expect(html).not.toContain("1 blocking");
    expect(html).not.toContain("1 check failed");
  });

  test("keeps every fix round in one loop", () => {
    const handoff =
      "[GitHub] <!--os:review-handoff-->\n🔍 This session's PR #42 was just reviewed and is not merge-ready.";
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          {
            id: "review-1",
            type: "user",
            content: handoff,
            timestamp: "2026-08-12T12:00:00Z",
          },
          {
            id: "fix-1",
            type: "assistant",
            content: "Fix round 1 is addressed and pushed.",
            timestamp: "2026-08-12T12:01:00Z",
          },
          {
            id: "recap",
            type: "system",
            content: "Session recap",
            timestamp: "2026-08-12T12:02:00Z",
          },
          {
            id: "review-2",
            type: "user",
            content: handoff,
            timestamp: "2026-08-12T12:03:00Z",
          },
          {
            id: "fix-2",
            type: "assistant",
            content: "Fix round 2 is addressed and pushed.",
            timestamp: "2026-08-12T12:04:00Z",
          },
        ]}
      />,
    );
    expect(html.match(/aria-label="Review loop,/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Review loop, 2 rounds, PR #42"');
    expect(html).not.toContain("Fix round 1 is addressed");
    expect(html).not.toContain("Session recap");
    expect(html).toContain("Fix round 2 is addressed");
  });

  test("closes the loop on its settle notice and leaves the wrap-up outside", () => {
    const entries: TranscriptEntry[] = [
      {
        id: "review",
        type: "user",
        content:
          "[GitHub] <!--os:review-handoff-->\n🔍 This session's PR #42 was just reviewed and is not merge-ready.",
        timestamp: "2026-08-12T12:00:00Z",
      },
      {
        id: "fix",
        type: "assistant",
        content: "Fix round 1 is addressed and pushed.",
        timestamp: "2026-08-12T12:01:00Z",
      },
      {
        id: "settled",
        type: "user",
        content:
          "[GitHub] <!--os:review-settled:passed-->\n✅ This session's PR #42 “t” passed review after 1 fix round.",
        timestamp: "2026-08-12T12:02:00Z",
      },
      {
        id: "wrap",
        type: "assistant",
        content: "Where things stand: the retry path now fails fast.",
        timestamp: "2026-08-12T12:03:00Z",
      },
    ];
    const closed = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(closed.match(/aria-label="Review loop,/g)).toHaveLength(1);
    expect(closed).toContain('aria-label="Review loop, Review passed, PR #42"');
    expect(closed).not.toContain("Fix round 1 is addressed");
    expect(closed).not.toContain("PR #42 review passed");
    expect(closed).toContain("Where things stand: the retry path");

    const open = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} reviewLoopsOpen />,
    );
    expect(open).toContain("Fix round 1 is addressed");
    expect(open).toContain("PR #42 review passed");
    expect(open).toContain("Where things stand: the retry path");
  });

  test("spaces a message between an opened loop's tool rows evenly", () => {
    const bash = (id: string): TranscriptEntry[] => [
      {
        id,
        type: "tool_use",
        content: "",
        timestamp: "2026-08-12T12:01:00Z",
        toolName: "Bash",
        toolUseId: `use-${id}`,
        toolInput: { command: "git status" },
      },
      {
        id: `res-${id}`,
        type: "tool_result",
        content: "ok",
        timestamp: "2026-08-12T12:01:01Z",
        toolUseId: `use-${id}`,
      },
    ];
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        reviewLoopsOpen
        entries={[
          {
            id: "review",
            type: "user",
            content:
              "[GitHub] <!--os:review-handoff-->\n🔍 This session's PR #42 was just reviewed and is not merge-ready.",
            timestamp: "2026-08-12T12:00:00Z",
          },
          ...bash("a"),
          {
            id: "mid",
            type: "assistant",
            content: "The finding does not hold.",
            timestamp: "2026-08-12T12:02:00Z",
          },
          ...bash("b"),
          {
            id: "wrap",
            type: "assistant",
            content: "I left the code unchanged.",
            timestamp: "2026-08-12T12:03:00Z",
          },
        ]}
      />,
    );
    const row = (id: string) =>
      html.match(new RegExp(`<div class="([^"]*)" data-eid="${id}"`))?.[1];
    // Tool rows sit flush, so the message carries the gap on both sides
    // rather than a turn's 16px below and nothing above.
    expect(row("mid")).toContain("msg-classes__msgStyles.rowStep");
    expect(row("mid")).not.toContain("msg-classes__msgStyles.rowTurn");
    expect(row("wrap")).toContain("msg-classes__msgStyles.rowTurn");
  });
});

describe("TranscriptBlocks progress rows", () => {
  const row = (
    id: string,
    type: TranscriptEntry["type"],
    content: string,
    seq: number,
    extra: Partial<TranscriptEntry> = {},
  ): TranscriptEntry => ({
    id,
    type,
    content,
    timestamp: new Date(
      Date.parse("2026-01-01T00:00:00Z") + seq * 1000,
    ).toISOString(),
    seq,
    changeSeq: seq,
    ...extra,
  });
  const updates = [
    row("request", "user", "Fix the retry test", 1),
    row("running", "assistant", "◷ **CI**: Running", 2),
    row("wake", "user", "", 3, { turnBoundary: true }),
    row("done", "assistant", "✓ **CI**: All checks passed", 4),
  ];

  test("shows one latest status row, without a duplicate message or footer", () => {
    const html = renderToStaticMarkup(<TranscriptBlocks entries={updates} />);
    expect(html.match(/data-progress-topic="CI"/g)).toHaveLength(1);
    expect(html).toContain("All checks passed");
    expect(html).toContain("Show update history");
    expect(html).not.toContain("Worked");
    expect(html).not.toContain("Checked back");
    expect(html).not.toContain("Duplicate from here");
  });

  test("progress-only scheduled turns do not leave repeated scheduling notices", () => {
    const scheduled = updates.map((entry) =>
      entry.turnBoundary
        ? {
            ...entry,
            turnBoundary: undefined,
            content: "<!--os:scheduled-prompt:ci-->\nCheck CI.",
          }
        : entry,
    );
    const html = renderToStaticMarkup(<TranscriptBlocks entries={scheduled} />);
    expect(html.match(/data-progress-topic="CI"/g)).toHaveLength(1);
    expect(html).not.toContain("Scheduled check-back");
  });

  test("a scheduled check-back folds to its title, with no show label", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          row("u", "user", "Watch the build", 1),
          row("a", "assistant", "Started the build.", 2),
          row(
            "wake",
            "user",
            "<!--os:scheduled-prompt:build-->\nCheck the build.",
            3,
          ),
        ]}
      />,
    );
    expect(html).toContain("Scheduled check-back");
    expect(html).not.toContain(">show<");
    expect(html).not.toContain("Check the build.");
  });

  test("worker reports do not turn intermediate status narration into an invisible owner", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          row("u", "user", "Check CI", 1),
          row("running", "assistant", "◷ **CI**: Running", 2),
          row(
            "worker",
            "user",
            "[worker w] <!--os:worker-report-->\nChecks passed.",
            3,
          ),
          row("passed", "assistant", "✓ **CI**: All checks passed", 4),
        ]}
      />,
    );
    expect(html.match(/data-progress-topic="CI"/g)).toHaveLength(1);
    expect(html).toContain("All checks passed");
  });

  test("repeated progress statuses preserve one check-back work fold", () => {
    const work: TranscriptEntry[] = [row("u", "user", "Check CI", 1)];
    for (let i = 0; i < 3; i++) {
      work.push(
        row(`wake-${i}`, "user", "", 2 + i * 3, { turnBoundary: true }),
      );
      work.push(
        row(`tool-${i}`, "tool_use", "", 3 + i * 3, {
          toolName: "Bash",
          toolUseId: `tool-${i}`,
          toolInput: { command: "check-build" },
        }),
      );
      work.push(
        row(
          `status-${i}`,
          "assistant",
          i === 2 ? "✓ **CI**: All checks passed" : "◷ **CI**: Running",
          4 + i * 3,
        ),
      );
    }
    const html = renderToStaticMarkup(<TranscriptBlocks entries={work} />);
    expect(html).not.toContain("Checked back");
    expect(html.match(/data-progress-topic="CI"/g)).toHaveLength(1);
    expect(html).toContain("Show work and earlier updates");
    expect(html).not.toContain("check-build");

    const open = renderToStaticMarkup(
      <TranscriptBlocks entries={work} reviewLoopsOpen />,
    );
    expect(open).toContain("Ran 1 command");
    expect(open).toContain('aria-label="Earlier updates"');
  });

  const shipped = [
    row("u", "user", "Ship it", 1),
    row("ci", "assistant", "◷ **CI**: Running", 2),
    row("wake-1", "user", "", 3, { turnBoundary: true }),
    row("tool-1", "tool_use", "", 4, {
      toolName: "Bash",
      toolUseId: "tool-1",
      toolInput: { command: "gh pr checks" },
    }),
    row("deploy", "assistant", "◷ **Deployment**: Running", 5),
    row("wake-2", "user", "", 6, { turnBoundary: true }),
    row("tool-2", "tool_use", "", 7, {
      toolName: "Bash",
      toolUseId: "tool-2",
      toolInput: { command: "deploy status" },
    }),
    row("live", "assistant", "Live: the change is out.", 68),
  ];

  test("an answered task folds its statuses and check-backs into one work row", () => {
    const html = renderToStaticMarkup(<TranscriptBlocks entries={shipped} />);
    expect(html).not.toContain("data-progress-topic");
    expect(html).not.toContain("Checked back");
    expect(html.match(/Worked for 1m/g)).toHaveLength(2);
    expect(html).not.toContain("Deployment: Running");
    expect(html).toContain("Live: the change is out.");

    const open = renderToStaticMarkup(
      <TranscriptBlocks entries={shipped} reviewLoopsOpen />,
    );
    // Read after the fact, a status says what the wait was, not "Running".
    expect(open).toContain("Waited for CI · 1s");
    // A CI wait without a result keeps the dashed ring; others keep the clock.
    expect(open).toContain('stroke-dasharray="2.6 2.6"');
    expect(open).toContain("M12 8.25V12L14.75 14.25");
    expect(open).toContain("Waited for deployment · 1s");
    expect(open).not.toContain("CI: Running");
    expect(open).toContain("Ran 1 command");
  });

  test("a mid-turn update closes the wait it reports on", () => {
    const closed = [
      ...shipped.slice(0, 4),
      row("ci-done", "assistant", "✓ **CI**: All checks passed", 4),
      ...shipped.slice(4),
    ];
    const open = renderToStaticMarkup(
      <TranscriptBlocks entries={closed} reviewLoopsOpen />,
    );
    expect(open).toContain("CI passed · 2s");
    // CI takes a check run's circled check, not the plain one.
    expect(open).toContain("M4.75 12C4.75 7.99594");
    expect(open).not.toContain("All checks passed");
    expect(open).not.toContain("Waited for CI");
    expect(open).toContain("Waited for deployment · 1s");
  });

  test("an answered task folds the same way across indexed ranges", () => {
    const index = shipped.map((entry) => ({
      id: entry.id,
      seq: entry.seq!,
      changeSeq: entry.seq!,
      timestampMs: Date.parse(entry.timestamp),
      contentLength: entry.content.length,
      role: entry.turnBoundary ? ("check_back" as const) : entry.type,
    }));
    const html = renderToStaticMarkup(
      <TranscriptBlocks entries={shipped} transcriptIndex={index} />,
    );
    expect(html).not.toContain("data-progress-topic");
    expect(html).not.toContain("Checked back");
    expect(html).toContain("Worked for 1m");
    expect(html).toContain("Live: the change is out.");
  });

  test("a check-back joins a task an automated event started, across indexed ranges", () => {
    const conflict =
      "[GitHub] PR #7 “Add a toggle” now has merge conflicts with its base branch. This session is assigned to handle it.";
    const entries = [
      row("event", "user", conflict, 1),
      row("tool", "tool_use", "", 2, {
        toolName: "Bash",
        toolUseId: "tool",
        toolInput: { command: "git merge origin/main" },
      }),
      row("report", "assistant", "Merged main in. Waiting on CI.", 30),
      row("wake", "user", "", 90, { turnBoundary: true }),
      row("final", "assistant", "No checks failed on PR #7.", 95),
    ];
    const index = entries.map((entry) => ({
      id: entry.id,
      seq: entry.seq!,
      changeSeq: entry.seq!,
      timestampMs: Date.parse(entry.timestamp),
      contentLength: entry.content.length,
      role: entry.turnBoundary
        ? ("check_back" as const)
        : entry.id === "event"
          ? ("notice" as const)
          : entry.type,
    }));
    const loaded = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    const indexed = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} transcriptIndex={index} />,
    );
    for (const html of [loaded, indexed]) {
      // One row for the whole task, named by the event and timed from it,
      // not a "Worked for 5s" row for the wake turn alone.
      expect(html).toContain(
        '>PR #7 now has merge conflicts with its base branch</span><span class="ReviewLoopBlock__styles.meta">· 1m</span>',
      );
      expect(html).not.toMatch(/>Worked for/);
      expect(html).not.toContain("Merged main in");
      expect(html).toContain("No checks failed on PR #7.");
    }
  });

  test("a wrap-up stays visible above a check-back's answer", () => {
    const settled =
      "[GitHub] <!--os:review-settled:passed-->\n✅ This session's PR #7 “Add a toggle” passed review. Write a short wrap-up.";
    const wrapUp =
      "PR #7 passed review.\n\n**Still to do**\n\n- Decide how to split the menus.";
    const entries = [
      row("ask", "user", "Is the menu weird?", 1),
      row("reply", "assistant", "Somewhat, yes.", 2),
      row("settled", "user", settled, 3),
      row("tool", "tool_use", "", 4, {
        toolName: "Bash",
        toolUseId: "tool",
        toolInput: { command: "gh pr checks 7" },
      }),
      row("wrap", "assistant", wrapUp, 30),
      row("wake", "user", "", 90, { turnBoundary: true }),
      row("final", "assistant", "No checks failed on PR #7.", 95),
    ];
    const index = entries.map((entry) => ({
      id: entry.id,
      seq: entry.seq!,
      changeSeq: entry.seq!,
      timestampMs: Date.parse(entry.timestamp),
      contentLength: entry.content.length,
      role: entry.turnBoundary
        ? ("check_back" as const)
        : entry.id === "settled"
          ? ("notice" as const)
          : entry.type,
    }));
    const loaded = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    const indexed = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} transcriptIndex={index} />,
    );
    for (const html of [loaded, indexed]) {
      // The settle notice names the work it started, like any GitHub event.
      expect(html).toContain(
        '>PR #7 review passed</span><span class="ReviewLoopBlock__styles.meta">· 27s</span>',
      );
      expect(html).toContain("Still to do");
      // The wake did no work, so its answer just follows.
      expect(html).not.toMatch(/>Worked for/);
      expect(html).toContain("No checks failed on PR #7.");
    }
    const open = renderToStaticMarkup(
      <TranscriptBlocks entries={entries} reviewLoopsOpen />,
    );
    expect(open).not.toContain("Write a short wrap-up");
  });

  test("a check-back that worked gets its own row under a kept answer", () => {
    const entries = [
      row("ask", "user", "Ship it", 1),
      row("plan", "assistant", "Shipped.\n\n- Should I also tag a release?", 2),
      row("wake", "user", "", 60, { turnBoundary: true }),
      row("tool", "tool_use", "", 61, {
        toolName: "Bash",
        toolUseId: "tool",
        toolInput: { command: "gh pr checks" },
      }),
      row("final", "assistant", "CI is green.", 70),
    ];
    const html = renderToStaticMarkup(<TranscriptBlocks entries={entries} />);
    expect(html).toContain("Should I also tag a release?");
    expect(html.match(/>Worked for 10s<\/span>/g)).toHaveLength(1);
    expect(html).toContain("CI is green.");
    expect(html).not.toContain("Checked back");
  });

  test("a running task keeps its status row", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks entries={shipped.slice(0, -1)} live />,
    );
    expect(html.match(/data-progress-topic=/g)).toHaveLength(1);
    expect(html).toContain('data-progress-topic="Deployment"');
  });

  test("progress does not split a multi-round review loop", () => {
    const handoff = "[GitHub] <!--os:review-handoff-->\nReview PR #42";
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          row("handoff-1", "user", handoff, 1),
          row("status-1", "assistant", "◷ **Review**: Fixing", 2),
          row("handoff-2", "user", handoff, 3),
          row("status-2", "assistant", "✓ **Review**: Fixed", 4),
        ]}
      />,
    );
    expect(html.match(/aria-label="Review loop"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Review loop, 2 rounds, PR #42"');
    expect(html).toContain("Fixing");
    expect(html).toContain("Fixed");
  });

  test("a single status is readable text, not an unavailable button", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[row("s", "assistant", "◷ **CI**: Running", 1)]}
      />,
    );
    expect(html).toContain('role="status"');
    expect(html).not.toContain("<button");
    expect(html).not.toContain('aria-disabled="true"');
  });

  test("shares the row across separately indexed turn ranges", () => {
    const index = updates.map((entry) => ({
      id: entry.id,
      seq: entry.seq!,
      changeSeq: entry.seq!,
      timestampMs: Date.parse(entry.timestamp),
      contentLength: entry.content.length,
      role: entry.turnBoundary ? ("check_back" as const) : entry.type,
    }));
    const html = renderToStaticMarkup(
      <TranscriptBlocks entries={updates} transcriptIndex={index} />,
    );
    expect(html.match(/data-progress-topic="CI"/g)).toHaveLength(1);
    expect(html).toContain("All checks passed");
  });

  test("a blocker reads as the answer, with the statuses folded behind it", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          ...updates,
          row("wake2", "user", "", 5, { turnBoundary: true }),
          row(
            "blocker",
            "assistant",
            "The real editor is unverified. Its preview will not start.",
            6,
          ),
        ]}
      />,
    );
    expect(html).not.toContain("data-progress-topic");
    expect(html).toContain("Worked");
    expect(html).toContain("The real editor is unverified");
  });

  test("never folds a mixed status and question into a progress row", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          row("mixed", "assistant", "✓ **CI**: Passed\n\nShould I merge?", 1),
        ]}
      />,
    );
    expect(html).not.toContain("data-progress-topic");
    expect(html).toContain("Should I merge?");
  });

  test("a later tool makes a status narration rather than a disappearing anchor", () => {
    const html = renderToStaticMarkup(
      <TranscriptBlocks
        entries={[
          updates[0]!,
          updates[1]!,
          row("tool", "tool_use", "", 3, {
            toolName: "Bash",
            toolUseId: "bash-1",
            toolInput: { command: "bun test" },
          }),
          row("result", "tool_result", "Passed", 4, { toolUseId: "bash-1" }),
          row("final", "assistant", "✓ **CI**: All checks passed", 5),
        ]}
      />,
    );
    expect(html.match(/data-progress-topic="CI"/g)).toHaveLength(1);
    expect(html).toContain("All checks passed");
  });
});
