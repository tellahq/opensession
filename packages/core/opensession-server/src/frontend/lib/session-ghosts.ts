// Whether the session's ghosts are on screen or were a moment ago. Opening a
// session before its details arrive shows them in the app's frame
// (SessionSkeleton); the viewer that takes over shows the same ghosts while
// the transcript follows. It normally holds them back for a beat so a fast
// load does not flash them, but after a skeleton that beat would blank the
// pane between two identical frames. The viewer renders before the skeleton's
// cleanup runs, so a skeleton still mounted counts as shown.
const HANDOFF_MS = 250;

let mounted = 0;
let leftAt = Number.NEGATIVE_INFINITY;

/** Call on mount; the returned function on unmount. */
export function holdSessionGhosts(): () => void {
  mounted += 1;
  return () => {
    mounted -= 1;
    leftAt = Date.now();
  };
}

export function sessionGhostsJustShown(now = Date.now()): boolean {
  return mounted > 0 || now - leftAt < HANDOFF_MS;
}
