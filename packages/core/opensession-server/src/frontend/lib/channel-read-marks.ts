// Where you last read each channel in this browser, so the sidebar's mention
// badge counts only mentions that came after. Slack's own cursor is not in
// the list it sends, so this keeps a copy of what this app marked read.

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { getCurrentUser } from "../components/UserPicker";

const CHANGE_EVENT = "opensession-channel-read-marks";
const storageKey = () => `opensession-channel-read-marks:${getCurrentUser()}`;
const Marks = z.record(z.string(), z.string());
/** Enough channels for anyone's sidebar; the oldest marks fall off. */
const MAX_MARKS = 300;

let cachedRaw: string | null = null;
let cached: Readonly<Record<string, string>> = {};

function parseMarks(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const result = Marks.safeParse(JSON.parse(raw));
    return result.success ? result.data : {};
  } catch {
    return {};
  }
}

function read(): Readonly<Record<string, string>> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey());
  } catch {}
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseMarks(raw);
  }
  return cached;
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

export function useReadMarks(): Readonly<Record<string, string>> {
  return useSyncExternalStore(subscribe, read, () => cached);
}

/** You read `channelId` up to `ts` here. */
export function setReadMark(channelId: string, ts: string): void {
  const { [channelId]: _old, ...rest } = read();
  const entries = Object.entries(rest).slice(-(MAX_MARKS - 1));
  try {
    localStorage.setItem(
      storageKey(),
      JSON.stringify(Object.fromEntries([...entries, [channelId, ts]])),
    );
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
