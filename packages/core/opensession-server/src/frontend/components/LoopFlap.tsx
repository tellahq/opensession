import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import type { SessionSocketSend } from "../hooks/useSessionSocket";
import type { UnifiedSession } from "../lib/types";
import { Button } from "../ui/button";
import { composerFlap } from "../ui/composer-flap";
import { color, media, motion, space, text } from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { IconChevronDown, IconRefresh, IconX } from "./icons";
import { getCurrentUser } from "./UserPicker";
import { loopEndsLabel } from "../lib/session-loop";

type SessionLoop = NonNullable<UnifiedSession["loop"]>;

/**
 * A session loop (`/loop`, or an agent monitoring with schedule_prompt's
 * every_minutes) re-runs its prompt on a timer. That is something still
 * going, like a build, a script or a worker, so it sits on the flap behind
 * the composer with them: one line with its name and how often it runs, the
 * end time and full prompt unfolding on request, and an X that stops it. The
 * name is the few words the agent gave it (schedule_prompt `title`); an
 * agent's prompt is written to itself, so it only shows when there is none.
 */
export function LoopFlap({
  loop,
  sessionId,
  send,
  connected,
}: {
  loop: SessionLoop;
  sessionId: string;
  send: SessionSocketSend;
  /** While disconnected the loop cannot be stopped from here. */
  connected: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const name = loop.title?.trim() || loop.prompt;
  // Folded it says only how often; the end time waits in the opened row.
  const ends = loopEndsLabel(loop);
  const schedule = stopping ? "Stopping" : `Every ${loop.intervalMinutes}m`;
  return (
    <section
      {...stylex.props(composerFlap.flap)}
      aria-label="Repeating check"
      data-loop-flap
    >
      {/* The prompt unfolds above the row: the flap's bottom is pinned to
          the composer, so the toggle stays where it was clicked. */}
      {open && (
        <p {...stylex.props(styles.prompt)}>
          {ends && (
            <span {...stylex.props(styles.when)}>
              {ends}
              {"\n"}
            </span>
          )}
          {loop.prompt}
        </p>
      )}
      <div {...stylex.props(styles.row)}>
        <span {...stylex.props(styles.glyph)}>
          <IconRefresh size={16} dense />
        </span>
        <Button
          variant="quiet"
          size="sm"
          xstyle={styles.toggle}
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} what this loop checks`}
          onClick={() => setOpen((value) => !value)}
          trailing={
            <span
              {...stylex.props(styles.chevron)}
              style={open ? undefined : { rotate: "-90deg" }}
            >
              <IconChevronDown size={20} />
            </span>
          }
        >
          <span {...stylex.props(composerFlap.toggleLabel, styles.title)}>
            {name}
          </span>
        </Button>
        <span {...stylex.props(styles.truncate, styles.status)}>
          {schedule}
        </span>
        {connected && (
          <Tooltip label="Stop" side="top">
            <Button
              variant="quiet"
              size="sm"
              xstyle={styles.close}
              icon={<IconX size={20} />}
              aria-label="Stop loop"
              disabled={stopping}
              onClick={() => {
                setStopping(true);
                send({
                  type: "prompt",
                  sessionId,
                  user: getCurrentUser(),
                  content: "/loop stop",
                });
              }}
            />
          </Tooltip>
        )}
      </div>
    </section>
  );
}

const styles = stylex.create({
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  glyph: { display: "grid", flexShrink: 0, color: color.faint },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // The prompt is the toggle: hung past its own padding so the words keep
  // the row's line, and its touch target doesn't grow the row.
  toggle: {
    minWidth: 0,
    flexShrink: 1,
    marginInlineStart: `calc(-1 * ${space.s6})`,
    marginBlock: {
      default: `calc(-1 * ${space.s6})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
  },
  title: { color: color.fg },
  chevron: {
    display: "grid",
    flexShrink: 0,
    color: color.faint,
    transitionProperty: "rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  status: {
    flexGrow: 1,
    flexShrink: 0,
    textAlign: "end",
    fontSize: text.label,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  close: {
    marginBlock: {
      default: `calc(-1 * ${space.s6})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
    marginInlineEnd: {
      default: `calc(-1 * ${space.s4})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
  },
  when: { color: color.faint },
  prompt: {
    margin: 0,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    fontSize: text.label,
    color: color.dim,
  },
});
