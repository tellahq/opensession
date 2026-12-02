// How the Team place lists who is working now: everyone in one list under
// their name, or split into a band per repo with the same people inside. Set
// from the ⋯ beside the Team title. A makeUserPref instance, so the choice
// follows the person across devices.
//
// The store is made on first use, not at import, so a module that only wants
// the type does not start a server hydration.

import { useSyncExternalStore } from "react";
import * as UserPref from "./user-pref";

export type TeamGrouping = "list" | "repo";

let store: UserPref.UserPref<TeamGrouping> | undefined;

function prefStore(): UserPref.UserPref<TeamGrouping> {
  store ??= UserPref.makeUserPref<TeamGrouping>({
    localKey: "opensession-team-grouping",
    prefKey: "team-grouping",
    changeEvent: "opensession-team-grouping-changed",
    defaultValue: "list",
    // New after preferences began to sync: nothing browser-wide to carry over.
    perUser: true,
    decode: (v) => (v === "list" || v === "repo" ? v : null),
    encode: (v) => v,
  });
  return store;
}

const browser = () =>
  typeof window !== "undefined" && typeof localStorage !== "undefined";

function get(): TeamGrouping {
  return browser() ? prefStore().get() : "list";
}

function subscribe(handler: () => void): () => void {
  return browser() ? prefStore().onChanged(handler) : () => {};
}

export function setTeamGrouping(value: TeamGrouping): void {
  if (browser()) prefStore().set(value);
}

export function useTeamGrouping(): TeamGrouping {
  return useSyncExternalStore(subscribe, get, () => "list");
}
