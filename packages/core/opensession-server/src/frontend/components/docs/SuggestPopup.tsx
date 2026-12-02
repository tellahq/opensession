import { useSyncExternalStore, type ReactNode } from "react";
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

/** The popup's width and its list's tallest, in px: the values of
 *  docsScale.suggestWidth and suggestListMax, for placing it. */
const SUGGEST_WIDTH = 320;
const SUGGEST_LIST_MAX = 360;

function scrollIntoView(el: HTMLElement | null) {
  el?.scrollIntoView({ block: "nearest" });
}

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
  if (!state.open) return null;
  // Placed from the caret when drawn: under it, or over it when the room
  // below cannot hold the list (at its tallest) and the room above is more.
  // Opening upward pins the bottom edge, so the list's height never needs
  // measuring.
  const rect = state.rect;
  const width = Math.min(SUGGEST_WIDTH, window.innerWidth - 16);
  const tallest = Math.min(SUGGEST_LIST_MAX, window.innerHeight * 0.5) + 16;
  const below = rect ? window.innerHeight - rect.bottom : 0;
  const up = !!rect && below < tallest && rect.top > below;
  const place = rect
    ? {
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        ...(up
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
      }
    : { left: -9999, top: -9999 };

  return createPortal(
    <div
      role="listbox"
      aria-label={label}
      {...stylex.props(styles.popup)}
      style={place}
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
                // The option the keys moved to scrolls into view.
                ref={index === state.index ? scrollIntoView : undefined}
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
