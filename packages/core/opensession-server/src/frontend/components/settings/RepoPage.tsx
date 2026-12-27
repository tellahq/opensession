import { useContext, useEffect, useState, type FormEvent } from "react";
import { useSetupStatus } from "../../hooks/useSetupStatus";
import { fetchRepos, notifyReposChanged, type RepoInfo } from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import { setupRepoDefaultBranch } from "../../lib/setup-repo";
import { Button } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { Input } from "../../ui/input";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsAsPage,
  SettingsBackSlot,
  SettingsPageBack,
  SettingsInSheet,
  SettingsPanel,
} from "../../ui/settings";
import { EmptyState, InlineAlert } from "../../ui/state";
import { Switch } from "../../ui/switch";
import { toast } from "../../ui/toast";
import { IconChevronLeft } from "../icons";
import { RepoTile } from "../RepoTile";
import { RepoTileButton } from "../SetupRepos";
import { useManagesOrganization } from "../UserPicker";
import { StateChip, repoLifecycleState, setupRequest } from "../setup-shared";
import { DependencyCacheSection } from "./DependencyCacheSection";
import { ProjectSandboxDefaults } from "./SandboxDefaults";
import { SettingRow } from "./shared";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  font,
  leading,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

/**
 * One repository's page, as Conductor gives each repository its own entry:
 * how sessions check it out, how its dependencies stay ready, where its
 * sessions and app run, and the way to remove it.
 */
export function RepoPage({
  repoId,
  onBack,
  onRemoved,
}: {
  repoId: string;
  /** Back to the list of repositories. */
  onBack: () => void;
  onRemoved: () => void;
}) {
  const { status, failed, applyRepo, refetch } = useSetupStatus();
  // A Member reads the repository's setup; changing it is an admin's.
  const manages = useManagesOrganization();
  const [appearance, setAppearance] = useState<RepoInfo | undefined>();
  const loadAppearance = async () => {
    const list = await fetchRepos().catch(() => []);
    setAppearance(list.find((entry) => entry.id === repoId));
  };
  useEffect(() => {
    let alive = true;
    fetchRepos()
      .then((list) => {
        if (alive) setAppearance(list.find((entry) => entry.id === repoId));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [repoId]);

  const repo = status?.repos.find((entry) => entry.id === repoId);
  const defaultBranch = repo ? setupRepoDefaultBranch(repo, appearance) : "";
  const [branch, setBranch] = useState(defaultBranch);
  useEffect(() => setBranch(defaultBranch), [defaultBranch]);
  const [saving, setSaving] = useState<
    "branch" | "worktrees" | "remove" | null
  >(null);
  const [confirm, confirmDialog] = useConfirm();
  // The phone sheet titles the page "Repositories" and hides the page's own
  // title, so the repository's name is shown in its place.
  const inSheet = useContext(SettingsInSheet);
  // As a Library page, Back leads the page's header row instead.
  const asPage = useContext(SettingsAsPage);
  // The Settings window draws the way back in its corner (SettingsPageBack);
  // the phone sheet's own back leaves Repositories, so it keeps this row.
  const windowBack = useContext(SettingsBackSlot) !== null;
  const back = windowBack ? (
    <SettingsPageBack label="Repositories" onClick={onBack} />
  ) : (
    <div {...stylex.props(styles.back)}>
      <Button
        variant="ghost"
        icon={<IconChevronLeft size={20} />}
        onClick={onBack}
      >
        Repositories
      </Button>
    </div>
  );

  if (!status)
    return (
      <SettingsPanel>
        {back}
        {failed ? (
          <InlineAlert>Couldn&rsquo;t load this repository.</InlineAlert>
        ) : (
          <SettingCardSkeleton rows={3} label="Loading repository" />
        )}
      </SettingsPanel>
    );
  if (!repo)
    return (
      <SettingsPanel>
        {back}
        <EmptyState placement="card">
          This repository is no longer registered.
        </EmptyState>
      </SettingsPanel>
    );

  const label = repo.label;
  const lifecycle = repoLifecycleState(repo);
  const nextBranch = branch.trim();

  async function patch(
    field: "branch" | "worktrees",
    json: { defaultBranch?: string; isolatedWorktrees?: boolean },
  ) {
    setSaving(field);
    try {
      const updated = await setupRequest<{
        id: string;
        defaultBranch: string;
        isolatedWorktrees: boolean;
      }>(`/api/setup/repos/${encodeURIComponent(repoId)}`, {
        method: "PATCH",
        json,
      });
      applyRepo(updated);
    } catch (error) {
      toast(errorMessage(error, `Couldn’t update ${label}`), {
        variant: "error",
      });
    }
    setSaving(null);
  }

  function saveBranch(event: FormEvent) {
    event.preventDefault();
    if (!nextBranch || nextBranch === defaultBranch || saving) return;
    void patch("branch", { defaultBranch: nextBranch });
  }

  function remove() {
    confirm({
      title: `Remove ${label}?`,
      description:
        "Sessions can no longer use it. Its checkout stays on the server.",
      confirmLabel: "Remove",
      destructive: true,
      onConfirm: async () => {
        setSaving("remove");
        try {
          await setupRequest(`/api/setup/repos/${encodeURIComponent(repoId)}`, {
            method: "DELETE",
          });
          notifyReposChanged();
          await refetch();
          toast(`${label} removed`);
          onRemoved();
        } catch (error) {
          toast(errorMessage(error, "Couldn’t remove the repository"), {
            variant: "error",
          });
        }
        setSaving(null);
      },
    });
  }

  return (
    <SettingsPanel>
      {!asPage && !windowBack && back}
      <SettingsHeader
        pageBack={{
          label: "Repositories",
          onClick: onBack,
          current: label,
          routed: true,
        }}
        title={
          <span {...stylex.props(styles.repoLead)}>
            <RepoTileButton
              id={repo.id}
              repo={appearance}
              onChanged={loadAppearance}
            />
            <span {...stylex.props(styles.truncate)} title={repo.path}>
              {label}
            </span>
          </span>
        }
        description={
          inSheet && (
            <span {...stylex.props(styles.repoName)} title={repo.path}>
              <RepoTile name={repo.id} size={24} />
              <span {...stylex.props(styles.truncate)}>{label}</span>
            </span>
          )
        }
        actions={<StateChip tone={lifecycle.tone} label={lifecycle.label} />}
      />

      <SettingsGroupLabel>Checkout</SettingsGroupLabel>
      <SettingCard>
        <SettingRow
          title="Default branch"
          desc="New sessions start from it."
          control={
            <form {...stylex.props(styles.branchForm)} onSubmit={saveBranch}>
              <Input
                aria-label="Default branch"
                disabled={!manages}
                xstyle={styles.branchInput}
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              {nextBranch !== defaultBranch && (
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!nextBranch || saving === "branch"}
                >
                  Save
                </Button>
              )}
            </form>
          }
        />
        <SettingRow
          title="Isolated worktrees"
          desc="Each session gets its own worktree and branch."
          control={
            <Switch
              aria-label="Isolated worktrees"
              checked={repo.isolatedWorktrees}
              disabled={!manages || saving === "worktrees"}
              onCheckedChange={(next) =>
                void patch("worktrees", { isolatedWorktrees: next })
              }
            />
          }
        />
      </SettingCard>

      {manages && (
        <>
          <DependencyCacheSection repoId={repo.id} />
          <ProjectSandboxDefaults repoId={repo.id} />
          <SettingsGroupLabel>Remove</SettingsGroupLabel>
          <SettingCard>
            <SettingRow
              title="Remove repository"
              desc={
                repo.isDefault
                  ? "The default repository can’t be removed."
                  : "Its checkout stays on the server."
              }
              control={
                <Button
                  size="sm"
                  variant="danger"
                  disabled={repo.isDefault || saving === "remove"}
                  onClick={remove}
                >
                  Remove
                </Button>
              }
            />
          </SettingCard>
        </>
      )}
      {confirmDialog}
    </SettingsPanel>
  );
}

const styles = stylex.create({
  back: {
    marginBottom: space.s8,
    paddingInline: space.s8,
  },
  repoLead: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  repoName: {
    lineHeight: leading.title,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  branchForm: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  branchInput: {
    maxWidth: "100%",
    fontFamily: font.mono,
    width: settingsSize.input,
  },
});
