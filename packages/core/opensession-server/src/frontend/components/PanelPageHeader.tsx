import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { SELECTABLE } from "../ui/dialog-styles";
import { TopBar, TopBarActions, TopBarBack, TopBarTitle } from "../ui/top-bar";
import { color, space, text, weight } from "../ui/tokens.stylex";

const styles = stylex.create({
  bar: {
    position: "sticky",
    top: 0,
    // Over the panel's own sticky tabs and file headers (local).
    zIndex: 3,
    gap: space.s4,
    backgroundColor: color.panelSurface,
    paddingInline: space.s8,
    paddingTop: space.s12,
    paddingBottom: space.s8,
  },
  back: { flexShrink: 0 },
  title: {
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
});

/**
 * The shared top bar for a page one level deeper than the workspace panel's
 * overview. It stays above the panel's own sticky tabs and file headers.
 */
export function PanelPageHeader({
  title,
  onBack,
  trailing,
}: {
  title: string;
  onBack: () => void;
  trailing?: ReactNode;
}) {
  return (
    <TopBar as="header" xstyle={styles.bar}>
      <TopBarBack
        onClick={onBack}
        aria-label="Back to workspace"
        iconSize={20}
        xstyle={styles.back}
      />
      {/* `selectable`: the title stays copyable, as `text-supporting` made it. */}
      <TopBarTitle className={SELECTABLE} xstyle={styles.title}>
        {title}
      </TopBarTitle>
      {trailing && <TopBarActions>{trailing}</TopBarActions>}
    </TopBar>
  );
}
