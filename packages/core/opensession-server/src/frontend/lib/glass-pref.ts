// Glass (Settings → Appearance → Glass, default off): glossy controls, a
// frosted composer and a soft accent glow in the chrome. A makeUserPref
// instance, so the choice follows the person across devices. Applied as
// `html[data-material="glass"]`, which styles/base-material.css reads.
//
// The pre-paint script in index.html sets the same attribute from the same
// key before first paint; keep the key and value in sync with it.

import { useSyncExternalStore } from "react";
import * as userPref from "./user-pref";

const pref = userPref.makeUserPref<boolean>({
  localKey: "opensession-glass",
  prefKey: "glass",
  changeEvent: "opensession-glass-changed",
  defaultValue: false,
  perUser: true,
  decode: (v) => (v === "on" ? true : v === "off" ? false : null),
  encode: (on) => (on ? "on" : "off"),
});

export const setGlassPref = pref.set;

export function useGlassPref(): boolean {
  return useSyncExternalStore(pref.onChanged, pref.get, () => false);
}

function apply() {
  const html = document.documentElement;
  if (pref.get()) html.dataset.material = "glass";
  else delete html.dataset.material;
}

/** Applies the saved choice to the page, now and whenever it changes. */
export function startGlassPref(): void {
  apply();
  pref.onChanged(apply);
}
