import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  opacity,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { wsRowMarker } from "../lib/workspace.stylex";
import { section } from "../ui/section";
import { useState } from "react";
import {
  addWorkspaceCollaboratorApi,
  removeWorkspaceCollaboratorApi,
} from "../lib/api";
import { errorMessage } from "../lib/error-message";
import { usePeople } from "../lib/people";

import {
  publishWorkspaceRecord,
  useWorkspaceRecord,
} from "../lib/workspace-records";
import { wsSummary } from "../lib/workspace-summary-classes";
import { focusStyles } from "../ui/focus-styles";
import type { Styles } from "../ui/sx";
import { Button } from "../ui/button";
import { Menu, MENU_ICON, MenuLabel, MenuSubmenuArrow } from "../ui/menu";
import { IconPeople } from "./icons";
import { UserAvatar } from "./UserAvatar";
import { getCurrentUser, TEAM } from "./UserPicker";
import { facepileCutStyle, workspacePeople } from "../lib/presence";
import { WorkspaceSummaryAdd } from "./WorkspaceSummaryAdd";
import { InlineAlert } from "../ui/state";

/**
 * Add/remove state for a workspace's collaborators, shared by the info
 * panel's row, the header's summary card and the session header's ⋯ menu. Null when there is no
 * workspace record or nobody to add.
 */
export function useWorkspaceCollaborators(
  workspaceId: string | null,
  sessionId?: string,
) {
  // The roster arrives async; TEAM below reads it.
  usePeople();
  const workspace = useWorkspaceRecord(workspaceId);
  const [error, setError] = useState<string | null>(null);
  if (!workspace) return null;

  const collaborators = workspace.collaborators || [];
  const names = new Set(collaborators.map((c) => c.name.toLowerCase()));
  const creator = workspace.createdBy.toLowerCase();
  // Everyone already added stays in the picker, roster or not, so they can
  // always be taken off again.
  const candidates = [
    ...collaborators.map((c) => c.name),
    ...TEAM.filter(
      (name) =>
        name.toLowerCase() !== creator && !names.has(name.toLowerCase()),
    ),
  ];
  if (!candidates.length && !collaborators.length) return null;

  function toggle(name: string) {
    if (!workspace) return;
    const on = names.has(name.toLowerCase());
    const optimistic = on
      ? collaborators.filter((c) => c.name.toLowerCase() !== name.toLowerCase())
      : [
          ...collaborators,
          { name, by: getCurrentUser(), at: new Date().toISOString() },
        ];
    const previous = workspace;
    setError(null);
    publishWorkspaceRecord({ ...workspace, collaborators: optimistic });
    const request = on
      ? removeWorkspaceCollaboratorApi(workspace.id, name)
      : addWorkspaceCollaboratorApi(
          workspace.id,
          name,
          getCurrentUser(),
          sessionId || undefined,
        );
    request.then(publishWorkspaceRecord).catch((cause: unknown) => {
      publishWorkspaceRecord(previous);
      setError(
        errorMessage(
          cause,
          on ? "Failed to remove collaborator" : "Failed to add collaborator",
        ),
      );
    });
  }

  return {
    collaborators,
    candidates,
    isOn: (name: string) => names.has(name.toLowerCase()),
    toggle,
    error,
  };
}

export type WorkspaceCollaboratorsState = NonNullable<
  ReturnType<typeof useWorkspaceCollaborators>
>;

export function CollaboratorMenuItems({
  candidates,
  isOn,
  toggle,
}: {
  candidates: string[];
  isOn: (name: string) => boolean;
  toggle: (name: string) => void;
}) {
  return candidates.map((name) => (
    <Menu.Item key={name} closeOnClick={false} onClick={() => toggle(name)}>
      <UserAvatar name={name} size={22} />
      <span {...stylex.props(styles.menuName)}>{name}</span>
      <Menu.Check on={isOn(name)} size={20} />
    </Menu.Item>
  ));
}

/**
 * The info panel's Collaborators section: teammates added to this workspace
 * besides its creator. Each one gets the workspace in their own sidebar, and
 * the server notifies them once, when they are first added.
 */
export function WorkspaceCollaborators({
  workspaceId,
  sessionId,
}: {
  workspaceId: string | null;
  /** The open session, where the new collaborator's notification points. */
  sessionId?: string;
}) {
  const state = useWorkspaceCollaborators(workspaceId, sessionId);
  if (!state) return null;
  const { collaborators, error } = state;
  const shown = collaborators.slice(0, 3);
  const label = collaborators.length
    ? collaborators.map((c) => c.name).join(", ")
    : "Only the creator";
  return (
    <div {...stylex.props(section.panelStack)}>
      <div {...stylex.props(section.label, section.panelLabel)}>
        Collaborators
      </div>
      <div {...stylex.props(section.panelPlate)}>
        <div {...stylex.props(styles.panelRow)}>
          {shown.length ? (
            <span {...stylex.props(styles.panelFaces)}>
              {shown.map((c) => (
                <UserAvatar key={c.name} name={c.name} size={20} />
              ))}
            </span>
          ) : (
            <span {...stylex.props(styles.panelGlyph)}>
              <IconPeople size={20} />
            </span>
          )}
          <span
            {...stylex.props(
              styles.panelLabel,
              !collaborators.length && styles.dim,
            )}
            title={collaborators
              .map((c) => `${c.name}, added by ${c.by}`)
              .join("\n")}
          >
            {label}
          </span>
          <Menu.Root>
            <Menu.Trigger
              aria-label="Collaborators"
              render={<Button variant="soft" size="sm" caret />}
            >
              {collaborators.length ? "Change" : "Add"}
            </Menu.Trigger>
            <Menu.Popup align="start" sideOffset={6}>
              <CollaboratorMenuItems {...state} />
            </Menu.Popup>
          </Menu.Root>
        </div>
      </div>
      {error && (
        <InlineAlert appearance="plain" xstyle={styles.panelAlert}>
          {error}
        </InlineAlert>
      )}
    </div>
  );
}

/** Faces the header pile draws before folding the rest into a count. */
const PILE_MAX = 5;
/** The header pile's face side and how far each overlaps the one before. */
const FACE = 24;
const FACE_OVERLAP = 8;

/**
 * The session header's people: whoever else has the session open, at full
 * strength, then the workspace's other people (its creator and collaborators)
 * faded while they are away. Clicking it opens the collaborator picker. Your
 * own face never shows: you know you're here.
 */
export function WorkspacePeoplePile({
  workspaceId,
  sessionId,
  viewers,
}: {
  workspaceId: string | null;
  sessionId?: string;
  /** Presence names minus your own devices (otherViewers). */
  viewers: string[];
}) {
  const state = useWorkspaceCollaborators(workspaceId, sessionId);
  const workspace = useWorkspaceRecord(workspaceId);
  const collaborators = state?.collaborators ?? [];
  // A workspace nobody was added to is one person's: only presence shows.
  const members = collaborators.length
    ? [workspace?.createdBy || "", ...collaborators.map((c) => c.name)]
    : [];
  const people = workspacePeople(viewers, members, getCurrentUser());
  if (!people.length) return null;
  const shown = people.slice(0, PILE_MAX);
  const hidden = people.length - shown.length;
  const title = people
    .map((p) => `${p.name} · ${p.here ? "here" : "away"}`)
    .join("\n");
  // One face is a glyph like any other: it sits centred in the same square
  // as the header's icon buttons. Only a pile of several widens the button.
  const several = shown.length > 1 || hidden > 0;
  const faces = (
    <span {...stylex.props(styles.faces, several && styles.facesSeveral)}>
      {shown.map((p, index) => (
        <UserAvatar
          key={p.name}
          name={p.name}
          size={FACE}
          {...stylex.props(styles.face, !p.here && styles.away)}
          // Each face is cut where the one before it sits rather than
          // ringed in a surface colour: the header has no one colour (window
          // material, the hover wash, the open menu's lit plate), and a ring
          // showed there as a dark outline. With nothing beneath a face, an
          // away one can simply fade.
          style={{
            zIndex: shown.length - index,
            ...facepileCutStyle(index, FACE, FACE_OVERLAP),
          }}
        />
      ))}
      {hidden > 0 && <span {...stylex.props(styles.more)}>+{hidden}</span>}
    </span>
  );
  if (!state) {
    return (
      <span {...stylex.props(styles.pile)} title={title}>
        {faces}
      </span>
    );
  }
  // The faces are the button's glyph, so its wash is the squircle every
  // header icon button paints. One face keeps that exact square; several
  // grow it as wide as the pile.
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Collaborators"
        title={title}
        render={
          <Button
            variant="ghost"
            icon={faces}
            xstyle={several ? styles.pileButton : undefined}
          />
        }
      />
      <Menu.Popup align="end" sideOffset={6}>
        <Menu.Group>
          <Menu.GroupLabel>Collaborators</Menu.GroupLabel>
          <CollaboratorMenuItems {...state} />
        </Menu.Group>
        {state.error && (
          <InlineAlert appearance="plain" xstyle={styles.menuAlert}>
            {state.error}
          </InlineAlert>
        )}
      </Menu.Popup>
    </Menu.Root>
  );
}

/**
 * Collaborators in the header's ⋯ menu, where phones (which have no header
 * pile) see and change them.
 */
export function CollaboratorsSubmenu({
  workspaceId,
  sessionId,
}: {
  workspaceId: string | null;
  sessionId?: string;
}) {
  const state = useWorkspaceCollaborators(workspaceId, sessionId);
  if (!state) return null;
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger title="Teammates who get this workspace in their sidebar">
        <IconPeople size={20} className={MENU_ICON} />
        <MenuLabel>Collaborators</MenuLabel>
        <MenuSubmenuArrow />
      </Menu.SubmenuTrigger>
      <Menu.Popup>
        <CollaboratorMenuItems {...state} />
      </Menu.Popup>
    </Menu.SubmenuRoot>
  );
}

/**
 * The same control in the header's summary card, in that card's row grammar:
 * a heading with a "+" that opens the picker, then one row per collaborator.
 * With nobody added yet the card shows nothing; the first collaborator is
 * added from the header's ⋯ menu (CollaboratorsSubmenu).
 */
export function WorkspaceSummaryCollaborators({
  state,
  group,
}: {
  state: WorkspaceCollaboratorsState;
  /** The card's group box (WorkspaceSummary). */
  group: Styles;
}) {
  const { collaborators, error } = state;
  if (!collaborators.length) return null;
  return (
    <div {...stylex.props(group)}>
      <div {...stylex.props(wsSummary.section, styles.sectionHeading)}>
        <span>Collaborators</span>
        <WorkspaceSummaryAdd label="Add collaborator">
          <CollaboratorMenuItems {...state} />
        </WorkspaceSummaryAdd>
      </div>
      {collaborators.map((c) => (
        <div
          key={c.name}
          {...stylex.props(
            wsSummary.row,
            focusStyles.ring,
            wsRowMarker,
            styles.stillRow,
          )}
          title={`${c.name}, added by ${c.by}`}
        >
          <span {...stylex.props(wsSummary.rail)}>
            <UserAvatar name={c.name} size={16} edge={false} />
          </span>
          <span {...stylex.props(wsSummary.label)}>{c.name}</span>
          <span {...stylex.props(wsSummary.state, styles.dim)}>added</span>
        </div>
      ))}
      {error && (
        <InlineAlert appearance="plain" xstyle={styles.summaryAlert}>
          {error}
        </InlineAlert>
      )}
    </div>
  );
}

const styles = stylex.create({
  panelRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.fg,
  },
  panelLabel: {
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  dim: { color: color.dim },
  panelAlert: { paddingInline: space.s12 },
  // Faces overlap by 8px (FACE_OVERLAP); the first keeps the row's edge.
  face: {
    marginLeft: { default: `-${space.s8}`, ":first-child": space.s0 },
  },
  away: { opacity: opacity.away },
  menuAlert: { paddingInline: space.s12, paddingBlock: space.s4 },
  summaryAlert: { paddingInline: space.s16, paddingBlock: space.s4 },
  menuName: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  panelFaces: {
    display: "flex",
    flexShrink: 0,
  },
  panelGlyph: {
    display: "inline-flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.dim,
  },
  faces: {
    display: "flex",
    alignItems: "center",
  },
  facesSeveral: { paddingInline: space.s4 },
  // The header squares every icon button's width, so the pile claims its
  // own as a floor instead.
  pileButton: { minWidth: "max-content" },
  more: {
    marginLeft: space.s4,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.medium,
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  pile: {
    marginInline: space.s2,
    display: "flex",
    alignItems: "center",
  },
  sectionHeading: {
    gap: space.s8,
  },
  stillRow: {
    cursor: "default",
    backgroundColor: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: color.transparent,
      },
    },
  },
});
