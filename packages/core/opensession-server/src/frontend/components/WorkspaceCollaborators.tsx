import * as stylex from "@stylexjs/stylex";
import { section } from "../ui/section";
import { useState } from "react";
import {
  addWorkspaceCollaboratorApi,
  removeWorkspaceCollaboratorApi,
} from "../lib/api";
import { errorMessage } from "../lib/error-message";
import { usePeople } from "../lib/people";
import { GIT_LABEL, GIT_ROW } from "../lib/pr-tone-classes";

import {
  publishWorkspaceRecord,
  useWorkspaceRecord,
} from "../lib/workspace-records";
import {
  WS_SUMMARY_LABEL,
  WS_SUMMARY_RAIL,
  WS_SUMMARY_ROW,
  WS_SUMMARY_SECTION,
  WS_SUMMARY_STATE,
} from "../lib/workspace-summary-classes";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Menu, MENU_ICON, MenuLabel, MenuSubmenuArrow } from "../ui/menu";
import { IconPeople } from "./icons";
import { UserAvatar } from "./UserAvatar";
import { getCurrentUser, TEAM } from "./UserPicker";
import { facepileAvatarStyle, workspacePeople } from "../lib/presence";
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
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <Menu.Check on={isOn(name)} size={20} className="text-dim" />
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
        <div className={`${GIT_ROW} rounded-md py-2`}>
          {shown.length ? (
            <span className="flex shrink-0 -space-x-1.5">
              {shown.map((c) => (
                <UserAvatar key={c.name} name={c.name} size={20} />
              ))}
            </span>
          ) : (
            <span className="inline-flex size-5 shrink-0 items-center justify-center text-dim">
              <IconPeople size={20} />
            </span>
          )}
          <span
            className={`${GIT_LABEL} ${collaborators.length ? "" : "text-dim"}`}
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
        <InlineAlert appearance="plain" className="px-3">
          {error}
        </InlineAlert>
      )}
    </div>
  );
}

/** Faces the header pile draws before folding the rest into a count. */
const PILE_MAX = 5;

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
  const faces = (
    <span className="flex items-center">
      {shown.map((p, index) => (
        <UserAvatar
          key={p.name}
          name={p.name}
          size={24}
          // Faces overlap by 8px; the first keeps the row's edge.
          className="-ml-2 first:ml-0"
          style={facepileAvatarStyle(index, shown.length, "var(--bg)")}
        >
          {/* Away fades under a veil of the page colour rather than with
              opacity, so the face it overlaps never shows through. */}
          {!p.here && (
            <span
              aria-hidden
              className="absolute inset-0 rounded-[inherit] [corner-shape:inherit] bg-bg/60"
            />
          )}
        </UserAvatar>
      ))}
      {hidden > 0 && (
        <span className="ml-1 text-xs font-medium text-dim tabular-nums">
          +{hidden}
        </span>
      )}
    </span>
  );
  if (!state) {
    return (
      <span className="mx-1.5 flex items-center" title={title}>
        {faces}
      </span>
    );
  }
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Collaborators"
        title={title}
        render={<Button variant="ghost" size="sm" />}
      >
        {faces}
      </Menu.Trigger>
      <Menu.Popup align="end" sideOffset={6} className="min-w-menu-wide">
        <Menu.Group>
          <Menu.GroupLabel>Collaborators</Menu.GroupLabel>
          <CollaboratorMenuItems {...state} />
        </Menu.Group>
        {state.error && (
          <InlineAlert appearance="plain" className="px-3 py-1">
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
  groupClass,
}: {
  state: WorkspaceCollaboratorsState;
  groupClass: string;
}) {
  const { collaborators, error } = state;
  if (!collaborators.length) return null;
  return (
    <div className={groupClass}>
      <div className={cn(WS_SUMMARY_SECTION, "gap-2")}>
        <span>Collaborators</span>
        <WorkspaceSummaryAdd label="Add collaborator">
          <CollaboratorMenuItems {...state} />
        </WorkspaceSummaryAdd>
      </div>
      {collaborators.map((c) => (
        <div
          key={c.name}
          className={cn(WS_SUMMARY_ROW, "cursor-default hover:bg-transparent")}
          title={`${c.name}, added by ${c.by}`}
        >
          <span className={WS_SUMMARY_RAIL}>
            <UserAvatar name={c.name} size={16} edge={false} />
          </span>
          <span className={WS_SUMMARY_LABEL}>{c.name}</span>
          <span className={cn(WS_SUMMARY_STATE, "text-dim")}>added</span>
        </div>
      ))}
      {error && (
        <InlineAlert appearance="plain" className="px-4 py-1">
          {error}
        </InlineAlert>
      )}
    </div>
  );
}
