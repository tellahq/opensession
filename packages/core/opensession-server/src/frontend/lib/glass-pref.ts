// Style (Settings → Appearance → Style, default Glass): how much shine the
// app wears. A makeUserPref instance, so the choice follows the person
// across devices.
//
//   · Glass: glossy controls that cast their colour, a tinted gradient
//     window with grain, and the bubbly minibar.
//   · Calm: the same tinted window and cards, but flat controls, a plain
//     tint on the minibar and sidebar, and the minibar's flat glyphs.
//   · Plain: the neutral grey look with no tint.
//
// Applied as `html[data-material="glass"]` (Glass and Calm), plus
// `data-calm` for Calm; styles/base-material.css reads both. Stored under
// the key that used to hold the Glass switch, so "on" and "off" keep their
// meaning.
//
// The pre-paint script in index.html sets the same attributes from the same
// key before first paint; keep the key and values in sync with it.

import { useSyncExternalStore } from "react";
import * as userPref from "./user-pref";

export type MaterialPref = "glass" | "calm" | "plain";

const STORED: Record<MaterialPref, string> = {
  glass: "on",
  calm: "calm",
  plain: "off",
};

const pref = userPref.makeUserPref<MaterialPref>({
  localKey: "opensession-glass",
  prefKey: "glass",
  changeEvent: "opensession-glass-changed",
  defaultValue: "glass",
  perUser: true,
  decode: (v) =>
    v === "on" ? "glass" : v === "calm" ? "calm" : v === "off" ? "plain" : null,
  encode: (v) => STORED[v],
});

export const setMaterialPref = pref.set;

export function useMaterialPref(): MaterialPref {
  return useSyncExternalStore(pref.onChanged, pref.get, () => "glass");
}

function apply() {
  const html = document.documentElement;
  const value = pref.get();
  if (value === "plain") delete html.dataset.material;
  else html.dataset.material = "glass";
  html.toggleAttribute("data-calm", value === "calm");
}

/** Applies the saved choice to the page, now and whenever it changes. */
export function startGlassPref(): void {
  apply();
  pref.onChanged(apply);
}
