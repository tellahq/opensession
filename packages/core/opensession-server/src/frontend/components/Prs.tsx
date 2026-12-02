import React, { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { z } from "zod";
import type {
  UnifiedSession,
  WSClientMessage,
  WSServerMessage,
} from "../lib/types";
import {
  fetchHomeStats,
  fetchRecentPrs,
  type HomeStats,
  type RecentPr,
} from "../lib/api";
import { prStatusMark } from "../lib/pr-status";
import {
  expandPrRenderWindow,
  INITIAL_PR_ROWS,
  PR_ROWS_PAGE,
  visiblePrRowLimit,
} from "../lib/pr-render-window";
import {
  buildWorktreeRows,
  compactAge,
  compactDiff,
  dateGroup,
  personLabel,
  type WorktreeRow,
} from "../lib/pr-rows";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { PulseDot } from "../ui/status";
import { useIsPhone } from "../hooks/useIsPhone";
import { ResponsiveDialog } from "../ui/sheet";
import { Page } from "../ui/page";
import { toast } from "../ui/toast";
import { PrQueuePreview } from "./PrQueuePreview";
import { useCurrentUser } from "./UserPicker";
import { UserAvatar } from "./UserAvatar";
import { RepoTile, repoLabel } from "./RepoTile";
import { usePeople } from "../lib/people";
import { Menu, MenuLabel } from "../ui/menu";
import { Tooltip } from "../ui/tooltip";
import { ExpandingSearch } from "./ExpandingSearch";
import { EmptyState } from "../ui/state";
import { prListStyles } from "../lib/pr-list-classes";
import { focusStyles } from "../ui/focus-styles";
import { prScale, statsMarker } from "../lib/prs.stylex";
import {
  color,
  corner,
  geometry,
  media,
  motion,
  radius,
  space,
  stroke,
  leading,
  text,
  weight,
} from "../ui/tokens.stylex";
import {
  IconArchive,
  IconArrowDownShort,
  IconArrowUpShort,
  IconDotsHorizontal,
  IconGitMerge,
  IconPeople,
  IconPlus,
  IconPullRequest,
  IconRepo,
  IconSidebarLeft,
  IconX,
} from "./icons";

interface Props {
  sessions: UnifiedSession[];
  onSelect: (session: UnifiedSession) => void;
  send: (msg: WSClientMessage) => void;
  addHandler: (handler: (msg: WSServerMessage) => void) => () => void;
  onNewSession: () => void;
  onShowArchived: () => void;
  onOpenAnalytics?: () => void;
  /** Create or adopt the PR's workspace without leaving the preview. */
  onAddToSidebar: (pr: PrPreviewTarget) => Promise<string>;
  /** Open a PR workspace after it is already represented in the sidebar. */
  onOpenWorkspace: (workspaceId: string, pr: PrPreviewTarget) => void;
}

type PrPreviewTarget = Pick<
  WorktreeRow,
  "repo" | "branch" | "title" | "number" | "workspaceId" | "state"
>;

const compactFmt = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const fmtCompact = (n: number) => compactFmt.format(n);
const HOME_STATS_CACHE_KEY = "opensession.homeStats.v2";
const homeStatsBucketSchema = z.object({
  sessions: z.number(),
  turns: z.number(),
  errors: z.number(),
  durationMs: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number(),
});
const homeStatsSchema: z.ZodType<HomeStats> = z.object({
  today: homeStatsBucketSchema,
  week: homeStatsBucketSchema,
  completeWeek: homeStatsBucketSchema,
  priorWeek: homeStatsBucketSchema,
});

function readCachedHomeStats(): HomeStats | null {
  try {
    const parsed = homeStatsSchema.safeParse(
      JSON.parse(localStorage.getItem(HOME_STATS_CACHE_KEY) || "null"),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function cacheHomeStats(stats: HomeStats): void {
  try {
    localStorage.setItem(HOME_STATS_CACHE_KEY, JSON.stringify(stats));
  } catch {
    // Stats still render when storage is unavailable.
  }
}

function fmtAgentTime(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return `${Math.round(ms / 60_000)}m`;
  return `${hours >= 10 ? Math.round(hours) : hours.toFixed(1)}h`;
}

// Agent time over the last seven whole days against the seven before them. A
// percentage is the only shape a trend takes in one clause, and agent time is
// the field that answers "how much did we get through" without needing a
// second number beside it. Under 5% is noise at this scale, so it says so
// rather than reporting a 2% week as movement.
interface WeekTrend {
  /** Signed percentage change, or 0 when the weeks are level. */
  pct: number;
  summary: string;
}

function weekTrend(stats: HomeStats | null): WeekTrend | null {
  const now = stats?.completeWeek?.durationMs ?? 0;
  const before = stats?.priorWeek?.durationMs ?? 0;
  if (!now || !before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  if (Math.abs(pct) < 5) return { pct: 0, summary: "level with last week" };
  return {
    pct,
    summary: `${Math.abs(pct)}% ${pct > 0 ? "busier" : "quieter"} than last week`,
  };
}

function TrendDetail({ trend }: { trend: WeekTrend | null }) {
  if (!trend) return <>No week before to compare</>;
  if (trend.pct === 0) return <>Level with last week</>;
  const Arrow = trend.pct > 0 ? IconArrowUpShort : IconArrowDownShort;
  return (
    <>
      <span
        {...stylex.props(
          styles.trend,
          trend.pct > 0 ? styles.trendUp : styles.trendDown,
        )}
      >
        <Arrow size={12} dense />
        {Math.abs(trend.pct)}%
      </span>
      vs last week
    </>
  );
}

// One figure. The tile's fill is a wash of ink rather than an opaque grey, so
// it takes on whatever page it sits on: a tinted Glass panel or an accent
// stays the same hue inside the tile instead of turning into a grey block.
function OverviewTile({
  label,
  value,
  detail,
  live,
  loading,
}: {
  label: string;
  value?: string;
  detail?: React.ReactNode;
  live?: boolean;
  loading?: boolean;
}) {
  return (
    <span {...stylex.props(styles.tile)}>
      <span {...stylex.props(styles.tileLabel)}>
        <span {...stylex.props(styles.truncate)}>{label}</span>
        {live ? <PulseDot size={7} /> : null}
      </span>
      {loading ? (
        <span {...stylex.props(styles.tileSkeleton)} />
      ) : (
        <span {...stylex.props(styles.tileValue)}>{value}</span>
      )}
      <span {...stylex.props(styles.tileDetail)}>{loading ? " " : detail}</span>
    </span>
  );
}

// A compact version of Analytics' stat grid. These are the four figures that
// orient the pull-request list: what is live, what happened today, and how the
// last complete week compares. The whole row remains one route to the deeper
// breakdown rather than adding four identical stops to the tab order.
function OverviewStats({
  running,
  stats,
  onOpenAnalytics,
}: {
  running: number;
  stats: HomeStats | null;
  onOpenAnalytics?: () => void;
}) {
  const today = stats?.today;
  const week = stats?.completeWeek;
  const trend = weekTrend(stats);
  return (
    <ListRow
      onClick={onOpenAnalytics}
      title={
        today
          ? `Open Analytics · ${today.turns.toLocaleString()} turns and ${fmtCompact(today.outputTokens)} tokens out today${
              trend
                ? ` · ${fmtAgentTime(stats!.completeWeek.durationMs)} of agent time over the last 7 whole days, ${trend.summary}`
                : ""
            }`
          : "Analytics are loading"
      }
      aria-label="Open Analytics"
      aria-busy={!stats}
      variant="bare"
      {...stylex.props(styles.stats, focusStyles.ringInset, statsMarker)}
    >
      <OverviewTile
        label="Agents running"
        value={String(running)}
        detail={running > 0 ? "Working now" : "All quiet"}
        live={running > 0}
      />
      <OverviewTile
        label="Sessions today"
        value={today ? fmtCompact(today.sessions) : undefined}
        detail={today ? `${today.turns.toLocaleString()} turns` : undefined}
        loading={!today}
      />
      <OverviewTile
        label="Agent time today"
        value={today ? fmtAgentTime(today.durationMs) : undefined}
        detail={
          today ? `${fmtCompact(today.outputTokens)} tokens out` : undefined
        }
        loading={!today}
      />
      <OverviewTile
        label="Agent time this week"
        value={week ? fmtAgentTime(week.durationMs) : undefined}
        detail={<TrendDetail trend={trend} />}
        loading={!week}
      />
    </ListRow>
  );
}

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

const styles = stylex.create({
  /** The PR preview: a near-full-window plate on desktop, a whole page on a
   *  phone, both on the page's own surface. */
  previewModal: {
    height: prScale.previewHeight,
    width: prScale.previewWidth,
    maxWidth: "none",
    backgroundColor: color.page,
  },
  previewSheet: {
    top: 0,
    height: geometry.fullHeight,
    maxHeight: "none",
    borderRadius: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    backgroundColor: color.page,
    boxShadow: "none",
  },
  /** A scope trigger gives way before the CTA beside it does. */
  fit: { minWidth: 0 },
  keep: { flexShrink: 0 },
  // The day's figures: four tiles in one row on a desktop, two on a phone.
  /** The row of tiles is one route to Analytics; the tiles themselves
   *  answer its hover, so the row keeps no wash of its own. */
  stats: {
    display: "grid",
    width: "100%",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.desktop]: "repeat(4, minmax(0, 1fr))",
    },
    alignItems: "stretch",
    gap: { default: space.s12, [media.narrow]: space.s8 },
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    textAlign: "left",
    fontVariantNumeric: "tabular-nums",
    backgroundColor: color.transparent,
  },
  /** A wash of ink rather than an opaque grey, so a tinted Glass panel or
   *  an accent keeps its hue inside the tile. */
  tile: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.hover,
      [stylex.when.ancestor(":hover", statsMarker)]: {
        default: color.hover,
        [media.hover]: color.pressed,
      },
    },
    paddingInline: { default: space.s20, [media.narrow]: space.s16 },
    paddingBlock: space.s16,
    transitionProperty: "background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  tileLabel: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  tileSkeleton: {
    marginTop: space.s10,
    display: "block",
    height: prScale.statSkeletonHeight,
    width: prScale.statSkeleton,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.pressed,
    animationName: { default: pulse, [media.reducedMotion]: "none" },
    animationDuration: motion.breath,
    animationTimingFunction: motion.breathEase,
    animationIterationCount: "infinite",
  },
  tileValue: {
    marginTop: space.s6,
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.stat,
    lineHeight: prScale.statLine,
    letterSpacing: prScale.statTracking,
    fontWeight: weight.title,
    color: color.fg,
  },
  tileDetail: {
    marginTop: space.s4,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  trend: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    fontWeight: weight.medium,
  },
  trendUp: { color: color.green },
  trendDown: { color: color.dim },
  statsGap: { marginBottom: { default: space.s24, [media.narrow]: space.s16 } },
  controls: {
    marginLeft: "auto",
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  scopeLabel: {
    maxWidth: prScale.scopeLabel,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  /** Sized to the faces and tiles below so every label shares one edge. */
  menuSpacer: {
    width: prScale.menuMark,
    height: prScale.menuMark,
    flexShrink: 0,
  },
  section: { marginBottom: space.s32 },
  sectionCount: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
  group: { marginBottom: space.s20 },
  groupCount: { fontWeight: weight.medium },
  rowMark: { display: "flex", alignItems: "center" },
  dim: { color: color.dim },
  rowTitleLine: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  rowTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    lineHeight: leading.tight,
    color: color.fg,
  },
  rowNumber: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  rowDiff: {
    display: { default: null, [media.phone]: "none" },
    justifySelf: "end",
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  added: { color: color.green },
  removed: { marginLeft: space.s8, color: color.red },
  rowAge: {
    justifySelf: "end",
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  more: { display: "flex", justifyContent: "center", paddingBottom: space.s16 },
  previewBar: {
    display: "flex",
    minHeight: {
      default: prScale.previewBar,
      [media.phone]: prScale.previewBarPhone,
    },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s12,
  },
  previewTitle: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  previewGlyph: { flexShrink: 0, color: color.dim },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  previewNumber: {
    flexShrink: 0,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  previewBody: { minHeight: 0, flex: 1 },
});

function StateIcon({ state }: { state: WorktreeRow["state"] }) {
  if (state === "MERGED") return <IconGitMerge size={20} />;
  if (state === "CLOSED") return <IconArchive size={20} />;
  return <IconPullRequest size={20} />;
}

export function Prs({
  sessions,
  onSelect,
  send,
  addHandler,
  onNewSession,
  onShowArchived,
  onOpenAnalytics,
  onAddToSidebar,
  onOpenWorkspace,
}: Props) {
  const currentUser = useCurrentUser();
  const isPhone = useIsPhone();
  const [query, setQuery] = useState("");
  const [repo, setRepo] = useState("all");
  // Whose pull requests to show, and nothing more. This used to be the app's
  // person lens, so narrowing the list here also swapped the sidebar out from
  // under you. It is an ordinary filter now, alongside repo: switching whose
  // work the app is showing is the People page's job.
  const [person, setPerson] = useState("all");
  // Everyone, not only whoever the default request happened to return, because
  // picking someone fetches their pull requests below.
  const roster = usePeople();
  const people = [...roster].sort(
    (a, b) =>
      Number(b.name.toLowerCase() === currentUser.toLowerCase()) -
      Number(a.name.toLowerCase() === currentUser.toLowerCase()),
  );
  const [showArchived, setShowArchived] = useState(false);
  const [recentPrs, setRecentPrs] = useState<RecentPr[]>([]);
  const [personPrs, setPersonPrs] = useState<RecentPr[]>([]);
  const [stats, setStats] = useState<HomeStats | null>(readCachedHomeStats);
  const [preview, setPreview] = useState<PrPreviewTarget | null>(null);
  const renderScope = [query, repo, person, String(showArchived)].join("\0");
  const [renderWindow, setRenderWindow] = useState(() => ({
    scope: renderScope,
    limit: INITIAL_PR_ROWS,
  }));
  const rowLimit = visiblePrRowLimit(renderWindow, renderScope);
  const [addingToSidebar, setAddingToSidebar] = useState(false);

  function openPreviewTarget(repo: string, branch: string) {
    setPreview({ repo, branch, title: repo, state: "OPEN", workspaceId: null });
  }

  async function addPreviewToSidebar() {
    if (!preview || addingToSidebar) return;
    const target = preview;
    setAddingToSidebar(true);
    await (async () => {
      const workspaceId = await onAddToSidebar(target);
      setPreview((current) =>
        current?.repo === target.repo && current.branch === target.branch
          ? { ...current, workspaceId }
          : current,
      );
      toast("Added to sidebar");
    })()
      .catch(async () => {
        toast("Couldn't add to sidebar");
      })
      .finally(async () => {
        setAddingToSidebar(false);
      });
  }

  useEffect(() => {
    let active = true;
    const load = () =>
      fetchHomeStats()
        .then((data) => {
          if (!active) return;
          setStats(data);
          cacheHomeStats(data);
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const running = sessions.filter((s) => s.isRunning && !s.archived).length;

  useEffect(() => {
    let active = true;
    fetchRecentPrs(undefined, showArchived ? {} : { limit: 500 })
      .then((prs) => active && setRecentPrs(prs))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showArchived]);

  useEffect(() => {
    if (person === "all") {
      setPersonPrs([]);
      return;
    }
    let active = true;
    fetchRecentPrs(person)
      .then((prs) => active && setPersonPrs(prs))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [person]);

  const allWorktrees = (() => {
    const prs = new Map(recentPrs.map((pr) => [pr.url, pr]));
    for (const pr of personPrs) prs.set(pr.url, pr);
    return buildWorktreeRows([...prs.values()], sessions);
  })();

  const worktrees = (() => {
    const needle = query.trim().toLowerCase();
    return allWorktrees.filter((row) => {
      if (!showArchived && row.archived) return false;
      if (repo !== "all" && row.repo !== repo) return false;
      if (person !== "all" && row.person !== person) return false;
      if (!needle) return true;
      return [
        row.title,
        row.repo,
        row.branch,
        row.author,
        row.number ? `#${row.number}` : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  })();

  const visibleWorktrees = worktrees.slice(0, rowLimit);
  const remainingRows = Math.max(0, worktrees.length - visibleWorktrees.length);

  const sections = (() => {
    const definitions: Array<{ state: WorktreeRow["state"]; label: string }> = [
      { state: "OPEN", label: "Open" },
      { state: "MERGED", label: "Merged" },
      { state: "CLOSED", label: "Closed" },
    ];
    return definitions.flatMap((definition) => {
      const total = worktrees.filter(
        (row) => row.state === definition.state,
      ).length;
      const rows = visibleWorktrees.filter(
        (row) => row.state === definition.state,
      );
      if (!rows.length) return [];
      const groups = new Map<string, WorktreeRow[]>();
      for (const row of rows) {
        const label = dateGroup(row.updatedAt);
        groups.set(label, [...(groups.get(label) || []), row]);
      }
      return [{ ...definition, rows, total, groups: [...groups.entries()] }];
    });
  })();

  const repoOptions = [
    ...new Set(allWorktrees.map((row) => row.repo).filter(Boolean)),
  ].sort();

  // The page's controls, in the window's top bar rather than in a strip of
  // their own. That bar spans the pane and was empty until the heading below
  // scrolled under it, while this page spent three rows on chrome before its
  // first pull request. Search, the scopes and the one CTA go up there, and the
  // body keeps the title and the day's numbers.
  //
  // The two scopes stay two controls, side by side, rather than folding into
  // one Filters button: each says what it is set to without being opened, which
  // is the whole of what this row has to tell you at rest. They are ghost
  // buttons so the run of them reads as one group of words between the field
  // and the CTA, rather than as two more plates.
  //
  // Each names its value rather than a phrase about it ("All repos", not "In
  // all repos"): two of them and a field and a button share this row, and the
  // preposition is the first thing that does not fit. The glyph already says
  // which scope it is, and the label now matches the row it is set to in the
  // menu below.
  const actions = (
    <>
      {/* Search rests as one quiet glyph beside the page name. Activating it
          grows the field to the right, into the flexible space before the
          trailing filters. A non-empty search stays open when focus moves on,
          so the active filter remains visible. */}
      <ExpandingSearch
        label="Search pull requests"
        query={query}
        onQueryChange={setQuery}
      />

      {/* Search sits with the page name. The scopes and CTA remain a trailing
          group, so widening the pane grows the quiet space between the two
          jobs instead of separating the field from its heading. */}
      <div {...stylex.props(styles.controls)}>
        {people.length > 0 && (
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  xstyle={styles.fit}
                  icon={<IconPeople size={20} />}
                  caret
                >
                  <span {...stylex.props(styles.scopeLabel)}>
                    {person === "all" ? "Anyone" : personLabel(person)}
                  </span>
                </Button>
              }
            />
            <Menu.Popup align="end">
              <Menu.RadioGroup
                value={person}
                onValueChange={(value) => setPerson(String(value))}
              >
                <Menu.RadioItem value="all" closeOnClick>
                  {/* Sized to the faces below so every label shares one edge. */}
                  <span {...stylex.props(styles.menuSpacer)} />
                  <MenuLabel>Anyone</MenuLabel>
                  <Menu.Check on={person === "all"} />
                </Menu.RadioItem>
                {people.map((who) => {
                  const key = who.name.toLowerCase();
                  return (
                    <Menu.RadioItem key={key} value={key} closeOnClick>
                      <UserAvatar name={who.name} size={18} />
                      <MenuLabel>
                        {key === currentUser.toLowerCase()
                          ? `${who.fullName} (you)`
                          : who.fullName}
                      </MenuLabel>
                      <Menu.Check on={person === key} />
                    </Menu.RadioItem>
                  );
                })}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Root>
        )}

        {repoOptions.length > 1 && (
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  xstyle={styles.fit}
                  icon={<IconRepo size={20} />}
                  caret
                >
                  <span {...stylex.props(styles.scopeLabel)}>
                    {repo === "all" ? "All repos" : repoLabel(repo)}
                  </span>
                </Button>
              }
            />
            <Menu.Popup align="end">
              <Menu.RadioGroup
                value={repo}
                onValueChange={(value) => setRepo(String(value))}
              >
                <Menu.RadioItem value="all" closeOnClick>
                  {/* Sized to the tiles below so every label shares one edge. */}
                  <span {...stylex.props(styles.menuSpacer)} />
                  <MenuLabel>All repos</MenuLabel>
                  <Menu.Check on={repo === "all"} />
                </Menu.RadioItem>
                {repoOptions.map((name) => (
                  <Menu.RadioItem key={name} value={name} closeOnClick>
                    <RepoTile name={name} size={18} />
                    <MenuLabel>{repoLabel(name)}</MenuLabel>
                    <Menu.Check on={repo === name} />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Root>
        )}

        {/* Archived is a rarely-flipped switch, so it lives behind the overflow
          menu rather than spending a slot of its own. Its trigger stays lit
          while it is on, so the row still says the list is narrowed. */}
        <Menu.Root>
          <Tooltip label="More filters">
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  xstyle={styles.keep}
                  data-on={showArchived || undefined}
                  aria-label="More filters"
                  icon={<IconDotsHorizontal size={20} />}
                />
              }
            />
          </Tooltip>
          <Menu.Popup align="end">
            <Menu.CheckboxItem
              checked={showArchived}
              onCheckedChange={(next) => {
                setShowArchived(next);
                if (next) onShowArchived();
              }}
              closeOnClick
            >
              <IconArchive size={20} />
              <MenuLabel>Show archived</MenuLabel>
              <Menu.Check on={showArchived} />
            </Menu.CheckboxItem>
          </Menu.Popup>
        </Menu.Root>
      </div>
    </>
  );
  // The page's one CTA carries its verb as a glyph as well as a word: at
  // this size a label alone is a coloured rectangle you read, and the plus
  // is what makes it scan as the button that makes something.
  const newSession = (
    <Button
      variant="primary"
      icon={<IconPlus size={20} />}
      onClick={onNewSession}
    >
      New session
    </Button>
  );

  return (
    // The page frame every list page uses (ui/page.tsx): its name, search
    // and scopes in the header row, the New session button at its end.
    <Page title="Pull requests" controls={actions} action={newSession}>
      <div>
        {/* The page name and search live together in the top bar. The day's
            orientation figures take the same card row Analytics uses, while
            the pull-request sections remain the page's primary content. */}
        <div {...stylex.props(styles.statsGap)}>
          <OverviewStats
            running={running}
            stats={stats}
            onOpenAnalytics={onOpenAnalytics}
          />
        </div>
        {sections.length === 0 ? (
          <EmptyState
            // A search or a picked person that empties the list is an
            // answer, so only the truly empty page gets the picture.
            placement={query || person !== "all" ? undefined : "page"}
            icon={<IconPullRequest size={22} />}
            title={
              query
                ? "No matching pull requests"
                : person === "all"
                  ? "No pull requests yet"
                  : `Nothing open for ${personLabel(person)}`
            }
          >
            {query
              ? "Try another search or filter."
              : person === "all"
                ? "Pull requests appear here."
                : "Pick someone else, or set the filter back to anyone."}
          </EmptyState>
        ) : (
          <div {...stylex.props(prListStyles.list)}>
            {sections.map((section) => (
              <section key={section.state} {...stylex.props(styles.section)}>
                <h2 {...stylex.props(prListStyles.sectionLabel)}>
                  {section.label}
                  <span {...stylex.props(styles.sectionCount)}>
                    {section.total}
                  </span>
                </h2>
                {section.groups.map(([label, rows]) => (
                  <div key={label} {...stylex.props(styles.group)}>
                    <h3 {...stylex.props(prListStyles.groupLabel)}>
                      {label}
                      <span {...stylex.props(styles.groupCount)}>
                        {rows.length}
                      </span>
                    </h3>
                    <div>
                      {rows.map((row) => {
                        const status = prStatusMark(row);
                        return (
                          <ListRow
                            key={row.key}
                            variant="bare"
                            {...stylex.props(
                              prListStyles.row,
                              focusStyles.ring,
                            )}
                            onClick={() => setPreview(row)}
                            title={`${repoLabel(row.repo)} · ${row.branch}`}
                          >
                            {/* Hue is for the rows with something to say. A
                                section of open pull requests is almost all
                                healthy, so the resting mark is drawn as
                                structure and green now means approved. */}
                            <span
                              {...stylex.props(
                                styles.rowMark,
                                status.quiet ? styles.dim : status.ink,
                              )}
                              title={status.label}
                            >
                              <StateIcon state={row.state} />
                            </span>
                            {person === "all" && row.person ? (
                              <UserAvatar
                                name={personLabel(row.person)}
                                size={20}
                                title={personLabel(row.person)}
                              />
                            ) : (
                              <RepoTile name={row.repo} size={20} />
                            )}
                            {/* One line. The branch under the title restated it
                                in kebab case on most rows and cost the list
                                half its height; it stays in the row's tooltip,
                                in search, and in the panel the row opens. */}
                            <span {...stylex.props(styles.rowTitleLine)}>
                              <span {...stylex.props(styles.rowTitle)}>
                                {row.title}
                              </span>
                              {row.number && (
                                <span {...stylex.props(styles.rowNumber)}>
                                  #{row.number}
                                </span>
                              )}
                            </span>
                            {/* Added and removed keep diff's own green and red.
                                It is the one place on the row where the colour
                                is the convention rather than a status, and it
                                reads at a glance in a way a neutral pair of
                                numbers does not. */}
                            <span {...stylex.props(styles.rowDiff)}>
                              {row.additions !== undefined && (
                                <span {...stylex.props(styles.added)}>
                                  +{compactDiff(row.additions)}
                                </span>
                              )}
                              {row.deletions !== undefined && (
                                <span {...stylex.props(styles.removed)}>
                                  −{compactDiff(row.deletions)}
                                </span>
                              )}
                            </span>
                            <span {...stylex.props(styles.rowAge)}>
                              {compactAge(row.updatedAt)}
                            </span>
                          </ListRow>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </section>
            ))}
            {remainingRows > 0 && (
              <div {...stylex.props(styles.more)}>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setRenderWindow(expandPrRenderWindow(renderScope, rowLimit))
                  }
                >
                  Show {Math.min(remainingRows, PR_ROWS_PAGE)} more
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <ResponsiveDialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        phone={isPhone}
        label={preview ? `Pull request: ${preview.title}` : "Pull request"}
        showPhoneGrabber={false}
        modalXstyle={styles.previewModal}
        sheetXstyle={styles.previewSheet}
      >
        {preview && (
          <>
            <div {...stylex.props(styles.previewBar)}>
              <div {...stylex.props(styles.previewTitle)}>
                <IconPullRequest
                  size={20}
                  {...stylex.props(styles.previewGlyph)}
                />
                <span {...stylex.props(styles.truncate)}>
                  {repoLabel(preview.repo)}
                </span>
                {preview.number && (
                  <span {...stylex.props(styles.previewNumber)}>
                    #{preview.number}
                  </span>
                )}
              </div>
              {preview.workspaceId ? (
                <Button
                  size="lg"
                  variant="default"
                  xstyle={styles.keep}
                  icon={<IconSidebarLeft size={20} />}
                  onClick={() => {
                    onOpenWorkspace(preview.workspaceId!, preview);
                    setPreview(null);
                  }}
                >
                  Open workspace
                </Button>
              ) : preview.state === "OPEN" ? (
                <Button
                  size="lg"
                  variant="default"
                  xstyle={styles.keep}
                  icon={<IconSidebarLeft size={20} />}
                  disabled={addingToSidebar}
                  onClick={() => void addPreviewToSidebar()}
                >
                  {addingToSidebar ? "Adding…" : "Add to sidebar"}
                </Button>
              ) : null}
              <Button
                variant="quiet"
                icon={<IconX size={20} />}
                aria-label="Close pull request"
                onClick={() => setPreview(null)}
              />
            </div>
            <div {...stylex.props(styles.previewBody)}>
              <PrQueuePreview
                key={`${preview.repo}:${preview.branch}`}
                repo={preview.repo}
                branch={preview.branch}
                sessions={sessions}
                send={send}
                addHandler={addHandler}
                onOpenSession={(id) => {
                  const session = sessions.find((item) => item.id === id);
                  if (session) onSelect(session);
                  setPreview(null);
                }}
                onOpenPr={openPreviewTarget}
              />
            </div>
          </>
        )}
      </ResponsiveDialog>
    </Page>
  );
}
