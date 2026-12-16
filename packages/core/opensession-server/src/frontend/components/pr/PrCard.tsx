import type React from "react";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";

/** A titled card: a label row over a body of rows.
 *
 * No frame: the card sits on the review canvas's `bg-surface` with a fill of
 * its own, so a hairline round it would be a second edge. The rule under the
 * label stays: that one is a divider between the title and the rows, which is
 * genuinely a line. */
export function PrCard({
  title,
  headExtra,
  children,
}: {
  title: string;
  headExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.head)}>
        <span {...stylex.props(styles.title)}>{title}</span>
        {headExtra}
      </div>
      <div {...stylex.props(styles.body)}>{children}</div>
    </div>
  );
}

const styles = stylex.create({
  card: {
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: { default: space.s20, [media.small]: space.s16 },
    paddingBlock: space.s12,
  },
  title: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    paddingInline: { default: space.s20, [media.small]: space.s16 },
    paddingBlock: space.s12,
  },
});
