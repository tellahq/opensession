import * as stylex from "@stylexjs/stylex";
import { IconRobot } from "../icons";

import { color, space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  mark: {
    marginLeft: space.s4,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    color: color.faint,
  },
});

/**
 * A row nobody started in a composer: an automation run, a report's Fix task,
 * or a session an agent minted itself. Faint ink keeps the origin visible
 * without competing with status. It rides beside the title so the status rail
 * stays aligned with every ordinary row.
 */
export function AutoCreatedMark() {
  return (
    <span
      {...stylex.props(styles.mark)}
      role="img"
      aria-label="Started by an agent, not by a person"
      title="Started by an agent, not by a person"
    >
      <IconRobot size={20} />
    </span>
  );
}
