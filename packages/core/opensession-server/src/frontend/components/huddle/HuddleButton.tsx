import * as stylex from "@stylexjs/stylex";
import { channelScale } from "../../lib/channels.stylex";
import { classString } from "../../ui/sx";
import { joinHuddle, leaveHuddle, useHuddles } from "../../lib/huddle";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { IconHeadphones } from "../icons";
import { UserAvatar } from "../UserAvatar";

/** The huddle a session belongs to: its workspace's (a space is one), else its own. */
export function huddleTarget(session: {
  id: string;
  title: string;
  workspaceId?: string | null;
  workspaceName?: string;
}): { roomId: string; label: string; sessionId: string } {
  return session.workspaceId
    ? {
        roomId: `workspace:${session.workspaceId}`,
        label: session.workspaceName || session.title,
        sessionId: session.id,
      }
    : {
        roomId: `session:${session.id}`,
        label: session.title,
        sessionId: session.id,
      };
}

/**
 * Start, join or leave the huddle here. Quiet headphones when nobody is in
 * it; a green "Join huddle" with who is inside when somebody is.
 */
export function HuddleButton({
  target,
  compact,
}: {
  target: { roomId: string; label: string; sessionId: string };
  /** Icon only (phone header). */
  compact?: boolean;
}) {
  const { rooms, call } = useHuddles();
  const room = rooms.find((r) => r.roomId === target.roomId) ?? null;
  const inside = call?.roomId === target.roomId;
  const people = room?.members ?? [];

  if (inside)
    return (
      <Tooltip label="Leave huddle">
        <Button
          variant="success"
          icon={<IconHeadphones size={20} />}
          aria-label="Leave huddle"
          onClick={leaveHuddle}
        >
          {compact ? undefined : "In huddle"}
        </Button>
      </Tooltip>
    );

  if (people.length > 0)
    return (
      <Tooltip label={`In the huddle: ${people.map((p) => p.user).join(", ")}`}>
        <Button
          variant="success"
          aria-label="Join huddle"
          icon={<IconHeadphones size={20} />}
          onClick={() => void joinHuddle(target)}
        >
          {!compact && "Join huddle"}
          <span {...stylex.props(styles.faces)} aria-hidden="true">
            {people.slice(0, 3).map((p) => (
              <UserAvatar
                key={p.peerId}
                name={p.user}
                size={16}
                className={classString(styles.face)}
              />
            ))}
          </span>
        </Button>
      </Tooltip>
    );

  return (
    <Tooltip label="Start huddle">
      <Button
        variant="ghost"
        aria-label="Start huddle"
        icon={<IconHeadphones size={20} />}
        xstyle={styles.noFlex}
        onClick={() => void joinHuddle(target)}
      />
    </Tooltip>
  );
}

const styles = stylex.create({
  /** Who is in the call, a few faces overlapping. */
  faces: { display: "flex" },
  face: {
    marginRight: { default: channelScale.faceOverlap, ":last-child": 0 },
  },
  noFlex: { flex: "none" },
});
