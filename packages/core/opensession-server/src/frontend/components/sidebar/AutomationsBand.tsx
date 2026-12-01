import * as stylex from "@stylexjs/stylex";
import React from "react";
import type { AutomationOverviewByName } from "../../lib/automation-overview";
import {
  SIDEBAR_AUTOMATION_RUNS,
  SIDEBAR_AUTO_COG,
  SIDEBAR_AUTO_COG_GLYPH,
  SIDEBAR_BAND_TOGGLE_STYLES,
  SIDEBAR_GROUP_COUNT,
  SIDEBAR_GROUP_DOT,
  SIDEBAR_GROUP_NAME,
  SIDEBAR_INDEPENDENT_SCROLL,
  SIDEBAR_RAIL,
  sidebarBandChevron,
  sidebarBandHeading,
  sidebarChevron,
  sidebarStyles,
} from "../../lib/sidebar-classes";
import type { Group } from "../../lib/sidebar-types";
import { color, space, text, weight } from "../../ui/tokens.stylex";
import type { UnifiedSession } from "../../lib/types";
import { IconChevronDown, IconSliders } from "../icons";
import { AutomationReportRow } from "./AutomationReportRow";
import { ListRow } from "../../ui/list-row";
import { SidebarHeaderButton } from "./SidebarRowButton";

const styles = stylex.create({
  more: {
    paddingInline: space.s16,
    paddingBottom: space.s4,
    paddingTop: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
});

export function AutomationsBand({
  groups,
  automationOverview,
  open,
  hasPeople,
  isGroupOpen,
  onToggleBand,
  onToggleGroup,
  onOpenAutomation,
  onOpenReport,
  renderSession,
}: {
  groups: Group[];
  automationOverview: AutomationOverviewByName;
  open: boolean;
  hasPeople: boolean;
  isGroupOpen: (key: string) => boolean;
  onToggleBand: () => void;
  onToggleGroup: (key: string) => void;
  onOpenAutomation: (name: string) => void;
  onOpenReport: (automationId: string, reportId: string) => void;
  renderSession: (session: UnifiedSession) => React.ReactNode;
}) {
  if (groups.length === 0) return null;

  return (
    <div
      {...stylex.props(
        sidebarStyles.independentSection,
        sidebarStyles.bandTop,
        hasPeople ? sidebarStyles.bandEndTight : sidebarStyles.bandEnd,
      )}
    >
      <div className={sidebarBandHeading()} data-sticky-head>
        <ListRow
          variant="bare"
          xstyle={SIDEBAR_BAND_TOGGLE_STYLES}
          onClick={onToggleBand}
          title={open ? "Collapse automations" : "Expand automations"}
        >
          <span {...stylex.props(sidebarStyles.truncate)}>Automations</span>
          {/* The count sits right after the heading, not pinned to the far
              right; any future action can still be pushed there with ml-auto. */}
          <span className={SIDEBAR_GROUP_COUNT}>
            {groups.reduce(
              (count, group) =>
                count + (group.totalItems || group.items.length),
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
            const groupOpen = isGroupOpen(group.key);
            const overview = automationOverview.get(group.label);
            const report = overview?.latestReport;
            return (
              <React.Fragment key={group.key}>
                <SidebarHeaderButton
                  header={{ kind: "item" }}
                  onClick={() => onToggleGroup(group.key)}
                >
                  {/* The dot is 7px but the header's leading column is a rail,
                      so its name lands where every other one does. */}
                  <span className={SIDEBAR_RAIL}>
                    {group.dotColor && (
                      <span
                        className={SIDEBAR_GROUP_DOT}
                        style={{ backgroundColor: group.dotColor }}
                      />
                    )}
                  </span>
                  <span className={SIDEBAR_GROUP_NAME}>{group.label}</span>
                  {/* The count belongs to the name, not the row's far edge. An
                      automation heading titles the runs under it, so this reads
                      “iOS parity check, 5” like every band above it. */}
                  <span
                    {...stylex.props(
                      sidebarStyles.count,
                      sidebarStyles.shrink0,
                    )}
                  >
                    {group.totalItems || group.items.length}
                  </span>
                  {/* Collapsed, the chevron shows at rest. A closed automation
                      can still list its latest report, so without the chevron
                      nothing says whether the rows are all of them or one of
                      eight. */}
                  <IconChevronDown
                    className={sidebarChevron(!groupOpen)}
                    size={22}
                    style={{
                      transform: groupOpen ? "none" : "rotate(-90deg)",
                    }}
                  />
                  {/* The settings glyph is a span, not another button, because
                      it sits inside the header button. Its target is the row's
                      full height, so a click can land anywhere at the row end. */}
                  <span
                    role="button"
                    className={SIDEBAR_AUTO_COG}
                    title="Automation settings"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenAutomation(group.label);
                    }}
                  >
                    <IconSliders size={20} className={SIDEBAR_AUTO_COG_GLYPH} />
                  </span>
                </SidebarHeaderButton>
                {/* The automation's work is stepped inside its heading. The
                    step still holds for a collapsed group's report; the
                    heading chevron is what says the group is closed. */}
                <div className={SIDEBAR_AUTOMATION_RUNS}>
                  {/* An automation with an owner reports to someone rather
                      than being a house routine nobody has taken. Show its
                      conclusion even while collapsed because someone asked to
                      hear from it; ownerless routines stay quiet. */}
                  {(groupOpen || !!overview?.owner) && report && (
                    <AutomationReportRow
                      report={report}
                      onOpen={() => {
                        if (overview?.latestReport)
                          onOpenReport(overview.id, overview.latestReport.id);
                      }}
                    />
                  )}
                  {groupOpen &&
                    (group.totalItems || group.items.length) >
                      group.items.length && (
                      <div {...stylex.props(styles.more)}>
                        Latest {group.items.length} of {group.totalItems} runs
                      </div>
                    )}
                  {groupOpen && group.items.map(renderSession)}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
