import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { useNavigation } from "../../hooks/useNavigation";
import {
  createWorkspaceApi,
  updateWorkspaceApi,
} from "../../lib/api/workspaces";
import { repoLabel } from "../../lib/repo-label";
import { sidebarStyles } from "../../lib/sidebar-classes";
import type { projectGroups } from "../../lib/sidebar-projects";
import type { UnifiedSession, Workspace } from "../../lib/types";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Menu } from "../../ui/menu";
import { OptionSelect } from "../../ui/select";
import { media, space } from "../../ui/tokens.stylex";
import {
  IconChevronDown,
  IconDotsHorizontal,
  IconFolder,
  IconPlus,
} from "../icons";
import { SidebarHeaderButton } from "./SidebarRowButton";
import { calmRows } from "./calm-rows";

const styles = stylex.create({
  region: {
    flexShrink: 0,
    maxHeight: { default: null, [media.desktop]: "35%" },
    overflowY: { default: null, [media.desktop]: "auto" },
    scrollbarWidth: "none",
    paddingBottom: space.s4,
  },
  head: { display: "flex", alignItems: "center", paddingLeft: space.s16 },
  spacer: { flex: 1 },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
    padding: space.s8,
  },
  row: { display: "flex", alignItems: "center" },
  label: { minWidth: 0, flex: 1 },
  actions: { display: "flex", justifyContent: "flex-end", gap: space.s4 },
});

export function SidebarProjects({
  projects,
  currentUser,
  repos,
  selected,
  onToast,
  renderSession,
}: {
  projects: ReturnType<typeof projectGroups>;
  currentUser: string;
  repos: string[];
  selected?: Workspace;
  onToast?: (text: string) => void;
  renderSession: (session: UnifiedSession) => ReactNode;
}) {
  const navigation = useNavigation();
  const [mine, setMine] = useState(false);
  const [folded, setFolded] = useState(new Set<string>());
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [repo, setRepo] = useState("");
  const [saving, setSaving] = useState(false);
  const owns = (workspace: Workspace) =>
    workspace.createdBy.toLowerCase() === currentUser.toLowerCase();
  const start = (workspace: Workspace) =>
    navigation.openPrefilledSession({
      workspaceId: workspace.id,
      repo: workspace.repo,
      branch: workspace.branch,
      mode: workspace.repo ? "code" : "scratch",
    });
  async function save(existing?: Workspace) {
    if (saving || (!existing && !name.trim())) return;
    setSaving(true);
    try {
      const workspace = existing
        ? await updateWorkspaceApi(existing.id, {
            sidebarProject: !existing.sidebarProject,
          })
        : await createWorkspaceApi({
            name: name.trim(),
            repo: repo || undefined,
            user: currentUser,
            sidebarProject: true,
          });
      window.dispatchEvent(new Event("opensession:workspaces-changed"));
      setCreating(false);
      setName("");
      if (!existing) start(workspace);
    } catch {
      onToast?.("Could not save the project");
    }
    setSaving(false);
  }
  return (
    <section
      aria-label="Projects"
      {...stylex.props(
        styles.region,
        sidebarStyles.navX,
        sidebarStyles.density,
        calmRows.density,
      )}
    >
      <div {...stylex.props(styles.head, sidebarStyles.trailingInset)}>
        <span {...stylex.props(styles.spacer, calmRows.caption)}>Projects</span>
        {projects.size > 0 && (
          <Menu.Root>
            <Menu.Trigger render={<Button variant="ghost" size="sm" />}>
              {mine ? "Mine" : "Everyone"} <IconChevronDown size={16} dense />
            </Menu.Trigger>
            <Menu.Popup align="end">
              <Menu.Item onClick={() => setMine(true)}>Mine</Menu.Item>
              <Menu.Item onClick={() => setMine(false)}>Everyone</Menu.Item>
            </Menu.Popup>
          </Menu.Root>
        )}
        <Button
          variant="ghost"
          icon={<IconPlus size={22} />}
          aria-label="New project"
          aria-expanded={creating}
          disabled={saving}
          onClick={() => {
            setCreating(!creating);
            setRepo(
              selected?.repo && repos.includes(selected.repo)
                ? selected.repo
                : "",
            );
          }}
        />
      </div>
      {creating && (
        <form
          {...stylex.props(styles.form)}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setCreating(false);
          }}
        >
          <Input
            autoFocus
            aria-label="Project name"
            placeholder="Project name"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
          <OptionSelect
            label="Repository"
            value={repo}
            onChange={setRepo}
            options={[
              { value: "", label: "No repository" },
              ...repos.map((value) => ({ value, label: repoLabel(value) })),
            ]}
          />
          <div {...stylex.props(styles.actions)}>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => setCreating(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              Create
            </Button>
          </div>
          {selected && owns(selected) && !selected.sidebarProject && (
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => void save(selected)}
            >
              Use current workspace
            </Button>
          )}
        </form>
      )}
      {projects.size > 0 && (
        <div {...stylex.props(sidebarStyles.list)} data-sidebar-list>
          {[...projects.values()].map(({ workspace, sessions }) => {
            const expanded = !folded.has(workspace.id);
            return (
              <div key={workspace.id}>
                <div {...stylex.props(styles.row)}>
                  <div {...stylex.props(styles.label)}>
                    <SidebarHeaderButton
                      header={{ kind: "item" }}
                      aria-expanded={expanded}
                      onClick={() => {
                        const next = new Set(folded);
                        if (expanded) next.add(workspace.id);
                        else next.delete(workspace.id);
                        setFolded(next);
                      }}
                    >
                      <span {...stylex.props(sidebarStyles.rail)}>
                        <IconFolder size={20} />
                      </span>
                      <span
                        {...stylex.props(
                          sidebarStyles.groupName,
                          calmRows.group,
                        )}
                      >
                        {workspace.name}
                      </span>
                    </SidebarHeaderButton>
                  </div>
                  {owns(workspace) && (
                    <Menu.Root>
                      <Menu.Trigger
                        render={
                          <Button
                            variant="ghost"
                            icon={<IconDotsHorizontal size={20} />}
                            aria-label={`Manage ${workspace.name}`}
                          />
                        }
                      />
                      <Menu.Popup align="end">
                        <Menu.Item onClick={() => void save(workspace)}>
                          Remove from Projects
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Root>
                  )}
                  <Button
                    variant="ghost"
                    icon={<IconPlus size={20} />}
                    aria-label={`New session in ${workspace.name}`}
                    onClick={() => start(workspace)}
                  />
                </div>
                {expanded &&
                  sessions
                    .filter(
                      (s) =>
                        !mine ||
                        s.startedBy?.toLowerCase() ===
                          currentUser.toLowerCase(),
                    )
                    .map(renderSession)}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
