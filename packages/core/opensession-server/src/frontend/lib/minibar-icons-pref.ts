// Minibar icons (Settings → Appearance → Minibar icons, default flat): the
// places in the new layout's minibar drawn as the stroked glyphs, or as
// glossy jelly bubbles (components/shell/BubbleGlyph.tsx). "Bubbly" colours
// every bubble; "When open" keeps them grey glass until you open or hover
// one. A makeUserPref instance, so the choice follows the person across
// devices.

import { useSyncExternalStore } from "react";
import * as userPref from "./user-pref";

export type MinibarIconsPref = "flat" | "bubbly" | "bubbly-open";

const pref = userPref.makeUserPref<MinibarIconsPref>({
  localKey: "opensession-minibar-icons",
  prefKey: "minibar-icons",
  changeEvent: "opensession-minibar-icons-changed",
  defaultValue: "flat",
  perUser: true,
  decode: (v) =>
    v === "flat" || v === "bubbly" || v === "bubbly-open" ? v : null,
  encode: (v) => v,
});

export const setMinibarIconsPref = pref.set;

export function useMinibarIconsPref(): MinibarIconsPref {
  return useSyncExternalStore(pref.onChanged, pref.get, () => "flat");
}
