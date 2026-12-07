/**
 * Bridges a Tiptap suggestion (the `/` menu, the `[[` page picker) to a
 * React popup. The plugin writes its state into a small store; the popup
 * component reads it with useSyncExternalStore and calls back to pick.
 */

import { Extension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";

export interface SuggestionState<T> {
  open: boolean;
  query: string;
  items: T[];
  index: number;
  rect: DOMRect | null;
  range: Range | null;
}

export interface SuggestionStore<T> {
  get(): SuggestionState<T>;
  subscribe(listener: () => void): () => void;
  set(next: Partial<SuggestionState<T>>): void;
  /** Pick an item; set by the plugin while open. */
  pick: (item: T) => void;
  close: () => void;
}

export function createSuggestionStore<T>(): SuggestionStore<T> {
  let state: SuggestionState<T> = {
    open: false,
    query: "",
    items: [],
    index: 0,
    rect: null,
    range: null,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
    pick: () => {},
    close: () => {},
  };
}

/**
 * A suggestion extension wired to `store`. `items` may be async; `run`
 * performs the picked item.
 */
export function suggestionExtension<T>(options: {
  name: string;
  char: string;
  store: SuggestionStore<T>;
  items: (query: string, editor: Editor) => T[] | Promise<T[]>;
  run: (editor: Editor, range: Range, item: T) => void;
  allowSpaces?: boolean;
  startOfLine?: boolean;
}) {
  const { store } = options;
  return Extension.create({
    name: options.name,
    addProseMirrorPlugins() {
      const editor = this.editor;
      let latest = 0;
      const config: SuggestionOptions<T, T> = {
        editor,
        char: options.char,
        pluginKey: new PluginKey(options.name),
        allowSpaces: options.allowSpaces ?? false,
        startOfLine: options.startOfLine ?? false,
        allowedPrefixes: null,
        items: async ({ query }) => {
          const ticket = ++latest;
          const items = await options.items(query, editor);
          // A slower earlier search must not replace a newer one.
          if (ticket !== latest) return store.get().items;
          return items;
        },
        command: ({ editor: ed, range, props }) =>
          options.run(ed, range, props),
        render: () => ({
          onStart(props) {
            store.pick = (item) => props.command(item);
            store.close = () => {
              store.set({ open: false });
            };
            store.set({
              open: true,
              query: props.query,
              items: props.items,
              index: 0,
              rect: props.clientRect?.() ?? null,
              range: props.range,
            });
          },
          onUpdate(props) {
            store.pick = (item) => props.command(item);
            const prev = store.get();
            store.set({
              open: true,
              query: props.query,
              items: props.items,
              index:
                prev.query === props.query
                  ? Math.min(prev.index, Math.max(0, props.items.length - 1))
                  : 0,
              rect: props.clientRect?.() ?? null,
              range: props.range,
            });
          },
          onKeyDown({ event }) {
            const state = store.get();
            if (!state.open) return false;
            if (event.key === "Escape") {
              store.set({ open: false });
              return true;
            }
            if (!state.items.length) return false;
            if (
              event.key === "ArrowDown" ||
              (event.key === "n" && event.ctrlKey)
            ) {
              store.set({ index: (state.index + 1) % state.items.length });
              return true;
            }
            if (
              event.key === "ArrowUp" ||
              (event.key === "p" && event.ctrlKey)
            ) {
              store.set({
                index:
                  (state.index - 1 + state.items.length) % state.items.length,
              });
              return true;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              const item = state.items[state.index];
              if (item) store.pick(item);
              return true;
            }
            return false;
          },
          onExit() {
            store.set({ open: false, items: [], rect: null, range: null });
          },
        }),
      };
      return [Suggestion(config)];
    },
  });
}
