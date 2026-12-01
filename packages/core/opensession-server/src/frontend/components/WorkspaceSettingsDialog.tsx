import * as stylex from "@stylexjs/stylex";
import {
  color,
  leading,
  opacity,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { settingsDialog } from "../lib/workspace.stylex";
import { useState, useSyncExternalStore } from "react";
import { useIsPhone } from "../hooks/useIsPhone";
import { updateWorkspaceApi } from "../lib/api/workspaces";
import { cachedRepos } from "../lib/repo-cache";
import { errorMessage } from "../lib/error-message";
import { repoLabel } from "../lib/repo-label";
import { NO_REPO } from "../lib/session-repo";
import type { Workspace } from "../lib/types";
import {
  publishWorkspaceRecord,
  useWorkspaceRecord,
} from "../lib/workspace-records";
import { Button } from "../ui/button";
import { Field, Input, Textarea } from "../ui/input";
import { Menu } from "../ui/menu";
import { Modal } from "../ui/modal";
import { OptionSelect } from "../ui/select";
import { ResponsiveDialog, SheetBody, SheetIconButton } from "../ui/sheet";
import { toast } from "../ui/toast";
import { IconChevronDown, IconPeople, IconX } from "./icons";
import { UserAvatar } from "./UserAvatar";
import {
  CollaboratorMenuItems,
  useWorkspaceCollaborators,
} from "./WorkspaceCollaborators";

/**
 * A workspace's settings: its name, goal, project and who it is shared with.
 * The goal is what a coordinating session keeps its threads pointed at.
 * Sharing applies as you toggle it (the same control as the collaborators
 * menu); the rest saves together. The project can only change before the
 * workspace has a checkout of its own.
 */
export function WorkspaceSettingsDialog({
  workspace,
  open,
  onOpenChange,
}: {
  workspace: Workspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const phone = useIsPhone();
  const [name, setName] = useState(workspace.name);
  const [goal, setGoal] = useState(workspace.goal ?? "");
  const [repo, setRepo] = useState(workspace.repo ?? NO_REPO);
  const [saving, setSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(workspace.name);
      setGoal(workspace.goal ?? "");
      setRepo(workspace.repo ?? NO_REPO);
    }
  }
  const sharing = useWorkspaceCollaborators(workspace.id);

  const projectOptions = [
    ...cachedRepos().map(({ id }) => ({ value: id, label: repoLabel(id) })),
    { value: NO_REPO, label: "No project" },
  ];
  const ready = !!name.trim() && !saving;
  function save() {
    if (!ready) return;
    setSaving(true);
    const patch: Parameters<typeof updateWorkspaceApi>[1] = {
      name: name.trim(),
      goal: goal.trim() || null,
    };
    // A workspace without a project keeps none; the server has no "clear repo".
    if (!workspace.worktreeDir && repo !== NO_REPO && repo !== workspace.repo)
      patch.repo = repo;
    void updateWorkspaceApi(workspace.id, patch)
      .then((updated) => {
        publishWorkspaceRecord(updated);
        onOpenChange(false);
      })
      .catch((error) =>
        toast(errorMessage(error, "Couldn't save the workspace"), {
          variant: "error",
        }),
      )
      .finally(() => setSaving(false));
  }

  // The Shared with menu's trigger: a full-width default Button that names
  // who the workspace is shared with.
  // Its label and caret sit together at the start, so the label is an element
  // of its own (with the cap-band trim a plain Button label gets) rather than
  // the Button's centred string.
  const sharedWithButton = sharing ? (
    <Button
      variant="default"
      xstyle={styles.sharedWith}
      icon={
        sharing.collaborators.length ? (
          <span {...stylex.props(styles.faces)}>
            {sharing.collaborators.slice(0, 3).map((c) => (
              <span key={c.name} {...stylex.props(styles.face)}>
                <UserAvatar name={c.name} size={18} />
              </span>
            ))}
          </span>
        ) : (
          <IconPeople size={20} />
        )
      }
    >
      <span {...stylex.props(styles.sharedWithLabel)}>
        <span {...stylex.props(styles.sharedWithNames)}>
          {sharing.collaborators.length
            ? sharing.collaborators.map((c) => c.name).join(", ")
            : `Only ${workspace.createdBy}`}
        </span>
        <IconChevronDown size={20} {...stylex.props(styles.sharedWithCaret)} />
      </span>
    </Button>
  ) : undefined;

  const fields = (
    <div {...stylex.props(styles.fields)}>
      <Field label="Name">
        <Input
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field label="Goal">
        <Textarea
          value={goal}
          maxLength={2000}
          placeholder="What the work is for. In coordinator mode the agent keeps its threads pointed at it."
          xstyle={styles.goal}
          onChange={(event) => setGoal(event.target.value)}
        />
      </Field>
      {!workspace.worktreeDir && (
        <div {...stylex.props(styles.field)}>
          <span {...stylex.props(styles.fieldLabel)}>Project</span>
          <OptionSelect
            label="Project"
            value={repo}
            options={projectOptions}
            onChange={setRepo}
          />
        </div>
      )}
      {sharing && (
        <div {...stylex.props(styles.field)}>
          <span {...stylex.props(styles.fieldLabel)}>Shared with</span>
          <Menu.Root>
            <Menu.Trigger render={sharedWithButton} />
            <Menu.Popup align="start">
              <CollaboratorMenuItems {...sharing} />
            </Menu.Popup>
          </Menu.Root>
          {sharing.error && (
            <span {...stylex.props(styles.error)}>{sharing.error}</span>
          )}
        </div>
      )}
    </div>
  );
  const actions = (
    <>
      <Button
        variant="ghost"
        disabled={saving}
        onClick={() => onOpenChange(false)}
      >
        Cancel
      </Button>
      <Button variant="primary" disabled={!ready} onClick={save}>
        {saving ? "Saving…" : "Save"}
      </Button>
    </>
  );

  if (phone)
    return (
      <ResponsiveDialog
        open={open}
        onClose={() => onOpenChange(false)}
        phone
        label="Workspace settings"
      >
        <div {...stylex.props(styles.sheetHeader)}>
          <h2 {...stylex.props(styles.sheetTitle)}>Workspace settings</h2>
          <SheetIconButton
            aria-label="Close"
            onClick={() => onOpenChange(false)}
          >
            <IconX />
          </SheetIconButton>
        </div>
        <div {...stylex.props(styles.sheetBody)}>
          {fields}
          <div {...stylex.props(styles.sheetActions)}>{actions}</div>
        </div>
      </ResponsiveDialog>
    );

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content width="xl">
        <Modal.Header title="Workspace settings" />
        {fields}
        <Modal.Footer>{actions}</Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

// One dialog for the whole viewer, opened from menus that close on click
// (the composer "+"), so it outlives the menu that asked for it.
let openId: string | null = null;
const listeners = new Set<() => void>();
function setOpenId(id: string | null) {
  openId = id;
  for (const listener of listeners) listener();
}

/** Open a workspace's settings in the mounted WorkspaceSettingsHost. */
export function openWorkspaceSettings(workspaceId: string): void {
  setOpenId(workspaceId);
}

/** Where openWorkspaceSettings shows its dialog. Mount once per viewer. */
export function WorkspaceSettingsHost() {
  const read = () => openId;
  const id = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    read,
  );
  const workspace = useWorkspaceRecord(id);
  if (!workspace) return null;
  return (
    <WorkspaceSettingsDialog
      key={workspace.id}
      workspace={workspace}
      open
      onOpenChange={(open) => {
        if (!open) setOpenId(null);
      }}
    />
  );
}

const styles = stylex.create({
  sharedWith: { width: "100%" },
  faces: { display: "flex" },
  // The faces overlap by 6px.
  face: {
    display: "flex",
    marginInlineEnd: { default: null, ":not(:last-child)": `-${space.s6}` },
  },
  sharedWithLabel: {
    display: "flex",
    flex: "1",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  sharedWithNames: { textBox: "trim-both cap alphabetic" },
  sharedWithCaret: { flexShrink: 0, opacity: opacity.glyphMuted },
  goal: { minHeight: settingsDialog.goalHeight },
  // The phone sheet's body: the sheet's own scroller, with room above the
  // home indicator.
  sheetBody: {
    display: "flex",
    flex: "1",
    flexDirection: "column",
    gap: space.s12,
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    paddingInline: space.s24,
    paddingBottom: settingsDialog.sheetBottom,
  },
  fields: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
  },
  field: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s6,
  },
  fieldLabel: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  error: {
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.red,
  },
  sheetHeader: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s24,
    paddingTop: space.s2,
    paddingBottom: space.s8,
  },
  sheetTitle: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    fontSize: text.dialogTitle,
    lineHeight: leading.tight,
    fontWeight: weight.strong,
    color: color.fg,
  },
  sheetActions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});
