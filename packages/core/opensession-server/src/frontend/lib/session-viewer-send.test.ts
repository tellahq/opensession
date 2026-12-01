import { expect, spyOn, test } from "bun:test";
import { sendSessionMessage } from "./session-viewer-send";
import { promptOutbox, type PromptOutboxInput } from "./prompt-outbox";
import type { OptimisticPendingPrompt } from "./pending-reconcile";
import { TranscriptViewStore } from "./transcript-view-store";
import * as userPicker from "../components/UserPicker";
import * as hides from "./hides";

function sendWhileBusy(workspacePreparing: boolean) {
  const sent: PromptOutboxInput[] = [];
  let pending: OptimisticPendingPrompt[] = [];
  const enqueue = spyOn(promptOutbox, "enqueue").mockImplementation((input) => {
    sent.push(input);
    return {
      ...input,
      clientId: "follow-up",
      state: "pending",
      attempts: 0,
      createdAt: 1,
      nextAttemptAt: 1,
    };
  });
  const user = spyOn(userPicker, "getCurrentUser").mockReturnValue("Alice");
  const unhide = spyOn(hides, "unhideForSession").mockImplementation(() => {});
  const keep = () => {};
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  try {
    sendSessionMessage("Also check the phone layout", undefined, [], {
      identity: {
        noEngine: false,
        noteMode: false,
        session: {
          id: "session",
          title: "New session",
          source: "opensession",
          branch: "work",
          worktreeDir: null,
          startedBy: "Alice",
          createdAt: "2026-12-01",
          lastActivity: "2026-12-01",
          isRunning: true,
          model: "model",
        },
      },
      draft: {
        draftKey: "session",
        images: [],
        files: [],
        quote: null,
        contextSessions: [],
        forkFrom: null,
        setImages: keep,
        setFiles: keep,
        setQuote: keep,
        setContextSessions: keep,
        setForkFrom: keep,
      },
      runtime: {
        isBusy: true,
        workspacePreparing,
        effort: "high",
        speed: "standard",
        pendingRef: { current: [] },
        // The send always appends through an updater.
        setPending(next) {
          if (next instanceof Function) pending = next(pending);
        },
        dispatch() {},
      },
      transcript: {
        viewStore: new TranscriptViewStore(),
        sequenceRef: { current: null },
        tailActionNeedsLayoutScrollRef: { current: false },
        cancelIndexAnchorHold() {},
        scrollToLatest() {},
      },
      send() {},
    });
  } finally {
    globalThis.requestAnimationFrame = raf;
    enqueue.mockRestore();
    user.mockRestore();
    unhide.mockRestore();
  }
  return { sent, pending };
}

test("a send while the workspace sets up joins the conversation, not the queue", () => {
  const { sent, pending } = sendWhileBusy(true);
  expect(sent.map((item) => item.busyMode)).toEqual(["steer"]);
  expect(pending.map((item) => item.busyMode)).toEqual(["steer"]);
});

test("a plain send during a running turn still queues", () => {
  const { sent, pending } = sendWhileBusy(false);
  expect(sent.map((item) => item.busyMode)).toEqual(["queue"]);
  expect(pending.map((item) => item.busyMode)).toEqual(["queue"]);
});
