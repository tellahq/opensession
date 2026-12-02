import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { SuggestionStore } from "../../lib/docs-editor/suggestion";
import * as stylex from "@stylexjs/stylex";
import { docsScale } from "../../lib/docs.stylex";
import {
  color,
  controlHeight,
  corner,
  layer,
  media,
  radius,
  shadow,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";

const styles = stylex.create({
  popup: {
    position: "fixed",
    zIndex: layer.inlineFloat,
    display: "flex",
    width: docsScale.suggestWidth,
    maxWidth: docsScale.suggestMaxWidth,
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.popupRing,
    boxShadow: shadow.ringMd,
  },
  list: {
    maxHeight: docsScale.suggestListMax,
    overflowY: "auto",
    padding: space.s4,
  },
  empty: {
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.faint,
  },
  // The first heading sits closer to the popup's top edge.
  heading: {
    paddingInline: space.s8,
    paddingTop: { default: space.s8, ":first-child": space.s4 },
    paddingBottom: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  row: {
    display: "flex",
    width: "100%",
    minHeight: {
      default: controlHeight.xl,
      [media.phone]: controlHeight.touch,
    },
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    textAlign: "left",
  },
  rowActive: { backgroundColor: color.hover },
});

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
      {...stylex.props(styles.popup)}
      style={
        place
          ? { left: place.left, top: place.top }
          : { left: -9999, top: -9999 }
      }
      onMouseDown={(event) => event.preventDefault()}
    >
      <div {...stylex.props(styles.list)}>
        {state.items.length === 0 && (
          <div {...stylex.props(styles.empty)}>{empty}</div>
        )}
        {state.items.map((item, index) => {
          const group = groupOf?.(item) ?? null;
          const previous =
            index > 0 ? (groupOf?.(state.items[index - 1]!) ?? null) : null;
          const heading = group && group !== previous ? group : null;
          return (
            <div key={index}>
              {heading && (
                <div {...stylex.props(styles.heading)}>{heading}</div>
              )}
              <div
                role="option"
                aria-selected={index === state.index}
                data-index={index}
                {...stylex.props(
                  styles.row,
                  index === state.index && styles.rowActive,
                )}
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
