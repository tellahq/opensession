import * as stylex from "@stylexjs/stylex";
import { useEffect } from "react";
import { composerBoxStyles } from "../../lib/composer-classes";
import { composerBox } from "../../lib/composer.stylex";
import { holdSessionGhosts } from "../../lib/session-ghosts";
import {
  VIEWER_INPUT,
  VIEWER_MESSAGES,
} from "../../lib/session-viewer-classes";
import { TranscriptSkeleton } from "../../ui/state";
import { geometry, media, radius, space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  pane: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  // The composer's resting box, empty: the same surface and corner, at the
  // height the real one rests at, so nothing moves when it takes over.
  composer: {
    // The phone's resting pill floats in from the edges like the real one.
    marginInline: { default: "auto", [media.phone]: space.s14 },
    width: { default: "100%", [media.phone]: "auto" },
    maxWidth: geometry.sessionColumnPadded,
    borderRadius: { default: radius.composer, [media.phone]: radius.capsule },
    height: {
      default: composerBox.restingHeight,
      [media.phone]: composerBox.restingHeightPhone,
    },
  },
});

/**
 * A session whose details are still on their way: the pane in the shape it is
 * about to take, the conversation's ghosts over an empty composer, so opening
 * one draws the session at once instead of a spinner. The viewer's own
 * transcript loading uses the same ghosts, so the hand-off does not move.
 */
export function SessionSkeleton() {
  // Held while it is up, so the viewer taking its place keeps the ghosts up.
  useEffect(holdSessionGhosts, []);
  return (
    <div {...stylex.props(styles.pane)}>
      <div className={VIEWER_MESSAGES}>
        <TranscriptSkeleton label="Loading session" />
      </div>
      <div className={VIEWER_INPUT} aria-hidden>
        <div
          {...stylex.props(
            composerBoxStyles.box,
            composerBoxStyles.expanded,
            composerBoxStyles.material,
            styles.composer,
          )}
        />
      </div>
    </div>
  );
}
