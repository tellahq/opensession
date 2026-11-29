import { useEffect, useState } from "react";
import {
  fetchPeopleStatus,
  type SlackPersonStatus,
} from "../lib/api/slack-channels";

const POLL_MS = 2 * 60_000;

/**
 * Who among `ids` is around and their status emoji, asked for when the list
 * changes and every two minutes while the page is visible. Slack's presence
 * call is rate limited, so the server caches each person for a minute.
 */
export function usePeopleStatus(
  ids: readonly string[],
): ReadonlyMap<string, SlackPersonStatus> {
  const [people, setPeople] = useState<ReadonlyMap<string, SlackPersonStatus>>(
    () => new Map(),
  );
  const key = [...ids].sort().join(",");
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      void fetchPeopleStatus(key.split(","))
        .then((body) => {
          if (alive)
            setPeople(
              new Map(body.people.map((person) => [person.id, person])),
            );
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [key]);
  return people;
}
