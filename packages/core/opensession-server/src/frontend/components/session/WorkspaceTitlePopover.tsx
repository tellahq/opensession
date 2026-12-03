import { useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { useSessionGitResource } from "../../hooks/useApiResources";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import { relativeTime } from "../../lib/api";
import { cachedRepos } from "../../lib/repo-cache";
import { HIDDEN_BESIDE_TABS } from "../../lib/session-viewer-classes";
import { useSessionRecords } from "../../lib/session-records";
import { startedSessionsFrom } from "../../lib/session-threads";
import { titleCardScale } from "../../lib/transcript.stylex";
import { stepRow } from "../../lib/transcript-rows";
import { openThreadTab } from "../../lib/thread-tabs";
import { fullTime } from "../../lib/time";
import type { SessionUsage, UnifiedSession } from "../../lib/types";
import { fmtTokens, fmtUsd, totalTokens } from "../../lib/usage-format";
import { cn } from "../../ui/cn";
import { HeaderTitleButton } from "../../ui/header-title-button";
import { Textarea } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { OverflowFadeText } from "../../ui/overflow-fade-text";
import { Popover } from "../../ui/popover";
import {
  IconArrowRight,
  IconBranches,
  IconClock,
  IconDollarCircle,
  IconGitMerge,
  IconRepo,
  IconTokens,
} from "../icons";
import { ThreadCardSummary } from "../threads/ThreadCards";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";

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
      <span
        className={cn(stylex.props(styles.slot).className, HIDDEN_BESIDE_TABS)}
      >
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
        xstyle={styles.card}
      >
        {draft !== null ? (
          <Textarea
            size="inline"
            aria-label={renameLabel}
            xstyle={[styles.cardTitle, styles.titleField]}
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
          <h2 {...stylex.props(styles.heading)}>
            <ListRow
              variant="bare"
              title={renameLabel}
              aria-label={`${title}. ${renameLabel}`}
              {...stepRow(styles.plainRow, styles.cardTitle, styles.titleRow)}
              onClick={() => setDraft(title)}
            >
              {title}
            </ListRow>
          </h2>
        ) : (
          <h2 {...stylex.props(styles.cardTitle, styles.heading)}>{title}</h2>
        )}
        <WorkspaceFacts
          session={session}
          sessions={sessions}
          repoControl={repoControl}
          active={open}
          className={stylex.props(styles.facts).className}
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

  // The hover card's one quiet line: `repo ⌄ · branch → target`, no labels.
  // The repo name is the switch/attach menu itself, so it stays reachable.
  const line = compact && (repoId || branch) && (
    <div {...stylex.props(styles.line)}>
      {repoId &&
        (repoControl ? (
          <span {...stylex.props(styles.lineRepo)}>{repoControl}</span>
        ) : (
          <span {...stylex.props(styles.truncate, styles.lineRepoText)}>
            {repo?.label || repoId}
          </span>
        ))}
      {repoId && branch && (
        <span aria-hidden="true" {...stylex.props(styles.fixed, styles.faint)}>
          ·
        </span>
      )}
      {branch && (
        <span
          {...stylex.props(styles.value)}
          title={target ? `${branch} into ${target}` : branch}
        >
          <span {...stylex.props(styles.truncate)}>{branch}</span>
          {target && (
            <>
              <IconArrowRight
                size={16}
                dense
                {...stylex.props(styles.fixed, styles.faint)}
              />
              <span {...stylex.props(styles.fixed)}>{target}</span>
            </>
          )}
        </span>
      )}
    </div>
  );

  return (
    <div className={className}>
      {line}
      {!compact && (
        <dl {...stylex.props(styles.list)}>
          {repoId && (
            <Fact icon={<IconRepo size={20} />} label="Repository">
              <span {...stylex.props(styles.value)}>
                {repoControl ?? (
                  <span {...stylex.props(styles.truncate)}>
                    {repo?.label || repoId}
                  </span>
                )}
              </span>
            </Fact>
          )}
          {created && (
            <Fact icon={<IconClock size={20} />} label="Created">
              <span title={fullTime(created)}>{relativeTime(created)}</span>
            </Fact>
          )}
          {usages.length > 0 && (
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
      )}
      {!compact && branch && (
        <>
          <div {...stylex.props(styles.divider)} />
          <dl {...stylex.props(styles.list)}>
            <Fact icon={<IconBranches size={20} />} label="Branch">
              <span
                {...stylex.props(styles.truncate, styles.dim)}
                title={branch}
              >
                {branch}
              </span>
            </Fact>
            {target && (
              <Fact icon={<IconGitMerge size={20} />} label="Target branch">
                <span
                  {...stylex.props(styles.truncate, styles.dim)}
                  title={target}
                >
                  {target}
                </span>
              </Fact>
            )}
          </dl>
        </>
      )}
      {started.length > 0 && (
        <>
          <div {...stylex.props(styles.divider)} />
          <div {...stylex.props(styles.note, styles.noteAbove)}>
            Started here
          </div>
          <div {...stylex.props(styles.started)}>
            {started.slice(0, STARTED_SHOWN).map((thread) => (
              <ListRow
                key={thread.id}
                variant="bare"
                {...stepRow(styles.plainRow, styles.startedRow)}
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
            <div {...stylex.props(styles.note, styles.noteBelow)}>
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
    <div {...stylex.props(styles.fact)}>
      <dt {...stylex.props(styles.factLabel)}>
        <span {...stylex.props(styles.factIcon)}>{icon}</span>
        {label}
      </dt>
      <dd {...stylex.props(styles.factValue)}>{children}</dd>
    </div>
  );
}

const styles = stylex.create({
  slot: { display: "flex", minWidth: 0 },
  // Less at the bottom: the last row's 32px box already leaves ~7px under
  // its text, so 10px lands the gap level with the top's 16px.
  card: {
    width: titleCardScale.width,
    padding: space.s16,
    paddingBottom: space.s10,
  },
  heading: { margin: 0 },
  /** The card's title, read or edited: the same box either way, so the text
   *  does not move when the field opens. Pulled out by its own padding so
   *  the words stay aligned with the rows under them. */
  cardTitle: {
    marginInline: `-${space.s6}`,
    marginBlock: `-${space.s4}`,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: 0,
    paddingInline: space.s6,
    paddingBlock: space.s4,
    fontFamily: "inherit",
    fontSize: text.body,
    fontWeight: weight.medium,
    overflowWrap: "anywhere",
    color: color.fg,
    fieldSizing: "content",
  },
  titleField: { display: "block", width: "100%" },
  titleRow: { display: "block", cursor: "text" },
  /** ListRow's plain look, which the step row family composes on. */
  plainRow: {
    gap: space.s10,
    borderRadius: radius.md,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  facts: { marginTop: space.s12 },
  list: { margin: 0, display: "flex", flexDirection: "column" },
  // The hover card's `repo ⌄ · branch → target`: one quiet line in the
  // dim ink, the branch giving way first when it runs long.
  line: {
    display: "flex",
    minWidth: 0,
    minHeight: controlHeight.sm,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  // The repo keeps its whole name up to half the line; the branch truncates.
  lineRepo: { display: "flex", flexShrink: 0, minWidth: 0, maxWidth: "50%" },
  lineRepoText: { flexShrink: 0, maxWidth: "50%" },
  value: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  dim: { color: color.dim },
  faint: { color: color.faint },
  fixed: { flex: "none" },
  divider: {
    marginBlock: space.s12,
    height: stroke.hairline,
    backgroundColor: color.line,
  },
  note: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  noteAbove: { marginBottom: space.s4 },
  noteBelow: { marginTop: space.s4 },
  started: {
    marginInline: `-${space.s8}`,
    display: "flex",
    flexDirection: "column",
  },
  startedRow: {
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.lg,
    fontFamily: "var(--sans)",
  },
  fact: {
    display: "flex",
    minHeight: controlHeight.md,
    alignItems: "center",
    gap: space.s16,
    fontSize: text.label,
  },
  factLabel: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s10,
    color: color.dim,
  },
  factIcon: { display: "flex", color: color.faint },
  factValue: {
    margin: 0,
    marginLeft: "auto",
    display: "flex",
    minWidth: 0,
    justifyContent: "flex-end",
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
  },
});
