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
import { InlineAlert, LoadingState } from "../ui/state";
import { IconCheck, IconPlus, IconX } from "./icons";
import { RepoTile, repoLabel } from "./RepoTile";
import { errorMessage } from "../lib/error-message";
import { SELECTABLE } from "../ui/dialog-styles";
import { DimCheck } from "./sidebar/DimCheck";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { repoMenuScale } from "../lib/sidebar.stylex";

const styles = stylex.create({
  // A static (non-menu-item) row: the current repo when it can't switch,
  // and the attached ones.
  staticRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s10,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.fg,
  },
  hero: { minWidth: 0, maxWidth: "100%" },
  card: {
    marginInlineEnd: `calc(-1 * ${space.s4})`,
    minWidth: 0,
    marginBlock: { default: null, [media.phone]: `calc(-1 * ${space.s6})` },
  },
  // Pulled out by the button's own padding, so the repo name starts on the
  // card's text edge like the lines above it.
  line: {
    marginInlineStart: `calc(-1 * ${space.s12})`,
    marginInlineEnd: `calc(-1 * ${space.s4})`,
    minWidth: 0,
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
  fill: { flex: "1 1 0%" },
  faint: { color: color.faint },
  dim: { color: color.dim },
  popup: { minWidth: repoMenuScale.minWidth },
  alert: {
    maxWidth: repoMenuScale.noteMaxWidth,
    paddingInline: space.s10,
    paddingBlock: space.s6,
  },
  // Longhands, so they outrank the loading row's own padding.
  loading: {
    paddingLeft: space.s10,
    paddingRight: space.s10,
    paddingTop: space.s8,
    paddingBottom: space.s8,
  },
  empty: {
    paddingInline: space.s10,
    paddingBlock: space.s6,
    fontSize: text.label,
    color: color.faint,
  },
  note: {
    maxWidth: repoMenuScale.noteMaxWidth,
    paddingInline: space.s10,
    paddingTop: space.s6,
    paddingBottom: space.s2,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.faint,
  },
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
   *  - "line": the repo name opening a quiet `repo ⌄ · branch` line, as in
   *    the sidebar workspace hover card.
   */
  variant?: "breadcrumb" | "hero" | "card" | "line";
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

  const attachedIds = new Set(attached.map((r) => r.repo));
  const attachable = repos.filter(
    (p) => !p.sharedCheckout && p.id !== primary && !attachedIds.has(p.id),
  );
  // Switching can target any other repo (incl. shared-checkout like opensession).
  const switchTargets = repos.filter((p) => p.id !== primary);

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

  // Static (non-menu-item) row — current repo when it can't switch, attached rows.
  const staticRow = stylex.props(styles.staticRow).className;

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
    ) : variant === "line" ? (
      <Menu.Trigger
        title={triggerTitle}
        aria-label={triggerLabel}
        render={<Button variant="ghost" size="sm" caret xstyle={styles.line} />}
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
          {controlsLoadError && (
            <InlineAlert appearance="plain" xstyle={styles.alert}>
              {controlsLoadError}
            </InlineAlert>
          )}
          {reposLoadError && (
            <InlineAlert appearance="plain" xstyle={styles.alert}>
              {reposLoadError}
            </InlineAlert>
          )}
          {!repos.length ? (
            reposLoadError ? null : (
              <LoadingState placement="row" xstyle={styles.loading}>
                Loading…
              </LoadingState>
            )
          ) : (
            <>
              {switchable ? (
                // Fresh session: the repo is still a free choice — one select
                // list, current checked, click another to switch the worktree.
                [{ id: primary }, ...switchTargets].map((p) => (
                  <Menu.Item key={p.id} onClick={() => switchPrimary(p.id)}>
                    <RepoTile name={p.id} />
                    <span {...stylex.props(styles.label, styles.fill)}>
                      {repoLabel(p.id)}
                    </span>
                    <DimCheck on={p.id === primary} />
                  </Menu.Item>
                ))
              ) : (
                <div className={staticRow}>
                  <RepoTile name={primary} />
                  <span {...stylex.props(styles.label, styles.fill)}>
                    {repoLabel(primary)}
                  </span>
                  <IconCheck size={20} {...stylex.props(styles.dim)} />
                </div>
              )}
              {attached.length > 0 && (
                <>
                  <Menu.Separator />
                  <Menu.Group>
                    <Menu.GroupLabel>Attached</Menu.GroupLabel>
                    {attached.map((r) => (
                      <div
                        key={r.repo}
                        className={staticRow}
                        title={`${r.dir} · branch ${r.branch}`}
                      >
                        <RepoTile name={r.repo} />
                        <span {...stylex.props(styles.label, styles.fill)}>
                          {repoLabel(r.repo)}{" "}
                          <span {...stylex.props(styles.faint)}>
                            · {r.branch}
                          </span>
                        </span>
                        <Button
                          variant="quiet"
                          size="sm"
                          icon={<IconX size={20} />}
                          onClick={() => detach(r.repo)}
                          title="Detach (leaves the worktree on disk)"
                          aria-label={`Detach ${repoLabel(r.repo)}`}
                        />
                      </div>
                    ))}
                  </Menu.Group>
                </>
              )}
              <Menu.Separator />
              <Menu.Group>
                <Menu.GroupLabel>Attach another repo</Menu.GroupLabel>
                {attachable.length ? (
                  attachable.map((p) => (
                    <Menu.Item
                      key={p.id}
                      onClick={() => attach(p.id)}
                      title="Attach to this session as an isolated worktree"
                    >
                      <RepoTile name={p.id} />
                      <span {...stylex.props(styles.label, styles.fill)}>
                        {repoLabel(p.id)}
                      </span>
                      <IconPlus size={20} {...stylex.props(styles.faint)} />
                    </Menu.Item>
                  ))
                ) : (
                  <div {...stylex.props(styles.empty)}>
                    No more repos to attach
                  </div>
                )}
              </Menu.Group>
              {!switchable && !controlsLoadError ? (
                <div {...sx(styles.note, SELECTABLE)}>
                  Ask sessions read the shared checkout, so there's no primary
                  repo to switch.
                </div>
              ) : (
                switchable &&
                hasWork && (
                  <div {...sx(styles.note, SELECTABLE)}>
                    Switching keeps your current changes in the{" "}
                    {repoLabel(primary)} worktree. They won't move to the new
                    repo.
                  </div>
                )
              )}
            </>
          )}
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
