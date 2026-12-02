import * as stylex from "@stylexjs/stylex";
import { useManagesOrganization } from "./UserPicker";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/input";
import { Modal } from "../ui/modal";
import { Popover } from "../ui/popover";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { Switch } from "../ui/switch";
import { Menu } from "../ui/menu";
import { focusStyles } from "../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  font,
  geometry,
  leading,
  media,
  motion,
  opacity,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { setupRepos } from "../lib/onboarding.stylex";
import { OptionSelect } from "../ui/select";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { ListRow } from "../ui/list-row";
import { pickFiles } from "../lib/file-picker";
import {
  SettingCard,
  SettingRow,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsGroupLabel,
  SettingsHint,
  RowMenuButton,
} from "../ui/settings";
import { toast } from "../ui/toast";
import { useConfirm } from "../ui/confirm";
import {
  IconArrowUpToLine,
  IconBranches,
  IconChevronRight,
  IconTrash,
} from "./icons";
import { RepoTile } from "./RepoTile";
import { GithubRepoAccess } from "./GithubRepoAccess";
import { newRepoRegistration } from "../lib/new-repo";
import { githubRepoFullNameFromInput } from "../lib/github-app-setup";
import { NewRepoForm } from "./NewRepoForm";
import {
  REPO_TILE_COLORS,
  REPO_TILE_INK,
  repoColor,
  repoIconFill,
} from "../lib/repo-colors";
import { repoLetter } from "../lib/repo-label";
import { pngFromImageFile } from "../lib/icon-image";
import { setupRepoDefaultBranch } from "../lib/setup-repo";
import {
  fetchRepos,
  notifyReposChanged,
  repoGithubAvatarUrl,
  setRepoAppearanceApi,
  uploadRepoIconApi,
  type RepoInfo,
} from "../lib/api";
import {
  StateChip,
  repoLifecycleState,
  setupRequest,
  type BrowseRepo,
  type SetupRepo,
  type SetupStatus,
} from "./setup-shared";
import { Badge } from "../ui/badge";
import { errorMessage } from "../lib/error-message";

// Settings → Setup → Repositories: the registered repos sessions work in,
// plus an add flow. With a GitHub credential (a connected account or the bot
// token) the add flow browses the reachable repos; without one it falls back
// to a manual owner/name entry. When the code.storage integration is
// configured, its org's repos are offered in their own section alongside
// GitHub. Remote registration clones server-side, so an add can take tens of
// seconds. Pending state stays owned by the settings panel so it remains
// visible if the dialog closes. Existing local checkouts register in place,
// and a project that exists nowhere yet starts as a new repository here.
// The New session palette offers that same start from its Project picker.

export function ReposSection({
  repos,
  onChanged,
  onRepoUpdated,
  onOpenRepo,
  compact = false,
  showLifecycleStatus = true,
  head,
}: {
  repos: SetupStatus["repos"];
  onChanged: () => void | Promise<void>;
  onRepoUpdated?: (
    updated: Pick<SetupRepo, "id"> &
      Partial<Pick<SetupRepo, "defaultBranch" | "isolatedWorktrees">>,
  ) => void;
  /** Rows open the repository's own page instead of a ⋯ menu. */
  onOpenRepo?: (id: string) => void;
  compact?: boolean;
  showLifecycleStatus?: boolean;
  /** Heads the list with the caller's own header instead of the count
   *  label: a Library page puts the count and Add repository in its header
   *  row, as every page there does. */
  head?: (count: number, add: React.ReactNode) => React.ReactNode;
}) {
  // A Member sees the repositories; adding and changing them is an admin's.
  const manages = useManagesOrganization();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingRepo, setPendingRepo] = useState<PendingRepo | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);
  // Focused when the picker opens, so a long list is one keystroke from
  // being filtered. Only one of the picker's two inputs renders at a time.
  const pickerInput = useRef<HTMLInputElement>(null);
  // Tile appearance rides on the repo list rather than the setup status: the
  // same payload every tile in the app reads, so what this page shows and
  // what the sidebar paints can't drift apart.
  const [appearance, setAppearance] = useState<Map<string, RepoInfo>>(
    new Map(),
  );
  const repoIds = repos.map((repo) => repo.id).join("\0");
  // Stable identity: only setters and module functions are captured, so the
  // effect can list it and still refire only when repoIds changes.
  const loadAppearance = useCallback(async () => {
    const list = await fetchRepos().catch(() => []);
    setAppearance(new Map(list.map((r) => [r.id, r])));
  }, []);
  useEffect(() => {
    loadAppearance();
  }, [loadAppearance, repoIds]);
  const addButton = manages && (
    <Button
      size="sm"
      variant="primary"
      disabled={pendingRepo !== null}
      onClick={() => setPickerOpen(true)}
    >
      {pendingRepo ? PENDING_VERB[pendingRepo.action] : "Add repository"}
    </Button>
  );
  return (
    <>
      {/* The label is the count: the page and the wizard step are both
			    already titled "Repositories", so repeating the word says
			    nothing, while how many are registered is worth reading. */}
      {/* The label already drops its top margin as a first child, which is
          how it opens the setup wizard's repos step; there FirstMile also
          sets its type (base-global.css). On the settings page it follows
          the default-repository card and keeps the group's own gap. */}
      {head ? (
        head(repos.length, addButton)
      ) : (
        <SettingsGroupLabel actions={addButton}>
          {repos.length === 0
            ? "No repositories"
            : repos.length === 1
              ? "1 repository"
              : `${repos.length} repositories`}
        </SettingsGroupLabel>
      )}
      {/* On top rather than inline: the picker is a list of its own, and
			    pushing the registered repos down the page to browse a second
			    list made the two read as one. Adding stays a detour. */}
      {pickerError && !pickerOpen && (
        <InlineAlert className={stylex.props(styles.alertBelow).className}>
          {pickerError}
        </InlineAlert>
      )}
      <Modal.Root open={pickerOpen} onOpenChange={setPickerOpen}>
        <Modal.Content width="xl" initialFocus={pickerInput}>
          <Modal.Header
            title="Add repository"
            description="Clone one, register a checkout on the server, or start a new one."
          />
          <AddRepoPicker
            inputRef={pickerInput}
            onAdded={onChanged}
            pendingRepo={pendingRepo}
            onPendingChange={setPendingRepo}
            error={pickerError}
            setError={setPickerError}
          />
        </Modal.Content>
      </Modal.Root>
      <SettingCard>
        {repos.length === 0 ? (
          <EmptyState placement="row">
            No repositories registered. Ask and Code sessions need a repo to
            work in, so add one above.
          </EmptyState>
        ) : (
          repos.map((repo) => {
            if (!compact) {
              return (
                <RepositoryRow
                  key={repo.id}
                  repo={repo}
                  appearance={appearance.get(repo.id)}
                  onAppearanceChanged={loadAppearance}
                  onChanged={onChanged}
                  onRepoUpdated={onRepoUpdated}
                  onOpen={onOpenRepo && (() => onOpenRepo(repo.id))}
                />
              );
            }
            const lifecycle = repoLifecycleState(repo);
            return (
              <SettingRow key={repo.id}>
                <RepoTileButton
                  repo={appearance.get(repo.id)}
                  id={repo.id}
                  onChanged={loadAppearance}
                  glow
                />
                <SettingRowText>
                  <SettingRowTitle>{repo.label}</SettingRowTitle>
                </SettingRowText>
                {showLifecycleStatus && (
                  <StateChip tone={lifecycle.tone} label={lifecycle.label} />
                )}
                {/* Same ⋯ menu as the settings page: a compact row is still a
								    repo someone may need to repoint or re-mode. */}
                {manages && (
                  <RepoActionsMenu
                    repo={repo}
                    appearance={appearance.get(repo.id)}
                    onChanged={onChanged}
                    onRepoUpdated={onRepoUpdated}
                  />
                )}
              </SettingRow>
            );
          })
        )}
      </SettingCard>
      {/* In the setup wizard FirstMile sets the hint's ink. */}
      <SettingsHint>
        Commit <code>.agents/</code> scripts to set up worktrees and previews.
      </SettingsHint>
    </>
  );
}

function RepositoryRow({
  repo,
  appearance,
  onAppearanceChanged,
  onChanged,
  onRepoUpdated,
  onOpen,
}: {
  repo: SetupStatus["repos"][number];
  appearance: RepoInfo | undefined;
  onAppearanceChanged: () => Promise<void>;
  onChanged: () => void | Promise<void>;
  onRepoUpdated?: (
    updated: Pick<SetupRepo, "id"> &
      Partial<Pick<SetupRepo, "defaultBranch" | "isolatedWorktrees">>,
  ) => void;
  onOpen?: () => void;
}) {
  const lifecycle = repoLifecycleState(repo);
  const manages = useManagesOrganization();

  if (onOpen)
    return (
      <ListRow
        variant="bare"
        onClick={onOpen}
        xstyle={[styles.openRow, focusStyles.ringInset]}
      >
        <RepoTile name={repo.id} size={28} />
        <span {...stylex.props(styles.openRowTitle)} title={repo.path}>
          {repo.label}
        </span>
        <StateChip tone={lifecycle.tone} label={lifecycle.label} />
        <IconChevronRight
          size={20}
          className={stylex.props(styles.chevron).className}
        />
      </ListRow>
    );

  return (
    <SettingRow xstyle={styles.alignStart}>
      <RepoTileButton
        repo={appearance}
        id={repo.id}
        onChanged={onAppearanceChanged}
      />
      <SettingRowText>
        <div {...stylex.props(styles.titleRow)}>
          <SettingRowTitle xstyle={styles.truncate}>
            {repo.label}
          </SettingRowTitle>
          <span {...stylex.props(styles.chipPhone)}>
            <StateChip tone={lifecycle.tone} label={lifecycle.label} />
          </span>
        </div>
        <SettingRowDescription
          // The path in mono at the meta size.
          xstyle={[styles.truncate, styles.pathType]}
        >
          {repo.path}
        </SettingRowDescription>
      </SettingRowText>
      <div {...stylex.props(styles.rowEnd)}>
        <span {...stylex.props(styles.chipDesktop)}>
          <StateChip tone={lifecycle.tone} label={lifecycle.label} />
        </span>
        {manages && (
          <RepoActionsMenu
            repo={repo}
            appearance={appearance}
            onChanged={onChanged}
            onRepoUpdated={onRepoUpdated}
          />
        )}
      </div>
    </SettingRow>
  );
}

/** A repo row's ⋯ menu and its consequences: the default-branch dialog,
 *  the isolated-worktrees toggle and removal. Shared by the settings page's full row and
 *  the wizard's compact rows, so both surfaces manage a repo identically. */
function RepoActionsMenu({
  repo,
  appearance,
  onChanged,
  onRepoUpdated,
}: {
  repo: SetupStatus["repos"][number];
  appearance: RepoInfo | undefined;
  onChanged: () => void | Promise<void>;
  onRepoUpdated?: (
    updated: Pick<SetupRepo, "id"> &
      Partial<Pick<SetupRepo, "defaultBranch" | "isolatedWorktrees">>,
  ) => void;
}) {
  // A hot frontend rebuild can briefly run against the prior setup-status
  // payload, which omitted defaultBranch. The repository payload already had
  // it, so use that as the compatibility fallback instead of crashing while
  // the backend waits for its deliberate restart.
  const defaultBranch = setupRepoDefaultBranch(repo, appearance);
  const [branch, setBranch] = useState(defaultBranch);
  const [isolatedWorktrees, setIsolatedWorktrees] = useState(
    repo.isolatedWorktrees,
  );
  const [branchDialogOpen, setBranchDialogOpen] = useState(false);
  const [saving, setSaving] = useState<
    "branch" | "worktrees" | "remove" | null
  >(null);
  const [confirm, confirmDialog] = useConfirm();
  const [branchError, setBranchError] = useState<string | null>(null);
  const branchErrorId = useId();
  const branchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBranch(defaultBranch);
  }, [defaultBranch]);
  useEffect(() => {
    setIsolatedWorktrees(repo.isolatedWorktrees);
  }, [repo.isolatedWorktrees]);

  const normalized = branch.trim();
  const changed = normalized !== defaultBranch;

  async function saveBranch(event: React.FormEvent) {
    event.preventDefault();
    if (!normalized || !changed || saving) return;
    setSaving("branch");
    setBranchError(null);
    try {
      const updated = await setupRequest<{
        id: string;
        defaultBranch: string;
      }>(`/api/setup/repos/${encodeURIComponent(repo.id)}`, {
        method: "PATCH",
        json: { defaultBranch: normalized },
      });
      setBranch(updated.defaultBranch);
      if (onRepoUpdated) onRepoUpdated(updated);
      else await onChanged();
      setBranchDialogOpen(false);
      toast(`${repo.label} default branch updated`);
    } catch (error) {
      setBranchError(errorMessage(error, "Failed to update default branch"));
    }
    setSaving(null);
  }

  async function saveWorktreeMode(next: boolean) {
    if (saving) return;
    const previous = isolatedWorktrees;
    setIsolatedWorktrees(next);
    setSaving("worktrees");
    try {
      const updated = await setupRequest<{
        id: string;
        defaultBranch: string;
        isolatedWorktrees: boolean;
      }>(`/api/setup/repos/${encodeURIComponent(repo.id)}`, {
        method: "PATCH",
        json: { isolatedWorktrees: next },
      });
      setIsolatedWorktrees(updated.isolatedWorktrees);
      if (onRepoUpdated) onRepoUpdated(updated);
      else await onChanged();
      toast(`${repo.label} worktree setting updated`);
    } catch (error) {
      setIsolatedWorktrees(previous);
      // No row of its own to paint an inline alert on anymore: this menu
      // serves both the settings row and the wizard's compact rows, so
      // failures surface app-wide instead.
      toast(errorMessage(error, "Failed to update worktree setting"), {
        variant: "error",
      });
    }
    setSaving(null);
  }

  async function removeRepo() {
    if (saving) return;
    setSaving("remove");
    try {
      await setupRequest(`/api/setup/repos/${encodeURIComponent(repo.id)}`, {
        method: "DELETE",
      });
      notifyReposChanged();
      await onChanged();
      toast(`${repo.label} removed`);
    } catch (error) {
      toast(errorMessage(error, "Failed to remove repository"), {
        variant: "error",
      });
    }
    setSaving(null);
  }

  function confirmRemove() {
    confirm({
      title: `Remove ${repo.label}?`,
      description:
        "Sessions can no longer use it. Its checkout stays on the server, so you can add it again later.",
      confirmLabel: "Remove",
      destructive: true,
      onConfirm: () => void removeRepo(),
    });
  }

  function openBranchDialog() {
    setBranch(defaultBranch);
    setBranchError(null);
    setBranchDialogOpen(true);
  }

  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label={`Manage ${repo.label}`}
          render={<RowMenuButton />}
        />
        <Menu.Popup align="end" sideOffset={4}>
          <Menu.Item onClick={openBranchDialog}>
            <IconBranches
              size={20}
              className={stylex.props(styles.dim).className}
            />
            <span {...stylex.props(styles.menuLabel)}>Default branch</span>
            <Menu.Shortcut className={stylex.props(styles.branch).className}>
              {defaultBranch}
            </Menu.Shortcut>
          </Menu.Item>
          <Menu.Separator />
          <Menu.CheckboxItem
            checked={isolatedWorktrees}
            disabled={!!saving}
            onCheckedChange={(next) => void saveWorktreeMode(next)}
            closeOnClick
          >
            <span {...stylex.props(styles.menuLabel)}>
              Use isolated worktrees
            </span>
            <Menu.Check on={isolatedWorktrees} />
          </Menu.CheckboxItem>
          <Menu.Separator />
          <Menu.Item
            tone={repo.isDefault ? undefined : "danger"}
            disabled={!!saving || repo.isDefault}
            onClick={confirmRemove}
          >
            <IconTrash size={20} />
            <span {...stylex.props(styles.menuLabel)}>
              {repo.isDefault
                ? "Default repository can't be removed"
                : "Remove repository"}
            </span>
          </Menu.Item>
        </Menu.Popup>
      </Menu.Root>
      {confirmDialog}
      <Modal.Root
        open={branchDialogOpen}
        onOpenChange={(open) => {
          if (saving === "branch") return;
          setBranchDialogOpen(open);
          if (!open) {
            setBranch(defaultBranch);
            setBranchError(null);
          }
        }}
        disablePointerDismissal={saving === "branch"}
      >
        <Modal.Content initialFocus={branchInputRef}>
          <form {...stylex.props(styles.branchForm)} onSubmit={saveBranch}>
            <Modal.Header
              title={
                <span {...stylex.props(styles.branchTitle)}>
                  <RepoTile name={repo.id} size={28} />
                  <span {...stylex.props(styles.truncate)}>Default branch</span>
                </span>
              }
              description={`Choose the branch new sessions use for ${repo.label}.`}
            />
            <Field label="Branch">
              <Input
                ref={branchInputRef}
                xstyle={styles.mono}
                value={branch}
                onChange={(event) => {
                  setBranch(event.target.value);
                  setBranchError(null);
                }}
                disabled={saving === "branch"}
                aria-invalid={!!branchError}
                aria-describedby={branchError ? branchErrorId : undefined}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </Field>
            {branchError && (
              <InlineAlert id={branchErrorId}>{branchError}</InlineAlert>
            )}
            <Modal.Footer>
              <Button
                type="button"
                variant="ghost"
                disabled={saving === "branch"}
                onClick={() => setBranchDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!normalized || !changed || !!saving}
              >
                {saving === "branch" ? "Saving…" : "Save"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Content>
      </Modal.Root>
    </>
  );
}

/**
 * The repo's tile, and the controls behind it. The tile is the trigger because
 * it's the thing being edited — a separate "edit tile" button would say less
 * than the picture it changes.
 *
 * One grid of tiles, because there is one question: what does this repo look
 * like? A color and an icon used to be separate controls, which made picking a
 * color while art was set do nothing you could see. Here every cell is the
 * tile you'd get — the palette colors carrying the repo's letter, the owner's
 * GitHub avatar (fetched up front, so the picture itself is the choice rather
 * than something a "Fetch from GitHub" press might produce), and art of your
 * own — and picking a color is also how you take art back off.
 *
 * A repo wears a colored letter by default: GitHub has no per-repo art, so
 * taking the owner's avatar for every repo put one identical tile on all of
 * them.
 */
export function RepoTileButton({
  id,
  repo,
  onChanged,
  glow = false,
}: {
  id: string;
  repo: RepoInfo | undefined;
  onChanged: () => Promise<void>;
  glow?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The avatar is offered only once we know there is one: the route 404s for
  // a repo with no GitHub remote, and GitHub can be unreachable.
  const [avatarOk, setAvatarOk] = useState(false);

  async function run<Result>(work: () => Promise<Result>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      await onChanged();
    } catch (error) {
      setError(errorMessage(error, "Failed to update repository appearance"));
    }
    setBusy(false);
  }

  const apply = (patch: { color?: string | null; icon?: "github" | null }) =>
    run(() => setRepoAppearanceApi(id, patch));

  // On automatic when nothing was chosen for it and it wears no art.
  const autoActive = !repo?.hasIcon && !repo?.colorChosen;

  async function upload(file: File) {
    await run(async () => {
      const png = await pngFromImageFile(file);
      await uploadRepoIconApi(id, png);
    });
  }

  // The tile is the control: a picture button cut to the tile's own corner.
  const tileButton = (
    <ListRow
      variant="bare"
      {...stylex.props(
        styles.tileButton,
        focusStyles.ring,
        repo?.iconSource === "github" ? styles.round : styles.squircle,
      )}
    />
  );

  return (
    <Popover.Root>
      <Popover.Trigger aria-label={`Change ${id}'s icon`} render={tileButton}>
        <RepoTile
          name={id}
          size={28}
          glow={glow}
          className={stylex.props(styles.tileRing).className}
        />
      </Popover.Trigger>
      <Popover.Popup xstyle={styles.iconPopup} initialFocus>
        <div {...stylex.props(styles.iconHeading)}>Icon</div>
        {/* Faded while automatic is on: these choices aren't in effect.
				    Still live, though — picking one is how you leave automatic,
				    so the fade never becomes a mode you have to escape first. */}
        <div
          {...stylex.props(styles.choices, autoActive && styles.choicesAuto)}
        >
          {REPO_TILE_COLORS.map((color) => (
            <TileChoice
              key={color}
              // Named by what it does, not by its hex: "#b04e90"
              // tells a screen reader nothing.
              label={`Letter icon, color ${REPO_TILE_COLORS.indexOf(color) + 1} of ${REPO_TILE_COLORS.length}`}
              // Picking a color takes art off too — otherwise the
              // choice would be invisible on a repo wearing art.
              active={!autoActive && !repo?.hasIcon && repo?.color === color}
              disabled={busy}
              onClick={() => apply({ color, icon: null })}
            >
              <LetterTile id={id} color={color} />
            </TileChoice>
          ))}
          {/* Fetched as soon as the popover opens, so the avatar is a
					    picture you pick rather than one a button might produce.
					    The route 404s when there's nothing to take, and the
					    choice simply doesn't appear. */}
          <img
            src={repoGithubAvatarUrl(id)}
            alt=""
            {...stylex.props(styles.hidden)}
            onLoad={() => setAvatarOk(true)}
            onError={() => setAvatarOk(false)}
          />
          {avatarOk && (
            <TileChoice
              label={`${repo?.ghRepo?.split("/")[0]}’s GitHub avatar`}
              active={repo?.iconSource === "github"}
              disabled={busy}
              onClick={() => apply({ icon: "github" })}
            >
              <img
                src={repoGithubAvatarUrl(id)}
                alt=""
                {...stylex.props(styles.choiceImage)}
              />
            </TileChoice>
          )}
          <TileChoice
            label="Upload an image"
            active={repo?.iconSource === "upload"}
            disabled={busy}
            onClick={() =>
              void pickFiles({ multiple: false, accept: "image/*" }).then(
                ([file]) => {
                  if (file) upload(file);
                },
              )
            }
          >
            <span {...stylex.props(styles.upload)}>
              <IconArrowUpToLine size={20} />
            </span>
          </TileChoice>
        </div>
        {/* The default, as a switch: it's a mode, not a thirteenth
				    choice. Off pins whatever it was giving, so leaving
				    automatic never lands the repo somewhere it wasn't. */}
        <label {...stylex.props(styles.auto)}>
          <span {...stylex.props(styles.autoTile)}>
            <LetterTile id={id} color={repo?.autoColor} />
          </span>
          <span {...stylex.props(styles.autoLabel)}>Automatic</span>
          <Switch
            checked={autoActive}
            disabled={busy}
            onCheckedChange={(on: boolean) =>
              apply(
                on
                  ? { color: null, icon: null }
                  : { color: repo?.autoColor ?? repo?.color ?? null },
              )
            }
          />
        </label>
        <div {...stylex.props(styles.autoHint)}>
          {busy
            ? "Working…"
            : avatarOk
              ? `Automatic keeps this repo on a color no other repo has. The avatar is ${repo?.ghRepo?.split("/")[0]}’s. Every repo that owner has shows the same picture.`
              : "Automatic keeps this repo on a color no other repo has."}
        </div>
        {error && (
          <InlineAlert className={stylex.props(styles.alertAbove).className}>
            {error}
          </InlineAlert>
        )}
      </Popover.Popup>
    </Popover.Root>
  );
}

/** One cell of the tile grid: a preview of what picking it would give. */
function TileChoice({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <ListRow
      variant="bare"
      title={label}
      aria-label={label}
      aria-pressed={!!active}
      disabled={disabled}
      onClick={onClick}
      {...stylex.props(
        styles.choice,
        focusStyles.ring,
        active && styles.choiceActive,
      )}
    >
      {children}
    </ListRow>
  );
}

/** The letter tile as this color would look. Not RepoTile: that paints the
 *  art when a repo has any, and these cells are previews of not having it. */
function LetterTile({ id, color }: { id: string; color?: string }) {
  return (
    <span
      {...stylex.props(
        styles.letter,
        styles.letterFill(repoIconFill(color ?? repoColor(id)), REPO_TILE_INK),
      )}
    >
      {repoLetter(id)}
    </span>
  );
}

/** One account the workspace GitHub App is installed on. `selected` marks the
 * optional default for calls that do not name a repository. */
interface BrowseInstallation {
  login: string;
  type?: string;
  selected?: boolean;
}

interface BrowseResult {
  source: "user" | "app" | null;
  repos: BrowseRepo[];
  appConfigured?: boolean;
  appInstallUrl?: string | null;
  /** The configured installation owner, when the App identity can answer. */
  installationOwner?: string | null;
  /** Every account the App is installed on. Absent when the App identity
   * cannot list them. */
  installations?: BrowseInstallation[];
  /** Installations whose token or repository list could not be loaded. */
  unavailableInstallations?: string[];
}

/** Explains an empty App installation set instead of a bare "No repositories
 * match.", which reads as a filter miss. */
export function emptyAppInstallationMessage(browse: {
  installations?: BrowseInstallation[];
}): string {
  if ((browse.installations?.length ?? 0) > 1) {
    return "These App installations can’t see any repositories yet. Grant the App repository access on GitHub, then reopen this window.";
  }
  const owner = browse.installations?.[0]?.login;
  return `The App installation${owner ? ` for ${owner}` : ""} can’t see any repositories yet. Grant it repository access on GitHub, then reopen this window.`;
}

/** GET /api/setup/codestorage/repos — `source: null` when the code.storage
 * integration isn't configured (the wizard probes it unconditionally). */
interface CsBrowseResult {
  source: "org" | null;
  repos: BrowseRepo[];
}

type RepoSource = "github" | "codestorage";

/** The picker body already says what each source needs. */
const ADD_PROJECT_TITLE: Record<AddRepoMode, string> = {
  remote: "Clone repository",
  local: "Add local folder",
  new: "New repository",
};

/** One source of the Add repository picker on its own, for the sidebar's
 *  workspace options, where the source was already picked from its submenu.
 *  `mode` null is closed. Owns its pending and error state; the picker
 *  announces the change so every repo list refreshes. */
export function AddProjectDialog({
  mode,
  onClose,
}: {
  mode: AddRepoMode | null;
  onClose: () => void;
}) {
  const [pendingRepo, setPendingRepo] = useState<PendingRepo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Held through the close animation, so the copy does not blank out.
  const [shown, setShown] = useState<AddRepoMode>("remote");
  if (mode && mode !== shown) setShown(mode);
  return (
    <Modal.Root
      open={mode !== null}
      onOpenChange={(next) => {
        if (!next && !pendingRepo) onClose();
      }}
      disablePointerDismissal={pendingRepo !== null}
    >
      <Modal.Content width="xl" initialFocus={inputRef}>
        <Modal.Header title={ADD_PROJECT_TITLE[shown]} />
        <AddRepoPicker
          key={shown}
          mode={shown}
          inputRef={inputRef}
          onAdded={onClose}
          pendingRepo={pendingRepo}
          onPendingChange={setPendingRepo}
          error={error}
          setError={setError}
        />
      </Modal.Content>
    </Modal.Root>
  );
}
export type AddRepoMode = "remote" | "local" | "new";

interface PendingRepo {
  label: string;
  action: "clone" | "register" | "create";
}

/** What the Add button and the dialog's wait state say while one is running. */
const PENDING_VERB: Record<PendingRepo["action"], string> = {
  clone: "Cloning…",
  register: "Registering…",
  create: "Creating…",
};

interface RepoRegistration {
  pending: PendingRepo;
  json: Record<string, string>;
  successMessage: string;
  onRegistered?: () => void;
}

function filterRepos(repos: BrowseRepo[], filter: string): BrowseRepo[] {
  const q = filter.trim().toLowerCase();
  if (!q) return repos;
  return repos.filter(
    (r) =>
      r.fullName.toLowerCase().includes(q) ||
      (r.description ?? "").toLowerCase().includes(q),
  );
}

function RepoPickRow({
  repo,
  registered,
  onAdd,
}: {
  repo: BrowseRepo;
  registered: boolean;
  onAdd: () => void;
}) {
  return (
    <div {...stylex.props(styles.pick)}>
      <div {...stylex.props(styles.grow)}>
        <div {...stylex.props(styles.pickTitle)}>
          <span {...stylex.props(styles.pickName)}>{repo.fullName}</span>
          {repo.private && <Badge>private</Badge>}
        </div>
        {repo.description && (
          <div {...stylex.props(styles.pickDescription)}>
            {repo.description}
          </div>
        )}
      </div>
      <Button
        size="sm"
        variant={registered ? "ghost" : "default"}
        disabled={registered}
        onClick={onAdd}
      >
        {registered ? "Added" : "Add"}
      </Button>
    </div>
  );
}

function AddRepoPicker({
  mode: fixedMode,
  inputRef,
  onAdded,
  pendingRepo,
  onPendingChange,
  error,
  setError,
}: {
  /** Pins the picker to one source and drops the source switch. */
  mode?: AddRepoMode;
  /** Focused once the list resolves. Which input exists depends on whether
   *  there's a credential to browse with, so both branches take it. */
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onAdded: () => void | Promise<void>;
  pendingRepo: PendingRepo | null;
  onPendingChange: (pending: PendingRepo | null) => void;
  error: string | null;
  setError: (error: string | null) => void;
}) {
  const [mode, setMode] = useState<AddRepoMode>(fixedMode ?? "remote");
  const [localPath, setLocalPath] = useState("");

  useEffect(() => {
    if (!pendingRepo && mode !== "remote") inputRef?.current?.focus();
  }, [mode, pendingRepo, inputRef]);

  async function registerRepo(input: RepoRegistration): Promise<void> {
    if (pendingRepo) return;
    onPendingChange(input.pending);
    setError(null);
    try {
      // Remote clones can take tens of seconds. Keep the request unbounded and
      // the panel-level pending state visible until registration and refresh end.
      await setupRequest("/api/setup/repos", {
        method: "POST",
        json: input.json,
      });
      input.onRegistered?.();
      toast(input.successMessage);
      notifyReposChanged();
      await onAdded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    onPendingChange(null);
  }

  async function addLocalRepo() {
    const path = localPath.trim();
    if (!path) return;
    await registerRepo({
      pending: { label: path, action: "register" },
      json: { source: "local", path },
      successMessage: "Repository registered",
      onRegistered: () => setLocalPath(""),
    });
  }

  async function createRepo(name: string, owner: string | undefined) {
    const label = owner ? `${owner}/${name}` : name;
    await registerRepo({
      pending: { label, action: owner ? "clone" : "create" },
      json: newRepoRegistration(name, owner),
      successMessage: `${label} ${owner ? "connected" : "created"}`,
    });
  }

  return (
    // No surface of its own: the dialog is already the card this sits on.
    <div>
      {pendingRepo && (
        <div {...stylex.props(styles.pending)}>
          <LoadingState
            // Its label line keeps to the column (base-global.css).
            data-setup-pending=""
            className={stylex.props(styles.fullWidth).className}
          >
            <span {...stylex.props(styles.pendingName)}>
              {PENDING_VERB[pendingRepo.action].slice(0, -1)}{" "}
              {pendingRepo.label}…
            </span>
          </LoadingState>
          <p {...stylex.props(styles.pendingNote)}>
            You can close this window. The repository will appear here when it
            is ready.
          </p>
        </div>
      )}
      <div {...stylex.props(!!pendingRepo && styles.hidden)}>
        <Segmented
          fill
          xstyle={styles.source}
          style={fixedMode ? HIDDEN : undefined}
          label="Repository source"
          value={mode}
          onValueChange={(value) => {
            if (value === "remote" || value === "local" || value === "new")
              setMode(value);
            setError(null);
          }}
        >
          <SegmentedOption value="remote">Remote</SegmentedOption>
          <SegmentedOption value="local">Local folder</SegmentedOption>
          <SegmentedOption value="new">New</SegmentedOption>
        </Segmented>
        {mode === "new" && (
          <NewRepoForm
            inputRef={inputRef}
            busy={pendingRepo !== null}
            onSubmit={createRepo}
          />
        )}
        {mode === "local" && (
          <>
            <div {...stylex.props(styles.prose)}>
              Use a Git checkout on the server with a working origin remote.
            </div>
            <div {...stylex.props(styles.entry, styles.stackOnPhone)}>
              <Input
                ref={inputRef}
                xstyle={styles.entryField}
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                placeholder="/srv/repos/repository"
                aria-label="Absolute repository path"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && localPath.trim()) addLocalRepo();
                }}
              />
              <Button
                variant="primary"
                disabled={!localPath.trim()}
                onClick={addLocalRepo}
              >
                Add
              </Button>
            </div>
          </>
        )}
        <div {...stylex.props(mode !== "remote" && styles.hidden)}>
          <RemoteRepoPicker
            active={mode === "remote" && !pendingRepo}
            inputRef={inputRef}
            registerRepo={registerRepo}
          />
        </div>
      </div>
      {error && (
        <InlineAlert className={stylex.props(styles.alertAfter).className}>
          {error}
        </InlineAlert>
      )}
    </div>
  );
}

function RemoteRepoPicker({
  active,
  inputRef,
  registerRepo,
}: {
  active: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  registerRepo: (input: RepoRegistration) => Promise<void>;
}) {
  const [browse, setBrowse] = useState<BrowseResult | null>(null);
  const [browseFailed, setBrowseFailed] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // code.storage list, probed alongside GitHub. Stays null until the probe
  // answers; an unconfigured integration answers `source: null` (no section).
  const [csBrowse, setCsBrowse] = useState<CsBrowseResult | null>(null);
  // Configured-but-failing (bad key path, API outage): the route answers 502
  // with the server's error, unlike the unconfigured 200 response.
  const [csError, setCsError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [manual, setManual] = useState("");
  // Repinning the App installation (below) is a config write plus a refetch;
  // both gate the switcher so a slow answer can't interleave two switches.
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadGithubRepos = async () => {
      try {
        const body = await setupRequest<BrowseResult>(
          refreshVersion > 0
            ? "/api/setup/github/repos?refresh=1"
            : "/api/setup/github/repos",
        );
        if (!cancelled) {
          setBrowse(body);
          setBrowseFailed(false);
        }
      } catch {
        if (!cancelled) setBrowseFailed(true);
      }
      if (!cancelled) setRefreshing(false);
    };
    void loadGithubRepos();
    return () => {
      cancelled = true;
    };
  }, [refreshVersion]);

  useEffect(() => {
    let cancelled = false;
    const loadCodeStorageRepos = async () => {
      try {
        const body = await setupRequest<CsBrowseResult>(
          "/api/setup/codestorage/repos",
        );
        if (!cancelled) setCsBrowse(body);
      } catch (error) {
        // Configured-but-failing errors stay visible while GitHub remains
        // usable. An unconfigured integration returns source: null instead.
        if (!cancelled)
          setCsError(
            errorMessage(error, "Couldn’t reach code.storage right now."),
          );
      }
    };
    void loadCodeStorageRepos();
    return () => {
      cancelled = true;
    };
  }, []);

  // Focus when the first list arrives, not on refresh: keep keyboard focus on
  // the refresh button so it can be retried without jumping back to the filter.
  const githubLoaded = browse !== null || browseFailed;
  useEffect(() => {
    if (active && githubLoaded) inputRef?.current?.focus();
  }, [active, githubLoaded, inputRef]);

  /** Choose the default for GitHub calls that do not name a repository.
   * Repository browsing and repository work still use every installation. */
  async function selectInstallation(login: string) {
    if (switching) return;
    setSwitching(true);
    setSwitchError(null);
    try {
      await setupRequest("/api/setup/github", {
        method: "PUT",
        json: { installationOwner: login },
      });
      const body = await setupRequest<BrowseResult>("/api/setup/github/repos");
      setBrowse(body);
      setBrowseFailed(false);
    } catch (e) {
      setSwitchError(errorMessage(e, "Couldn’t switch the installation."));
    }
    setSwitching(false);
  }

  async function addRepo(fullName: string, source: RepoSource = "github") {
    const key = `${source}:${fullName}`;
    await registerRepo({
      pending: { label: fullName, action: "clone" },
      json: source === "codestorage" ? { source, fullName } : { fullName },
      successMessage: `${fullName} registered`,
      onRegistered: () => {
        setAdded((previous) => new Set(previous).add(key));
        setManual("");
      },
    });
  }

  const filtered = filterRepos(browse?.repos ?? [], filter);
  const csFiltered = filterRepos(csBrowse?.repos ?? [], filter);
  const csConfigured = csBrowse?.source === "org";

  const manualFullName = githubRepoFullNameFromInput(manual);
  const manualValid = manualFullName !== null;
  const totalListed =
    (browse?.source ? browse.repos.length : 0) +
    (csConfigured ? (csBrowse?.repos.length ?? 0) : 0);
  const installations = browse?.installations ?? [];
  const selectedInstallation =
    installations.find((installation) => installation.selected)?.login ??
    browse?.installationOwner ??
    "";

  return (
    <>
      {!browse && !browseFailed ? (
        <LoadingState placement="row">
          Looking up your GitHub repositories…
        </LoadingState>
      ) : browse && browse.source !== null ? (
        <>
          {browse.source === "app" && installations.length > 1 && (
            <div {...stylex.props(styles.installation, styles.stackOnPhone)}>
              <span {...stylex.props(styles.installationLabel)}>
                Default installation
              </span>
              <OptionSelect
                className={stylex.props(styles.grow).className}
                size="sm"
                label="Default GitHub App installation"
                value={selectedInstallation}
                options={[
                  { value: "", label: "No default" },
                  ...installations.map((installation) => ({
                    value: installation.login,
                    label: installation.login,
                  })),
                ]}
                onChange={(login) => void selectInstallation(login)}
                disabled={switching}
              />
            </div>
          )}
          {switchError && (
            <InlineAlert className={stylex.props(styles.alertTight).className}>
              {switchError}
            </InlineAlert>
          )}
          {(browse.unavailableInstallations?.length ?? 0) > 0 && (
            <InlineAlert className={stylex.props(styles.alertTight).className}>
              Couldn&rsquo;t load repositories from{" "}
              {browse.unavailableInstallations?.join(", ")}.
            </InlineAlert>
          )}
          <Input
            ref={inputRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={`Filter ${totalListed || browse.repos.length} ${
              (totalListed || browse.repos.length) === 1
                ? "repository"
                : "repositories"
            }…`}
            aria-label="Filter repositories"
            autoCapitalize="none"
            spellCheck={false}
          />
          <div {...stylex.props(styles.list, styles.listTall)}>
            {filtered.length === 0 ? (
              <EmptyState placement="row" style={EMPTY_INSET}>
                {browse.repos.length > 0 || browse.source !== "app"
                  ? "No repositories match."
                  : emptyAppInstallationMessage(browse)}
              </EmptyState>
            ) : (
              filtered.map((r) => (
                <RepoPickRow
                  key={r.fullName}
                  repo={r}
                  registered={r.registered || added.has(`github:${r.fullName}`)}
                  onAdd={() => addRepo(r.fullName)}
                />
              ))
            )}
          </div>
          <div {...stylex.props(styles.listNote)}>
            {browse.source === "user"
              ? "Browsing the connected account."
              : "Only repositories shared with the GitHub App are listed."}
          </div>
        </>
      ) : (
        <>
          <div {...stylex.props(styles.prose)}>
            {browseFailed ? (
              <>Couldn&rsquo;t load the GitHub repo list right now.</>
            ) : browse?.appConfigured ? (
              installations.length > 0 ? (
                <>
                  The App is installed on{" "}
                  {installations
                    .map((installation) => installation.login)
                    .join(", ")}
                  , but none of those installations could load repositories.
                </>
              ) : (
                <>
                  The GitHub App installation isn&rsquo;t available yet. Check
                  that the App is installed on at least one account, then reopen
                  this window.
                </>
              )
            ) : (
              <>
                No GitHub credential yet, so the repo list can&rsquo;t be
                browsed. Connect your GitHub account under Settings →
                Connections, or configure the GitHub App client id, slug, and
                private key in the GitHub sign-in card below.
              </>
            )}{" "}
            You can still register a repo by name:
          </div>
          {browse?.appConfigured && installations.length > 0 && (
            <div {...stylex.props(styles.entry, styles.wrap)}>
              {installations.map((installation) => (
                <Button
                  key={installation.login}
                  disabled={switching}
                  onClick={() => void selectInstallation(installation.login)}
                >
                  Use {installation.login} as default
                </Button>
              ))}
            </div>
          )}
          {switchError && (
            <InlineAlert className={stylex.props(styles.alertAbove).className}>
              {switchError}
            </InlineAlert>
          )}
          <div {...stylex.props(styles.entry)}>
            <Input
              ref={inputRef}
              xstyle={styles.manualField}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="owner/name or GitHub URL"
              aria-label="Repository full name or GitHub URL"
              autoCapitalize="none"
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === "Enter" && manualFullName)
                  addRepo(manualFullName);
              }}
            />
            <Button
              variant="primary"
              disabled={!manualValid}
              onClick={() => manualFullName && addRepo(manualFullName)}
            >
              Add
            </Button>
          </div>
        </>
      )}
      {browse && browseFailed && (
        <InlineAlert className={stylex.props(styles.alertAbove).className}>
          Couldn’t refresh GitHub repositories. Try again.
        </InlineAlert>
      )}
      {(browse?.appConfigured || browse?.source === "app") && (
        <GithubRepoAccess
          installations={browse.installations}
          installUrl={browse.appInstallUrl}
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            setRefreshVersion((version) => version + 1);
          }}
        />
      )}
      {(csConfigured || csError) && (
        <>
          <div {...stylex.props(styles.codeStorage)}>code.storage</div>
          {csError ? (
            <InlineAlert className={stylex.props(styles.alertClose).className}>
              code.storage is configured but its repo list failed: {csError}
            </InlineAlert>
          ) : (
            <div {...stylex.props(styles.list, styles.listShort)}>
              {csFiltered.length === 0 ? (
                <EmptyState placement="row" style={EMPTY_INSET}>
                  {filter.trim()
                    ? "No code.storage repositories match."
                    : "No repositories visible to the org's signing key."}
                </EmptyState>
              ) : (
                csFiltered.map((r) => (
                  <RepoPickRow
                    key={r.fullName}
                    repo={r}
                    registered={
                      r.registered || added.has(`codestorage:${r.fullName}`)
                    }
                    onAdd={() => addRepo(r.fullName, "codestorage")}
                  />
                ))
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

/** Over a primitive's own value, which a class would only tie with. */
const EMPTY_INSET: React.CSSProperties = { paddingInline: space.s4 };
const HIDDEN: React.CSSProperties = { display: "none" };

const styles = stylex.create({
  alignStart: { alignItems: "flex-start" },
  pathType: {
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  hidden: { display: "none" },
  dim: { color: color.dim },
  mono: { fontFamily: font.mono },
  grow: { minWidth: 0, flex: 1 },
  fullWidth: { maxWidth: "100%" },
  alertBelow: { marginBottom: space.s12 },
  alertTight: { marginBottom: space.s8 },
  alertAbove: { marginTop: space.s8 },
  alertAfter: { marginTop: space.s10 },
  alertClose: { marginTop: space.s6 },
  /** A repo row that opens its page: ListRow's row, edge to edge. */
  openRow: {
    // The button's own line, which Settings retunes.
    lineHeight: leading.normal,
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderRadius: 0,
    paddingInline: space.s20,
    paddingBlock: space.s14,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([aria-current])": color.selected,
    },
    color: { default: null, ":is([aria-current])": color.fg },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  openRowTitle: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  chevron: { flexShrink: 0, color: color.faint },
  titleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
  },
  /** The lifecycle chip sits by the title on a phone, by the menu otherwise. */
  chipPhone: {
    display: { default: "none", [media.phone]: "inline-flex" },
    flexShrink: 0,
  },
  chipDesktop: { display: { default: null, [media.phone]: "none" } },
  rowEnd: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  menuLabel: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  branch: {
    maxWidth: setupRepos.branchMaxWidth,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: font.mono,
  },
  branchForm: { display: "flex", flexDirection: "column", gap: space.s16 },
  branchTitle: { display: "flex", alignItems: "center", gap: space.s10 },
  /** The tile is the control: a picture button cut to the tile's corner. */
  tileButton: { display: "flex", flexShrink: 0 },
  round: { borderRadius: radius.pill },
  squircle: { borderRadius: radius.sm, ["cornerShape"]: corner.squircle },
  tileRing: { boxShadow: setupRepos.tileRing },
  iconPopup: { width: setupRepos.iconPopupWidth, padding: space.s12 },
  iconHeading: {
    marginBottom: space.s8,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.dim,
  },
  /** Faded while automatic is on: these choices aren't in effect. */
  choices: {
    display: "grid",
    gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
    gap: space.s8,
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  choicesAuto: { opacity: opacity.disabled },
  choiceImage: {
    height: "100%",
    width: "100%",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
  },
  upload: {
    display: "flex",
    height: "100%",
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "dashed",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    color: color.dim,
  },
  auto: {
    marginTop: space.s12,
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    paddingTop: space.s4,
  },
  autoTile: { height: space.s20, width: space.s20, flexShrink: 0 },
  autoLabel: {
    minWidth: 0,
    flex: 1,
    fontSize: text.label,
    color: color.fg,
  },
  autoHint: {
    marginTop: space.s6,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.faint,
  },
  choice: {
    width: geometry.popupRow,
    height: geometry.popupRow,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    transitionProperty: "transform, translate, scale, rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    scale: {
      default: null,
      ":hover": { default: null, [media.hover]: setupRepos.choiceGrow },
    },
  },
  choiceActive: { boxShadow: setupRepos.choiceRing },
  letter: {
    display: "flex",
    height: "100%",
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    fontSize: text.itemTitle,
    fontWeight: weight.bold,
  },
  letterFill: (fill: string, ink: string) => ({
    backgroundImage: fill,
    color: ink,
  }),
  pick: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: color.line,
    paddingInline: space.s4,
    paddingBlock: space.s8,
  },
  pickTitle: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  pickName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  pickDescription: {
    marginTop: space.s2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  pending: {
    display: "flex",
    minHeight: setupRepos.pendingMinHeight,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
  },
  pendingName: { maxWidth: "100%", wordBreak: "break-all" },
  pendingNote: {
    margin: 0,
    marginTop: space.s8,
    maxWidth: setupRepos.noteMeasure,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  source: { marginBottom: space.s12 },
  prose: {
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  entry: {
    marginTop: space.s10,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  stackOnPhone: {
    flexDirection: { default: null, [media.phone]: "column" },
    alignItems: { default: "center", [media.phone]: "stretch" },
  },
  wrap: { flexWrap: "wrap" },
  entryField: { minWidth: 0, flex: 1, fontFamily: font.mono },
  manualField: { flex: 1, fontFamily: font.mono },
  installation: {
    marginBottom: space.s8,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  installationLabel: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  list: { overflowY: "auto" },
  listTall: { marginTop: space.s8, maxHeight: setupRepos.listMaxHeight },
  listShort: { marginTop: space.s4, maxHeight: setupRepos.csListMaxHeight },
  listNote: {
    marginTop: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  codeStorage: {
    marginTop: space.s12,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.line,
    paddingTop: space.s12,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.dim,
  },
});
