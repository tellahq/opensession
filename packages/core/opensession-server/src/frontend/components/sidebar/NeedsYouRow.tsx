import * as stylex from "@stylexjs/stylex";
import { SIDEBAR_RAIL, SIDEBAR_ROW_TITLE } from "../../lib/sidebar-classes";
import { useNeedsYou } from "../../lib/desk";
import { IconInbox } from "../icons";
import { color, space, text, weight } from "../../ui/tokens.stylex";
import { SidebarRowButton } from "./SidebarRowButton";

const styles = stylex.create({
  glyph: { flexShrink: 0, color: color.dim },
  count: {
    flexShrink: 0,
    marginLeft: "auto",
    paddingRight: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
});

/**
 * Needs you, the first row of the sessions list: opens the page of every
 * session waiting on you (NeedsYouPage), with how many there are.
 *
 * Like the draft row it is a plain row, not a `SidebarItem`: it is a page,
 * never pinned, renamed, archived or swiped.
 */
export function NeedsYouRow({
  selected,
  onClick,
}: {
  selected: boolean;
  onClick: () => void;
}) {
  const count = useNeedsYou()?.length ?? 0;
  return (
    <SidebarRowButton
      row={{ layout: "rail", selected, chips: 1 }}
      data-sidebar-row=""
      data-selected={selected || undefined}
      onClick={onClick}
      aria-label={count ? `Needs you, ${count}` : "Needs you"}
    >
      <span className={SIDEBAR_RAIL}>
        <IconInbox {...stylex.props(styles.glyph)} size={20} />
      </span>
      <span className={SIDEBAR_ROW_TITLE}>Needs you</span>
      {count > 0 && <span {...stylex.props(styles.count)}>{count}</span>}
    </SidebarRowButton>
  );
}
