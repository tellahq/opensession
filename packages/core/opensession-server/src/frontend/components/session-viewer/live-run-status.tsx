import {
  createContext,
  useContext,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";
import type { RunActivity } from "@tellahq/opensession-protocol/events";
import type { LiveTurnStore } from "../../lib/live-turn-store";
import { pauseNeedsWords } from "../../lib/busy-activity";

/** What the transcript needs to know about the run it belongs to. */
export interface LiveRunStatus {
  store: LiveTurnStore;
  /** When the run started, for the elapsed time. */
  since?: number | null;
  /** When a stop was asked for; the busy row then says "Stopping…". */
  stoppingSince?: number | null;
}

export const LiveRunStatusContext = createContext<LiveRunStatus | null>(null);

const noSubscribe = () => () => {};
const getNull = () => null;
const getFalse = () => false;

/** Whether nothing but the dot and the time would show on the busy row: no
 * streamed words below the work, no compaction or retry to name, no stop. */
function useBusyRowBare(store: LiveTurnStore | null, stopping: boolean) {
  const getActivity = store?.getActivity ?? getNull;
  const activity = useSyncExternalStore(
    store?.subscribe ?? noSubscribe,
    getActivity,
    getActivity,
  );
  const getStreaming = store?.hasShownText ?? getFalse;
  const streaming = useSyncExternalStore(
    store?.subscribe ?? noSubscribe,
    getStreaming,
    getStreaming,
  );
  return (
    Boolean(store) && !stopping && !streaming && !pauseNeedsWords(activity)
  );
}

/**
 * The run's start time when the live work fold at the transcript's end
 * carries the run's dot and time in its own heading, otherwise null. One line
 * then says the turn is working ("● Running a command 17s ›"), where a
 * "Working" heading over the steps and a separate "● 17s" row under them said
 * it twice. Streamed words below the work, a compaction, a retry or a stop
 * hand the status back to the busy row.
 */
export function useLiveWorkHeading(candidate: boolean): number | null {
  const run = useContext(LiveRunStatusContext);
  const since = run?.since ?? null;
  const store = run?.store ?? null;
  const claims = candidate && store !== null && since !== null;
  // Before paint, so the busy row and the heading never both show the dot.
  useLayoutEffect(() => {
    if (!claims || !store) return;
    return store.claimWorkHeading();
  }, [claims, store]);
  const bare = useBusyRowBare(store, run?.stoppingSince != null);
  return claims && bare ? since : null;
}

/** The busy row steps aside while a live work heading carries its status. */
export function useBusyRowYields(
  store: LiveTurnStore,
  stoppingSince: number | null,
): boolean {
  const claimed = useSyncExternalStore(
    store.subscribe,
    store.workHeadingClaimed,
    store.workHeadingClaimed,
  );
  const bare = useBusyRowBare(store, stoppingSince != null);
  return claimed && bare;
}

/** Phases in which an open reasoning block is still what the model is doing.
 * Without a reported phase (an older server), the trailing thought is the
 * best evidence there is. */
function stillThinking(activity: RunActivity | null): boolean {
  return (
    activity == null ||
    activity.kind === "thinking" ||
    activity.kind === "waiting"
  );
}

/** The phase the engine last reported for the running turn, if any. */
export function useLiveRunActivity(): RunActivity | null {
  const run = useContext(LiveRunStatusContext);
  const getActivity = run?.store.getActivity ?? getNull;
  return useSyncExternalStore(
    run?.store.subscribe ?? noSubscribe,
    getActivity,
    getActivity,
  );
}

/**
 * The live state of a trailing reasoning block. `thinking` is false once the
 * engine has moved on (writing, preparing or running a tool), so the thought
 * stops shimmering and the transcript row of the new phase takes over. The
 * row at the end of the transcript only carries the dot and the elapsed time,
 * so the thought names itself.
 */
export function useLiveReasoningStatus(active: boolean) {
  const run = useContext(LiveRunStatusContext);
  const activity = useLiveRunActivity();
  return { thinking: active && (!run || stillThinking(activity)) };
}
