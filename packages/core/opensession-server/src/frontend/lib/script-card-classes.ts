/** Visual shell of a script run card (ScriptRunsCard): the live ask card's
 *  surface, tighter, since several can stack, and its log tail. */

import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  font,
  geometry,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { toolScale, transcriptColor } from "./transcript.stylex";

export const scriptCardStyles = stylex.create({
  shell: {
    marginInline: "auto",
    marginTop: space.s8,
    marginBottom: space.s12,
    display: "flex",
    width: "100%",
    maxWidth: geometry.sessionColumn,
    flexDirection: "column",
    gap: space.s12,
    borderRadius: radius.xl,
    backgroundColor: color.raised,
    padding: space.s16,
    ["cornerShape"]: corner.squircle,
  },
  /** The log tail: a code well that follows its end. */
  output: {
    margin: 0,
    maxHeight: {
      default: toolScale.scriptOutputMax,
      [media.phone]: toolScale.scriptOutputMaxPhone,
    },
    overflow: "auto",
    borderRadius: radius.control,
    backgroundColor: transcriptColor.codeWell,
    padding: space.s12,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: transcriptColor.codeWellInk,
    ["cornerShape"]: corner.squircle,
  },
});
