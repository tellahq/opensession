import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { UnifiedSession } from "../lib/types";
import {
  fetchRecentCommits,
  fetchRecentPrs,
  type RecentCommit,
  type RecentPr,
} from "../lib/api";
import {
  buildWorktreeRows,
  compactAge,
  compactDiff,
  dateGroup,
  personLabel,
} from "../lib/pr-rows";
import {
  buildFeedRows,
  DIFF_BLOCKS,
  diffBlocks,
  type FeedOwner,
  type FeedRow,
} from "../lib/feed-rows";
import {
  FEED_DAY_LABEL,
  FEED_ROW,
  LIST_PAGE_SCROLL,
  PR_LIST,
} from "../lib/pr-list-classes";
import { RepoTile, repoLabel } from "./RepoTile";
import { useCurrentUser } from "./UserPicker";
import { usePeople } from "../lib/people";
import { UserAvatar } from "./UserAvatar";
import { presenceState, StatusDot, useTeamPresence } from "./TeamPresence";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { Button } from "../ui/button";
import { Menu } from "../ui/menu";
import { cn } from "../ui/cn";
import { IconFeed, IconRepo, IconRobot } from "./icons";
import { errorMessage } from "../lib/error-message";
import { ListRow } from "../ui/list-row";

/**
 * What the team has been shipping.
 *
 * The page is the feed. Its two filters stay together at the top: repo first,
 * then the team. Who shipped something is how you narrow the feed, not a
 * destination of its own. There is no per-person page to open, since
 * everything you would put on one already exists as their sidebar.
 *
 * Picking a teammate narrows this feed without reconfiguring the global
 * sidebar. A top-bar filter should update the page beneath it, not make the
 * rest of the app jump at the same time.
 *
 * The row is people, and only people. GitHub review teams used to sit at the
 * end of it, but a team is a routing rule for reviews rather than a group
 * whose work you would go and read. The sidebar's lens holds one person
 * anyway, so picking a team could not leave the sidebar anywhere sensible.
 */

interface Props {
  sessions: UnifiedSession[];
  /** Who's viewing what right now (global presence), for the face dots. */
  teamViewing?: Array<{ user: string; sessionId: string }>;
  /** The app-level title bar's actions slot. */
  headerActionsEl?: HTMLElement | null;
  /** By id, not by row: most of what the feed can open is archived, and an
   *  archived session is not in `sessions`. */
  onSelect: (sessionId: string) => void;
}

/** How far back the feed reaches, in days, and the steps "Show more" walks.
 *
 *  This used to be a flat row count, which read as "the feed only shows
 *  today" on a repo that ships a hundred times a day: the cap was spent
 *  before the first date group ended, so no amount of scrolling reached
 *  yesterday. A window is the honest unit — the list ends where the days do,
 *  and the button says how much further it can go. */
const DAY_STEPS = [3, 7, 14, 45];

/** A ceiling on rendered rows, so a very wide window can't stall the page.
 *  It sits far above a busy fortnight; the window is what normally binds. */
const RENDER_CEILING = 1500;

/** Everyone, or one person. */
type Scope = { kind: "everyone" } | { kind: "person"; key: string };

/**
 * The owner of a row, in the same 24px slot whoever they are. A teammate wears
 * their face; an automation wears a glyph in the avatar's own shape, so the
 * column reads as one column of owners rather than faces and something else.
 *
 * The repo is not here. It rode this corner for a while, which put a second
 * picture on the one mark the column exists to carry, and the repo already has
 * a place of its own beside its name on the line below.
 *
 * An automation's glyph stands on no plate. On a filled tile it was as heavy
 * as a face, so a day of docs syncs and bot merges read as a wall of grey
 * squares; bare and faint, the faces are what the eye lands on, and the
 * column still holds one mark per row.
 */
function FeedOwnerMark({ owner }: { owner: FeedOwner }) {
  if (owner.person) {
    return <UserAvatar name={owner.label} size={24} title={owner.label} />;
  }
  return (
    <span
      className="flex size-6 shrink-0 items-center justify-center text-faint"
      title={owner.label}
    >
      <IconRobot size={20} />
    </span>
  );
}

/**
 * How much a change moved: its line counts, then a five-block bar.
 *
 * The bar carries the size at a glance, so the counts beside it stay quiet:
 * a column of saturated green and red numbers on every row was louder than
 * the titles it sat beside. A side that moved no lines is left off rather
 * than written as a zero.
 */
function FeedSize({
  additions = 0,
  deletions = 0,
}: {
  additions?: number;
  deletions?: number;
}) {
  const { added, removed } = diffBlocks(additions, deletions);
  if (!added && !removed) return null;
  return (
    <span
      className="flex items-center justify-end gap-2.5 text-meta tabular-nums text-faint"
      aria-label={[
        additions ? `${additions} lines added` : "",
        deletions ? `${deletions} removed` : "",
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <span aria-hidden className="flex gap-1.5">
        {!!additions && <span>+{compactDiff(additions)}</span>}
        {!!deletions && <span>−{compactDiff(deletions)}</span>}
      </span>
      <span aria-hidden className="flex gap-0.5">
        {Array.from({ length: DIFF_BLOCKS }, (_, index) => (
          <span
            key={index}
            className={cn(
              "size-1.5 rounded-xs",
              index < added
                ? "bg-diff-add"
                : index < added + removed
                  ? "bg-diff-del"
                  : "bg-active",
            )}
          />
        ))}
      </span>
    </span>
  );
}

export function Feed({
  sessions,
  teamViewing,
  headerActionsEl,
  onSelect,
}: Props) {
  const currentUser = useCurrentUser();
  const team = useTeamPresence({ sessions, teamViewing, currentUser });
  const people = usePeople();
  const [scope, setScope] = useState<Scope>({ kind: "everyone" });
  const [showAllMembers, setShowAllMembers] = useState(false);
  // The other axis: which repo shipped it. Unlike the person scope this is
  // the page's own filter and touches nothing else, because a repo is not
  // something the sidebar can be turned to.
  const [repo, setRepo] = useState("all");

  // You first, then the team in the order `useTeamPresence` already sorted
  // them: working, then online, then whoever moved most recently.
  const chips = [...team].sort((a, b) => Number(b.isYou) - Number(a.isYou));

  const [recentPrs, setRecentPrs] = useState<RecentPr[]>([]);
  const [recentPrsLoading, setRecentPrsLoading] = useState(true);
  const [recentPrsError, setRecentPrsError] = useState<string | null>(null);
  const [personPrs, setPersonPrs] = useState<RecentPr[]>([]);
  const [personPrsLoading, setPersonPrsLoading] = useState(false);
  const [personPrsError, setPersonPrsError] = useState<string | null>(null);

  // Mark the request in flight before changing scope, rather than waiting for
  // the next effect, so the first filtered paint cannot make the same false
  // empty-state claim.
  const pick = (next: Scope) => {
    setPersonPrs([]);
    setPersonPrsLoading(next.kind === "person");
    setPersonPrsError(null);
    setScope(next);
  };
  // Repos that ship without pull requests — Open Session's own — say what
  // they shipped in commits instead, and land in the same list.
  const [commits, setCommits] = useState<RecentCommit[]>([]);
  const [commitsError, setCommitsError] = useState<string | null>(null);
  // How far back the list currently reaches. "Show more" walks it out, and
  // the server answers with the window it could actually serve, so a step
  // that hits the end of the readable history stops offering another one.
  const [days, setDays] = useState(DAY_STEPS[0]);
  const [hasOlder, setHasOlder] = useState(true);
  // Start in flight. Effects run after the first paint, so initializing this
  // false briefly made a full feed claim it was empty before either request
  // had even started.
  const [widening, setWidening] = useState(true);
  useEffect(() => {
    let active = true;
    setRecentPrsError(null);
    fetchRecentPrs(undefined, { days })
      .then((prs) => active && setRecentPrs(prs))
      .catch((cause: unknown) => {
        if (active)
          setRecentPrsError(
            errorMessage(cause, "Could not load pull requests"),
          );
      })
      .finally(() => active && setRecentPrsLoading(false));
    return () => {
      active = false;
    };
  }, [days]);
  useEffect(() => {
    let active = true;
    setWidening(true);
    setCommitsError(null);
    fetchRecentCommits(days)
      .then((page) => {
        if (!active) return;
        setCommits(page.commits);
        setHasOlder(page.hasMore);
      })
      .catch((cause: unknown) => {
        if (active)
          setCommitsError(errorMessage(cause, "Could not load commits"));
      })
      .finally(() => active && setWidening(false));
    return () => {
      active = false;
    };
  }, [days]);
  // One person's own merges, on top of the global list: that list is capped
  // across the whole team, so a quiet fortnight would drop someone out of
  // their own feed.
  const scopedPerson = scope.kind === "person" ? scope.key : null;
  useEffect(() => {
    if (!scopedPerson) {
      setPersonPrs([]);
      setPersonPrsLoading(false);
      return;
    }
    let active = true;
    setPersonPrs([]);
    setPersonPrsLoading(true);
    setPersonPrsError(null);
    fetchRecentPrs(scopedPerson)
      .then((prs) => active && setPersonPrs(prs))
      .catch((cause: unknown) => {
        if (active)
          setPersonPrsError(
            errorMessage(cause, "Could not load this person's pull requests"),
          );
      })
      .finally(() => active && setPersonPrsLoading(false));
    return () => {
      active = false;
    };
  }, [scopedPerson]);

  const inScope = (person: string | null) =>
    scope.kind === "everyone" || person === scope.key;
  const prs = new Map(recentPrs.map((pr) => [pr.url, pr]));
  for (const pr of personPrs) prs.set(pr.url, pr);
  const merged = buildWorktreeRows([...prs.values()], sessions).filter(
    (row) => row.state === "MERGED",
  );
  // The repo list comes from everything shipped, not from what the current
  // scopes leave: a repo has to stay pickable while you are looking at a
  // person who has not touched it, or the control drops the option you were
  // about to use.
  // A row's person is whoever owns the session behind it, which is an
  // automation as often as a teammate. The roster decides which, so an
  // automation is named rather than given a face.
  const teammates = new Set(people.map((p) => p.name.toLowerCase()));
  const allShipped = buildFeedRows(merged, commits, (key) =>
    teammates.has(key),
  );
  const repoOptions = [
    ...new Set(allShipped.map((row) => row.repo).filter(Boolean)),
  ].sort();
  const scoped = allShipped.filter(
    (row) => inScope(row.person) && (repo === "all" || row.repo === repo),
  );
  // One horizon for the whole list. Commits arrive already windowed, but
  // merged PRs come from a cache that reaches much further back, so without
  // this the page runs a few days of commits and then a month of pull
  // requests under date headings that read as the team having stopped
  // committing. "Show more" moves the horizon, and both sides move with it.
  const cutoff = Date.now() - days * 86_400_000;
  const shipped = scoped.filter(
    (row) => new Date(row.shippedAt).getTime() >= cutoff,
  );
  const groups = new Map<string, FeedRow[]>();
  for (const row of shipped.slice(0, RENDER_CEILING)) {
    const label = dateGroup(row.shippedAt);
    groups.set(label, [...(groups.get(label) || []), row]);
  }
  const dayGroups = [...groups.entries()];

  // The next step out, offered while either side of the list still has
  // something older to show: commits the server is holding back, or merged
  // PRs the horizon is currently cutting off.
  const nextStep = DAY_STEPS.find((step) => step > days);
  const canWiden = !!nextStep && (hasOlder || scoped.length > shipped.length);

  const scopeName = scope.kind === "person" ? personLabel(scope.key) : null;
  const showRepoMarks = repo === "all" && repoOptions.length > 1;
  const visibleMembers = showAllMembers ? chips : chips.slice(0, 5);
  const hiddenMemberCount = chips.length - visibleMembers.length;
  const renderMemberPicker = () => (
    <div
      className="flex shrink-0 items-center gap-px"
      aria-label="Filter feed by person"
    >
      {visibleMembers.map((member) => {
        const selected = scope.kind === "person" && scope.key === member.key;
        return (
          <ListRow
            variant="bare"
            key={member.key}
            type="button"
            className={cn(
              "focus-ring flex min-h-8 shrink-0 items-center gap-1 rounded-md p-1 text-supporting font-medium text-fg transition-[background-color,color,scale] duration-micro ease-standard hover:bg-hover active:scale-press phone:min-h-11 motion-reduce:transform-none",
              selected && "bg-selected pr-1.5 font-semibold hover:bg-pressed",
            )}
            onClick={() =>
              pick(
                selected
                  ? { kind: "everyone" }
                  : { kind: "person", key: member.key },
              )
            }
            aria-pressed={selected}
            aria-label={
              selected ? "Show everyone" : `Show ${member.person.name}`
            }
          >
            <span className="relative flex">
              <UserAvatar name={member.person.name} size={24} edge={false} />
              <StatusDot
                state={presenceState(member)}
                ring="var(--bg-surface)"
              />
            </span>
            <span
              aria-hidden={!selected}
              className={cn(
                "grid min-w-0 transition-[grid-template-columns,opacity] duration-standard ease-standard motion-reduce:transition-none",
                selected
                  ? "grid-cols-[1fr] opacity-100"
                  : "grid-cols-[0fr] opacity-0",
              )}
            >
              <span className="min-w-0 max-w-24 overflow-hidden whitespace-nowrap">
                {member.isYou ? "You" : personLabel(member.key)}
              </span>
            </span>
          </ListRow>
        );
      })}
      {hiddenMemberCount > 0 && (
        <ListRow
          variant="bare"
          type="button"
          className="focus-ring flex min-h-8 shrink-0 items-center justify-center rounded-md p-1 hover:bg-hover phone:min-h-11"
          onClick={() => setShowAllMembers(true)}
          aria-label={`Show ${hiddenMemberCount} more people`}
        >
          <span className="flex size-6 items-center justify-center rounded-md bg-active text-supporting font-semibold text-dim">
            +{hiddenMemberCount}
          </span>
        </ListRow>
      )}
    </div>
  );
  const renderRepoPicker = (align: "start" | "end") => (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            icon={<IconRepo size={20} />}
            caret
            className="shrink-0"
          >
            <span className="max-w-40 truncate">
              {repo === "all" ? "In all repos" : `In ${repoLabel(repo)}`}
            </span>
          </Button>
        }
      />
      <Menu.Popup align={align}>
        <Menu.RadioGroup
          value={repo}
          onValueChange={(value) => setRepo(String(value))}
        >
          <Menu.RadioItem value="all" closeOnClick>
            {/* Sized to the tiles below so every label shares one edge. */}
            <span className="size-4.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">All repos</span>
            <Menu.Check on={repo === "all"} />
          </Menu.RadioItem>
          {repoOptions.map((name) => (
            <Menu.RadioItem key={name} value={name} closeOnClick>
              <RepoTile name={name} size={18} />
              <span className="min-w-0 flex-1 truncate">{repoLabel(name)}</span>
              <Menu.Check on={repo === name} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
  const feedLoading =
    recentPrs.length === 0 &&
    commits.length === 0 &&
    (recentPrsLoading || widening);
  const filteredFeedLoading =
    dayGroups.length === 0 && (widening || personPrsLoading);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-surface">
      {headerActionsEl &&
        (repoOptions.length > 1 || team.length > 0) &&
        createPortal(
          <div className="flex min-w-0 items-center gap-1 phone:hidden">
            {repoOptions.length > 1 && renderRepoPicker("end")}
            {team.length > 0 && renderMemberPicker()}
          </div>,
          headerActionsEl,
        )}
      <div data-page-scroll className={LIST_PAGE_SCROLL}>
        <div className="mx-auto w-full max-w-page-wide px-6 pb-12 pt-6 phone:px-4 phone:pb-12 phone:pt-[calc(var(--header-h)+18px)]">
          {(repoOptions.length > 1 || team.length > 0) && (
            <div className="mb-5 hidden min-w-0 items-center gap-1 overflow-x-auto phone:flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {repoOptions.length > 1 && renderRepoPicker("start")}
              {team.length > 0 && renderMemberPicker()}
            </div>
          )}
          {recentPrsError && (
            <InlineAlert
              className="mb-3"
              onDismiss={() => setRecentPrsError(null)}
            >
              {recentPrsError}
            </InlineAlert>
          )}
          {commitsError && (
            <InlineAlert
              className="mb-3"
              onDismiss={() => setCommitsError(null)}
            >
              {commitsError}
            </InlineAlert>
          )}
          {personPrsError && (
            <InlineAlert
              className="mb-3"
              onDismiss={() => setPersonPrsError(null)}
            >
              {personPrsError}
            </InlineAlert>
          )}
          {feedLoading ? (
            <ListSkeleton
              variant="bare"
              rows={6}
              label="Loading feed"
              className={PR_LIST}
              rowClassName="py-4"
            />
          ) : recentPrs.length === 0 && commits.length === 0 ? (
            <EmptyState
              placement="page"
              icon={<IconFeed size={22} />}
              title="Nothing yet"
            >
              Work shows up here as the team ships it.
            </EmptyState>
          ) : (
            <>
              {/* No "Shipped" heading over the list. The page is already
						    called Feed and everything on it has shipped, so the day is
						    the first heading, and a picked teammate is named by their
						    own chip in the filter row rather than by a title. */}
              {filteredFeedLoading ? (
                <ListSkeleton
                  variant="bare"
                  rows={6}
                  label="Loading feed"
                  className={PR_LIST}
                  rowClassName="py-4"
                />
              ) : dayGroups.length === 0 ? (
                // A picked teammate or repo with nothing shipped is an answer,
                // so the sentence names the filter that emptied it. Both are
                // on screen, so a sentence that names neither reads as "there
                // is nothing", which is the one thing it does not mean.
                <EmptyState
                  // Narrowed to a person or repo, nothing shipped is an
                  // answer to the filter rather than an empty page.
                  placement={scopeName || repo !== "all" ? "block" : "page"}
                  icon={<IconFeed size={22} />}
                  title="Nothing shipped yet"
                >
                  {scopeName && repo !== "all"
                    ? `${scopeName} hasn't shipped anything in ${repoLabel(repo)} recently.`
                    : scopeName
                      ? `${scopeName} hasn't shipped anything recently.`
                      : repo !== "all"
                        ? `Nothing has shipped in ${repoLabel(repo)} recently.`
                        : "Merged pull requests and commits show up here."}
                </EmptyState>
              ) : null}
              <div className={PR_LIST}>
                {dayGroups.map(([label, rows]) => (
                  <section key={label} className="mb-6" aria-label={label}>
                    <h4 className={FEED_DAY_LABEL}>
                      {label}
                      <span className="text-label font-medium tabular-nums text-faint">
                        {rows.length}
                      </span>
                    </h4>
                    <div>
                      {rows.map((row) => (
                        <ListRow
                          variant="bare"
                          key={row.key}
                          className={FEED_ROW}
                          onClick={() =>
                            row.sessionId
                              ? onSelect(row.sessionId)
                              : row.url &&
                                window.open(row.url, "_blank", "noopener")
                          }
                          title={[
                            repoLabel(row.repo),
                            row.ref,
                            row.owner && !row.owner.person
                              ? row.owner.label
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        >
                          {/* Who shipped it. An automation is an owner too, so
												    it gets the column rather than the repo standing in
												    for a name. The bare tile is left for the older work
												    that recorded no author at all. */}
                          {row.owner ? (
                            <FeedOwnerMark owner={row.owner} />
                          ) : (
                            <RepoTile name={row.repo} size={24} />
                          )}
                          <span className="flex min-w-0 flex-col gap-1">
                            {/* The repo rides in front of the title as its mark
													    alone, and only while the feed mixes repos: once
													    one is picked, or only one ships, the same tile on
													    every row says nothing the filter does not. */}
                            <span className="flex min-w-0 items-baseline gap-2">
                              {showRepoMarks && (
                                <RepoTile
                                  name={row.repo}
                                  size={16}
                                  className="self-center phone:hidden"
                                />
                              )}
                              <span className="truncate text-item-title font-medium leading-tight text-fg phone:line-clamp-2 phone:whitespace-normal">
                                {row.title}
                              </span>
                              {row.ref && (
                                <span
                                  // ui-audit-keep: a reference, not an action. It
                                  // waits for the pointer so a day of numbers does
                                  // not sit beside every title; the row's tooltip
                                  // names it too, and a phone shows it on the
                                  // row's second line.
                                  className="shrink-0 text-meta tabular-nums text-faint opacity-0 transition-opacity duration-micro ease-standard group-hover:opacity-100 group-focus-visible:opacity-100 phone:hidden"
                                >
                                  {row.ref}
                                </span>
                              )}
                            </span>
                            {/* The phone's second line: where it shipped and
													    when, in the space the size and age columns hold
													    on a desktop. */}
                            <span className="hidden min-w-0 items-center gap-1.5 text-meta tabular-nums text-faint phone:flex">
                              {showRepoMarks && (
                                <RepoTile name={row.repo} size={14} />
                              )}
                              <span className="truncate">
                                {[
                                  showRepoMarks ? repoLabel(row.repo) : "",
                                  row.ref,
                                  compactAge(row.shippedAt),
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                          </span>
                          <span className="phone:hidden">
                            <FeedSize
                              additions={row.additions}
                              deletions={row.deletions}
                            />
                          </span>
                          <span className="justify-self-end text-meta tabular-nums text-faint phone:hidden">
                            {compactAge(row.shippedAt)}
                          </span>
                        </ListRow>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
              {/* The end of the window, not the end of the work: the feed
						    reaches back a few days by default so the first page stays
						    cheap, and this walks it out. It goes when the server says
						    it holds nothing older, so the last page ends in the list
						    rather than in a button that would do nothing. */}
              {canWiden && (
                <div className="mt-1 flex justify-center">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => nextStep && setDays(nextStep)}
                    disabled={widening}
                  >
                    {widening ? "Loading…" : "Show more"}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
