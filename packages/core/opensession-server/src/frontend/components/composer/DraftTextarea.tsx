import { useLayoutEffect, useRef, useState } from "react";
import { Textarea } from "../../ui/input";

type Props = Omit<
  React.ComponentProps<typeof Textarea>,
  "value" | "defaultValue" | "ref"
> & {
  /** What the draft says. Written into the field only when it changes. */
  value: string;
  ref: React.RefObject<HTMLTextAreaElement | null>;
};

/**
 * The session composer's field, left to the browser while you type.
 *
 * A controlled textarea cannot show a keystroke until React has re-rendered
 * whatever owns its value, so every key waited on the whole composer. Here the
 * browser owns the field: a key lands and paints straight away, and the owner
 * catches up afterwards (Composer commits the draft in a transition).
 *
 * `value` is still the draft. A value that differs from the last one rendered
 * is an edit made somewhere else (a send clearing the field, a prefill, a
 * picked mention, a remote draft) and is written into the field. A render that
 * carries the same value as before leaves the field alone, because the field
 * may already hold keys the draft has not caught up with.
 *
 * The write happens in this child's layout effect, which React runs before its
 * parent's, so the composer's own layout effects (the caret it restores after
 * an edit) find the new text in place, exactly as they did with a controlled
 * field.
 */
export function DraftTextarea({ value, ref, ...props }: Props) {
  // The first draft only. Passing the live value as `defaultValue` would have
  // React rewrite the textarea's text node on every change.
  const [initial] = useState(value);
  const rendered = useRef(value);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || rendered.current === value) return;
    rendered.current = value;
    if (el.value === value) return;
    // Same length is a rewrite in place (a mention's widened spaces): keep the
    // caret where it was, which assigning `value` would throw to the end.
    const keep =
      el.value.length === value.length && document.activeElement === el
        ? { start: el.selectionStart, end: el.selectionEnd }
        : null;
    el.value = value;
    if (keep) el.setSelectionRange(keep.start, keep.end);
  }, [value, ref]);
  return <Textarea {...props} ref={ref} defaultValue={initial} />;
}
