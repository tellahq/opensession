import { useSyncExternalStore } from "react";

// Device-local preview. Independent of the synced Glass / Calm / Plain style.
const key = "opensession-calm-layout";
const changed = `${key}-changed`;

function read(): boolean {
  return localStorage.getItem(key) === "on";
}

function subscribe(notify: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) notify();
  };
  window.addEventListener(changed, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCalmLayout(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function setCalmLayout(enabled: boolean): void {
  if (enabled) localStorage.setItem(key, "on");
  else localStorage.removeItem(key);
  window.dispatchEvent(new Event(changed));
}
