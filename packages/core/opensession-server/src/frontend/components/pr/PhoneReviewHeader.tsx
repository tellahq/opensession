import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { TopBar } from "../../ui/top-bar";
import { prScale } from "../../lib/prs.stylex";
import { color, radius, space, text, weight } from "../../ui/tokens.stylex";

/** One phone title row; the diff, not repeated workspace chrome, owns the screen.
 *  Trailing actions share one pill, the way GitHub's app groups them. */
export function PhoneReviewHeader({
  title,
  subtitle,
  navigation,
  actions,
}: {
  title: string;
  subtitle: ReactNode;
  navigation: ReactNode;
  actions: ReactNode;
}) {
  return (
    <TopBar as="header" {...stylex.props(styles.bar)}>
      {navigation}
      <div {...stylex.props(styles.titles)}>
        <h1 {...stylex.props(styles.truncate, styles.title)} title={title}>
          {title}
        </h1>
        <div {...stylex.props(styles.truncate, styles.subtitle)}>
          {subtitle}
        </div>
      </div>
      <div {...stylex.props(styles.actions)}>{actions}</div>
    </TopBar>
  );
}

const styles = stylex.create({
  bar: {
    minHeight: prScale.phoneReviewHeader,
    flexShrink: 0,
    gap: space.s8,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  titles: { minWidth: 0, flex: 1, textAlign: "center" },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  title: {
    margin: 0,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  subtitle: { fontSize: text.body, color: color.dim },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    borderRadius: radius.pill,
    backgroundColor: color.panel,
  },
});
