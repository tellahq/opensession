import { useLayoutEffect, useRef } from "react";
import type { UnifiedSession } from "../lib/types";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  geometry,
  media,
  radius,
  space,
  text,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  /** The strip under the session header. On a phone the header floats over
   *  the column, so an in-flow row would hide under it: the strip pins under
   *  the header (and the docked tab strip, when shown) instead. */
  strip: {
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    backgroundColor: color.raised,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingBlock: space.s6,
    position: { default: null, [media.phone]: "absolute" },
    insetInline: { default: null, [media.phone]: 0 },
    top: { default: null, [media.phone]: geometry.belowPaneHeader },
    zIndex: { default: null, [media.phone]: 5 },
  },
  /** One notice: a small control's height, one truncating line. */
  chip: {
    display: "inline-flex",
    maxWidth: "100%",
    minHeight: controlHeight.sm,
    alignItems: "center",
    gap: space.s6,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s12,
    fontSize: text.label,
    color: color.dim,
  },
});

/** The strip under the session header for a pinned `/goal`. A running loop
 *  is something still going rather than an instruction, so it sits on the
 *  flap behind the composer instead (LoopFlap). */
export function SessionBanners({
  session,
  onHeightChange,
}: {
  session: Pick<UnifiedSession, "goal">;
  /** The strip's height, 0 while it is gone, so chrome that hangs below the
   *  header (the Workspace summary card) can clear it. */
  onHeightChange?: (height: number) => void;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const shown = Boolean(session.goal);
  useLayoutEffect(() => {
    const el = stripRef.current;
    if (!shown || !el || !onHeightChange) return;
    onHeightChange(el.offsetHeight);
    const observer = new ResizeObserver(() => onHeightChange(el.offsetHeight));
    observer.observe(el);
    return () => {
      observer.disconnect();
      onHeightChange(0);
    };
  }, [shown, onHeightChange]);
  if (!shown) return null;
  return (
    <div ref={stripRef} {...stylex.props(styles.strip)}>
      <span {...stylex.props(styles.chip)} title="Cleared with /goal clear">
        🎯 {session.goal}
      </span>
    </div>
  );
}
