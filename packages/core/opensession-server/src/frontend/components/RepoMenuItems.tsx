import * as stylex from "@stylexjs/stylex";
import type { AttachedRepo, RepoInfo } from "../lib/api";
import { Menu } from "../ui/menu";
import { Button } from "../ui/button";
import { InlineAlert, LoadingState } from "../ui/state";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import { IconCheck, IconPlus, IconX } from "./icons";
import { RepoTile, repoLabel } from "./RepoTile";
import { DimCheck } from "./sidebar/DimCheck";
import {
  color,
  corner,
  leading,
  radius,
  space,
  text,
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
  label: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fill: { flex: "1 1 0%" },
  faint: { color: color.faint },
  dim: { color: color.dim },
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
});

/**
 * The repository menu's rows: switch the primary repo, detach an attached
 * one, attach another. Shared by the header's repo menu (RepoBar) and the
 * sidebar workspace row's right-click "Change repository" flyout, which own
 * the loading and the actions.
 */
export function RepoMenuItems({
  repos,
  primary,
  attached,
  switchable,
  hasWork,
  controlsLoadError,
  reposLoadError,
  onSwitch,
  onAttach,
  onDetach,
}: {
  repos: RepoInfo[];
  primary: string;
  attached: AttachedRepo[];
  /** False only for Ask sessions, which read the shared checkout. */
  switchable: boolean;
  /** The worktree already has edits or commits: a switch asks first. */
  hasWork: boolean;
  controlsLoadError: string | null;
  reposLoadError: string | null;
  onSwitch: (repo: string) => void;
  onAttach: (repo: string) => void;
  onDetach: (repo: string) => void;
}) {
  const attachedIds = new Set(attached.map((r) => r.repo));
  const attachable = repos.filter(
    (p) => !p.sharedCheckout && p.id !== primary && !attachedIds.has(p.id),
  );
  // Switching can target any other repo (incl. shared-checkout like opensession).
  const switchTargets = repos.filter((p) => p.id !== primary);
  const staticRow = stylex.props(styles.staticRow).className;

  return (
    <>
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
              <Menu.Item key={p.id} onClick={() => onSwitch(p.id)}>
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
                      <span {...stylex.props(styles.faint)}>· {r.branch}</span>
                    </span>
                    <Button
                      variant="quiet"
                      size="sm"
                      icon={<IconX size={20} />}
                      onClick={() => onDetach(r.repo)}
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
                  onClick={() => onAttach(p.id)}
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
              <div {...stylex.props(styles.empty)}>No more repos to attach</div>
            )}
          </Menu.Group>
          {!switchable && !controlsLoadError ? (
            <div {...sx(styles.note, SELECTABLE)}>
              Ask sessions read the shared checkout, so there's no primary repo
              to switch.
            </div>
          ) : (
            switchable &&
            hasWork && (
              <div {...sx(styles.note, SELECTABLE)}>
                Switching keeps your current changes in the {repoLabel(primary)}{" "}
                worktree. They won't move to the new repo.
              </div>
            )
          )}
        </>
      )}
    </>
  );
}
