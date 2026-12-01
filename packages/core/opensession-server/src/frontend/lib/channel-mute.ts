// Your notification setting for each conversation, per person and across
// devices, like the sidebar's sections.
import { useSyncExternalStore } from "react";
import { decodeMutes, encodeMutes, type MuteLevel } from "./channel-mute-model";
import * as userPref from "./user-pref";

const mutePref = userPref.makeUserPref<string>({
  localKey: "opensession-channel-mutes",
  prefKey: "channel-mutes",
  changeEvent: "opensession-channel-mutes-changed",
  defaultValue: "[]",
  perUser: true,
  decode: (raw) => (decodeMutes(raw) ? raw! : null),
  encode: (value) => value,
});

let muteRaw = "";
let muteMap: ReadonlyMap<string, MuteLevel> = new Map();
function mutesOf(raw: string): ReadonlyMap<string, MuteLevel> {
  if (raw !== muteRaw) {
    muteRaw = raw;
    muteMap = decodeMutes(raw) ?? new Map();
  }
  return muteMap;
}

export function useChannelMutes(): ReadonlyMap<string, MuteLevel> {
  return mutesOf(
    useSyncExternalStore(mutePref.onChanged, mutePref.get, mutePref.get),
  );
}

export function setChannelMute(id: string, level: MuteLevel): void {
  const next = new Map(mutesOf(mutePref.get()));
  next.set(id, level);
  mutePref.set(encodeMutes(next));
}
