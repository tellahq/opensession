import type { UnifiedSession } from "./types";
import { clockOptions } from "./time";

type SessionLoop = NonNullable<UnifiedSession["loop"]>;

/** When the loop stops by itself, in the viewer's own clock ("14:30"), or
 *  null for an open-ended loop. */
function loopEndTime(loop: SessionLoop): string | null {
  if (!loop.until) return null;
  const until = new Date(loop.until);
  if (Number.isNaN(until.getTime())) return null;
  return until.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}

/** "Every 15m until 14:30". */
export function loopScheduleLabel(loop: SessionLoop): string {
  const every = `Every ${loop.intervalMinutes}m`;
  const end = loopEndTime(loop);
  return end ? `${every} until ${end}` : every;
}

/** "Until 14:30", or null for an open-ended loop. */
export function loopEndsLabel(loop: SessionLoop): string | null {
  const end = loopEndTime(loop);
  return end ? `Until ${end}` : null;
}
