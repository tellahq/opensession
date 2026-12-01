import * as stylex from "@stylexjs/stylex";
import { askerBadge } from "../lib/transcript.stylex";
import { color, radius, space } from "../ui/tokens.stylex";
import type { ReviewAsker } from "../lib/review-queue";
import { personNameForGithubLogin } from "../lib/people";
import { UserAvatar } from "./UserAvatar";
import { IconEye } from "./icons";

/**
 * Whose review request this row is carrying: their face, badged so it cannot
 * read as one of the presence faces further along the same row.
 *
 * The rail's blue dot says a review is waiting on you; this says who is
 * waiting, which is what decides whether you do it now. Same construction as
 * the mention badge beside it (a 16px face with a corner mark), in the blue
 * the app spends on "blocked on you" everywhere else.
 *
 * A GitHub request names the pull request's AUTHOR, because GitHub does not
 * record who added you as a reviewer — so the label says "opened by" there
 * and "asked you to review" only for a request made in Open Session, where
 * that is a fact rather than an inference.
 */
const styles = stylex.create({
  face: {
    position: "relative",
    marginLeft: space.s4,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
  },
  badge: {
    position: "absolute",
    bottom: askerBadge.offset,
    right: askerBadge.offset,
    display: "flex",
    width: askerBadge.size,
    height: askerBadge.size,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.blue,
    color: askerBadge.ink,
    boxShadow: askerBadge.ring,
  },
});

export function ReviewAskerFace({ asker }: { asker: ReviewAsker }) {
  // A teammate's GitHub login pictures and reads better as their own name.
  const name =
    (asker.login && personNameForGithubLogin(asker.login)) || asker.name;
  const label = asker.viaPr
    ? `Review requested on ${name}'s pull request`
    : `${name} asked you to review this`;
  return (
    <span {...stylex.props(styles.face)} title={label} aria-label={label}>
      <UserAvatar name={name} login={asker.login ?? undefined} size={16} />
      {/* Same 12px corner mark the mention badge uses: big enough to read as
			    deliberate, small enough to leave the face recognisable. */}
      <span aria-hidden="true" {...stylex.props(styles.badge)}>
        <IconEye size={20} />
      </span>
    </span>
  );
}
