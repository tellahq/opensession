import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import type { Place } from "../../lib/new-layout-place";
import {
  SIDEBAR_NAV_X,
  SIDEBAR_PLACE_DENSITY_VARS,
  SIDEBAR_PLACE_TITLE,
  SIDEBAR_PLACE_TITLE_GAP,
} from "../../lib/sidebar-classes";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { color, media, sidebarScale, space } from "../../ui/tokens.stylex";
import {
  SidebarToolRowBody,
  sidebarToolRowClass,
} from "../sidebar/SidebarToolsNav";

const styles = stylex.create({
  nav: {
    display: "block",
    maxWidth: "100%",
    minWidth: 0,
    flex: "none",
    paddingBottom: space.s6,
  },
  title: {
    display: "flex",
    height: sidebarScale.bandSlotVar,
    alignItems: "center",
    paddingInline: space.s16,
  },
  group: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    paddingInline: sidebarScale.navXVar,
  },
  groupAfter: { marginTop: space.s12 },
  // The row brings its own hover layer, which composites over the selected
  // fill; ListRow's would replace it. `:enabled:hover` outranks ListRow's
  // own wash.
  rowActive: {
    backgroundColor: {
      default: null,
      ":enabled:hover": { default: null, [media.hover]: color.selected },
    },
  },
  rowIdle: {
    backgroundColor: {
      default: null,
      ":enabled:hover": { default: null, [media.hover]: color.transparent },
    },
  },
});

export interface PlaceNavItem {
  id: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
  count?: number;
}

const PLACE_TITLES: Record<Place, string> = {
  sessions: "Sessions",
  channels: "Channels",
  team: "Team",
  support: "Support",
  library: "Library",
};

/**
 * The top of the sidebar in a place that is not Sessions: its name, then the
 * pages inside it. Each array in `groups` is one run of rows, set apart from
 * the next by a gap, so related pages read together without a caption each.
 */
export function PlaceNav({
  place,
  density,
  groups,
}: {
  place: Place;
  density: string;
  groups: PlaceNavItem[][];
}) {
  return (
    <nav
      aria-label={PLACE_TITLES[place]}
      data-density={density}
      className={cn(
        stylex.props(styles.nav).className,
        SIDEBAR_PLACE_DENSITY_VARS,
        SIDEBAR_NAV_X,
      )}
    >
      <div
        className={cn(
          SIDEBAR_PLACE_TITLE,
          SIDEBAR_PLACE_TITLE_GAP,
          stylex.props(styles.title).className,
        )}
      >
        {PLACE_TITLES[place]}
      </div>
      {groups
        .filter((group) => group.length > 0)
        .map((group, index) => (
          <div
            key={group[0]!.id}
            {...stylex.props(styles.group, index > 0 && styles.groupAfter)}
          >
            {group.map((item) => (
              <ListRow
                key={item.id}
                className={cn(
                  sidebarToolRowClass(item.active),
                  stylex.props(item.active ? styles.rowActive : styles.rowIdle)
                    .className,
                )}
                aria-current={item.active ? "page" : undefined}
                onClick={() => item.onClick()}
              >
                <SidebarToolRowBody
                  icon={item.icon}
                  label={item.label}
                  count={item.count}
                  active={item.active}
                />
              </ListRow>
            ))}
          </div>
        ))}
    </nav>
  );
}
