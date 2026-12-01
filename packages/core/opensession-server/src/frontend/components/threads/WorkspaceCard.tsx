import * as stylex from "@stylexjs/stylex";
import { useState, type CSSProperties } from "react";
import { repoLabel } from "../../lib/repo-label";
import type { Workspace } from "../../lib/types";
import {
  WS_SUMMARY_ICON,
  WS_SUMMARY_LABEL,
  WS_SUMMARY_RAIL,
  WS_SUMMARY_ROW,
} from "../../lib/workspace-summary-classes";
import { Button } from "../../ui/button";
import { sx } from "../../ui/sx";
import { Tooltip } from "../../ui/tooltip";
import { HuddleButton } from "../huddle/HuddleButton";
import { IconCheckCircle, IconGear } from "../icons";
import { RepoTile } from "../RepoTile";
import {
  CollaboratorMenuItems,
  useWorkspaceCollaborators,
} from "../WorkspaceCollaborators";
import { UserAvatar } from "../UserAvatar";
import { WorkspaceSettingsDialog } from "../WorkspaceSettingsDialog";
import { WorkspaceSummaryAdd } from "../WorkspaceSummaryAdd";
import { InlineAlert } from "../../ui/state";
import {
  color,
  corner,
  leading,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";

/** A row that only reports: no pointer, no hover pill. Inline, because the
 *  row's pointer and hover wash are utilities in WS_SUMMARY_ROW
 *  (lib/workspace-summary-classes.ts), which a StyleX class cannot outrank. */
const STILL_ROW_STYLE: CSSProperties = {
  cursor: "default",
  backgroundColor: "transparent",
};

const styles = stylex.create({
  card: {
    marginInline: `calc(-1 * ${space.s8})`,
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
  },
  /** Where the page already names the workspace, the goal takes the
   *  title's place beside the controls. */
  head: {
    display: "flex",
    minWidth: 0,
    gap: space.s4,
    paddingRight: space.s8,
    paddingLeft: space.s16,
    alignItems: "flex-start",
  },
  headTitled: { alignItems: "center" },
  title: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.sectionTitle,
    fontWeight: weight.strong,
    lineHeight: leading.tight,
    color: color.fg,
  },
  controls: { display: "flex", flexShrink: 0, alignItems: "center" },
  settings: { flex: "none" },
  goal: {
    margin: 0,
    marginBottom: space.s4,
    minWidth: 0,
    whiteSpace: "pre-line",
    fontSize: text.label,
    color: color.dim,
  },
  goalBeside: { flex: 1, paddingTop: space.s8 },
  goalUnder: { paddingInline: space.s16 },
  count: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
  track: {
    marginLeft: space.s4,
    height: space.s4,
    width: space.s48,
    flexShrink: 1,
    overflow: "hidden",
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
  },
  fill: {
    display: "block",
    height: "100%",
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.purple,
    transitionProperty: "width",
    transitionDuration: motion.long,
    transitionTimingFunction: motion.ease,
  },
  people: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    paddingLeft: space.s8,
  },
  /** The faces overlap a little, so they read as one group. */
  face: { marginLeft: `calc(-1 * ${space.s4})` },
  error: { paddingInline: space.s16, paddingBlock: space.s4 },
});

/**
 * The top of the threads panel, in the workspace summary card's row grammar:
 * the card steps down while the side panel is open, so the panel carries what
 * a coordinator needs from it. Name, goal, then quiet rows for the project,
 * progress beside the people in it, where teammates are added. Plain rows on the
 * panel itself, no surface of its own.
 */
export function WorkspaceCard({
  workspace,
  rootId,
  showTitle,
  shipped,
  total,
}: {
  workspace: Workspace;
  rootId: string;
  showTitle: boolean;
  shipped: number;
  total: number;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <section aria-label="Workspace summary" {...stylex.props(styles.card)}>
      {/* Where the page already names the workspace, the goal takes the
          title's place beside the controls. */}
      <div {...stylex.props(styles.head, showTitle && styles.headTitled)}>
        {showTitle ? (
          <h2 {...stylex.props(styles.title)}>{workspace.name}</h2>
        ) : (
          <Goal goal={workspace.goal} place={styles.goalBeside} />
        )}
        <span {...stylex.props(styles.controls)}>
          <HuddleButton
            target={{
              roomId: `workspace:${workspace.id}`,
              label: workspace.name,
              sessionId: rootId,
            }}
          />
          <Tooltip label="Workspace settings">
            <Button
              size="md"
              variant="ghost"
              icon={<IconGear size={20} />}
              aria-label="Workspace settings"
              xstyle={styles.settings}
              onClick={() => setEditing(true)}
            />
          </Tooltip>
        </span>
      </div>
      {showTitle && <Goal goal={workspace.goal} place={styles.goalUnder} />}
      {workspace.repo && (
        <div className={WS_SUMMARY_ROW} style={STILL_ROW_STYLE}>
          <span className={WS_SUMMARY_RAIL}>
            <RepoTile name={workspace.repo} size={16} />
          </span>
          <span className={WS_SUMMARY_LABEL}>{repoLabel(workspace.repo)}</span>
        </div>
      )}
      <ProgressRow
        workspace={workspace}
        rootId={rootId}
        shipped={shipped}
        total={total}
      />
      <WorkspaceSettingsDialog
        workspace={workspace}
        open={editing}
        onOpenChange={setEditing}
      />
    </section>
  );
}

function Goal({
  goal,
  place,
}: {
  goal?: string;
  place: typeof styles.goalBeside | typeof styles.goalUnder;
}) {
  if (!goal) return <span {...stylex.props(place)} />;
  return (
    <p
      // Copy, not chrome: base.css opts it back into selection.
      {...sx([styles.goal, place], SELECTABLE)}
    >
      {goal}
    </p>
  );
}

/**
 * One row for where the work stands and who is in on it: threads shipped
 * with a thin bar on the left, the people's faces on the right and a "+"
 * tile at the end of them that adds a teammate. Each collaborator gets the workspace in
 * their own sidebar.
 */
function ProgressRow({
  workspace,
  rootId,
  shipped,
  total,
}: {
  workspace: Workspace;
  rootId: string;
  shipped: number;
  total: number;
}) {
  const state = useWorkspaceCollaborators(workspace.id, rootId);
  const collaborators = workspace.collaborators ?? [];
  const people = [
    { name: workspace.createdBy, title: `${workspace.createdBy}, started it` },
    ...collaborators.map((c) => ({
      name: c.name,
      title: `${c.name}, added by ${c.by}`,
    })),
  ].filter(
    (person, i, all) =>
      person.name && all.findIndex((p) => p.name === person.name) === i,
  );
  return (
    <>
      <div className={WS_SUMMARY_ROW} style={STILL_ROW_STYLE}>
        {total > 0 ? (
          <>
            <span className={WS_SUMMARY_RAIL}>
              <IconCheckCircle size={20} className={WS_SUMMARY_ICON} />
            </span>
            <span {...stylex.props(styles.count)}>
              {shipped} of {total} shipped
            </span>
            <span
              {...stylex.props(styles.track)}
              role="img"
              aria-label={`${shipped} of ${total} threads shipped`}
            >
              <span
                {...stylex.props(styles.fill)}
                style={{ width: `${(shipped / total) * 100}%` }}
              />
            </span>
          </>
        ) : null}
        <span {...stylex.props(styles.people)} aria-label="People" role="group">
          {people.map((person, i) => (
            <Tooltip key={person.name} label={person.title}>
              <UserAvatar
                name={person.name}
                size={22}
                className={stylex.props(i > 0 && styles.face).className}
              />
            </Tooltip>
          ))}
          {/* The add is one more tile at the end of the faces, so it reads
              as part of the group rather than a control beside it. */}
          {/* The same quiet "+" the summary card puts on its Collaborators
              heading, at the end of the faces. */}
          {state && (
            <WorkspaceSummaryAdd label="Add collaborator">
              <CollaboratorMenuItems {...state} />
            </WorkspaceSummaryAdd>
          )}
        </span>
      </div>
      {state?.error && (
        <InlineAlert
          appearance="plain"
          className={stylex.props(styles.error).className}
        >
          {state.error}
        </InlineAlert>
      )}
    </>
  );
}
