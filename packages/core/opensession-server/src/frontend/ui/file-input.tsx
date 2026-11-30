import type * as React from "react";

/**
 * The hidden `<input type="file">` behind an "Add files" button. A browser
 * opens its file picker only from a real file input, so the button calls
 * `ref.current.click()` and this never shows. Pass `accept` and `multiple`
 * as on the native input; `onChange` reads `event.target.files` and should
 * clear `event.target.value` so the same file can be picked twice.
 */
export function HiddenFileInput(
  props: Omit<React.ComponentProps<"input">, "type" | "hidden">,
) {
  return <input {...props} type="file" hidden />;
}
