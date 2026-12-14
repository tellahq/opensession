import * as stylex from "@stylexjs/stylex";
import { Dot } from "../../ui/status";
import { color } from "../../ui/tokens.stylex";
import { IconRocket } from "../icons";

const styles = stylex.create({ shipped: { color: color.faint } });

export function CalmStatusMark({
  waiting,
  failed,
  running,
  unread,
  merged,
}: {
  waiting?: boolean;
  failed?: boolean;
  running?: boolean;
  unread?: boolean;
  merged: boolean;
}) {
  if (waiting) return <Dot tone="blue" />;
  if (failed) return <Dot tone="red" />;
  if (running) return <Dot tone="yellow" />;
  if (unread) return <Dot tone="blue" />;
  if (merged)
    return (
      <span title="PR merged" {...stylex.props(styles.shipped)}>
        <IconRocket dense size={16} />
      </span>
    );
  return <Dot tone="faint" hollow />;
}
