import * as stylex from "@stylexjs/stylex";
import React from "react";
import {
  SIDEBAR_AUTOMATION_RUNS,
  SIDEBAR_BAND_TOGGLE_STYLES,
  SIDEBAR_GROUP_COUNT,
  SIDEBAR_GROUP_NAME,
  SIDEBAR_INDEPENDENT_SCROLL,
  SIDEBAR_RAIL,
  sidebarBandChevron,
  sidebarBandHeading,
  sidebarChevron,
  sidebarStyles,
} from "../../lib/sidebar-classes";
import type { SidebarPersonSessions } from "../../lib/sidebar-people";
import type { UnifiedSession } from "../../lib/types";
import { UserAvatar } from "../UserAvatar";
import { IconChevronDown } from "../icons";
import { ListRow } from "../../ui/list-row";
import { EmptyState } from "../../ui/state";
import { space } from "../../ui/tokens.stylex";
import { SidebarHeaderButton } from "./SidebarRowButton";

const styles = stylex.create({
  empty: {
    marginInline: space.s16,
    marginBlock: space.s32,
    paddingTop: space.s0,
    paddingBottom: space.s0,
  },
});

/**
 * Teammates with a running or just-finished session. Each member is an
 * independent, open-by-default disclosure so a busy teammate can be folded
 * without hiding everybody else.
 *
 * With nobody to list it renders nothing, unless `emptyHint` asks it to say
 * so: in the Team place the band is the list, so an empty one is news.
 */
export function PeopleBand({
  title = "Team",
  groupKeyPrefix = "person:",
  tightEnd = false,
  emptyHint,
  groups,
  open,
  isGroupOpen,
  onToggleBand,
  onToggleGroup,
  renderSession,
}: {
  title?: string;
  /** Where each person's open state is kept. Team's repo bands list the same
   *  person once per repo, so each repo gives its people their own keys. */
  groupKeyPrefix?: string;
  /** Another band of the same list follows (Team's repo bands), so this one
   *  closes with the short gap rather than the end of a section. */
  tightEnd?: boolean;
  emptyHint?: string;
  groups: SidebarPersonSessions[];
  open: boolean;
  isGroupOpen: (key: string) => boolean;
  onToggleBand: () => void;
  onToggleGroup: (key: string) => void;
  renderSession: (session: UnifiedSession) => React.ReactNode;
}) {
  if (groups.length === 0)
    return emptyHint ? (
      // The same empty state Sessions shows with nothing to list.
      // Longhands, so they outrank the state's own padding block.
      <EmptyState xstyle={styles.empty}>{emptyHint}</EmptyState>
    ) : null;

  return (
    <div
      {...stylex.props(
        sidebarStyles.independentSection,
        sidebarStyles.bandTop,
        tightEnd ? sidebarStyles.bandEndTight : sidebarStyles.bandEnd,
      )}
    >
      <div className={sidebarBandHeading()} data-sticky-head>
        <ListRow
          variant="bare"
          xstyle={SIDEBAR_BAND_TOGGLE_STYLES}
          onClick={onToggleBand}
          title={open ? `Collapse ${title}` : `Expand ${title}`}
          aria-expanded={open}
        >
          <span {...stylex.props(sidebarStyles.truncate)}>{title}</span>
          <span className={SIDEBAR_GROUP_COUNT}>
            {groups.reduce(
              (count, group) => count + group.activeSessions.length,
              0,
            )}
          </span>
          <IconChevronDown
            className={sidebarBandChevron({ collapsed: !open, brighten: true })}
            size={20}
            style={{ transform: open ? "none" : "rotate(-90deg)" }}
          />
        </ListRow>
      </div>
      {open && (
        <div className={SIDEBAR_INDEPENDENT_SCROLL}>
          {groups.map((group) => {
            const groupKey = `${groupKeyPrefix}${group.key}`;
            const personOpen = isGroupOpen(groupKey);
            return (
              <React.Fragment key={group.key}>
                <SidebarHeaderButton
                  header={{ kind: "item" }}
                  onClick={(event) => {
                    const header = event.currentTarget;
                    onToggleGroup(groupKey);
                    // Keep the toggled heading visible when a long list folds.
                    requestAnimationFrame(() =>
                      header.scrollIntoView({
                        block: "nearest",
                        inline: "nearest",
                      }),
                    );
                  }}
                  aria-expanded={personOpen}
                  title={`${personOpen ? "Collapse" : "Expand"} ${group.label}'s sessions`}
                >
                  <span className={SIDEBAR_RAIL}>
                    <UserAvatar name={group.label} size={20} />
                  </span>
                  <span className={SIDEBAR_GROUP_NAME}>{group.label}</span>
                  <span
                    {...stylex.props(
                      sidebarStyles.count,
                      sidebarStyles.shrink0,
                    )}
                  >
                    {group.activeSessions.length}
                  </span>
                  <IconChevronDown
                    className={sidebarChevron(!personOpen)}
                    size={22}
                    style={{
                      transform: personOpen ? "none" : "rotate(-90deg)",
                    }}
                  />
                </SidebarHeaderButton>
                {personOpen && (
                  <div className={SIDEBAR_AUTOMATION_RUNS}>
                    {group.activeSessions.map(renderSession)}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
