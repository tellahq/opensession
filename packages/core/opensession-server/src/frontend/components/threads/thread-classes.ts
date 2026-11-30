import type { ThreadState } from "../../lib/session-threads";
import type { DotTone } from "../../ui/status";

/** The tone of the state dot (`Dot`, ui/status) every thread row and card
 *  leads with. A working thread's dot also breathes (`THREAD_DOT_WORKING`). */
export const THREAD_DOT: Record<ThreadState, DotTone> = {
  blocked: "blue",
  ready: "green",
  working: "yellow",
  idle: "line",
  shipped: "purple",
};

export const THREAD_DOT_WORKING = "motion-safe:animate-pulse";

/** A caption that only labels (the PR list's): a size down from the rows,
 *  like sidebar lanes, its word on the rows' text column. The thread groups'
 *  captions fold their group, so they are quiet Buttons (ThreadsPanel). */
export const THREAD_CAPTION =
  "flex w-full items-center gap-1.5 px-2 pt-3 pb-1 text-label font-medium text-faint";
