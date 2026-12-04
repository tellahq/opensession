import type { Range } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
} from "@tiptap/y-tiptap";

/**
 * A place on the page, kept while something finishes elsewhere (an upload,
 * a page being created). Others keep editing meanwhile, so a position
 * taken before the wait is not where that place is after it. A pin stays
 * with the text it was put on, as each person's cursor does, and answers
 * where that is in a later state: null when it cannot be found any more.
 */
export type Pin<T> = (state: EditorState) => T | null;

const NOWHERE = () => null;

/** Pin a position. */
export function pinPosition(state: EditorState, pos: number): Pin<number> {
  const bound = ySyncPluginKey.getState(state)?.binding;
  if (!bound) return NOWHERE;
  const kept = absolutePositionToRelativePosition(
    pos,
    bound.type,
    bound.mapping,
  );
  return (now) => {
    const current = ySyncPluginKey.getState(now)?.binding;
    if (!current) return null;
    return relativePositionToAbsolutePosition(
      current.doc,
      current.type,
      kept,
      current.mapping,
    );
  };
}

/**
 * Pin a stretch of text that is about to be replaced (what was typed
 * after `[[`). It is found again only while it still reads the same:
 * once someone changed or removed it, there is nothing left to replace.
 */
export function pinText(state: EditorState, range: Range): Pin<Range> {
  if (range.to <= range.from) return NOWHERE;
  const text = state.doc.textBetween(range.from, range.to, "\n");
  // A pinned position stays behind the character before it: these two
  // stay with the first and the last character of the text.
  const first = pinPosition(state, range.from + 1);
  const last = pinPosition(state, range.to);
  return (now) => {
    const afterFirst = first(now);
    const to = last(now);
    if (afterFirst === null || to === null) return null;
    const from = afterFirst - 1;
    if (from < 0 || to <= from || to > now.doc.content.size) return null;
    return now.doc.textBetween(from, to, "\n") === text ? { from, to } : null;
  };
}
