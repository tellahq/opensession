/**
 * Controls inside markdown output, which the renderer builds as an HTML
 * string rather than as React elements, so it cannot render `Button`. Their
 * look stays in base-markdown.css with the rest of the rendered prose (see
 * "What stays CSS" in docs/design-system.md); this is the one place that
 * markup spells a button, so every such control is a real `<button
 * type="button">` with its attributes escaped.
 *
 * `inner` is trusted markup (a glyph, a word the caller wrote), not text.
 */
export function buttonMarkup(
  className: string,
  attrs: Record<string, string | boolean | undefined>,
  inner: string,
): string {
  let out = `<button type="button" class="${escapeAttr(className)}"`;
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    out += value === true ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`;
  }
  return `${out}>${inner}</button>`;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
