// Which items the new layout's minibar shows besides Sessions (right-click
// the minibar, or ⋯ → Show in minibar). A makeUserPref instance, so the
// choice follows the person across devices. Everything left out is one click
// away in the minibar's ⋯ menu.

import { useSyncExternalStore } from "react";
import {
  decodeMinibarItems,
  DEFAULT_MINIBAR_ITEMS,
  encodeMinibarItems,
  MINIBAR_ITEM_IDS,
  normalizeMinibarItems,
  type MinibarItemId,
} from "./minibar-items";
import * as userPref from "./user-pref";

const KNOWN: ReadonlySet<string> = new Set(MINIBAR_ITEM_IDS);

const pref = userPref.makeUserPref<string>({
  localKey: "opensession-minibar-items",
  prefKey: "minibar-items",
  changeEvent: "opensession-minibar-items-changed",
  defaultValue: normalizeMinibarItems(DEFAULT_MINIBAR_ITEMS),
  // New after preferences began to sync: nothing browser-wide to carry over.
  perUser: true,
  decode: (raw) => {
    if (raw == null || raw === "") return null;
    return decodeMinibarItems(raw);
  },
  encode: encodeMinibarItems,
});

export function parseMinibarItems(value: string): ReadonlySet<MinibarItemId> {
  return new Set(
    value.split(",").filter((id): id is MinibarItemId => KNOWN.has(id)),
  );
}

/** The items in the bar, as the stored string (parse with parseMinibarItems). */
export function useMinibarItems(): string {
  return useSyncExternalStore(pref.onChanged, pref.get, pref.get);
}

export function setMinibarItemShown(id: MinibarItemId, shown: boolean): void {
  const current = parseMinibarItems(pref.get());
  const next = new Set<string>(current);
  if (shown) next.add(id);
  else next.delete(id);
  pref.set(normalizeMinibarItems(next));
}
