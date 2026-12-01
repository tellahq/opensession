import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  geometry,
  leading,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { transcriptColor } from "./transcript.stylex";

export type WalkthroughMediaLabel = "before" | "after" | "demo";

export const WALKTHROUGH_LABEL_TEXT: Record<WalkthroughMediaLabel, string> = {
  before: "Before",
  after: "After",
  demo: "Demo",
};

/** The Before / After / Demo pill over a walkthrough's media. The tone is a
 *  soft wash laid over the panel, so the pill stays opaque on any frame. */
export const walkthroughLabelStyles = stylex.create({
  label: {
    borderRadius: radius.capsule,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s8,
    paddingBlock: geometry.hairline,
    fontSize: text.meta,
    fontWeight: weight.strong,
    lineHeight: leading.box16,
    boxShadow: shadow.xs,
    ["cornerShape"]: corner.squircle,
  },
  before: { color: color.red, backgroundImage: transcriptColor.redWash },
  after: { color: color.green, backgroundImage: transcriptColor.greenWash },
  demo: { color: color.blue, backgroundImage: transcriptColor.blueWash },
});

/** Class strings for the lightbox, which composes them with `cn()`. */
export const WALKTHROUGH_LABEL_CLASS = classString(
  walkthroughLabelStyles.label,
);

export const WALKTHROUGH_LABEL_TONE: Record<WalkthroughMediaLabel, string> = {
  before: classString(walkthroughLabelStyles.before),
  after: classString(walkthroughLabelStyles.after),
  demo: classString(walkthroughLabelStyles.demo),
};
