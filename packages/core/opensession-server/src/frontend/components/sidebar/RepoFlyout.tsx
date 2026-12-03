import { useEffect, useState } from "react";
import {
  attachRepoApi,
  cachedRepos,
  detachRepoApi,
  fetchRepos,
  fetchRepoSwitchable,
  switchPrimaryRepoApi,
  type AttachedRepo,
  type RepoInfo,
} from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import type { CtxEntry } from "../../lib/sidebar-types";
import { RepoMenuItems } from "../RepoMenuItems";
import { repoLabel } from "../RepoTile";

/**
 * The workspace right-click menu's "Change repository" flyout: the same rows
 * as the header's repo menu (RepoBar). The flyout closes with the menu, so
 * each action reports through a toast, and a switch that leaves work behind
 * asks through the sidebar's confirm, which stays up after the menu is gone.
 */
export function RepoFlyout({
  entry,
}: {
  entry: Extract<CtxEntry, { kind: "repo" }>;
}) {
  const { session, confirm, onToast } = entry;
  const primary = session.repo || "repository";
  const [attached, setAttached] = useState<AttachedRepo[]>(
    session.attachedRepos || [],
  );
  const [repos, setRepos] = useState<RepoInfo[]>(cachedRepos);
  const [switchable, setSwitchable] = useState(false);
  const [hasWork, setHasWork] = useState(false);
  const [controlsLoadError, setControlsLoadError] = useState<string | null>(
    null,
  );
  const [reposLoadError, setReposLoadError] = useState<string | null>(null);

  // Mounted only while the flyout is open, so this runs once per open.
  useEffect(() => {
    fetchRepoSwitchable(session.id)
      .then((next) => {
        setSwitchable(next.switchable);
        setHasWork(next.hasWork);
        setControlsLoadError(null);
      })
      .catch((error) => {
        setSwitchable(false);
        setControlsLoadError(
          errorMessage(error, "Failed to load repository controls"),
        );
      });
    fetchRepos()
      .then((next) => {
        setRepos(next);
        setReposLoadError(null);
      })
      .catch((error) =>
        setReposLoadError(
          errorMessage(error, "Failed to refresh repositories"),
        ),
      );
  }, [session.id]);

  const doSwitch = (repo: string) =>
    switchPrimaryRepoApi(session.id, repo, hasWork)
      .then((res) => onToast?.(`Switched to ${repoLabel(res.repo)}`))
      .catch((error) =>
        onToast?.(errorMessage(error, "Failed to switch repository")),
      );

  const onSwitch = (repo: string) => {
    if (repo === primary) return;
    if (!hasWork) {
      void doSwitch(repo);
      return;
    }
    confirm({
      title: "Switch repository?",
      description: `Your changes stay in the ${repoLabel(primary)} worktree${
        session.branch ? ` (branch ${session.branch})` : ""
      }. They won't move to ${repoLabel(repo)}.`,
      confirmLabel: "Switch",
      onConfirm: () => void doSwitch(repo),
    });
  };

  const onAttach = (repo: string) =>
    void attachRepoApi(session.id, repo, session.branch || undefined)
      .then(() => onToast?.(`Attached ${repoLabel(repo)}`))
      .catch((error) =>
        onToast?.(errorMessage(error, "Failed to attach repository")),
      );

  // Detach is a button inside the open flyout: the row goes in place.
  const onDetach = (repo: string) =>
    void detachRepoApi(session.id, repo)
      .then(setAttached)
      .catch((error) =>
        onToast?.(errorMessage(error, "Failed to detach repository")),
      );

  return (
    <RepoMenuItems
      repos={repos}
      primary={primary}
      attached={attached}
      switchable={switchable}
      hasWork={hasWork}
      controlsLoadError={controlsLoadError}
      reposLoadError={reposLoadError}
      onSwitch={onSwitch}
      onAttach={onAttach}
      onDetach={onDetach}
    />
  );
}
