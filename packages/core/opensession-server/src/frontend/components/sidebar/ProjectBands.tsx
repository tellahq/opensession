import { useCalmLayout } from "../../lib/calm-layout";
import { calmRows } from "./calm-rows";
import * as stylex from "@stylexjs/stylex";
import React from "react";
import type { ReviewQueueItem } from "../../lib/review-queue";
import {
  SIDEBAR_RAIL,
  sidebarAttnCount,
  sidebarChevron,
  sidebarStyles,
} from "../../lib/sidebar-classes";
import type { SidebarProjectBands } from "../../lib/sidebar-derived";
import type { WsRow } from "../../lib/sidebar-types";
import { classString } from "../../ui/sx";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  sidebarScale,
  space,
} from "../../ui/tokens.stylex";
import { RepoTile, repoLabel } from "../RepoTile";
import { IconChevronDown, IconEye, IconPlus } from "../icons";
import { SidebarHeaderButton } from "./SidebarRowButton";

interface ProjectBandRenderers {
  workspaceGrouping: (
    rows: WsRow[],
    namespace: string,
    snoozedRows: WsRow[],
    laneRepo?: string,
    prItems?: ReviewQueueItem[],
  ) => React.ReactNode;
  labeledLane: (input: {
    label: string;
    name: string;
    rows: WsRow[];
    prs?: ReviewQueueItem[];
    ns?: string;
  }) => React.ReactNode;
  workspaceRow: (row: WsRow) => React.ReactNode;
  prRow: (item: ReviewQueueItem) => React.ReactNode;
}

interface ProjectBandSelection {
  workspaceRow: (row: WsRow) => boolean;
  prRow: (item: ReviewQueueItem) => boolean;
}

interface ProjectBandDrag {
  repoKey: string | null;
  move: (
    targetRepo: string,
    order: string[],
    fullOrder: string[],
    event: React.DragEvent<HTMLDivElement>,
  ) => void;
  start: (
    repo: string,
    fullOrder: string[],
    order: string[],
    event: React.DragEvent<HTMLButtonElement>,
  ) => void;
  finish: (commit: boolean) => void;
  swallowClick: (event: React.MouseEvent) => void;
}

const styles = stylex.create({
  scratch: { marginBottom: space.s8 },
  band: { marginTop: { default: null, ":not(:first-child)": space.s16 } },
  grab: { cursor: { default: "grab", ":active": "grabbing" } },
  // The differently sized name and count share a baseline while the pair
  // stays vertically centred against the tile.
  nameRow: {
    display: "flex",
    minWidth: 0,
    flex: "0 1 auto",
    alignItems: "baseline",
    gap: { default: space.s6, [media.desktop]: space.s8 },
  },
  faint: { color: color.faint },
  rows: { marginTop: sidebarScale.bandRowsTop },
  // The wash sits under the glyph through `isolation`, so the glyph needs
  // no lifting.
  newSession: {
    position: "relative",
    isolation: "isolate",
    marginLeft: "auto",
    display: "inline-flex",
    width: { default: controlHeight.sm, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.sm, [media.phone]: controlHeight.touch },
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    marginBlock: { default: null, [media.phone]: `calc(-1 * ${space.s8})` },
    marginRight: { default: null, [media.phone]: `calc(-1 * ${space.s8})` },
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::before": {
      content: "''",
      position: "absolute",
      inset: space.s2,
      zIndex: -1,
      borderRadius: radius.sm,
      ["cornerShape"]: corner.squircle,
      backgroundColor: {
        default: null,
        ":hover": { default: null, [media.hover]: color.hover },
      },
      transitionProperty: "background",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
});

export function ProjectBands({
  projects,
  askBand,
  borrowedLens,
  isOpen,
  onToggleGroup,
  onOpenNewSessionInRepo,
  renderers,
  selection,
  drag,
}: {
  projects: SidebarProjectBands;
  askBand: string;
  borrowedLens: boolean;
  isOpen: (key: string) => boolean;
  onToggleGroup: (key: string) => void;
  onOpenNewSessionInRepo: (repo: string) => void;
  renderers: ProjectBandRenderers;
  selection: ProjectBandSelection;
  drag: ProjectBandDrag;
}) {
  const calm = useCalmLayout();
  return (
    <>
      {(projects.scratchRows.length > 0 ||
        projects.scratchSnoozedRows.length > 0) && (
        <div {...stylex.props(styles.scratch)} data-sidebar-scratch-workspaces>
          {renderers.workspaceGrouping(
            projects.scratchRows,
            "scratch::",
            projects.scratchSnoozedRows,
          )}
        </div>
      )}
      {/* Every band after the first opens with whitespace, whatever precedes
          it: a sibling band, this drag-reorder list, or the loose workspace rows
          above it. A sibling-only selector previously missed feed projects that
          follow this list, making them read as another row in the prior band.
          The gap is wider than a band's rows and lane headers by enough to
          separate one project from the next. */}
      <div {...stylex.props(styles.band)}>
        {projects.bands.map((project) => {
          // What a collapsed band must not swallow. A row waiting for input
          // and a review being asked of you are both blocked on you. A question
          // counts whoever minted the session, including machine-started rows.
          const gkey = `repo:${project.repo}`;
          const open = isOpen(gkey);
          const total =
            project.rows.length +
            project.snoozedRows.length +
            project.needsReviewRows.length +
            project.approvedRows.length +
            project.awaitingReviewRows.length +
            project.prs.length +
            project.requestedPrs.length;
          // A collapsed band still surfaces the selected row(s) so the open
          // session never hides, without force-opening the band. Review rows
          // keep their renderer so a click still opens Review.
          const selectedRows = open
            ? []
            : [
                ...project.rows,
                ...project.snoozedRows,
                ...project.awaitingReviewRows,
              ].filter(selection.workspaceRow);
          const selectedReviewRows = open
            ? []
            : [...project.needsReviewRows, ...project.approvedRows].filter(
                selection.workspaceRow,
              );
          const selectedPrs = open
            ? []
            : [...project.prs, ...project.requestedPrs].filter(selection.prRow);
          return (
            <div
              {...stylex.props(styles.band, projects.canReorder && styles.grab)}
              key={gkey}
              data-repo-id={project.repo}
              onDragOver={(event) =>
                drag.move(
                  project.repo,
                  projects.order,
                  projects.fullOrder,
                  event,
                )
              }
              onDrop={(event) => {
                event.preventDefault();
                drag.finish(true);
              }}
              onClickCapture={drag.swallowClick}
            >
              <SidebarHeaderButton
                header={{
                  kind: "item",
                  sticky: true,
                  dragging: drag.repoKey === project.repo,
                }}
                data-sticky-head
                draggable={projects.canReorder && project.repo !== askBand}
                title={
                  projects.canReorder && project.repo !== askBand
                    ? "Drag to reorder repositories"
                    : undefined
                }
                onDragStart={(event) =>
                  drag.start(
                    project.repo,
                    projects.fullOrder,
                    projects.order,
                    event,
                  )
                }
                onDragEnd={() => drag.finish(false)}
                onClick={() => onToggleGroup(gkey)}
              >
                {/* The rail holds the tile on the same column as every other
                    header's mark. Ask has no repo and so has no tile. Its eye is
                    the same mark the palette and composer use for that mode, so
                    the band reads as Ask sessions rather than a project named Ask. */}
                <span className={SIDEBAR_RAIL}>
                  {project.repo === askBand ? (
                    <IconEye size={20} {...stylex.props(styles.faint)} />
                  ) : (
                    <RepoTile
                      name={project.repo}
                      size={calm ? 16 : undefined}
                    />
                  )}
                </span>
                {/* The differently sized name and count share a baseline while
                    the pair stays vertically centred against the tile. */}
                <span {...stylex.props(styles.nameRow)}>
                  <span
                    className={classString(
                      sidebarStyles.groupName,
                      sidebarStyles.groupNameStrong,
                      calm && calmRows.group,
                    )}
                  >
                    {project.repo === askBand ? "Ask" : repoLabel(project.repo)}
                  </span>
                  {/* An empty band says so by having no rows; a "0" beside
                      its name is noise. */}
                  {!calm && total > 0 && (
                    <span
                      {...stylex.props(
                        sidebarStyles.count,
                        sidebarStyles.shrink0,
                      )}
                    >
                      {total}
                    </span>
                  )}
                </span>
                {/* Work blocked on you must not vanish into a closed band. The
                    header carries the count of rows waiting for input and of
                    reviews being asked of you. */}
                {!open && project.urgent > 0 && (
                  <span
                    className={sidebarAttnCount("blue")}
                    aria-label={`${project.urgent} waiting on you`}
                  >
                    {project.urgent}
                  </span>
                )}
                <IconChevronDown
                  className={sidebarChevron(!open)}
                  size={22}
                  style={{ transform: open ? "none" : "rotate(-90deg)" }}
                />
                {/* Action at the far end, always shown: start a new session with this
                    repo already selected. It is a span rather than a nested
                    button. The 28px target's wash is inset by 2px because filling
                    its whole height reads as a slab. The proportion matches the
                    shared palette icon button, and corner-shape is restated on
                    the pseudo-element because it does not inherit. At phone
                    width it is the 44px touch target, with negative margins so
                    the row keeps its height. */}
                {!borrowedLens && (
                  <span
                    role="button"
                    tabIndex={0}
                    {...stylex.props(
                      styles.newSession,
                      calm && calmRows.action,
                      focusStyles.ringInset,
                    )}
                    title={
                      project.repo === askBand
                        ? "New Ask session, no repo"
                        : `New session in ${repoLabel(project.repo)}`
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenNewSessionInRepo(project.repo);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.stopPropagation();
                        onOpenNewSessionInRepo(project.repo);
                      }
                    }}
                  >
                    <IconPlus size={20} />
                  </span>
                )}
              </SidebarHeaderButton>
              {open ? (
                <div {...stylex.props(styles.rows, calm && calmRows.nested)}>
                  {renderers.labeledLane({
                    label: "Needs review",
                    name: "needsreview",
                    rows: project.needsReviewRows,
                    prs: project.requestedPrs,
                    ns: `repo:${project.repo}::`,
                  })}
                  {renderers.labeledLane({
                    label: "Approved",
                    name: "approvedreview",
                    rows: project.approvedRows,
                    ns: `repo:${project.repo}::`,
                  })}
                  {renderers.labeledLane({
                    label: "Awaiting review",
                    name: "awaitingreview",
                    rows: project.awaitingReviewRows,
                    ns: `repo:${project.repo}::`,
                  })}
                  {renderers.workspaceGrouping(
                    project.rows,
                    `repo:${project.repo}::`,
                    project.snoozedRows,
                    project.repo,
                    project.prs,
                  )}
                </div>
              ) : (
                (selectedReviewRows.length > 0 ||
                  selectedRows.length > 0 ||
                  selectedPrs.length > 0) && (
                  <div {...stylex.props(styles.rows, calm && calmRows.nested)}>
                    {selectedReviewRows.map(renderers.workspaceRow)}
                    {selectedRows.map(renderers.workspaceRow)}
                    {selectedPrs.map(renderers.prRow)}
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
