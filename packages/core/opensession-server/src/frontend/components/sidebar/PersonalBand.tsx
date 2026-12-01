import * as stylex from "@stylexjs/stylex";
import React from "react";
import { Reorder } from "motion/react";
import {
  SIDEBAR_GROUP,
  SIDEBAR_GROUP_NAME,
  SIDEBAR_LANE_COUNT,
  SIDEBAR_LANE_NAME,
  sidebarChevron,
  sidebarPinContent,
  sidebarPinEntry,
  sidebarStyles,
} from "../../lib/sidebar-classes";
import {
  color,
  corner,
  media,
  radius,
  space,
  text,
} from "../../ui/tokens.stylex";
import type { PersonalBandPinnedEntry } from "../../lib/sidebar-types";
import { cn } from "../../ui/cn";
import { IconChevronDown, IconRobot } from "../icons";
import { ListRow } from "../../ui/list-row";
import { SidebarHeaderButton } from "./SidebarRowButton";

interface PersonalBandPinned {
  entries: PersonalBandPinnedEntry[];
  open: boolean;
  canDrag: boolean;
  dragKey: string | null;
  onToggle: () => void;
  onReorder: (keys: string[]) => void;
  onEntryDragStart: (entry: PersonalBandPinnedEntry) => void;
  onEntryDrag: (event: MouseEvent | TouchEvent | PointerEvent) => void;
  onEntryDragEnd: () => void;
  onEntryClickCapture: (event: React.MouseEvent) => void;
}

const styles = stylex.create({
  autoToggle: {
    marginBottom: space.s4,
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s16,
    paddingBlock: space.s6,
    textAlign: "left",
    fontSize: text.label,
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.dim },
    },
  },
});

export function PersonalBand({
  needsReview,
  approved,
  awaitingReview,
  pinned,
  projects,
  autoCreatedRows,
  autoCreatedHidden,
  onToggleAutoCreated,
}: {
  needsReview: React.ReactNode;
  approved: React.ReactNode;
  awaitingReview: React.ReactNode;
  pinned: PersonalBandPinned | null;
  projects: React.ReactNode;
  autoCreatedRows: number;
  autoCreatedHidden: boolean;
  onToggleAutoCreated: () => void;
}) {
  return (
    <>
      {/* Needs review: everything waiting on your review, both the sessions a
          teammate asked you to look at and the GitHub PRs that requested you.
          Both are the same ask, so they share one band above everything like a
          blocked question. Under project grouping, each project's reviews ride
          that project's own band; what stays here is the rows no band can hold.
          PRs covered by a workspace row in view are already filtered out. */}
      {needsReview}

      {/* Approved: reviews you asked for that came back with a yes and are
          still open. An approval belongs with the rest of that project's work
          rather than stacked above every band, so under project grouping it
          rides its project's band as a lane. */}
      {approved}

      {/* Awaiting review: sessions you asked a teammate to review, the mirror
          of Needs review. They move out of the status lanes into one place. */}
      {awaitingReview}

      {/* Pinned is one flat drag-to-reorder list across workspaces, loose
          sessions, tickets, pull requests, and feed items. It remains mounted
          only while open, preserving Motion's existing drag contract. */}
      {pinned && (
        <div className={SIDEBAR_GROUP}>
          <SidebarHeaderButton
            header={{ kind: "lane", sticky: true }}
            data-sticky-head
            onClick={pinned.onToggle}
          >
            <span className={cn(SIDEBAR_GROUP_NAME, SIDEBAR_LANE_NAME)}>
              Pinned
            </span>
            <span className={SIDEBAR_LANE_COUNT}>{pinned.entries.length}</span>
            <IconChevronDown
              className={sidebarChevron(!pinned.open)}
              size={20}
              style={{
                transform: pinned.open ? "none" : "rotate(-90deg)",
              }}
            />
          </SidebarHeaderButton>
          {pinned.open && (
            <Reorder.Group
              as="div"
              axis="y"
              values={pinned.entries.map((entry) => entry.key)}
              onReorder={pinned.onReorder}
            >
              {pinned.entries.map((entry) => (
                <Reorder.Item
                  as="div"
                  key={entry.key}
                  value={entry.key}
                  dragListener={pinned.canDrag}
                  transition={{ duration: 0 }}
                  onDragStart={() => pinned.onEntryDragStart(entry)}
                  onDrag={(event: MouseEvent | TouchEvent | PointerEvent) =>
                    pinned.onEntryDrag(event)
                  }
                  onDragEnd={pinned.onEntryDragEnd}
                  whileDrag={{ scale: 1.01 }}
                  className={sidebarPinEntry({
                    dragActive: !!pinned.dragKey,
                    dragging: pinned.dragKey === entry.key,
                  })}
                  onClickCapture={pinned.onEntryClickCapture}
                >
                  <div className={sidebarPinContent(!!pinned.dragKey)}>
                    {entry.node}
                  </div>
                </Reorder.Item>
              ))}
            </Reorder.Group>
          )}
        </div>
      )}

      {/* Workspaces: status lanes live directly under the Workspaces header,
          which carries the filter and new-session actions, with no second
          in-list heading. Inbox, Activity, and Status choose row sections;
          Project independently decides whether those sections repeat per repo.

          Snoozed rows sit out of the active rows, so each layout places them:
          under a project band, as one global group after ungrouped inbox rows,
          or above Backlog in the status lanes. Plain renders as another project
          with priority lanes, while session-less PR and feed rows keep their
          project-shaped sections. */}
      <div className={SIDEBAR_GROUP}>{projects}</div>

      {/* The agent's own workspaces, switched from the foot of the list it is
          adding to or taking from. It follows the rows it counts, where the list
          runs out and you would wonder what is missing. It says which way it
          goes, so it is always its own undo. Faint: it is a note about the list,
          not a row in it.

          It does not say "auto created". The Automations band sits directly
          under this switch, and one word for two different things would read as
          though this controls that. An automation is a configured job, while
          these are one-off workspaces an agent opened for itself. */}
      {autoCreatedRows > 0 && (
        <ListRow
          variant="bare"
          className={
            stylex.props(styles.autoToggle, sidebarStyles.hoverLayer).className
          }
          onClick={onToggleAutoCreated}
        >
          <IconRobot size={20} {...stylex.props(sidebarStyles.shrink0)} />
          <span {...stylex.props(sidebarStyles.truncate)}>
            {autoCreatedHidden ? "Show" : "Hide"} {autoCreatedRows} started by
            an agent
          </span>
        </ListRow>
      )}
    </>
  );
}
