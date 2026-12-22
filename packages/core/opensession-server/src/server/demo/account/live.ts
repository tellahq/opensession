/**
 * What moves in a demo account once the server is up: teammates who are
 * looking at sessions, questions still waiting for an answer, and sessions
 * that are in the middle of a turn. Each goes through the path a person or a
 * run uses, so clients see ordinary frames.
 */

import { readFile, writeFile } from "fs/promises";
import { join } from "path";
import { offerAskCard, type AskQuestionInput } from "../../asks";
import { getSessionControl } from "../../session-control";
import {
  joinSession,
  markClientSeen,
  setClientTyping,
  type WebSocketClient,
} from "../../ws-hub";
import { demoSessionId, loadDemoDataset, type DemoSession } from "./dataset";
import { demoRoot } from "./pr-host";

/** Inside the presence window, so a face stays while the demo runs. */
const SEEN_MS = 20_000;
/** How long a teammate's draft shows before they think again. */
const TYPING_MS = 45_000;

interface LiveState {
  started: boolean;
  timers: Set<ReturnType<typeof setTimeout>>;
}

const g = globalThis as { __osDemoAccountLive?: LiveState };

const progressPath = () => join(demoRoot(), "progress.json");

interface Progress {
  answered: string[];
  ran: string[];
}

async function readProgress(): Promise<Progress> {
  return readFile(progressPath(), "utf-8")
    .then((text) => JSON.parse(text) as Progress)
    .catch(() => ({ answered: [], ran: [] }));
}

let writes: Promise<void> = Promise.resolve();

function note(kind: keyof Progress, id: string): Promise<void> {
  writes = writes
    .then(async () => {
      const progress = await readProgress();
      if (progress[kind].includes(id)) return;
      progress[kind].push(id);
      await writeFile(progressPath(), JSON.stringify(progress));
    })
    .catch((error) => console.error("[demo] progress not saved:", error));
  return writes;
}

/** A teammate with a session open: a viewer with nobody reading its frames. */
function openAs(name: string, session: DemoSession): WebSocketClient {
  const id = demoSessionId(session.id);
  const viewer = {
    data: {
      watchingSessionId: id,
      user: name,
      authUser: null,
      authLogin: null,
      away: false,
    },
    send() {},
    close() {},
  } as unknown as WebSocketClient;
  joinSession(viewer, id);
  return viewer;
}

async function send(id: string, text: string, by: string): Promise<void> {
  const result = await getSessionControl().deliverToSession(
    demoSessionId(id),
    text,
    by,
  );
  if (result.status === "error") throw new Error(result.message);
}

export async function startDemoAccount(): Promise<void> {
  const state = (g.__osDemoAccountLive ??= {
    started: false,
    timers: new Set(),
  });
  if (state.started) return;
  state.started = true;
  const data = await loadDemoDataset();
  const progress = await readProgress();

  const viewers: { viewer: WebSocketClient; session: DemoSession }[] = [];
  for (const session of data.sessions)
    for (const name of session.here ?? [])
      viewers.push({ viewer: openAs(name, session), session });
  const typingUntil = Date.now() + TYPING_MS;
  const seen = setInterval(() => {
    for (const { viewer } of viewers) markClientSeen(viewer, true);
  }, SEEN_MS);
  seen.unref?.();
  const typing = setInterval(() => {
    if (Date.now() > typingUntil) return clearInterval(typing);
    for (const { viewer, session } of viewers)
      if (session.typing === viewer.data.user)
        setClientTyping(viewer, demoSessionId(session.id), true);
  }, 2_000);
  typing.unref?.();

  for (const session of data.sessions) {
    if (session.ask && !progress.answered.includes(session.id)) {
      const id = demoSessionId(session.id);
      await offerAskCard(
        id,
        [
          {
            header: session.ask.header ?? "Question",
            question: session.ask.question,
            options: session.ask.options,
          },
        ] as AskQuestionInput[],
        (answers) => {
          void note("answered", session.id);
          const answer = Object.values(answers ?? {}).join(", ");
          if (answer)
            void send(session.id, answer, data.me).catch((error) =>
              console.error(`[demo] ${session.id} did not go on:`, error),
            );
        },
      );
    }
    if (session.run && !progress.ran.includes(session.id)) {
      const by = session.run.by ?? session.by;
      await send(session.id, session.run.prompt, by).then(
        () => note("ran", session.id),
        (error) => console.error(`[demo] ${session.id} did not start:`, error),
      );
    }
  }
}
