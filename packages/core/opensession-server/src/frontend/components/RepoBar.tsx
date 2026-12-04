import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useRef, useState } from "react";
import {
  cachedRepos,
  fetchRepos,
  attachRepoApi,
  detachRepoApi,
  fetchRepoSwitchable,
  switchPrimaryRepoApi,
  type RepoInfo,
  type AttachedRepo,
} from "../lib/api";
import { Menu } from "../ui/menu";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import { RepoTile, repoLabel } from "./RepoTile";
import { RepoMenuItems } from "./RepoMenuItems";
import { errorMessage } from "../lib/error-message";
import { color, media, space, text, weight } from "../ui/tokens.stylex";
import { repoMenuScale } from "../lib/sidebar.stylex";

const styles = stylex.create({
  hero: { minWidth: 0, maxWidth: "100%" },
  card: {
    marginInlineEnd: `calc(-1 * ${space.s4})`,
    minWidth: 0,
    marginBlock: { default: null, [media.phone]: `calc(-1 * ${space.s6})` },
  },
  header: {
    marginBlock: `calc(-1 * ${space.s4})`,
    marginInlineStart: `calc(-1 * ${space.s4})`,
    flexShrink: 0,
  },
  label: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  faint: { color: color.faint },
  popup: { minWidth: repoMenuScale.minWidth },
  error: {
    maxWidth: repoMenuScale.errorMaxWidth,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
  spacer: { flex: "1 1 0%" },
});

interface Props {
  sessionId: string;
  primaryRepo: string;
  branch: string | null;
  initialAttached: AttachedRepo[];
  /**
   * How the trigger renders:
   *  - "breadcrumb" (default): the desktop session header's repo icon, in
   *    front of the title.
   *  - "hero": the compact repository link below the phone Workspace title.
   *  - "card": the Repository value in the header title's details card.
   */
  variant?: "breadcrumb" | "hero" | "card";
}

/**
 * Repo segment of the session header: `[icon] title`.
 * Clicking the repo opens one menu that covers all cross-repo control —
 * switch the primary repo (any session, including a wrong choice made after
 * work started; the old worktree is left on disk so nothing is stranded, and
 * a switch-with-work is confirmed first), detach an attached repo, or attach
 * another (isolated worktree, same as the agent's opensession-repos attach_repo
 * tool — both go through POST /api/sessions/:id/attach-repo).
 */
export function RepoBar({
  sessionId,
  primaryRepo,
  branch,
  initialAttached,
  variant = "breadcrumb",
}: Props) {
  const [attached, setAttached] = useState<AttachedRepo[]>(initialAttached);
  const [primary, setPrimary] = useState(primaryRepo);
  // Opens on the repos this browser saw last (lib/repo-cache) and revalidates
  // behind them: the registered set barely moves, so waiting for /repos before
  // drawing a single row spent a request on a menu that was already right.
  const [repos, setRepos] = useState<RepoInfo[]>(cachedRepos);
  const [open, setOpen] = useState(false);
  const [switchable, setSwitchable] = useState(false); // false only for ask sessions
  const [hasWork, setHasWork] = useState(false); // already has edits/commits → confirm on switch
  const [busy, setBusy] = useState<string | null>(null); // trigger label while an action runs
  const [error, setError] = useState<string | null>(null);
  const [controlsLoadError, setControlsLoadError] = useState<string | null>(
    null,
  );
  const [reposLoadError, setReposLoadError] = useState<string | null>(null);
  // Switch-with-work confirmation. `confirmTarget` is the repo whose label the
  // dialog shows; `confirmOpen` drives visibility separately so the label
  // survives the exit animation (clearing the target would flash it to null).
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Keep in sync if the session prop changes (e.g. the agent attached one, or a
  // switch landed and the parent re-fetched). Compared by content: the parent
  // rebuilds the array each fetch.
  const initialAttachedKey = JSON.stringify(initialAttached);
  const previousInitialAttachedKey = useRef(initialAttachedKey);
  useEffect(() => {
    if (previousInitialAttachedKey.current === initialAttachedKey) return;
    previousInitialAttachedKey.current = initialAttachedKey;
    setAttached(initialAttached);
  }, [initialAttached, initialAttachedKey]);
  useEffect(() => setPrimary(primaryRepo), [primaryRepo]);

  // Can this session's primary repo be switched, and does it already have work?
  useEffect(() => {
    fetchRepoSwitchable(sessionId)
      .then(({ switchable, hasWork }) => {
        setSwitchable(switchable);
        setHasWork(hasWork);
        setControlsLoadError(null);
      })
      .catch((error) => {
        // Without fresh server state, hide switching rather than offer it from
        // stale flags. Attaching cached repositories remains independent.
        setSwitchable(false);
        setHasWork(false);
        setControlsLoadError(
          errorMessage(error, "Failed to load repository controls"),
        );
      });
  }, [sessionId, primary]);

  useEffect(() => {
    // Every open, not just the first: a repo added since is exactly what the
    // cached list is missing, and a failed refresh keeps the rows on screen.
    if (open)
      fetchRepos()
        .then((nextRepos) => {
          setRepos(nextRepos);
          setReposLoadError(null);
        })
        .catch((error) => {
          // Keep the cached rows visible while naming the failed revalidation.
          setReposLoadError(
            errorMessage(error, "Failed to refresh repositories"),
          );
        });
  }, [open]);

  async function attach(repo: string) {
    setBusy("Attaching…");
    setError(null);
    await (async () => {
      setAttached(await attachRepoApi(sessionId, repo, branch || undefined));
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Failed to attach repository"));
      })
      .finally(async () => {
        setBusy(null);
      });
  }

  async function detach(repo: string) {
    setBusy("Detaching…");
    setError(null);
    await (async () => {
      setAttached(await detachRepoApi(sessionId, repo));
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Failed to detach repository"));
      })
      .finally(async () => {
        setBusy(null);
      });
  }

  function switchPrimary(repo: string) {
    if (repo === primary) return;
    // Switching just repoints the session at another worktree — the current one
    // (branch, commits, edits) stays on disk. Confirm when there's work so the
    // move to a different codebase is a deliberate choice, not a surprise; a
    // fresh worktree switches straight through.
    if (hasWork) {
      setConfirmTarget(repo);
      setConfirmOpen(true);
      return;
    }
    void doSwitch(repo);
  }

  const doSwitch = async (repo: string) => {
    setConfirmOpen(false);
    setBusy("Switching…");
    setError(null);
    await (async () => {
      const res = await switchPrimaryRepoApi(sessionId, repo, hasWork);
      setPrimary(res.repo);
      setHasWork(false); // the new worktree starts fresh
      setAttached((prev) => prev.filter((r) => r.repo !== res.repo));
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Failed to switch repository"));
        // Resync in case a concurrent turn changed the session's state.
        fetchRepoSwitchable(sessionId)
          .then(({ switchable, hasWork }) => {
            setSwitchable(switchable);
            setHasWork(hasWork);
            setControlsLoadError(null);
          })
          .catch((refreshError) => {
            // The switch failure keeps the action error. This secondary loader
            // fails closed and reports inside the menu with the stale controls.
            setSwitchable(false);
            setHasWork(false);
            setControlsLoadError(
              errorMessage(
                refreshError,
                "Failed to refresh repository controls after switch failure",
              ),
            );
          });
      })
      .finally(async () => {
        setBusy(null);
      });
  };

  const triggerTitle = "Switch or attach another repository";
  const heroButton = <Button variant="ghost" xstyle={styles.hero} />;
  const triggerLabel = `Repository: ${repoLabel(primary)}. Change repository`;
  const trigger =
    variant === "card" ? (
      // The title card's Repository row: the value itself opens the menu, so
      // the switch/attach control sits where the repo is named. The 44px
      // phone target overhangs the 32px fact row instead of growing it.
      <Menu.Trigger
        title={triggerTitle}
        aria-label={triggerLabel}
        render={
          <Button
            variant="ghost"
            size="sm"
            caret
            icon={<RepoTile name={primary} size={20} />}
            iconTone="full"
            xstyle={styles.card}
          />
        }
      >
        <span {...stylex.props(styles.label)}>
          {busy ?? repoLabel(primary)}
          {attached.length > 0 && (
            <span {...stylex.props(styles.faint)}> +{attached.length}</span>
          )}
        </span>
      </Menu.Trigger>
    ) : variant === "hero" ? (
      <Menu.Trigger
        title={triggerTitle}
        aria-label={triggerLabel}
        render={heroButton}
      >
        <span {...stylex.props(styles.label)}>
          {busy ?? repoLabel(primary)}
          {attached.length > 0 && (
            <span {...stylex.props(styles.faint)}> +{attached.length}</span>
          )}
        </span>
      </Menu.Trigger>
    ) : (
      // Desktop header: the repo is just its icon in front of the title. The
      // name lives in the tooltip and the menu, so no "repo ›" crumb.
      <Menu.Trigger
        title={`${busy ?? repoLabel(primary)}${
          attached.length > 0
            ? ` + ${attached.map((r) => repoLabel(r.repo)).join(", ")}`
            : ""
        } · switch or attach a repo`}
        aria-label={triggerLabel}
        render={
          <Button
            variant="ghost"
            size="sm"
            icon={<RepoTile name={primary} />}
            iconTone="full"
            xstyle={styles.header}
          />
        }
      >
        {attached.length > 0 ? `+${attached.length}` : null}
      </Menu.Trigger>
    );

  return (
    <>
      <Menu.Root open={open} onOpenChange={setOpen}>
        {trigger}
        <Menu.Popup align="start" sideOffset={6} xstyle={styles.popup}>
          <RepoMenuItems
            repos={repos}
            primary={primary}
            attached={attached}
            switchable={switchable}
            hasWork={hasWork}
            controlsLoadError={controlsLoadError}
            reposLoadError={reposLoadError}
            onSwitch={switchPrimary}
            onAttach={(repo) => void attach(repo)}
            onDetach={(repo) => void detach(repo)}
          />
        </Menu.Popup>
      </Menu.Root>
      {error && (
        <span {...stylex.props(styles.error)} title={error}>
          {error}
        </span>
      )}
      {/* Switch-with-work confirmation — a real choice (the move leaves the
          current changes behind), so an explicit, non-dismissible dialog rather
          than a native confirm(). */}
      <Modal.Root
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        disablePointerDismissal
      >
        <Modal.Content>
          <Modal.Header
            title="Switch repository?"
            description={
              <>
                Your changes stay in the {repoLabel(primary)} worktree
                {branch ? ` (branch ${branch})` : ""}. They won't move to{" "}
                {confirmTarget ? repoLabel(confirmTarget) : ""}.
              </>
            }
          />
          <Modal.Footer>
            <div {...stylex.props(styles.spacer)} />
            <Modal.Close render={<Button variant="ghost">Cancel</Button>} />
            <Button
              variant="primary"
              onClick={() => confirmTarget && doSwitch(confirmTarget)}
            >
              Switch
            </Button>
          </Modal.Footer>
        </Modal.Content>
      </Modal.Root>
    </>
  );
}
