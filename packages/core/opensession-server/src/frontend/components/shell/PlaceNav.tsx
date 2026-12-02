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
import { sidebarScale, space } from "../../ui/tokens.stylex";
import { SidebarToolRow } from "../sidebar/SidebarRowButton";
import { SidebarToolRowBody } from "../sidebar/SidebarToolsNav";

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
  // A trailing action pulls the row's end in, as Channels' title row does,
  // so the button's own padding sits on the sidebar's inset.
  titleWithActions: { gap: space.s8, paddingRight: space.s8 },
  titleText: { flex: "1 1 0%", minWidth: 0 },
  group: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    paddingInline: sidebarScale.navXVar,
  },
  groupAfter: { marginTop: space.s12 },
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
  actions,
}: {
  place: Place;
  density: string;
  groups: PlaceNavItem[][];
  /** Controls at the end of the title row (Team's view menu). */
  actions?: ReactNode;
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
          stylex.props(styles.title, !!actions && styles.titleWithActions)
            .className,
        )}
      >
        {actions ? (
          <>
            <span {...stylex.props(styles.titleText)}>
              {PLACE_TITLES[place]}
            </span>
            {actions}
          </>
        ) : (
          PLACE_TITLES[place]
        )}
      </div>
      {groups
        .filter((group) => group.length > 0)
        .map((group, index) => (
          <div
            key={group[0]!.id}
            {...stylex.props(styles.group, index > 0 && styles.groupAfter)}
          >
            {group.map((item) => (
              <SidebarToolRow
                key={item.id}
                active={item.active}
                aria-current={item.active ? "page" : undefined}
                onClick={() => item.onClick()}
              >
                <SidebarToolRowBody
                  icon={item.icon}
                  label={item.label}
                  count={item.count}
                  active={item.active}
                />
              </SidebarToolRow>
            ))}
          </div>
        ))}
    </nav>
  );
}
