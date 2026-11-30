// 12- or 24-hour clock (Settings → Appearance → Time format). "System"
// follows where the computer is (its time zone's country, see
// lib/timezone-region), so someone in Amsterdam gets 24-hour times even with
// an English (US) browser. A makeUserPref instance, so
// an explicit choice follows the person across devices.

import { useSyncExternalStore } from "react";
import { setClockHourCycle } from "./time";
import { systemHourCycle } from "./timezone-region";
import * as userPref from "./user-pref";

export type TimeFormatPref = "system" | "12h" | "24h";

const pref = userPref.makeUserPref<TimeFormatPref>({
  localKey: "opensession-time-format",
  prefKey: "time-format",
  changeEvent: "opensession-time-format-changed",
  defaultValue: "system",
  decode: (v) => (v === "system" || v === "12h" || v === "24h" ? v : null),
  encode: (v) => v,
  perUser: true,
});

export const getTimeFormatPref = pref.get;
export const setTimeFormatPref = pref.set;
export const onTimeFormatChanged = pref.onChanged;

export function useTimeFormatPref(): TimeFormatPref {
  return useSyncExternalStore(pref.onChanged, pref.get, () => "system");
}

function apply() {
  const value = pref.get();
  setClockHourCycle(
    value === "12h" ? "h12" : value === "24h" ? "h23" : systemHourCycle(),
  );
}

/** Applies the saved choice to every clock, now and whenever it changes. */
export function startTimeFormatPref(): void {
  apply();
  pref.onChanged(apply);
}
