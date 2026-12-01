import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { reviewSize } from "./review.stylex";
import {
  color,
  corner,
  layer,
  radius,
  shadow,
  space,
} from "../ui/tokens.stylex";

/**
 * The phone review canvas' floating action pill (Files page): a dock that
 * spans the bottom edge without catching taps, and the raised pill inside it
 * holding the file count, "Finish review" and the merge action. The dock clears the home
 * indicator; the diff's scroller reserves the same height underneath so its
 * last line can scroll out from behind the pill.
 */
export const phoneReviewStyles = stylex.create({
  dock: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    zIndex: layer.sticky,
    display: "flex",
    justifyContent: "center",
    paddingInline: space.s12,
    paddingBottom: reviewSize.pillDockBottom,
  },
  pill: {
    pointerEvents: "auto",
    display: "flex",
    maxWidth: "100%",
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.raised,
    padding: space.s4,
    boxShadow: shadow.ringMd,
  },
});

/** The same styles as class strings, for call sites that still compose
 *  classes (components/pr/PrFilesPage.tsx). */
export const PHONE_REVIEW_PILL_DOCK = classString(phoneReviewStyles.dock);
export const PHONE_REVIEW_PILL = classString(phoneReviewStyles.pill);
