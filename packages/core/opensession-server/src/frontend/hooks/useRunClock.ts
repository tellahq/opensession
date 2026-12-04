import { useEffect, useState } from "react";

/**
 * The current time, ticking once a second on the run's own second
 * boundaries so an elapsed count never skips. `since` null with `ticking`
 * true ticks on wall-clock seconds (a retry countdown before the run's start
 * is known). Keep the caller tiny: everything it renders repaints per tick.
 */
export function useRunClock(since: number | null, ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      const into = since == null ? 0 : (((at - since) % 1000) + 1000) % 1000;
      timer = setTimeout(tick, 1000 - into);
    };
    tick();
    return () => clearTimeout(timer);
  }, [ticking, since]);
  return now;
}
