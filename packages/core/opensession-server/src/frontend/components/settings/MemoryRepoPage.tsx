import { useContext, useEffect, useState } from "react";
import { relativeTime } from "../../lib/api";
import { BASE_PATH } from "../../lib/base";
import { errorMessage } from "../../lib/error-message";
import {
  diffLineTone,
  fetchMemoryCommit,
  fetchMemoryFile,
  fetchMemoryFiles,
  fetchMemoryHistory,
  fetchMemoryRepos,
  revertMemoryCommit,
  saveMemoryRemote,
  syncMemoryRemote,
  type MemoryCommitDto,
  type MemoryRemoteStatus,
  type MemoryRepoDto,
} from "../../lib/memory-repo";
import { Button } from "../../ui/button";
import { ListRow } from "../../ui/list-row";
import { Field, Input } from "../../ui/input";
import { OptionSelect } from "../../ui/select";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingRow,
  SettingRowControl,
  SettingLinkRow,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsGroupLabel,
  SettingsAsPage,
  SettingsBackSlot,
  SettingsHeader,
  SettingsPanel,
  SettingsSection,
  StatusChip,
} from "../../ui/settings";
import { EmptyState, InlineAlert } from "../../ui/state";
import { toast } from "../../ui/toast";
import { IconChevronLeft, IconChevronRight } from "../icons";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  font,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

// Memory repositories (git, Agent Memory Repo format) in Settings: the list on
// the Memories page, and one page per repository with its remote, recent
// changes (diff and revert) and files.

/** The list of repositories shown on the Memories page in repo mode. */
export function MemoryReposCard({
  onOpen,
}: {
  onOpen: (repo: string) => void;
}) {
  const [repos, setRepos] = useState<MemoryRepoDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMemoryRepos()
      .then((response) => setRepos(response.repos))
      .catch((fetchError) =>
        setError(
          errorMessage(fetchError, "Failed to load memory repositories"),
        ),
      );
  }, []);

  if (error) return <InlineAlert>{error}</InlineAlert>;
  if (!repos)
    return <SettingCardSkeleton rows={2} label="Loading memory repositories" />;
  if (!repos.length) return null;
  return (
    <div {...stylex.props(styles.spaced)}>
      <SettingsGroupLabel>Git repositories</SettingsGroupLabel>
      <SettingCard>
        {repos.map((repo) => (
          <SettingLinkRow
            key={repo.name}
            trailing={
              repo.remote.url ? <RemoteChip status={repo.remote} /> : undefined
            }
            onClick={() => onOpen(repo.name)}
          >
            <SettingRowTitle xstyle={styles.truncate}>
              {repo.label}
            </SettingRowTitle>
            <SettingRowDescription xstyle={styles.truncate}>
              {repo.name}
              {repo.remote.url ? ` · ${repo.remote.url}` : " · local only"}
            </SettingRowDescription>
          </SettingLinkRow>
        ))}
      </SettingCard>
    </div>
  );
}

function RemoteChip({ status }: { status: MemoryRemoteStatus }) {
  if (status.conflict) return <StatusChip label="Conflict" dot="var(--red)" />;
  if (status.ok === false)
    return <StatusChip label="Sync failed" dot="var(--red)" />;
  if (status.ok) return <StatusChip label="Synced" dot="var(--green)" />;
  return <StatusChip label="Not synced yet" dot="var(--text-faint)" />;
}

function DiffView({ diff }: { diff: string }) {
  return (
    <pre {...stylex.props(styles.diff)}>
      {diff.split("\n").map((line, index) => {
        const tone = diffLineTone(line);
        return (
          <div
            key={index}
            {...stylex.props(
              styles.diffLine,
              tone === "add" && styles.diffAdd,
              tone === "remove" && styles.diffRemove,
              tone === "meta" && styles.diffMeta,
            )}
          >
            {line || " "}
          </div>
        );
      })}
    </pre>
  );
}

function CommitRow({
  repo,
  commit,
  onReverted,
}: {
  repo: string;
  commit: MemoryCommitDto;
  onReverted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [diff, setDiff] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next || diff !== null) return;
    try {
      setDiff((await fetchMemoryCommit(repo, commit.sha)).diff);
    } catch (error) {
      setDiff("");
      toast(errorMessage(error, "Failed to load the change"), {
        variant: "error",
      });
    }
  }

  async function revert() {
    setBusy(true);
    try {
      await revertMemoryCommit(repo, commit.sha);
      toast("Change reverted", { variant: "success" });
      onReverted();
    } catch (error) {
      toast(errorMessage(error, "Failed to revert the change"), {
        variant: "error",
      });
    }
    setBusy(false);
  }

  const files = commit.files.length;
  return (
    <div {...stylex.props(styles.commit)}>
      <div {...stylex.props(styles.commitRow)}>
        <ListRow
          aria-expanded={open}
          xstyle={styles.commitToggle}
          onClick={toggle}
        >
          <IconChevronRight
            size={20}
            {...stylex.props(styles.chevron, open && styles.chevronOpen)}
          />
          <span {...stylex.props(styles.grow)}>
            <span {...stylex.props(styles.commitTitle)}>{commit.subject}</span>
            <span {...stylex.props(styles.commitMeta)}>
              {commit.author} · {relativeTime(commit.date)} · {files}{" "}
              {files === 1 ? "file" : "files"}
              {" · "}
              <span {...stylex.props(styles.mono)}>
                {commit.sha.slice(0, 8)}
              </span>
            </span>
          </span>
        </ListRow>
        <div {...stylex.props(styles.commitActions)}>
          {commit.sessionId && (
            <Button
              size="sm"
              variant="ghost"
              render={<a href={`${BASE_PATH}/session/${commit.sessionId}`} />}
            >
              Session
            </Button>
          )}
          <Button size="sm" variant="default" disabled={busy} onClick={revert}>
            Revert
          </Button>
        </div>
      </div>
      {open && (
        <div {...stylex.props(styles.change)}>
          {diff === null ? (
            <div {...stylex.props(styles.loading)}>Loading the change…</div>
          ) : (
            <DiffView diff={diff} />
          )}
        </div>
      )}
    </div>
  );
}

function RemoteSection({
  repo,
  initial,
}: {
  repo: string;
  initial: MemoryRemoteStatus;
}) {
  const [status, setStatus] = useState(initial);
  const [url, setUrl] = useState(initial.url || "");
  const [busy, setBusy] = useState(false);

  async function run(
    action: () => Promise<{ remote: MemoryRemoteStatus }>,
    done: string,
  ) {
    setBusy(true);
    try {
      const response = await action();
      setStatus(response.remote);
      setUrl(response.remote.url || "");
      if (response.remote.ok === false)
        toast(response.remote.error || "Sync failed", { variant: "error" });
      else toast(done, { variant: "success" });
    } catch (error) {
      toast(errorMessage(error, "Failed to save the remote"), {
        variant: "error",
      });
    }
    setBusy(false);
  }

  return (
    <SettingsSection xstyle={styles.spaced}>
      <div {...stylex.props(styles.cardTitle)}>Remote</div>
      <p {...stylex.props(styles.cardCopy)}>
        Optional. Syncs with a private git remote.
      </p>
      <form
        {...stylex.props(styles.remoteForm)}
        onSubmit={(event) => {
          event.preventDefault();
          void run(
            () => saveMemoryRemote(repo, url.trim()),
            url.trim() ? "Remote saved" : "Remote removed",
          );
        }}
      >
        <Field label="Remote URL" {...stylex.props(styles.grow)}>
          <Input
            value={url}
            placeholder="git@github.com:acme/memory-team.git"
            onChange={(event) => setUrl(event.target.value)}
          />
        </Field>
        <Button
          type="submit"
          disabled={busy || url.trim() === (status.url || "")}
        >
          Save
        </Button>
        {status.url && (
          <Button
            type="button"
            variant="default"
            disabled={busy}
            onClick={() => void run(() => syncMemoryRemote(repo), "Synced")}
          >
            Sync now
          </Button>
        )}
      </form>
      {status.url && (
        <div {...stylex.props(styles.remoteMeta)}>
          <RemoteChip status={status} />
          {status.lastSyncAt && (
            <span>Last sync {relativeTime(status.lastSyncAt)}</span>
          )}
        </div>
      )}
      {status.error && (
        <InlineAlert xstyle={styles.change}>{status.error}</InlineAlert>
      )}
      {status.conflict && (
        <div {...stylex.props(styles.remoteNote)}>
          Conflicting files: {status.conflict.files.join(", ") || "unknown"}
        </div>
      )}
    </SettingsSection>
  );
}

function FilesSection({ repo }: { repo: string }) {
  const [files, setFiles] = useState<string[] | null>(null);
  const [path, setPath] = useState("MEMORY.md");
  const [content, setContent] = useState<string | null>(null);

  useEffect(() => {
    fetchMemoryFiles(repo)
      .then((response) => setFiles(response.files))
      .catch(() => setFiles([]));
  }, [repo]);

  useEffect(() => {
    setContent(null);
    fetchMemoryFile(repo, path)
      .then((response) => setContent(response.content))
      .catch((error) =>
        setContent(errorMessage(error, "Failed to load the file")),
      );
  }, [repo, path]);

  const options = (files || ["MEMORY.md"]).map((file) => ({
    value: file,
    label: file,
  }));
  return (
    <SettingsSection xstyle={styles.spaced}>
      <div {...stylex.props(styles.filesHead)}>
        <div {...stylex.props(styles.cardTitle)}>Files</div>
        <OptionSelect
          label="File"
          value={path}
          options={options}
          onChange={setPath}
        />
      </div>
      <pre {...stylex.props(styles.file)}>{content ?? "Loading…"}</pre>
    </SettingsSection>
  );
}

/** One memory repository: remote, recent changes, files. */
export function MemoryRepoPage({
  repo,
  onBack,
}: {
  repo: string;
  onBack: () => void;
}) {
  const [info, setInfo] = useState<MemoryRepoDto | null>(null);
  const [commits, setCommits] = useState<MemoryCommitDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    fetchMemoryRepos()
      .then((response) =>
        setInfo(response.repos.find((item) => item.name === repo) || null),
      )
      .catch((fetchError) =>
        setError(errorMessage(fetchError, "Failed to load the repository")),
      );
  }, [repo]);

  useEffect(() => {
    fetchMemoryHistory(repo, { limit: 40 })
      .then((response) => setCommits(response.commits))
      .catch((fetchError) =>
        setError(errorMessage(fetchError, "Failed to load memory history")),
      );
  }, [repo, version]);

  // As a Library page, Back leads the header row instead.
  const asPage = useContext(SettingsAsPage);
  // The window's corner bar is the way back there (SettingsPageBack).
  const windowBack = useContext(SettingsBackSlot) !== null;
  const title = info?.label ? `${info.label} memory` : "Memory repository";

  return (
    <SettingsPanel>
      <SettingsHeader
        title={title}
        description={`Git repository ${repo}. Sessions clone it, edit it and push; every change below can be reverted.`}
        pageBack={{ label: "Memory", onClick: onBack, current: title }}
      />
      {!asPage && !windowBack && (
        <div {...stylex.props(styles.intro)}>
          <Button
            variant="ghost"
            icon={<IconChevronLeft size={20} />}
            onClick={onBack}
          >
            Back
          </Button>
        </div>
      )}
      {error && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      {info && <RemoteSection key={repo} repo={repo} initial={info.remote} />}
      <SettingsGroupLabel>Recent changes</SettingsGroupLabel>
      <SettingCard xstyle={styles.spaced}>
        {commits === null ? (
          <SettingRow>
            <SettingRowText>
              <SettingRowTitle>Loading changes…</SettingRowTitle>
              <SettingRowDescription>
                Reading the repository history.
              </SettingRowDescription>
            </SettingRowText>
            <SettingRowControl />
          </SettingRow>
        ) : commits.length ? (
          commits.map((commit) => (
            <CommitRow
              key={commit.sha}
              repo={repo}
              commit={commit}
              onReverted={() => setVersion((value) => value + 1)}
            />
          ))
        ) : (
          <EmptyState placement="card" title="No changes yet">
            Changes appear here once a session saves memory.
          </EmptyState>
        )}
      </SettingCard>
      <FilesSection repo={repo} />
    </SettingsPanel>
  );
}

const styles = stylex.create({
  spaced: {
    marginBottom: space.s12,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  diff: {
    margin: 0,
    maxHeight: settingsSize.diffWell,
    overflow: "auto",
    borderRadius: radius.card,
    backgroundColor: "var(--code-well)",
    padding: space.s12,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: "var(--code-well-ink)",
    ["cornerShape"]: corner.squircle,
  },
  diffLine: {
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
  },
  diffAdd: {
    color: color.green,
  },
  diffRemove: {
    color: color.red,
  },
  diffMeta: {
    color: color.dim,
  },
  commit: {
    borderBottomStyle: {
      default: "solid",
      ":last-child": "solid",
    },
    borderBottomWidth: {
      default: stroke.hairline,
      ":last-child": 0,
    },
    borderColor: color.line,
    paddingInline: space.s20,
    paddingBlock: space.s12,
  },
  commitRow: {
    display: "flex",
    alignItems: {
      default: "flex-start",
      [media.phone]: "stretch",
    },
    gap: space.s12,
    flexDirection: {
      default: null,
      [media.phone]: "column",
    },
  },
  commitToggle: {
    marginInline: `-${space.s8}`,
    flex: 1,
    gap: space.s8,
    paddingBlock: space.s4,
  },
  chevron: {
    marginTop: space.s4,
    flexShrink: 0,
    color: color.faint,
    transitionProperty: "transform, translate, scale, rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevronOpen: {
    rotate: "90deg",
  },
  grow: {
    minWidth: 0,
    flex: 1,
  },
  commitTitle: {
    lineHeight: leading.title,
    display: "block",
    fontSize: text.itemTitle,
    overflowWrap: "break-word",
    color: color.fg,
  },
  commitMeta: {
    marginTop: space.s2,
    display: "block",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  mono: {
    fontFamily: font.mono,
  },
  commitActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  change: {
    marginTop: space.s12,
  },
  loading: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  cardTitle: {
    lineHeight: leading.title,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  cardCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    margin: 0,
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  remoteForm: {
    marginTop: space.s12,
    display: "flex",
    alignItems: {
      default: "flex-end",
      [media.phone]: "stretch",
    },
    gap: space.s8,
    flexDirection: {
      default: null,
      [media.phone]: "column",
    },
  },
  remoteMeta: {
    marginTop: space.s12,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  remoteNote: {
    marginTop: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  filesHead: {
    display: "flex",
    alignItems: {
      default: "center",
      [media.phone]: "stretch",
    },
    justifyContent: "space-between",
    gap: space.s12,
    flexDirection: {
      default: null,
      [media.phone]: "column",
    },
  },
  file: {
    margin: 0,
    marginTop: space.s12,
    maxHeight: settingsSize.fileWell,
    overflow: "auto",
    borderRadius: radius.card,
    backgroundColor: "var(--code-well)",
    padding: space.s12,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: "var(--code-well-ink)",
    ["cornerShape"]: corner.squircle,
  },
  intro: {
    marginBottom: space.s12,
    paddingInline: space.s20,
  },
});
