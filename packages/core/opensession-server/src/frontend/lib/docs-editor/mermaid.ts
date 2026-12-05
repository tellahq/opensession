let mermaid: Promise<typeof import("../mermaid")> | null = null;

/** A diagram's SVG, or null when the source does not draw. Mermaid itself
 *  loads on the first diagram. */
export function renderDocsMermaid(source: string): Promise<string | null> {
  mermaid ??= import("../mermaid");
  return mermaid.then((m) => m.renderMermaidSvg(source));
}
