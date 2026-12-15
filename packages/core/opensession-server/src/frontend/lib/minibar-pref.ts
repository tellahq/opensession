// Which items the new layout's minibar shows besides Sessions (right-click
// the minibar, or ⋯ → Show in minibar). A makeUserPref instance, so the
// choice follows the person across devices. Everything left out is one click
// away in the minibar's ⋯ menu.

import { useSyncExternalStore } from "react";
import {
  decodeMinibarItems,
  DEFAULT_MINIBAR_ITEMS,
  DEFAULT_SIDEBAR_SHORTCUTS,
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

// The preview has its own choices. In particular it must not inherit the
// minibar's migration that adds Team to older preferences.
const shortcuts = userPref.makeUserPref<string>({
  localKey: "opensession-sidebar-shortcuts",
  prefKey: "sidebar-shortcuts",
  changeEvent: "opensession-sidebar-shortcuts-changed",
  defaultValue: normalizeMinibarItems(DEFAULT_SIDEBAR_SHORTCUTS),
  perUser: true,
  decode: (raw) => (raw ? normalizeMinibarItems(raw.split(",")) : null),
  encode: (value) => value || "-",
});

export function parseMinibarItems(value: string): ReadonlySet<MinibarItemId> {
  return new Set(
    value.split(",").filter((id): id is MinibarItemId => KNOWN.has(id)),
  );
}

/** The items in the bar, as the stored string (parse with parseMinibarItems). */
export function useMinibarItems(single = false): string {
  const store = single ? shortcuts : pref;
  return useSyncExternalStore(store.onChanged, store.get, store.get);
}

export function setMinibarItemShown(
  id: MinibarItemId,
  shown: boolean,
  single = false,
): void {
  const store = single ? shortcuts : pref;
  const current = parseMinibarItems(store.get());
  const next = new Set<string>(current);
  if (shown) next.add(id);
  else next.delete(id);
  store.set(normalizeMinibarItems(next));
}
