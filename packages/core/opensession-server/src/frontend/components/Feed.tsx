import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { feedScale } from "../lib/pages.stylex";
import { focusStyles } from "../ui/focus-styles";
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
import { buildFeedRows, type FeedOwner, type FeedRow } from "../lib/feed-rows";
import {
  FEED_DAY_LABEL,
  FEED_ROW,
  FEED_ROW_ASIDE,
  FEED_ROW_BODY,
  FEED_ROW_LEAD,
  FEED_ROW_META,
  FEED_ROW_TITLE,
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
 * The owner of a row, in the same 32px slot whoever they are. A teammate wears
 * their face; an automation wears a glyph in the avatar's box, so the column
 * reads as one column of owners rather than faces and something else.
 *
 * An automation's glyph stands on no plate. On a filled tile it was as heavy
 * as a face, so a day of docs syncs and bot merges read as a wall of grey
 * squares; bare and faint, the faces are what the eye lands on. Older work
 * that recorded no author at all wears its repo's tile instead.
 */
function FeedRowLead({ row }: { row: FeedRow }) {
  const owner: FeedOwner | null = row.owner;
  return (
    <span className={FEED_ROW_LEAD} aria-hidden>
      {owner?.person ? (
        <UserAvatar name={owner.label} size={32} edge={false} />
      ) : owner ? (
        <IconRobot size={22} />
      ) : (
        <RepoTile name={row.repo} size={28} />
      )}
    </span>
  );
}

/**
 * How much a change moved, as the app writes a diffstat everywhere else:
 * "+N −M" in the diff colours, at the size of the time above it. A side that
 * moved no lines is left off rather than written as a zero.
 */
function FeedSize({
  additions = 0,
  deletions = 0,
}: {
  additions?: number;
  deletions?: number;
}) {
  if (!additions && !deletions) return null;
  return (
    <span
      {...stylex.props(styles.feedSizeRow)}
      aria-label={[
        additions ? `${additions} lines added` : "",
        deletions ? `${deletions} removed` : "",
      ]
        .filter(Boolean)
        .join(", ")}
    >
      {!!additions && (
        <span aria-hidden {...stylex.props(styles.feedSizeText)}>
          +{compactDiff(additions)}
        </span>
      )}
      {!!deletions && (
        <span aria-hidden {...stylex.props(styles.feedSizeText2)}>
          −{compactDiff(deletions)}
        </span>
      )}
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
    <div {...stylex.props(styles.feedRow)} aria-label="Filter feed by person">
      {visibleMembers.map((member) => {
        const selected = scope.kind === "person" && scope.key === member.key;
        return (
          <ListRow
            variant="bare"
            key={member.key}
            type="button"
            className={
              stylex.props(
                focusStyles.ring,
                styles.member,
                selected && styles.memberSelected,
              ).className
            }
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
            <span {...stylex.props(styles.feedRow2)}>
              <UserAvatar name={member.person.name} size={24} edge={false} />
              <StatusDot
                state={presenceState(member)}
                ring="var(--bg-surface)"
              />
            </span>
            <span
              aria-hidden={!selected}
              {...stylex.props(
                styles.memberName,
                selected ? styles.memberNameShown : styles.memberNameHidden,
              )}
            >
              <span {...stylex.props(styles.feedText)}>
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
          className={stylex.props(focusStyles.ring, styles.more).className}
          onClick={() => setShowAllMembers(true)}
          aria-label={`Show ${hiddenMemberCount} more people`}
        >
          <span {...stylex.props(styles.feedRow3)}>+{hiddenMemberCount}</span>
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
            xstyle={styles.noShrink}
          >
            <span {...stylex.props(styles.feedText2)}>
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
            <span {...stylex.props(styles.feedIcon)} />
            <span {...stylex.props(styles.feedText3)}>All repos</span>
            <Menu.Check on={repo === "all"} />
          </Menu.RadioItem>
          {repoOptions.map((name) => (
            <Menu.RadioItem key={name} value={name} closeOnClick>
              <RepoTile name={name} size={18} />
              <span {...stylex.props(styles.feedText3)}>{repoLabel(name)}</span>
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
    <div {...stylex.props(styles.feedStack)}>
      {headerActionsEl &&
        (repoOptions.length > 1 || team.length > 0) &&
        createPortal(
          <div {...stylex.props(styles.feedRow4)}>
            {repoOptions.length > 1 && renderRepoPicker("end")}
            {team.length > 0 && renderMemberPicker()}
          </div>,
          headerActionsEl,
        )}
      <div data-page-scroll className={LIST_PAGE_SCROLL}>
        <div {...stylex.props(styles.page)}>
          {(repoOptions.length > 1 || team.length > 0) && (
            <div {...stylex.props(styles.feedBox)}>
              {repoOptions.length > 1 && renderRepoPicker("start")}
              {team.length > 0 && renderMemberPicker()}
            </div>
          )}
          {recentPrsError && (
            <InlineAlert
              className={stylex.props(styles.alert).className}
              onDismiss={() => setRecentPrsError(null)}
            >
              {recentPrsError}
            </InlineAlert>
          )}
          {commitsError && (
            <InlineAlert
              className={stylex.props(styles.alert).className}
              onDismiss={() => setCommitsError(null)}
            >
              {commitsError}
            </InlineAlert>
          )}
          {personPrsError && (
            <InlineAlert
              className={stylex.props(styles.alert).className}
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
              rowClassName={stylex.props(styles.skeletonRow).className}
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
                  rowClassName={stylex.props(styles.skeletonRow).className}
                />
              ) : dayGroups.length === 0 ? (
                // A picked teammate or repo with nothing shipped is an answer,
                // so the sentence names the filter that emptied it. Both are
                // on screen, so a sentence that names neither reads as "there
                // is nothing", which is the one thing it does not mean.
                <EmptyState
                  // Narrowed to a person or repo, nothing shipped is an
                  // answer to the filter rather than an empty page.
                  placement={
                    EMPTY_PLACEMENT[
                      scopeName || repo !== "all" ? "narrowed" : "all"
                    ]
                  }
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
                  <section
                    key={label}
                    {...stylex.props(styles.feedBox2)}
                    aria-label={label}
                  >
                    <h4 className={FEED_DAY_LABEL}>
                      {label}
                      <span {...stylex.props(styles.feedText4)}>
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
                        >
                          <FeedRowLead row={row} />
                          <span className={FEED_ROW_BODY}>
                            <span className={FEED_ROW_TITLE}>{row.title}</span>
                            {/* Where it landed, then who and which change.
                                The repo only while the feed mixes repos: once
                                one is picked, or only one ships, it would say
                                on every row what the filter already does. */}
                            <span className={FEED_ROW_META}>
                              {showRepoMarks && (
                                <RepoTile name={row.repo} size={14} />
                              )}
                              <span {...stylex.props(styles.feedText5)}>
                                {[
                                  showRepoMarks ? repoLabel(row.repo) : "",
                                  row.owner?.label,
                                  row.ref,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                          </span>
                          <span className={FEED_ROW_ASIDE}>
                            <time
                              dateTime={new Date(row.shippedAt).toISOString()}
                            >
                              {compactAge(row.shippedAt)}
                            </time>
                            <FeedSize
                              additions={row.additions}
                              deletions={row.deletions}
                            />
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
                <div {...stylex.props(styles.feedRow5)}>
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

/** A filtered-out feed is an answer in the page; an empty one is the page. */
const EMPTY_PLACEMENT = { narrowed: "block", all: "page" } as const;

const styles = stylex.create({
  // Longhands, so they outrank the ghost row's own block padding.
  skeletonRow: { paddingTop: space.s16, paddingBottom: space.s16 },
  member: {
    display: "flex",
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    padding: space.s4,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
    transitionProperty: "background-color, color, scale",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    scale: { default: null, ":active": motion.pressScale },
  },
  memberSelected: {
    backgroundColor: {
      default: color.selected,
      ":hover": { default: null, [media.hover]: color.pressed },
    },
    paddingRight: space.s6,
    fontWeight: weight.strong,
  },
  // The selected person's name opens beside their face.
  memberName: {
    display: "grid",
    minWidth: 0,
    transitionProperty: {
      default: "grid-template-columns, opacity",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  memberNameShown: { gridTemplateColumns: "1fr", opacity: 1 },
  memberNameHidden: { gridTemplateColumns: "0fr", opacity: 0 },
  more: {
    display: "flex",
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    padding: space.s4,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  noShrink: { flexShrink: 0 },
  page: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageWide,
    paddingInline: { default: space.s24, [media.phone]: space.s16 },
    paddingTop: { default: space.s24, [media.phone]: feedScale.phoneTop },
    paddingBottom: space.s48,
  },
  alert: { marginBottom: space.s12 },
  feedSizeRow: {
    display: "flex",
    gap: space.s6,
  },
  feedSizeText: {
    color: "var(--diff-add)",
  },
  feedSizeText2: {
    color: "var(--diff-del)",
  },
  feedRow: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: geometry.hairline,
  },
  feedRow2: {
    position: "relative",
    display: "flex",
  },
  feedText: {
    maxWidth: geometry.emptyArtWidth,
    minWidth: 0,
    overflow: "hidden",
    whiteSpace: "nowrap",
  },
  feedRow3: {
    display: "flex",
    width: space.s24,
    height: space.s24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: color.active,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  feedText2: {
    maxWidth: feedScale.repoMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  feedIcon: {
    width: geometry.countBadgePhone,
    height: geometry.countBadgePhone,
    flexShrink: 0,
  },
  feedText3: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  feedStack: {
    display: "flex",
    minHeight: 0,
    width: "100%",
    flex: 1,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  feedRow4: {
    display: {
      default: "flex",
      [media.phone]: "none",
    },
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
  },
  feedBox: {
    marginBottom: space.s20,
    display: {
      default: "none",
      [media.phone]: "flex",
    },
    minWidth: 0,
    scrollbarWidth: "none",
    alignItems: "center",
    gap: space.s4,
    overflowX: "auto",
    "::-webkit-scrollbar": {
      display: "none",
    },
  },
  feedBox2: {
    marginBottom: space.s24,
  },
  feedText4: {
    fontSize: text.label,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
  },
  feedText5: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  feedRow5: {
    marginTop: space.s4,
    display: "flex",
    justifyContent: "center",
  },
});
