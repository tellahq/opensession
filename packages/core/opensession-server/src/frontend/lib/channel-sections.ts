// Your own sections in the Channels sidebar, the way Slack's sidebar has
// them (Start, Projects, ...). Slack keeps its sections behind an API only
// its own client may call, so these are Open Session's: a per-person pref
// that follows you across devices. A conversation sits in at most one
// section; the rest stay under Channels and Direct messages.

import { useSyncExternalStore } from "react";
import {
  decodeHidden,
  decodeSections,
  isFolded,
  movedChannel,
  type SidebarSort,
  withoutChannel,
  type ChannelSection,
} from "./channel-section-model";
import * as userPref from "./user-pref";

export {
  foldedRows,
  isFolded,
  jumpMatches,
  sortedRows,
  type SidebarSort,
  sidebarGroups,
  staysHidden,
  type ChannelSection,
  type SidebarGroup,
} from "./channel-section-model";

const EMPTY: ChannelSection[] = [];

// The stored string is the snapshot, so a read returns the same value until
// something changes (useSyncExternalStore compares by identity).
const pref = userPref.makeUserPref<string>({
  localKey: "opensession-channel-sections",
  prefKey: "channel-sections",
  changeEvent: "opensession-channel-sections-changed",
  defaultValue: "[]",
  perUser: true,
  decode: (raw) => (decodeSections(raw) ? raw! : null),
  encode: (value) => value,
});

let cachedRaw = "";
let cached: ChannelSection[] = EMPTY;
function parsed(raw: string): ChannelSection[] {
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = decodeSections(raw) ?? EMPTY;
  }
  return cached;
}

export function useChannelSections(): ChannelSection[] {
  return parsed(useSyncExternalStore(pref.onChanged, pref.get, pref.get));
}

function save(sections: ChannelSection[]) {
  pref.set(JSON.stringify(sections));
}

function current(): ChannelSection[] {
  return parsed(pref.get());
}

function newId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function moveChannelToSection(
  channelId: string,
  sectionId: string | null,
  before?: string,
): void {
  save(movedChannel(current(), channelId, sectionId, before));
}

/** A new section at the end, holding `channelId` when one is given. */
export function createSection(name: string, channelId?: string): void {
  const base = channelId ? withoutChannel(current(), channelId) : current();
  save([
    ...base,
    { id: newId(), name: name.trim(), channels: channelId ? [channelId] : [] },
  ]);
}

export function renameSection(id: string, name: string): void {
  save(
    current().map((section) =>
      section.id === id ? { ...section, name: name.trim() } : section,
    ),
  );
}

/** Delete a section; its conversations go back to Channels and Direct
 *  messages. */
export function deleteSection(id: string): void {
  save(current().filter((section) => section.id !== id));
}

export function moveSection(id: string, by: -1 | 1): void {
  const sections = [...current()];
  const from = sections.findIndex((section) => section.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= sections.length) return;
  [sections[from], sections[to]] = [sections[to]!, sections[from]!];
  save(sections);
}

// Conversations you hid, the way Slack's sidebar leaves out channels you
// do not want to see. Slack does not tell apps which ones those are, so
// this is Open Session's own list, a per-person pref like the sections.
const hiddenPref = userPref.makeUserPref<string>({
  localKey: "opensession-channel-hidden",
  prefKey: "channel-hidden",
  changeEvent: "opensession-channel-hidden-changed",
  defaultValue: "[]",
  perUser: true,
  decode: (raw) => (decodeHidden(raw) ? raw! : null),
  encode: (value) => value,
});

let hiddenRaw = "";
let hiddenSet: ReadonlySet<string> = new Set();
function hiddenOf(raw: string): ReadonlySet<string> {
  if (raw !== hiddenRaw) {
    hiddenRaw = raw;
    hiddenSet = new Set(decodeHidden(raw) ?? []);
  }
  return hiddenSet;
}

export function useHiddenChannels(): ReadonlySet<string> {
  return hiddenOf(
    useSyncExternalStore(hiddenPref.onChanged, hiddenPref.get, hiddenPref.get),
  );
}

/** Hide or show conversations in the Channels sidebar. */
export function setChannelsHidden(ids: readonly string[], hide: boolean): void {
  const next = new Set(hiddenOf(hiddenPref.get()));
  for (const id of ids) {
    if (hide) next.add(id);
    else next.delete(id);
  }
  hiddenPref.set(JSON.stringify([...next]));
}

// Groups you folded or, for Hidden, unfolded: per person, like the rest.
const foldPref = userPref.makeUserPref<string>({
  localKey: "opensession-channel-folds",
  prefKey: "channel-folds",
  changeEvent: "opensession-channel-folds-changed",
  defaultValue: "[]",
  perUser: true,
  decode: (raw) => (decodeHidden(raw) ? raw! : null),
  encode: (value) => value,
});

let foldRaw = "";
let foldSet: ReadonlySet<string> = new Set();
function foldsOf(raw: string): ReadonlySet<string> {
  if (raw !== foldRaw) {
    foldRaw = raw;
    foldSet = new Set(decodeHidden(raw) ?? []);
  }
  return foldSet;
}

/** The sidebar groups whose fold differs from the default. */
export function useFlippedGroups(): ReadonlySet<string> {
  return foldsOf(
    useSyncExternalStore(foldPref.onChanged, foldPref.get, foldPref.get),
  );
}

/** Fold or unfold a sidebar group, remembered across devices. */
export function setGroupFolded(key: string, folded: boolean): void {
  const next = new Set(foldsOf(foldPref.get()));
  if (isFolded(key, new Set()) === folded) next.delete(key);
  else next.add(key);
  foldPref.set(JSON.stringify([...next]));
}

// How each sidebar group orders its rows, per person.
const sortPref = userPref.makeUserPref<SidebarSort>({
  localKey: "opensession-channel-sort",
  prefKey: "channel-sort",
  changeEvent: "opensession-channel-sort-changed",
  defaultValue: "default",
  perUser: true,
  decode: (raw) =>
    raw === "alpha" || raw === "recent" || raw === "default" ? raw : null,
  encode: (value) => value,
});

export function useSidebarSort(): SidebarSort {
  return useSyncExternalStore(sortPref.onChanged, sortPref.get, sortPref.get);
}

export function setSidebarSort(sort: SidebarSort): void {
  sortPref.set(sort);
}
