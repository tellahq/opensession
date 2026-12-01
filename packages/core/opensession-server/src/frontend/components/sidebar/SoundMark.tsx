import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";
import {
  audibleFrameScopes,
  pauseKeptFrames,
  subscribeKeptFrames,
  viewTabScope,
} from "../../lib/kept-frames";
import type { UnifiedSession, Workspace } from "../../lib/types";
import { Tooltip } from "../../ui/tooltip";
import { IconSpeaker } from "../icons";

import { color, corner, media, radius, space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  mark: {
    marginLeft: space.s4,
    display: "flex",
    flexShrink: 0,
    cursor: "pointer",
    alignItems: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
  },
});

/** Every scope a row's Browser and Portal pages can be kept under. */
export function rowFrameScopes(row: {
  sessions: readonly UnifiedSession[];
  workspace?: Workspace | null;
}): Set<string> {
  // Side panel pages are kept per session.
  const scopes = new Set(
    row.sessions.flatMap((session) => [viewTabScope(session), session.id]),
  );
  if (row.workspace) scopes.add(row.workspace.id);
  return scopes;
}

/**
 * A page in this row's Browser or Portal tab is playing sound. Pages keep
 * playing after you switch away (lib/kept-frames.ts), so without this you
 * hear something and cannot tell which workspace it is in. Clicking it
 * pauses the page, the way a browser tab's speaker mutes it.
 */
export function SoundMark({
  row,
}: {
  row: { sessions: readonly UnifiedSession[]; workspace?: Workspace | null };
}) {
  const audible = useSyncExternalStore(
    subscribeKeptFrames,
    audibleFrameScopes,
    audibleFrameScopes,
  );
  if (!audible) return null;
  const scopes = rowFrameScopes(row);
  if (!audible.split("\n").some((scope) => scopes.has(scope))) return null;
  const pause = (event: React.SyntheticEvent) => {
    event.stopPropagation();
    pauseKeptFrames(scopes);
  };
  return (
    <Tooltip label="Playing sound. Click to pause">
      <span
        role="button"
        tabIndex={0}
        {...stylex.props(styles.mark)}
        aria-label="Pause sound"
        data-ws-sound=""
        onClick={pause}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") pause(event);
        }}
      >
        <IconSpeaker size={20} />
      </span>
    </Tooltip>
  );
}
