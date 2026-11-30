import { useState, type ReactNode } from "react";
import { useSessionGitResource } from "../../hooks/useApiResources";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import { relativeTime } from "../../lib/api";
import { cachedRepos } from "../../lib/repo-cache";
import { HIDDEN_BESIDE_TABS } from "../../lib/session-viewer-classes";
import { useSessionRecords } from "../../lib/session-records";
import { startedSessionsFrom } from "../../lib/session-threads";
import { openThreadTab } from "../../lib/thread-tabs";
import { fullTime } from "../../lib/time";
import type { SessionUsage, UnifiedSession } from "../../lib/types";
import { fmtTokens, fmtUsd, totalTokens } from "../../lib/usage-format";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { HeaderTitleButton } from "../../ui/header-title-button";
import { Textarea } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { OverflowFadeText } from "../../ui/overflow-fade-text";
import { Popover } from "../../ui/popover";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconBranches,
  IconClock,
  IconDollarCircle,
  IconGitMerge,
  IconRepo,
  IconTokens,
} from "../icons";
import { ThreadCardSummary } from "../threads/ThreadCards";

/**
 * The header title as a button: a click opens a card with the whole name and
 * the workspace's facts (repository, age, spend, branches), so a long title is
 * readable and the facts that used to need the side panel are one click away.
 * Rename moved into the card's pencil; double-click still renames directly.
 *
 * Desktop only: on a phone this row is hidden and the title pill opens the
 * session info page instead. In the new layout the tabs name what is open, so
 * the whole button steps aside and the facts ride the sidebar row's hover
 * card (WsDetails in components/sidebar/HoverCards.tsx).
 */
export function WorkspaceTitlePopover({
  session,
  leading,
  repoControl,
  title,
  sessions,
  canRename,
  renameLabel,
  onRename,
  onRenameTo,
}: {
  session: UnifiedSession;
  /** The repo tile (or repo-less mark) drawn inside the title button. */
  leading?: ReactNode;
  /** The repo switch/attach menu, shown as the Repository value. */
  repoControl?: ReactNode;
  title: string;
  /** Whose cost, tokens and age the card totals: the workspace's sessions,
   *  or just this one for a worker or a workspace-less session. */
  sessions: UnifiedSession[];
  canRename: boolean;
  renameLabel: string;
  onRename: () => void;
  onRenameTo?: (title: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // The card's title edits in place: hover shows it is a field, a click
  // turns it into one. Its own draft, so the header's inline rename input
  // does not open behind the card.
  const [draft, setDraft] = useState<string | null>(null);
  const editable = canRename && Boolean(onRenameTo);
  const commit = () => {
    if (draft !== null && draft.trim() && draft.trim() !== title)
      onRenameTo?.(draft);
    setDraft(null);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) commit();
        setOpen(next);
      }}
    >
      {/* The slot carries the hide-beside-tabs hook, so the title keeps
          its own look. */}
      <span className={cn("flex min-w-0", HIDDEN_BESIDE_TABS)}>
        <Popover.Trigger
          render={
            <HeaderTitleButton
              aria-label={title}
              onDoubleClick={
                canRename
                  ? () => {
                      setOpen(false);
                      onRename();
                    }
                  : undefined
              }
            />
          }
        >
          {leading}
          <OverflowFadeText>{title}</OverflowFadeText>
        </Popover.Trigger>
      </span>
      <Popover.Popup
        side="bottom"
        align="start"
        sideOffset={8}
        alignOffset={-6}
        elevation="lg"
        initialFocus
        aria-label="Workspace details"
        // Less at the bottom: the last row's 32px box already leaves ~7px
        // under its text, so pb-2.5 lands the gap level with the top's 16px.
        className="w-[min(340px,calc(100vw-24px))] p-4 pb-2.5"
      >
        {draft !== null ? (
          <Textarea
            size="inline"
            aria-label={renameLabel}
            className={cn(CARD_TITLE, "block w-full")}
            rows={1}
            value={draft}
            autoFocus
            onFocus={(event) => event.target.select()}
            onChange={(event) =>
              setDraft(event.target.value.replace(/\n/g, " "))
            }
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setDraft(null);
              }
            }}
          />
        ) : editable ? (
          <h2 className="m-0">
            <ListRow
              title={renameLabel}
              aria-label={`${title}. ${renameLabel}`}
              className={cn(CARD_TITLE, "block cursor-text")}
              onClick={() => setDraft(title)}
            >
              {title}
            </ListRow>
          </h2>
        ) : (
          <h2 className={cn(CARD_TITLE, "m-0")}>{title}</h2>
        )}
        <WorkspaceFacts
          session={session}
          sessions={sessions}
          repoControl={repoControl}
          active={open}
          className="mt-3"
          onOpenSession={() => setOpen(false)}
        />
      </Popover.Popup>
    </Popover.Root>
  );
}

/**
 * The workspace's facts (repository, age, spend, branches), shared by the
 * title card and, in the new layout, the sidebar workspace row's hover card.
 * The hover card is `compact`: the row already shows its age, spend lives in
 * the usage views, and the branch and its target share one row.
 */
export function WorkspaceFacts({
  session,
  sessions,
  startedFrom,
  repoControl,
  active,
  compact = false,
  className,
  onOpenSession,
}: {
  session: UnifiedSession;
  /** Whose cost, tokens and age to total. */
  sessions: UnifiedSession[];
  /** Whose started sessions to list: `session` alone by default. */
  startedFrom?: readonly string[];
  /** The repo switch/attach menu, shown as the Repository value. */
  repoControl?: ReactNode;
  /** Whether the surface is open: the target branch is fetched only then. */
  active: boolean;
  /** Repository, branch and what started here only. */
  compact?: boolean;
  className?: string;
  /** Close the surface when one of the started sessions opens. */
  onOpenSession?: () => void;
}) {
  const navigation = useNavigation();
  const phone = useIsPhone();
  const started = startedSessionsFrom(
    useSessionRecords(),
    startedFrom ?? [session.id],
  );
  const repoId = !session.repoLess && !session.desk ? session.repo : undefined;
  const repo = repoId
    ? cachedRepos().find((info) => info.id === repoId)
    : undefined;
  // Fetched on open only: the header renders on every session switch, and the
  // target branch is the one fact here that needs a request. SWR shares the
  // answer with the side panel's git status.
  const git = useSessionGitResource(session.id, repoId, {
    enabled: active && Boolean(repoId && session.worktreeDir),
  }).data;

  // The open session is hydrated and fresher than its list row.
  const rows = sessions.some((s) => s.id === session.id)
    ? sessions.map((s) => (s.id === session.id ? session : s))
    : [session, ...sessions];
  const usages = rows
    .map((s) => s.usage)
    .filter((usage): usage is SessionUsage => Boolean(usage));
  const cost = usages.reduce((sum, usage) => sum + (usage.costUsd ?? 0), 0);
  const tokens = usages.reduce((sum, usage) => sum + totalTokens(usage), 0);
  const created = rows
    .map((s) => s.createdAt)
    .filter(Boolean)
    .sort()[0];
  const branch = session.branch;
  const target = git?.baseBranch || repo?.defaultBranch;
  const scope =
    rows.length > 1 ? `Across ${rows.length} sessions` : "This session";
  // Nothing to list (a repo-less chat that started nothing): no section, so
  // the caller's divider does not end the card on an empty band.
  const hasFacts = compact
    ? Boolean(repoId || branch)
    : Boolean(repoId || created || usages.length > 0 || branch);
  if (!hasFacts && started.length === 0) return null;

  return (
    <div className={className}>
      <dl className="m-0 flex flex-col">
        {repoId && (
          <Fact icon={<IconRepo size={20} />} label="Repository">
            <span className="flex min-w-0 items-center gap-1">
              {repoControl ?? (
                <span className="truncate">{repo?.label || repoId}</span>
              )}
              {repo?.ghRepo && (
                <Button
                  variant="quiet"
                  size="sm"
                  icon={<IconArrowUpRight size={20} />}
                  // The 44px phone target overhangs the 32px fact row
                  // instead of growing it past its neighbours.
                  className="-mr-1 flex-none phone:-my-1.5"
                  render={
                    <a
                      href={`https://github.com/${repo.ghRepo}`}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                  aria-label={`Open ${repo.ghRepo} on GitHub`}
                  title={`Open ${repo.ghRepo} on GitHub`}
                />
              )}
            </span>
          </Fact>
        )}
        {compact && branch && (
          <Fact icon={<IconBranches size={20} />} label="Branch">
            <span
              className="flex min-w-0 items-center gap-1 text-dim"
              title={target ? `${branch} into ${target}` : branch}
            >
              <span className="truncate">{branch}</span>
              {target && (
                <>
                  <IconArrowRight
                    size={16}
                    dense
                    className="flex-none text-faint"
                  />
                  <span className="flex-none">{target}</span>
                </>
              )}
            </span>
          </Fact>
        )}
        {!compact && created && (
          <Fact icon={<IconClock size={20} />} label="Created">
            <span title={fullTime(created)}>{relativeTime(created)}</span>
          </Fact>
        )}
        {!compact && usages.length > 0 && (
          <>
            <Fact icon={<IconDollarCircle size={20} />} label="Agent cost">
              <span title={scope}>{fmtUsd(cost)}</span>
            </Fact>
            <Fact icon={<IconTokens size={20} />} label="Tokens">
              <span title={scope}>{fmtTokens(tokens)}</span>
            </Fact>
          </>
        )}
      </dl>
      {!compact && branch && (
        <>
          <div className="my-3 h-px bg-line" />
          <dl className="m-0 flex flex-col">
            <Fact icon={<IconBranches size={20} />} label="Branch">
              <span className="truncate text-dim" title={branch}>
                {branch}
              </span>
            </Fact>
            {target && (
              <Fact icon={<IconGitMerge size={20} />} label="Target branch">
                <span className="truncate text-dim" title={target}>
                  {target}
                </span>
              </Fact>
            )}
          </dl>
        </>
      )}
      {started.length > 0 && (
        <>
          <div className="my-3 h-px bg-line" />
          <div className="mb-1 text-meta text-faint">Started here</div>
          <div className="-mx-2 flex flex-col">
            {started.slice(0, STARTED_SHOWN).map((thread) => (
              <ListRow
                key={thread.id}
                className="items-center gap-3 rounded-lg px-2 py-1.5 font-sans hover:bg-hover"
                aria-label={`Open ${thread.title}`}
                onClick={() => {
                  onOpenSession?.();
                  // A tab of its own beside this one on desktop.
                  if (!phone) openThreadTab(thread.id);
                  navigation.openSession(thread.id);
                }}
              >
                <ThreadCardSummary thread={thread} />
              </ListRow>
            ))}
          </div>
          {started.length > STARTED_SHOWN && (
            <div className="mt-1 text-meta text-faint">
              {started.length - STARTED_SHOWN} more in Threads
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Started sessions the card lists before it counts the rest. */
const STARTED_SHOWN = 5;

/** The card's title, read or edited: the same box either way, so the text
 *  does not move when the field opens. Pulled out by its own padding so the
 *  words stay aligned with the rows under them. */
const CARD_TITLE =
  "-mx-1.5 -my-1 rounded-md border-0 px-1.5 py-1 font-[inherit] text-body font-medium text-fg [overflow-wrap:anywhere] [field-sizing:content]";

function Fact({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center gap-4 text-label">
      <dt className="flex flex-none items-center gap-2.5 text-dim">
        <span className="flex text-faint">{icon}</span>
        {label}
      </dt>
      <dd className="m-0 ml-auto flex min-w-0 justify-end tabular-nums text-fg">
        {children}
      </dd>
    </div>
  );
}
