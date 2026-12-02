import { useContext, useEffect, useState } from "react";
import { useSetupStatus } from "../../hooks/useSetupStatus";
import { errorMessage } from "../../lib/error-message";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingsGroupLabel,
  SettingsAsPage,
  SettingsHeader,
  SettingsHint,
  SettingsPanel,
} from "../../ui/settings";
import { Select, SettingRow } from "./shared";
import { InlineAlert } from "../../ui/state";
import { ReposSection } from "../SetupRepos";
import {
  cachedRepos,
  configuredNewSessionRepo,
  fetchRepos,
  fetchWorktreeSettings,
  setNewSessionRepoApi,
  setSharedCheckoutMode,
  type RepoInfo,
  type SharedCheckoutMode,
  type WorktreeSettings,
} from "../../lib/api";
import { RepoTile } from "../RepoTile";
import { Radio, RadioGroup } from "../../ui/radio";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  geometry,
  media,
  motion,
  space,
  text,
  weight,
  leading,
} from "../../ui/tokens.stylex";

export function SharedCheckoutSetting() {
  const [settings, setSettings] = useState<WorktreeSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchWorktreeSettings()
      .then((value) => alive && setSettings(value))
      .catch(
        (cause: unknown) =>
          alive &&
          setError(errorMessage(cause, "Failed to load worktree settings")),
      );
    return () => {
      alive = false;
    };
  }, []);

  if (!settings) {
    return error ? (
      <InlineAlert xstyle={styles.notice}>{error}</InlineAlert>
    ) : (
      <SettingCardSkeleton
        rows={1}
        label="Loading worktree settings"
        {...stylex.props(styles.notice)}
      />
    );
  }
  if (!settings.repos.length) return null;

  const repoNames = settings.repos.map((repo) => `"${repo.label}"`).join(", ");
  const groupLabel = "Where sessions make changes";
  async function setMode(mode: SharedCheckoutMode) {
    const previous = settings;
    if (!previous || mode === previous.mode) return;
    setSettings({ ...previous, mode });
    setSaving(true);
    setError(null);
    await (async () => {
      setSettings(await setSharedCheckoutMode(mode));
    })()
      .catch(async (cause: unknown) => {
        setSettings(previous);
        setError(
          errorMessage(cause, "Couldn’t save where sessions make changes"),
        );
      })
      .finally(async () => {
        setSaving(false);
      });
  }

  return (
    <>
      <SettingsGroupLabel>{groupLabel}</SettingsGroupLabel>
      {error && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      <SettingCard>
        <RadioGroup
          aria-label={groupLabel}
          value={settings.mode}
          disabled={saving}
          onValueChange={(mode) => {
            if (mode !== "shared" && mode !== "worktree") return;
            void setMode(mode);
          }}
        >
          <label {...stylex.props(styles.choice)}>
            <Radio value="shared" {...stylex.props(styles.radio)} />
            <span {...stylex.props(styles.choiceText)}>
              <span {...stylex.props(styles.choiceTitle)}>Local checkout</span>
              <span {...stylex.props(styles.choiceDescription)}>
                Sessions share one checkout and edit it directly.
              </span>
            </span>
          </label>
          <label {...stylex.props(styles.choice, styles.choiceAfterFirst)}>
            <Radio value="worktree" {...stylex.props(styles.radio)} />
            <span {...stylex.props(styles.choiceText)}>
              <span {...stylex.props(styles.choiceTitle)}>
                Separate pull request branch
              </span>
              <span {...stylex.props(styles.choiceDescription)}>
                Each session gets its own worktree and branch.
              </span>
            </span>
          </label>
        </RadioGroup>
      </SettingCard>
      <SettingsHint>Only affects new sessions in {repoNames}.</SettingsHint>
    </>
  );
}

/**
 * Where a new session starts for everyone who hasn't set their own preference
 * (Settings → Preferences overrides this).
 */
export function DefaultRepoRow() {
  // Start from the list and choice this browser saw last, so the menu shows
  // its repository at its width from the first paint. An empty menu here
  // widened when the list arrived, which on a phone moved it onto a line of
  // its own under the row's words.
  const [repos, setRepos] = useState<RepoInfo[]>(cachedRepos);
  const [value, setValue] = useState(configuredNewSessionRepo);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // fetchRepos carries the setting alongside the list, so one load fills
    // both the options and the current choice.
    fetchRepos()
      .then((items) => {
        setRepos(items);
        setValue(configuredNewSessionRepo());
      })
      .catch((cause: unknown) =>
        setError(errorMessage(cause, "Failed to load repositories")),
      );
  }, []);
  return (
    <SettingCard>
      <SettingRow
        title="Default repository"
        desc={
          error ||
          "Where a new session starts, for anyone who hasn't set their own."
        }
        control={
          <Select
            label="Default repository"
            value={
              repos.some((repo) => repo.id === value)
                ? value
                : repos[0]?.id || ""
            }
            options={repos.map((r) => ({
              value: r.id,
              label: r.label || r.id,
              icon: <RepoTile name={r.id} size={16} />,
            }))}
            onChange={(next) => {
              setValue(next);
              setError(null);
              void setNewSessionRepoApi(next).catch((cause: unknown) =>
                setError(
                  errorMessage(cause, "Failed to set the default repository"),
                ),
              );
            }}
          />
        }
      />
    </SettingCard>
  );
}

// Workspace → Repositories: the registered repos, and the add flow, on a page
// of their own. Same section the Setup wizard's repos step renders — a repo
// added here and a repo added there are the same act. No restart banner:
// registering a repo takes effect immediately.

/** Every registered repository, each opening its own page. The settings
 *  every repository shares (the default, how sessions check them out) are on
 *  General. */
export function ReposPanel({
  onOpenRepo,
}: {
  onOpenRepo?: (id: string) => void;
}) {
  const { status, failed, refetch, applyRepo } = useSetupStatus();
  const asPage = useContext(SettingsAsPage);
  return (
    <SettingsPanel>
      {/* As a Library page the list heads itself, with the count and Add
          repository in the header row. */}
      {!(asPage && status) && <SettingsHeader title="Repositories" />}
      {!status ? (
        // A failure is an alert, not a quiet label under a spinner: it used
        // to render in the loading register, so the sentence saying the
        // page had given up sat beside a mark saying it was still trying.
        failed ? (
          <InlineAlert>Couldn&rsquo;t load the repositories.</InlineAlert>
        ) : (
          <>
            <SettingCardSkeleton rows={1} label="Loading repositories" />
            {/* The group gap stands in for the group label above the list, which
						    counts the repos and so cannot be drawn before they
						    arrive. */}
            <SettingCardSkeleton
              rows={3}
              icon={28}
              {...stylex.props(styles.notice)}
            />
          </>
        )
      ) : (
        <>
          <ReposSection
            repos={status.repos}
            onChanged={refetch}
            onRepoUpdated={applyRepo}
            onOpenRepo={onOpenRepo}
            head={
              asPage
                ? (count, add) => (
                    <SettingsHeader
                      title="Repositories"
                      count={count}
                      actions={add}
                    />
                  )
                : undefined
            }
          />
        </>
      )}
    </SettingsPanel>
  );
}

const styles = stylex.create({
  notice: {
    marginTop: geometry.settingsGroupGap,
  },
  // The rule between the two choices, inset to the text like a list's.
  choiceAfterFirst: {
    position: "relative",
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      left: space.s20,
      right: space.s20,
      top: 0,
      height: geometry.hairline,
      backgroundColor: color.line,
    },
  },
  choice: {
    display: "flex",
    minHeight: controlHeight.touch,
    cursor: "pointer",
    alignItems: "flex-start",
    gap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s16,
    transitionProperty: "background-color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    backgroundColor: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: color.rowHover,
      },
    },
  },
  radio: {
    marginTop: space.s2,
  },
  choiceText: {
    minWidth: 0,
  },
  choiceTitle: {
    lineHeight: leading.title,
    display: "block",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  choiceDescription: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    display: "block",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
});
