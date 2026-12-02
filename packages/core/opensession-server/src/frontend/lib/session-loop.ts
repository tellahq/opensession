import type { UnifiedSession } from "./types";
import { clockOptions } from "./time";

type SessionLoop = NonNullable<UnifiedSession["loop"]>;

/** "Every 15m until 14:30", in the viewer's own clock. */
export function loopScheduleLabel(loop: SessionLoop): string {
  const every = `Every ${loop.intervalMinutes}m`;
  if (!loop.until) return every;
  const until = new Date(loop.until);
  if (Number.isNaN(until.getTime())) return every;
  return `${every} until ${until.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", ...clockOptions() })}`;
}
