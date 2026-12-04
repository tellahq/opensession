import * as stylex from "@stylexjs/stylex";
import type { MeetingNoteSummary } from "../../shared/meeting-notes";
import { peopleLine } from "../lib/channel-messages";
import { meetingsGeometry } from "../lib/meetings.stylex";
import { facepileAvatarStyle } from "../lib/presence";
import { color, space, text } from "../ui/tokens.stylex";
import { UserAvatar } from "./UserAvatar";

/** Who was at a meeting, as an overlapping row of pictures: the first
 *  `max` (three), then how many more. `ring` is the surface the pile sits on, so
 *  each face is cut out of the one before it. Meetings' list and Library's
 *  home both draw it. */
export function MeetingFaces({
  note,
  ring = "var(--bg)",
  max = 3,
}: {
  note: Pick<MeetingNoteSummary, "attendees" | "avatars">;
  ring?: string;
  max?: number;
}) {
  const people = [...new Set(note.attendees.filter(Boolean))];
  if (!people.length) return null;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <span
      {...stylex.props(styles.faces)}
      aria-label={peopleLine(people)}
      title={peopleLine(people)}
    >
      {shown.map((name, index) => (
        <UserAvatar
          key={name}
          name={name}
          image={note.avatars?.[name]}
          size={22}
          xstyle={index > 0 && styles.faceTucked}
          style={facepileAvatarStyle(index, shown.length, ring)}
        />
      ))}
      {more > 0 && <span {...stylex.props(styles.facesMore)}>+{more}</span>}
    </span>
  );
}

const styles = stylex.create({
  faces: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
  },
  faceTucked: { marginInlineStart: meetingsGeometry.faceTuck },
  facesMore: {
    marginInlineStart: space.s6,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
});
