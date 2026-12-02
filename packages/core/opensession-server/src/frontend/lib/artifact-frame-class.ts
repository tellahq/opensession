/**
 * The artifact frame's look, apart from lib/artifact-frame.ts so an HTML
 * render's expanded frame (components/HtmlRenderFrame.tsx) can wear it
 * without pulling the artifact block's chunk into the main bundle.
 */

import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { color, corner, stroke } from "../ui/tokens.stylex";
import { artifactMarker, richBlock } from "./blocks.stylex";

/** The frame's hook: the grip and the autosizer find the frame by it, since
 *  a navigation swaps the frame for a fresh one. */
export const FRAME_CLASS = "md-artifact-frame";

const styles = stylex.create({
  frame: {
    display: "block",
    width: "100%",
    // Expanded (components/BlockExpandDialog.tsx): the frame fills the body.
    height: { default: null, ":is([data-fill])": "100%" },
    borderWidth: { default: 0, ":is([data-fill])": stroke.hairline },
    borderStyle: { default: "none", ":is([data-fill])": "solid" },
    borderColor: { default: "currentColor", ":is([data-fill])": color.line },
    borderRadius: { default: null, ":is([data-fill])": richBlock.wellRadius },
    ["cornerShape"]: { default: null, ":is([data-fill])": corner.squircle },
    // The page colour behind the document, whose root is transparent so its
    // text keeps greyscale antialiasing (artifact-document.ts).
    backgroundColor: color.page,
    // A frame swallows pointer events, which would end a drag the moment
    // the pointer crossed into it.
    pointerEvents: {
      default: null,
      [stylex.when.ancestor(":is([data-resizing])", artifactMarker)]: "none",
    },
  },
});

export const ARTIFACT_FRAME_CLASS = `${FRAME_CLASS} ${classString(styles.frame)}`;
