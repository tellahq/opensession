import type * as React from "react";

/**
 * The browser's file picker, with no look of its own: a hidden
 * `<input type="file">` that a visible control (an "Add file" button, a menu
 * row) opens through a ref with `.click()`. The picker is the platform's, so
 * this only exists to keep every caller hiding it the same way.
 */
export function FilePicker(
  props: Omit<React.ComponentProps<"input">, "type" | "hidden" | "className">,
) {
  return <input type="file" hidden {...props} />;
}
