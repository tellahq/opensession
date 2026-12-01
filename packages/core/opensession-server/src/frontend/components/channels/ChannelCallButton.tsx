import * as stylex from "@stylexjs/stylex";
import { channelScale } from "../../lib/channels.stylex";
import { classString } from "../../ui/sx";
import { joinHuddle, leaveHuddle, useHuddles } from "../../lib/huddle";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { IconHeadphones } from "../icons";
import { UserAvatar } from "../UserAvatar";

/**
 * A channel's call: Open Session's own voice call (lib/huddle.ts) in a room
 * that belongs to the Slack conversation, so everyone who opens the channel
 * here sees who is in it and can join. Slack's own huddles have no API, so
 * this is a call beside the channel rather than Slack's huddle.
 */
export function ChannelCallButton({
  channelId,
  label,
}: {
  channelId: string;
  label: string;
}) {
  const { rooms, call } = useHuddles();
  const roomId = `channel:${channelId}`;
  const people = rooms.find((room) => room.roomId === roomId)?.members ?? [];
  const inside = call?.roomId === roomId;

  if (inside)
    return (
      <Tooltip label="Leave call">
        <Button
          variant="success"
          icon={<IconHeadphones size={20} />}
          onClick={leaveHuddle}
        >
          In call
        </Button>
      </Tooltip>
    );

  if (people.length > 0)
    return (
      <Tooltip label={`In the call: ${people.map((p) => p.user).join(", ")}`}>
        <Button
          variant="success"
          icon={<IconHeadphones size={20} />}
          onClick={() => void joinHuddle({ roomId, label })}
        >
          Join call
          <span {...stylex.props(styles.faces)} aria-hidden>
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
    <Tooltip label="Start a call">
      <Button
        variant="ghost"
        icon={<IconHeadphones size={20} />}
        aria-label="Start a call"
        onClick={() => void joinHuddle({ roomId, label })}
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
});
