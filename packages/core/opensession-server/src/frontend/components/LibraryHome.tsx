import * as stylex from "@stylexjs/stylex";
import * as React from "react";
import { useEffect, useEffectEvent, useState } from "react";
import type { Initiative } from "../../shared/roadmap";
import { HEALTH_LABELS } from "../../shared/roadmap";
import {
  fetchChartMogulStatus,
  fetchChartMogulSummary,
} from "../lib/api/chartmogul";
import { fetchDatabases } from "../lib/api/databases";
import { fetchGoals, type Goal } from "../lib/api/goals";
import {
  fetchMcpAnalyticsStatus,
  fetchMcpAnalyticsSummary,
  type McpAnalyticsSummary,
} from "../lib/api/mcp-analytics";
import { fetchAllMeetingNotes } from "../lib/api/meeting-notes";
import { fetchOpenPrs } from "../lib/api/prs";
import { fetchHomeStats, fetchReportGroups } from "../lib/api/reports";
import { relativeTime } from "../lib/api/request";
import { fetchRoadmap } from "../lib/api/roadmap";
import type { Route } from "../lib/app-route";
import { docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { shortWhen } from "../lib/channel-messages";
import type { ChartMogulSummary } from "../lib/api/chartmogul";
import {
  moneyFormat,
  movementKind,
  relativeDelta,
} from "../lib/chartmogul-view";
import { addDays, todayIsoDay } from "../lib/date-grid";
import {
  bucketLabel as mcpBucketLabel,
  bucketTitle as mcpBucketTitle,
} from "../lib/mcp-analytics-view";
import { libraryHomeScale } from "../lib/library-home.stylex";
import { repoLabel } from "../lib/repo-label";
import { POINT_RING, slot, VIZ_CLASS } from "../lib/viz";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { statGroupMarker } from "../ui/markers.stylex";
import { Page } from "../ui/page";
import { SkeletonBar } from "../ui/state";
import { Dot } from "../ui/status";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  radius,
  space,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import {
  IconDatabase,
  IconFile,
  IconFlag,
  IconNote,
  IconChevronRight,
  IconPullRequest,
  IconTarget,
} from "./icons";
import { StatTile, VizCard, VizStyle } from "./viz/chart-kit";
import { MeetingFaces } from "./MeetingFaces";
import { LineChart } from "./viz/trend-charts";

type Navigate = (route: Route) => void;

/** What a card is showing: still loading, loaded, or failed. */
type Loaded<T> =
  | { state: "loading" }
  | { state: "ready"; data: T }
  | {
      state: "failed";
    };

/** Load once on mount. Each card loads on its own, so a slow source (GitHub,
 *  ChartMogul) leaves the rest of the page alone. */
function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [value, setValue] = useState<Loaded<T>>({ state: "loading" });
  const run = useEffectEvent(load);
  useEffect(() => {
    let alive = true;
    run().then(
      (data) => alive && setValue({ state: "ready", data }),
      () => alive && setValue({ state: "failed" }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return value;
}

function fmtAgentTime(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return `${Math.round(ms / 60_000)}m`;
  return `${hours >= 10 ? Math.round(hours) : hours.toFixed(1)}h`;
}

const WEEK_MS = 7 * 86_400_000;

/** Rows a card shows before its name takes you to the rest. */
const ROWS = 6;

/**
 * Library's home: a quiet look at what is in the Library. The sidebar beside
 * it already lists every page, so the home only reads: four figures, the
 * revenue and MCP charts, then a card per source (meetings, pull requests,
 * customers, the roadmap, goals, files) with its latest rows. A section's
 * name opens its page; a row opens the thing itself. Every section loads on
 * its own.
 *
 * It spans the panel like a dashboard, the cards flowing three across on a
 * wide window, on the dashboard's cards (VizCard). One size for every line
 * of text, one for figures.
 */
export function LibraryHome({ navigate }: { navigate: Navigate }) {
  useEffect(() => {
    document.title = docTitle("Library");
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, []);

  const stats = useLoaded(fetchHomeStats);
  const prs = useLoaded(fetchOpenPrs);
  const notes = useLoaded(() => fetchAllMeetingNotes().then((r) => r.notes));
  const revenue = useLoaded(loadRevenue);
  const roadmap = useLoaded(fetchRoadmap);
  const files = useLoaded(loadFiles);
  const mcp = useLoaded(loadMcpUsage);
  const goals = useLoaded(fetchGoals);
  const money = moneyFormat(
    revenue.state === "ready" && revenue.data
      ? revenue.data.account.currency
      : "USD",
  );

  return (
    <Page title="Library" width="full" className={VIZ_CLASS}>
      <VizStyle />
      <div {...stylex.props(styles.root)}>
        <div {...stylex.props(styles.figures)}>
          <Figure
            label="Sessions today"
            loaded={stats}
            value={(data) => data.today.sessions.toLocaleString()}
            onOpen={() => navigate({ view: "analytics" })}
          />
          <Figure
            label="Agent time"
            loaded={stats}
            value={(data) => fmtAgentTime(data.completeWeek.durationMs)}
            onOpen={() => navigate({ view: "analytics" })}
          />
          <Figure
            label="Open pull requests"
            loaded={prs}
            value={(list) => list.length.toLocaleString()}
            onOpen={() => navigate({ view: "prs" })}
          />
          <Figure
            label="Meetings this week"
            loaded={notes}
            value={(list) =>
              String(
                list.filter((note) => Date.now() - note.startedAt < WEEK_MS)
                  .length,
              )
            }
            onOpen={() => navigate({ view: "meetings" })}
          />
        </div>

        <div {...stylex.props(styles.charts)}>
          <Section
            title="Revenue"
            onOpen={() => navigate({ view: "chartmogul" })}
          >
            <Revenue
              revenue={revenue}
              onConnect={() => navigate({ view: "chartmogul" })}
            />
          </Section>

          <Section
            title="MCP analytics"
            onOpen={() => navigate({ view: "mcpanalytics" })}
          >
            <McpUsage
              usage={mcp}
              onConnect={() => navigate({ view: "mcpanalytics" })}
            />
          </Section>
        </div>

        <div {...stylex.props(styles.sections)}>
          <Section
            title="Meetings"
            onOpen={() => navigate({ view: "meetings" })}
          >
            <SectionRows
              loaded={notes}
              empty="No meeting notes yet."
              render={(list) =>
                list
                  .slice(0, ROWS)
                  .map((note) => (
                    <HomeRow
                      key={note.id}
                      lead={<IconNote size={20} />}
                      title={note.title}
                      sub={note.place || note.gist}
                      people={<MeetingFaces note={note} ring={POINT_RING} />}
                      meta={shortWhen(new Date(note.startedAt))}
                      onClick={() =>
                        navigate({ view: "meetings", id: note.id })
                      }
                    />
                  ))
              }
            />
          </Section>

          <Section
            title="Pull requests"
            onOpen={() => navigate({ view: "prs" })}
          >
            <SectionRows
              loaded={prs}
              empty="No open pull requests."
              render={(list) =>
                [...list]
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .slice(0, ROWS)
                  .map((pr) => (
                    <HomeRow
                      key={`${pr.repo}#${pr.number}`}
                      lead={<IconPullRequest size={20} />}
                      title={pr.title}
                      sub={`${repoLabel(pr.repo)} #${pr.number}${pr.isDraft ? " · Draft" : ""}`}
                      meta={relativeTime(pr.updatedAt)}
                      onClick={() =>
                        navigate({
                          view: "pr",
                          repo: pr.repo,
                          number: pr.number,
                        })
                      }
                    />
                  ))
              }
            />
          </Section>

          <Section
            title="Customers"
            onOpen={() => navigate({ view: "chartmogul" })}
          >
            <SectionRows
              loaded={revenue}
              empty={
                revenue.state === "ready" && !revenue.data
                  ? "Connect ChartMogul to see your customers here."
                  : "No customer activity in the last 90 days."
              }
              render={(summary) =>
                summary
                  ? [...summary.activities]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .slice(0, ROWS)
                      .map((activity) => {
                        const kind = movementKind(activity.type);
                        return (
                          <HomeRow
                            key={activity.id}
                            lead={
                              <span {...stylex.props(styles.dotLead)}>
                                <Dot
                                  tone="current"
                                  style={{ color: kind.color }}
                                />
                              </span>
                            }
                            title={activity.customerName}
                            sub={`${kind.label} · ${relativeTime(activity.date)}`}
                            meta={
                              <span
                                {...stylex.props(
                                  activity.amount < 0 && styles.bad,
                                )}
                              >
                                {money.signed(activity.amount)}
                              </span>
                            }
                            onClick={() => navigate({ view: "chartmogul" })}
                          />
                        );
                      })
                  : []
              }
            />
          </Section>

          <Section title="Roadmap" onOpen={() => navigate({ view: "roadmap" })}>
            <SectionRows
              loaded={roadmap}
              empty="Nothing on the roadmap yet."
              render={(map) =>
                nowFirst(map.initiatives)
                  .slice(0, ROWS)
                  .map((initiative) => (
                    <HomeRow
                      key={initiative.id}
                      lead={<IconFlag size={20} />}
                      title={initiative.title}
                      sub={initiative.owner}
                      meta={<Health initiative={initiative} />}
                      onClick={() =>
                        navigate({ view: "roadmap", id: initiative.id })
                      }
                    />
                  ))
              }
            />
          </Section>

          <Section title="Goals" onOpen={() => navigate({ view: "goals" })}>
            <SectionRows
              loaded={goals}
              empty="No goals yet."
              render={(list) =>
                activeFirst(list)
                  .slice(0, ROWS)
                  .map((goal) => (
                    <HomeRow
                      key={goal.id}
                      lead={<IconTarget size={20} />}
                      title={goal.name}
                      sub={goal.phase || goal.mission}
                      meta={<GoalState goal={goal} />}
                      onClick={() => navigate({ view: "goals", id: goal.id })}
                    />
                  ))
              }
            />
          </Section>

          <Section title="Files" onOpen={() => navigate({ view: "reports" })}>
            <SectionRows
              loaded={files}
              empty="No reports or databases yet."
              render={(list) =>
                list
                  .slice(0, ROWS)
                  .map((file) => (
                    <HomeRow
                      key={file.key}
                      lead={file.glyph}
                      title={file.title}
                      sub={file.sub}
                      meta={relativeTime(file.at)}
                      onClick={() => navigate(file.route)}
                    />
                  ))
              }
            />
          </Section>
        </div>
      </div>
    </Page>
  );
}

/** The MCP server's last week from PostHog, or null when PostHog is not
 *  connected. */
async function loadMcpUsage(): Promise<McpAnalyticsSummary | null> {
  const status = await fetchMcpAnalyticsStatus();
  if (!status.connected) return null;
  return fetchMcpAnalyticsSummary("7d", null);
}

/** Revenue for the card: ChartMogul's MRR over the last 90 days by week,
 *  or null when ChartMogul is not connected. */
async function loadRevenue(): Promise<ChartMogulSummary | null> {
  const status = await fetchChartMogulStatus();
  if (!status.connected) return null;
  const to = todayIsoDay();
  return fetchChartMogulSummary({
    from: addDays(to, -90),
    to,
    interval: "week",
  });
}

interface FileEntry {
  key: string;
  title: string;
  sub: string;
  at: string;
  glyph: React.ReactNode;
  route: Route;
}

/** The newest reports and databases, as one list of files. */
async function loadFiles(): Promise<FileEntry[]> {
  const [groups, databases] = await Promise.all([
    fetchReportGroups().catch(() => []),
    fetchDatabases().catch(() => []),
  ]);
  return [
    ...groups.map((group): FileEntry => ({
      key: `report:${group.latest.id}`,
      title: group.latest.title,
      sub: `Report · ${group.automationName}`,
      at: group.latest.createdAt,
      glyph: <IconFile size={20} />,
      route: {
        view: "reports",
        automationId: group.automationId,
        reportId: group.latest.id,
      },
    })),
    ...databases.map((db): FileEntry => ({
      key: `database:${db.id}`,
      title: db.name,
      sub: `Database · ${db.tableCount} ${db.tableCount === 1 ? "table" : "tables"}`,
      at: db.updatedAt,
      glyph: <IconDatabase size={20} />,
      route: { view: "databases", databaseId: db.id },
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

/** Running and active goals first, then paused, then the finished ones,
 *  each the most recently run first. */
function activeFirst(goals: Goal[]): Goal[] {
  const rank = { active: 0, paused: 1, failed: 2, done: 3 } as const;
  return [...goals].sort(
    (a, b) =>
      Number(Boolean(b.isRunning)) - Number(Boolean(a.isRunning)) ||
      rank[a.status] - rank[b.status] ||
      (b.lastRunAt ?? "").localeCompare(a.lastRunAt ?? ""),
  );
}

/** Now first, then Next, so the card leads with what is being worked on. */
function nowFirst(initiatives: Initiative[]): Initiative[] {
  const rank = { now: 0, next: 1, later: 2, done: 3 } as const;
  return initiatives
    .filter((initiative) => initiative.horizon !== "done")
    .sort((a, b) => rank[a.horizon] - rank[b.horizon]);
}

/** A figure across the top, the dashboards' tile, opening the page it
 *  comes from. */
function Figure<T>({
  label,
  loaded,
  value,
  onOpen,
}: {
  label: string;
  loaded: Loaded<T>;
  value: (data: T) => string;
  onOpen: () => void;
}) {
  return (
    <ListRow
      variant="bare"
      onClick={onOpen}
      {...stylex.props(styles.figure, focusStyles.ringInset, statGroupMarker)}
    >
      <StatTile
        label={label}
        value={loaded.state === "ready" ? value(loaded.data) : "–"}
        loading={loaded.state === "loading"}
      />
    </ListRow>
  );
}

/** A source on the home: its name, which opens its page, over its rows. */
function Section({
  title,
  onOpen,
  children,
}: {
  title: string;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <VizCard as="section" xstyle={styles.section}>
      <h2 {...stylex.props(styles.sectionHead)}>
        <ListRow
          variant="bare"
          onClick={onOpen}
          {...stylex.props(styles.sectionLink, focusStyles.ringInset)}
        >
          {title}
          <IconChevronRight size={20} {...stylex.props(styles.chevron)} />
        </ListRow>
      </h2>
      {children}
    </VizCard>
  );
}

/** A section's rows once its source has answered: ghost rows while it
 *  loads, a line when it failed or has nothing. */
function SectionRows<T>({
  loaded,
  empty,
  render,
}: {
  loaded: Loaded<T>;
  empty: string;
  render: (data: T) => React.ReactNode[];
}) {
  if (loaded.state === "loading")
    return (
      <div {...stylex.props(styles.rows)}>
        {GHOST_WIDTHS.map((width) => (
          <div key={width} {...stylex.props(styles.ghostRow)}>
            <SkeletonBar width={width} />
          </div>
        ))}
      </div>
    );
  if (loaded.state === "failed")
    return <p {...stylex.props(styles.note)}>Couldn&rsquo;t load this.</p>;
  const rows = render(loaded.data);
  if (!rows.length) return <p {...stylex.props(styles.note)}>{empty}</p>;
  return <div {...stylex.props(styles.rows)}>{rows}</div>;
}

const GHOST_WIDTHS = ["62%", "48%", "71%", "54%", "66%", "58%"];

/** A row: a glyph, the title over where it is from (a repo, a channel, an
 *  owner), then who was there and when. */
function HomeRow({
  lead,
  title,
  sub,
  people,
  meta,
  onClick,
}: {
  lead: React.ReactNode;
  title: string;
  sub?: string;
  people?: React.ReactNode;
  meta?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <ListRow align="center" xstyle={styles.row} onClick={onClick}>
      <span {...stylex.props(styles.lead)}>{lead}</span>
      <span {...stylex.props(styles.rowText)}>
        <span {...stylex.props(styles.rowTitle)}>{title}</span>
        {sub && <span {...stylex.props(styles.rowSub)}>{sub}</span>}
      </span>
      {people}
      {meta && <span {...stylex.props(styles.rowMeta)}>{meta}</span>}
    </ListRow>
  );
}

/** An initiative's health in words, coloured only when it needs a look. */
function Health({ initiative }: { initiative: Initiative }) {
  const health = initiative.health;
  if (!health) return <>{initiative.horizon === "now" ? "Now" : "Next"}</>;
  return (
    <span
      {...stylex.props(
        health === "at-risk" && styles.warn,
        health === "off-track" && styles.bad,
      )}
    >
      {HEALTH_LABELS[health]}
    </span>
  );
}

/** A goal's state in a word, coloured only when it needs a look. */
function GoalState({ goal }: { goal: Goal }) {
  if (goal.isRunning) return <>Running</>;
  const label = {
    active: "Active",
    paused: "Paused",
    failed: "Failed",
    done: "Done",
  }[goal.status];
  return (
    <span
      {...stylex.props(
        goal.status === "paused" && styles.warn,
        goal.status === "failed" && styles.bad,
      )}
    >
      {label}
    </span>
  );
}

/** ChartMogul's MRR: the figure, its change over the stretch, and the line.
 *  Without ChartMogul connected, the way to connect it. */
function Revenue({
  revenue,
  onConnect,
}: {
  revenue: Loaded<ChartMogulSummary | null>;
  onConnect: () => void;
}) {
  if (revenue.state === "loading")
    return (
      <div {...stylex.props(styles.ghostRow)}>
        <SkeletonBar width="20%" line="figure" />
      </div>
    );
  if (revenue.state === "failed" || !revenue.data)
    return (
      <div {...stylex.props(styles.connect)}>
        <p {...stylex.props(styles.note)}>
          {revenue.state === "failed"
            ? "Couldn’t load ChartMogul."
            : "Connect ChartMogul to see MRR, churn and customers here."}
        </p>
        {revenue.state === "ready" && (
          <Button size="sm" variant="soft" onClick={onConnect}>
            Connect ChartMogul
          </Button>
        )}
      </div>
    );
  const summary = revenue.data;
  const money = moneyFormat(summary.account.currency);
  const points = summary.points;
  const last = points.at(-1);
  const delta = relativeDelta(points[0]?.mrr, last?.mrr);
  return (
    <div {...stylex.props(styles.revenue)}>
      <div {...stylex.props(styles.revenueLine)}>
        <span {...stylex.props(styles.figureValue)}>
          {last ? money.compact(last.mrr) : "–"}
        </span>
        <span {...stylex.props(styles.quiet)}>
          MRR
          {delta && (
            <>
              {", "}
              <span
                {...stylex.props(
                  delta.good === true && styles.good,
                  delta.good === false && styles.bad,
                )}
              >
                {delta.label}
              </span>{" "}
              over 90 days
            </>
          )}
        </span>
      </div>
      <LineChart
        label="MRR over the last 90 days"
        labels={points.map((point) => point.date)}
        series={[{ label: "MRR", color: slot(1) }]}
        values={points.map((point) => [point.mrr])}
        area
        height={200}
        formatValue={money.full}
        formatTick={money.tick}
        formatLabel={(iso) =>
          new Date(iso).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })
        }
      />
    </div>
  );
}

/** The MCP server's tool calls over the last week: the count, how many
 *  failed, and the calls by day. Without PostHog connected, the way to
 *  connect it. */
function McpUsage({
  usage,
  onConnect,
}: {
  usage: Loaded<McpAnalyticsSummary | null>;
  onConnect: () => void;
}) {
  if (usage.state === "loading")
    return (
      <div {...stylex.props(styles.ghostRow)}>
        <SkeletonBar width="20%" line="figure" />
      </div>
    );
  if (usage.state === "failed" || !usage.data)
    return (
      <div {...stylex.props(styles.connect)}>
        <p {...stylex.props(styles.note)}>
          {usage.state === "failed"
            ? "Couldn’t load PostHog."
            : "Connect PostHog to see your MCP server’s tool calls here."}
        </p>
        {usage.state === "ready" && (
          <Button size="sm" variant="soft" onClick={onConnect}>
            Connect PostHog
          </Button>
        )}
      </div>
    );
  const { totals, buckets, bucket: step } = usage.data;
  const errorRate = totals.calls ? totals.errors / totals.calls : 0;
  return (
    <div {...stylex.props(styles.revenue)}>
      <div {...stylex.props(styles.revenueLine)}>
        <span {...stylex.props(styles.figureValue)}>
          {totals.calls.toLocaleString()}
        </span>
        <span {...stylex.props(styles.quiet)}>
          tool calls,{" "}
          <span {...stylex.props(errorRate >= 0.05 && styles.bad)}>
            {(errorRate * 100).toFixed(1)}% failed
          </span>{" "}
          this week
        </span>
      </div>
      <LineChart
        label="MCP tool calls over the last 7 days"
        labels={buckets.map((bucket) => bucket.at)}
        series={[
          { label: "Calls", color: slot(1) },
          { label: "Failed", color: slot(8) },
        ]}
        values={buckets.map((bucket) => [bucket.calls, bucket.errors])}
        area
        zero
        lastInProgress
        height={200}
        formatValue={(n) => n.toLocaleString()}
        formatLabel={(at) => mcpBucketLabel(at, step)}
        formatTitle={(at) => mcpBucketTitle(at, step)}
      />
    </div>
  );
}

// A card's names and rows read at `text.body`; a row's source line under it
// and its time at the end read two steps down at `text.label`, with a little
// air between the title and its source line. The figures are the
// dashboards' StatTile. A card pads by `space.s12`
// and its rows and name by `space.s8`, so all text in a card shares one
// inset.
const styles = stylex.create({
  // Spans the panel at the header row's inset (Page `headerFull`), so the
  // title sits on the cards' left edge; a phone keeps the page's own column.
  root: {
    display: "flex",
    flexDirection: "column",
    gap: space.s16,
    width: "100%",
    maxWidth: libraryHomeScale.maxWidth,
    paddingInline: { default: space.s20, [media.phone]: space.s0 },
    paddingTop: space.s8,
    paddingBottom: space.s48,
  },
  figures: {
    display: "grid",
    gridTemplateColumns: {
      default: libraryHomeScale.figures,
      [media.phone]: libraryHomeScale.figuresPhone,
    },
    gap: space.s16,
  },
  figure: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    borderWidth: 0,
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.transparent,
    padding: 0,
    textAlign: "left",
    cursor: "pointer",
  },
  figureValue: {
    fontSize: text.sectionTitle,
    fontWeight: weight.strong,
    fontVariantNumeric: "tabular-nums",
    letterSpacing: tracking.tight,
    lineHeight: leading.title,
    color: color.fg,
  },
  charts: {
    display: "grid",
    gridTemplateColumns: libraryHomeScale.charts,
    gap: space.s16,
  },
  sections: {
    display: "grid",
    gridTemplateColumns: libraryHomeScale.cards,
    gap: space.s16,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    minWidth: 0,
    padding: space.s16,
  },
  sectionHead: { margin: 0, display: "flex" },
  sectionLink: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderWidth: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.hover },
    },
    paddingInlineStart: space.s8,
    paddingInlineEnd: space.s4,
    paddingBlock: space.s4,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.fg,
    cursor: "pointer",
  },
  chevron: { color: color.faint },
  rows: { display: "flex", flexDirection: "column" },
  ghostRow: {
    display: "flex",
    alignItems: "center",
    minHeight: controlHeight.lg,
    paddingInline: space.s8,
  },
  row: { gap: space.s10, minHeight: controlHeight.lg, paddingBlock: space.s8 },
  lead: { display: "flex", flexShrink: 0, color: color.faint },
  // A customer's movement dot, centred in the glyph's 20px box.
  dotLead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: space.s20,
    height: space.s20,
  },
  rowText: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    minWidth: 0,
    flex: "1",
  },
  rowTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.body,
    fontWeight: weight.regular,
    lineHeight: leading.tight,
    color: color.fg,
  },
  rowSub: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.tight,
    color: color.faint,
  },
  quiet: {
    fontSize: text.body,
    fontWeight: weight.regular,
    color: color.dim,
  },
  rowMeta: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  warn: { color: color.yellow },
  good: { color: color.green },
  bad: { color: color.red },
  note: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s8,
    fontSize: text.body,
    fontWeight: weight.regular,
    color: color.faint,
  },
  connect: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s8,
    paddingInlineEnd: space.s8,
  },
  revenue: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    paddingInline: space.s8,
  },
  revenueLine: {
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: space.s8,
  },
});
