import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { SuggestionStore } from "../../lib/docs-editor/suggestion";
import { DOCS_SUGGEST_POPUP, docsSuggestRow } from "../../lib/docs-classes";

/**
 * The popup a suggestion (`/`, `[[`) shows under the caret. Rows come from
 * `renderItem`; keys are handled by the editor plugin, the pointer here.
 */
export function SuggestPopup<T>({
  store,
  label,
  renderItem,
  groupOf,
  empty,
}: {
  store: SuggestionStore<T>;
  label: string;
  renderItem: (item: T) => ReactNode;
  groupOf?: (item: T) => string;
  empty: ReactNode;
}) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const popup = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{
    left: number;
    top: number;
    up: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!state.open || !state.rect) {
      setPlace(null);
      return;
    }
    const height = popup.current?.offsetHeight ?? 320;
    const width = popup.current?.offsetWidth ?? 320;
    const below = window.innerHeight - state.rect.bottom;
    const up = below < height + 16 && state.rect.top > below;
    setPlace({
      left: Math.max(
        8,
        Math.min(state.rect.left, window.innerWidth - width - 8),
      ),
      top: up ? state.rect.top - height - 6 : state.rect.bottom + 6,
      up,
    });
  }, [state.open, state.rect, state.items.length]);

  useLayoutEffect(() => {
    popup.current
      ?.querySelector<HTMLElement>(`[data-index="${state.index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [state.index]);

  if (!state.open) return null;
  return createPortal(
    <div
      ref={popup}
      role="listbox"
      aria-label={label}
      className={DOCS_SUGGEST_POPUP}
      style={
        place
          ? { left: place.left, top: place.top }
          : { left: -9999, top: -9999 }
      }
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="max-h-[min(360px,50vh)] overflow-y-auto p-1">
        {state.items.length === 0 && (
          <div className="px-3 py-2 text-label text-faint">{empty}</div>
        )}
        {state.items.map((item, index) => {
          const group = groupOf?.(item) ?? null;
          const previous =
            index > 0 ? (groupOf?.(state.items[index - 1]!) ?? null) : null;
          const heading = group && group !== previous ? group : null;
          return (
            <div key={index}>
              {heading && (
                <div className="px-2 pt-2 pb-1 text-meta font-medium text-faint first:pt-1">
                  {heading}
                </div>
              )}
              <div
                role="option"
                aria-selected={index === state.index}
                data-index={index}
                className={docsSuggestRow(index === state.index)}
                onMouseMove={() =>
                  index !== state.index && store.set({ index })
                }
                onClick={() => store.pick(item)}
              >
                {renderItem(item)}
              </div>
            </div>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
