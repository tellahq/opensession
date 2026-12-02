import { useRef, useState } from "react";
import { PULL_TRIGGER, pullOffset } from "../lib/edge-swipe";

/**
 * Pull to refresh for a phone list: dragging down from the top of the
 * scrolled element pulls a spinner in, and letting go far enough calls
 * `onRefresh`, holding the spinner until it settles.
 */
export function usePullToRefresh(onRefresh: () => Promise<void>) {
  const start = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const handlers = {
    onTouchStart: (event: React.TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      start.current =
        !refreshing && touch && event.currentTarget.scrollTop <= 0
          ? touch.clientY
          : null;
    },
    onTouchMove: (event: React.TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      if (start.current === null || !touch) return;
      setPull(pullOffset(touch.clientY - start.current));
    },
    onTouchEnd: () => {
      if (start.current === null) return;
      start.current = null;
      if (pull < PULL_TRIGGER) {
        setPull(0);
        return;
      }
      setRefreshing(true);
      void onRefresh()
        .catch(() => {})
        .then(() => {
          setRefreshing(false);
          setPull(0);
        });
    },
  };
  return { handlers, pull: refreshing ? PULL_TRIGGER : pull, refreshing };
}
