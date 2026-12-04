/**
 * The cheap half of diagram rendering: the fence upgrader that turns a
 * ```mermaid fence into an inline diagram. Mermaid itself (multi-MB) lives in
 * mermaid.ts and is imported lazily, only when a body carries such a fence.
 */

import { expandIconMarkup } from "../components/icons";
import { classString } from "../ui/sx";
import { mediaStyles } from "./markdown-classes";
import { noteFenceLoadFailure } from "./fence-load-failure";
import type { FenceUpgrader } from "./fence-upgraders";

let mermaidPromise: Promise<typeof import("./mermaid")> | null = null;
function loadMermaid() {
  mermaidPromise ??= import("./mermaid");
  return mermaidPromise;
}

const DIAGRAM_EXPAND = classString(
  mediaStyles.expand,
  mediaStyles.expandDiagram,
  mediaStyles.expandInWell,
);

/** Source that doesn't parse (still streaming, or just wrong) keeps the
 *  plain code fence. */
export const mermaidUpgrader: FenceUpgrader = {
  langs: ["mermaid"],
  async upgrade({ pre, source, root, alive }) {
    // A rejection is the library failing to arrive (this chunk or the one
    // mermaid.ts imports in turn), not the diagram failing to parse: source
    // that does not draw comes back as null.
    const svg = await loadMermaid()
      .then((m) => m.renderMermaidSvg(source))
      .catch(() => undefined);
    if (svg === undefined) {
      noteFenceLoadFailure({ pre, root, alive }, "The diagram renderer");
      return false;
    }
    if (!alive() || !svg || !root.contains(pre)) return false;
    // The diagram itself sits in a scroller, with the expand control as its
    // SIBLING rather than a child: a wide diagram scrolls sideways, and a
    // button inside that box would ride off the edge with it.
    const wrap = document.createElement("div");
    // The `md-mermaid*` and `md-diagram-expand` names are the media
    // lightbox's hooks (lib/media-lightbox-gallery.ts).
    wrap.className = `md-mermaid-wrap ${classString(mediaStyles.diagramWrap)}`;
    const well = document.createElement("div");
    well.className = `md-mermaid ${classString(mediaStyles.diagramWell, mediaStyles.zoom)}`;
    well.innerHTML = svg;
    // A real button, activated by the same delegated listener that opens
    // session images (MediaLightbox.tsx). Clicking the diagram opens it too;
    // this is what puts it in the tab order, and what makes it discoverable
    // on a touch screen with no hover.
    const expand = document.createElement("button");
    expand.type = "button";
    expand.className = `md-diagram-expand ${DIAGRAM_EXPAND}`;
    expand.title = "Expand diagram";
    expand.setAttribute("aria-label", "Expand diagram");
    expand.innerHTML = expandIconMarkup();
    wrap.append(well, expand);
    pre.replaceWith(wrap);
    return true;
  },
};
