/** Visual shell and choice rows for the live AskUserQuestion card and the
 *  other cards an agent posts to ask for something (keychain, local files,
 *  credentials, force merge). */

import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  focus,
  geometry,
  media,
  motion,
  radius,
  space,
  stroke,
} from "../ui/tokens.stylex";

export const askCardStyles = stylex.create({
  shell: {
    marginInline: "auto",
    marginTop: space.s8,
    marginBottom: space.s24,
    display: "flex",
    width: "100%",
    maxWidth: geometry.sessionColumn,
    flexDirection: "column",
    gap: space.s20,
    borderRadius: radius.card,
    backgroundColor: color.raised,
    padding: space.s16,
    ["cornerShape"]: corner.squircle,
  },
  /** A choice row, at rest or chosen. Its mark reads the row's hover through
   *  `askChoiceMarker`, spread beside this. */
  choiceRow: {
    position: "relative",
    display: "flex",
    minHeight: controlHeight.touch,
    width: "100%",
    alignItems: "flex-start",
    gap: space.s12,
    borderRadius: radius.control,
    backgroundColor: color.control,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    textAlign: "left",
    WebkitUserSelect: "none",
    userSelect: "none",
    ["cornerShape"]: corner.squircle,
  },
  /** A row that can still be picked: a pointer, a hover wash and the focus
   *  ring of the input inside it. */
  choiceRowLive: {
    cursor: "pointer",
    backgroundColor: {
      default: color.control,
      ":hover": { default: color.control, [media.hover]: color.hover },
    },
    transitionProperty: "background-color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    outlineStyle: { default: null, ":has(:focus-visible)": "solid" },
    outlineWidth: { default: null, ":has(:focus-visible)": stroke.double },
    outlineOffset: { default: null, ":has(:focus-visible)": focus.offset },
    outlineColor: { default: null, ":has(:focus-visible)": color.accentInk },
  },
});

/** The shell as a class string, for ForceMergeCard. */
export const ASK_CARD_SHELL = classString(askCardStyles.shell);
