import * as React from "react";
import type { StyleXStyles } from "@stylexjs/stylex";
import {
  ControlScale,
  IconStyle,
  type ControlScaleName,
} from "./control-scale";

/**
 * A strip of chrome's size for the controls and glyphs inside it, whoever
 * draws them (ui/control-scale).
 */
export function ControlScaleScope({
  scale,
  glyph,
  children,
}: {
  scale: ControlScaleName | null;
  glyph: StyleXStyles | null;
  children: React.ReactNode;
}) {
  return (
    <ControlScale value={scale}>
      <IconStyle value={glyph}>{children}</IconStyle>
    </ControlScale>
  );
}

/**
 * A popup's content keeps its own sizes: it opens from a strip of chrome in
 * the React tree, but it is not part of the strip. So does a slot in a strip
 * that sizes itself (the server health readout).
 */
export function ControlScaleReset({ children }: { children: React.ReactNode }) {
  return (
    <ControlScaleScope scale={null} glyph={null}>
      {children}
    </ControlScaleScope>
  );
}
