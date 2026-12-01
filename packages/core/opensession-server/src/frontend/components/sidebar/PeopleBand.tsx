import React from "react";
import {
  SIDEBAR_AUTOMATION_RUNS,
  SIDEBAR_BAND_TOGGLE,
  SIDEBAR_GROUP_COUNT,
  SIDEBAR_GROUP_NAME,
  SIDEBAR_INDEPENDENT_SCROLL,
  SIDEBAR_INDEPENDENT_SECTION,
  SIDEBAR_RAIL,
  sidebarBandChevron,
  sidebarBandHeading,
  sidebarChevron,
} from "../../lib/sidebar-classes";
import type { SidebarPersonSessions } from "../../lib/sidebar-people";
import type { UnifiedSession } from "../../lib/types";
import { cn } from "../../ui/cn";
import { UserAvatar } from "../UserAvatar";
import { IconChevronDown } from "../icons";
import { ListRow } from "../../ui/list-row";
import { SidebarHeaderButton } from "./SidebarRowButton";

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
  emptyHint,
  groups,
  open,
  isGroupOpen,
  onToggleBand,
  onToggleGroup,
  renderSession,
}: {
  title?: string;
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
      <p
        className={cn(
          SIDEBAR_INDEPENDENT_SECTION,
          // On the rail the band's heading starts on.
          "mt-2 px-[calc(var(--sidebar-icon-left,16px)-var(--sidebar-nav-x,10px))] py-1 text-meta text-faint",
        )}
      >
        {emptyHint}
      </p>
    ) : null;

  return (
    <div className={cn(SIDEBAR_INDEPENDENT_SECTION, "mt-2 pb-8")}>
      <div className={sidebarBandHeading()} data-sticky-head>
        <ListRow
          variant="bare"
          className={SIDEBAR_BAND_TOGGLE}
          onClick={onToggleBand}
          title={open ? `Collapse ${title}` : `Expand ${title}`}
          aria-expanded={open}
        >
          <span className="min-w-0 truncate">{title}</span>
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
            const groupKey = `person:${group.key}`;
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
                  <span className={cn(SIDEBAR_GROUP_COUNT, "shrink-0")}>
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
