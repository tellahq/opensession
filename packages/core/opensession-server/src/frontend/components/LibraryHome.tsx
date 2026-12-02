import * as stylex from "@stylexjs/stylex";
import * as React from "react";
import { useEffect, useEffectEvent, useState } from "react";
import type { MeetingNoteSummary } from "../../shared/meeting-notes";
import type { Initiative } from "../../shared/roadmap";
import { HEALTH_LABELS } from "../../shared/roadmap";
import {
  fetchChartMogulStatus,
  fetchChartMogulSummary,
} from "../lib/api/chartmogul";
import { fetchDatabases } from "../lib/api/databases";
import { fetchAllMeetingNotes } from "../lib/api/meeting-notes";
import { fetchOpenPrs, type OpenPr } from "../lib/api/prs";
import { fetchHomeStats, fetchReportGroups } from "../lib/api/reports";
import { relativeTime } from "../lib/api/request";
import { fetchRoadmap } from "../lib/api/roadmap";
import type { Route } from "../lib/app-route";
import { docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { shortWhen } from "../lib/channel-messages";
import type { ChartMogulSummary } from "../lib/api/chartmogul";
import { moneyFormat, relativeDelta } from "../lib/chartmogul-view";
import { addDays, todayIsoDay } from "../lib/date-grid";
import { libraryShortcuts } from "../lib/library-home";
import { libraryHomeScale } from "../lib/library-home.stylex";
import { repoLabel } from "../lib/repo-label";
import { HEALTH_TONE } from "../lib/roadmap-view";
import { slot, VIZ_CLASS } from "../lib/viz";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { statGroupMarker } from "../ui/markers.stylex";
import { Page } from "../ui/page";
import { SkeletonBar } from "../ui/state";
import {
  color,
  leading,
  media,
  radius,
  space,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import { GlyphTile } from "./GlyphTile";
import {
  IconDatabase,
  IconFile,
  IconFlag,
  IconNote,
  IconPullRequest,
} from "./icons";
import { libraryPageKeys } from "./shell/place-nav-model";
import { StatTile, VizCard, VizStyle } from "./viz/chart-kit";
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

/**
 * Library's home: what is in the Library at a glance, and the way to every
 * page in it. The pages first, as tiles; then the day's figures; then a card
 * per source (meetings, pull requests, revenue, the roadmap, files), each
 * showing its latest few and opening its page. Every card loads on its own.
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

  const weekNotes =
    notes.state === "ready"
      ? notes.data.filter((note) => Date.now() - note.startedAt < WEEK_MS)
          .length
      : undefined;

  return (
    <Page title="Library" width="full" className={VIZ_CLASS}>
      <VizStyle />
      <div {...stylex.props(styles.root)}>
        <nav aria-label="Library pages" {...stylex.props(styles.shortcuts)}>
          {libraryShortcuts(libraryPageKeys()).map((page) => (
            <ListRow
              key={page.key}
              align="center"
              xstyle={styles.shortcut}
              onClick={() => navigate(page.route)}
            >
              <GlyphTile tone={page.tone} size={28} glyph={page.glyph} />
              <span {...stylex.props(styles.shortcutLabel)}>{page.label}</span>
            </ListRow>
          ))}
        </nav>

        <div {...stylex.props(styles.stats)}>
          <StatButton
            label="Open Analytics"
            onClick={() => navigate({ view: "analytics" })}
          >
            <StatTile
              label="Sessions today"
              value={
                stats.state === "ready"
                  ? stats.data.today.sessions.toLocaleString()
                  : stats.state === "failed"
                    ? "–"
                    : undefined
              }
              sub={
                stats.state === "ready"
                  ? `${stats.data.today.turns.toLocaleString()} turns`
                  : undefined
              }
              loading={stats.state === "loading"}
            />
          </StatButton>
          <StatButton
            label="Open Analytics"
            onClick={() => navigate({ view: "analytics" })}
          >
            <StatTile
              label="Agent time"
              value={
                stats.state === "ready"
                  ? fmtAgentTime(stats.data.completeWeek.durationMs)
                  : stats.state === "failed"
                    ? "–"
                    : undefined
              }
              sub="Last 7 whole days"
              loading={stats.state === "loading"}
            />
          </StatButton>
          <StatButton
            label="Open Pull requests"
            onClick={() => navigate({ view: "prs" })}
          >
            <StatTile
              label="Open pull requests"
              value={
                prs.state === "ready"
                  ? String(prs.data.length)
                  : prs.state === "failed"
                    ? "–"
                    : undefined
              }
              sub={
                prs.state === "ready"
                  ? `${prs.data.filter((pr) => pr.isDraft).length} drafts`
                  : undefined
              }
              loading={prs.state === "loading"}
            />
          </StatButton>
          <StatButton
            label="Open Meetings"
            onClick={() => navigate({ view: "meetings" })}
          >
            <StatTile
              label="Meetings this week"
              value={
                weekNotes !== undefined
                  ? String(weekNotes)
                  : notes.state === "failed"
                    ? "–"
                    : undefined
              }
              sub="With notes"
              loading={notes.state === "loading"}
            />
          </StatButton>
        </div>

        <div {...stylex.props(styles.cards)}>
          <HomeCard
            title="Meetings"
            onOpen={() => navigate({ view: "meetings" })}
          >
            <CardRows
              loaded={notes}
              empty="No meeting notes yet."
              render={(list) =>
                list
                  .slice(0, 5)
                  .map((note) => (
                    <MeetingRow
                      key={note.id}
                      note={note}
                      onOpen={() => navigate({ view: "meetings", id: note.id })}
                    />
                  ))
              }
            />
          </HomeCard>

          <HomeCard
            title="Pull requests"
            onOpen={() => navigate({ view: "prs" })}
          >
            <CardRows
              loaded={prs}
              empty="No open pull requests."
              render={(list) =>
                [...list]
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .slice(0, 5)
                  .map((pr) => (
                    <PrRow
                      key={`${pr.repo}#${pr.number}`}
                      pr={pr}
                      onOpen={() =>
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
          </HomeCard>

          <RevenueCard
            revenue={revenue}
            onOpen={() => navigate({ view: "chartmogul" })}
          />

          <HomeCard
            title="Roadmap"
            onOpen={() => navigate({ view: "roadmap" })}
          >
            <CardRows
              loaded={roadmap}
              empty="Nothing on the roadmap yet."
              render={(map) =>
                nowFirst(map.initiatives)
                  .slice(0, 5)
                  .map((initiative) => (
                    <InitiativeRow
                      key={initiative.id}
                      initiative={initiative}
                      onOpen={() =>
                        navigate({ view: "roadmap", id: initiative.id })
                      }
                    />
                  ))
              }
            />
          </HomeCard>

          <HomeCard title="Files" onOpen={() => navigate({ view: "reports" })}>
            <CardRows
              loaded={files}
              empty="No reports or databases yet."
              render={(list) =>
                list
                  .slice(0, 5)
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
          </HomeCard>
        </div>
      </div>
    </Page>
  );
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

/** Now first, then Next, so the card leads with what is being worked on. */
function nowFirst(initiatives: Initiative[]): Initiative[] {
  const rank = { now: 0, next: 1, later: 2, done: 3 } as const;
  return initiatives
    .filter((initiative) => initiative.horizon !== "done")
    .sort((a, b) => rank[a.horizon] - rank[b.horizon]);
}

/** A figure that opens the page it comes from. */
function StatButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <ListRow
      variant="bare"
      aria-label={label}
      onClick={onClick}
      {...stylex.props(
        styles.statButton,
        focusStyles.ringInset,
        statGroupMarker,
      )}
    >
      {children}
    </ListRow>
  );
}

/** A card on the home: its source's name, a way to the whole page, and its
 *  latest few rows. */
function HomeCard({
  title,
  onOpen,
  wide = false,
  children,
}: {
  title: string;
  onOpen: () => void;
  /** Across both columns (a chart). */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <VizCard as="section" xstyle={[styles.card, wide && styles.wide]}>
      <div {...stylex.props(styles.cardHead)}>
        <h2 {...stylex.props(styles.cardTitle)}>{title}</h2>
        <Button variant="ghost" size="sm" onClick={onOpen}>
          See all
        </Button>
      </div>
      {children}
    </VizCard>
  );
}

/** A card's rows once its source has answered: ghost rows while it loads,
 *  a sentence when it failed or has nothing. */
function CardRows<T>({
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
            <SkeletonBar width="38%" line="supporting" />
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

const GHOST_WIDTHS = ["62%", "48%", "71%"];

/** One row of a card: a glyph, a title over a quiet line, and a time. */
function HomeRow({
  lead,
  title,
  sub,
  meta,
  onClick,
}: {
  lead: React.ReactNode;
  title: string;
  sub?: React.ReactNode;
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
      {meta && <span {...stylex.props(styles.rowMeta)}>{meta}</span>}
    </ListRow>
  );
}

function MeetingRow({
  note,
  onOpen,
}: {
  note: MeetingNoteSummary;
  onOpen: () => void;
}) {
  return (
    <HomeRow
      lead={<IconNote size={20} />}
      title={note.title}
      sub={note.place || note.gist}
      meta={shortWhen(new Date(note.startedAt))}
      onClick={onOpen}
    />
  );
}

function PrRow({ pr, onOpen }: { pr: OpenPr; onOpen: () => void }) {
  return (
    <HomeRow
      lead={
        <IconPullRequest
          size={20}
          {...stylex.props(pr.isDraft ? styles.draft : styles.open)}
        />
      }
      title={pr.title}
      sub={`${repoLabel(pr.repo)} · #${pr.number}`}
      meta={relativeTime(pr.updatedAt)}
      onClick={onOpen}
    />
  );
}

function InitiativeRow({
  initiative,
  onOpen,
}: {
  initiative: Initiative;
  onOpen: () => void;
}) {
  return (
    <HomeRow
      lead={<IconFlag size={20} />}
      title={initiative.title}
      sub={initiative.owner}
      meta={
        initiative.health ? (
          <Badge tone={HEALTH_TONE[initiative.health]}>
            {HEALTH_LABELS[initiative.health]}
          </Badge>
        ) : (
          <span {...stylex.props(styles.horizon)}>
            {initiative.horizon === "now" ? "Now" : "Next"}
          </span>
        )
      }
      onClick={onOpen}
    />
  );
}

/** ChartMogul's MRR: the figure, its change over the stretch, and the line.
 *  Without ChartMogul connected, the way to connect it. */
function RevenueCard({
  revenue,
  onOpen,
}: {
  revenue: Loaded<ChartMogulSummary | null>;
  onOpen: () => void;
}) {
  if (revenue.state !== "ready" || !revenue.data)
    return (
      <HomeCard title="Revenue" onOpen={onOpen} wide>
        {revenue.state === "loading" ? (
          <div {...stylex.props(styles.rows)}>
            <SkeletonBar width="24%" line="figure" />
            <SkeletonBar width="40%" line="supporting" />
          </div>
        ) : (
          <div {...stylex.props(styles.connect)}>
            <p {...stylex.props(styles.note)}>
              {revenue.state === "failed"
                ? "Couldn’t load ChartMogul."
                : "Connect ChartMogul to see MRR, churn and customers here."}
            </p>
            {revenue.state === "ready" && (
              <Button size="sm" variant="primary" onClick={onOpen}>
                Connect ChartMogul
              </Button>
            )}
          </div>
        )}
      </HomeCard>
    );
  const summary = revenue.data;
  const money = moneyFormat(summary.account.currency);
  const points = summary.points;
  const last = points.at(-1);
  const delta = relativeDelta(points[0]?.mrr, last?.mrr);
  return (
    <HomeCard title="Revenue" onOpen={onOpen} wide>
      <div {...stylex.props(styles.figureLine)}>
        <span {...stylex.props(styles.figure)}>
          {last ? money.compact(last.mrr) : "–"}
        </span>
        <span {...stylex.props(styles.figureSub)}>
          MRR
          {delta && (
            <>
              {" · "}
              <span
                {...stylex.props(
                  delta.good === true
                    ? styles.good
                    : delta.good === false
                      ? styles.bad
                      : null,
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
        height={160}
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
    </HomeCard>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: space.s24,
    marginInline: "auto",
    width: "100%",
    maxWidth: libraryHomeScale.maxWidth,
    paddingTop: space.s8,
    paddingBottom: space.s48,
  },
  shortcuts: {
    display: "grid",
    gridTemplateColumns: {
      default: libraryHomeScale.shortcuts,
      [media.phone]: libraryHomeScale.shortcutsPhone,
    },
    gap: space.s4,
  },
  shortcut: { gap: space.s10, borderRadius: radius.control },
  shortcutLabel: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  stats: {
    display: "grid",
    gridTemplateColumns: {
      default: libraryHomeScale.stats,
      [media.phone]: libraryHomeScale.columns,
    },
    gap: space.s12,
  },
  statButton: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    borderWidth: 0,
    borderRadius: radius.xl,
    backgroundColor: color.transparent,
    padding: 0,
    textAlign: "left",
    cursor: "pointer",
  },
  cards: {
    display: "grid",
    gridTemplateColumns: {
      default: libraryHomeScale.columns,
      [media.phone]: libraryHomeScale.column,
    },
    gap: space.s16,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    paddingInline: space.s12,
    paddingTop: space.s12,
    paddingBottom: space.s12,
  },
  wide: { gridColumn: "1 / -1" },
  cardHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    paddingInlineStart: space.s8,
    marginBottom: space.s4,
  },
  cardTitle: {
    margin: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  rows: { display: "flex", flexDirection: "column", gap: space.s2 },
  ghostRow: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    paddingInline: space.s8,
    paddingBlock: space.s8,
  },
  row: { gap: space.s10 },
  lead: { display: "flex", flexShrink: 0, color: color.dim },
  rowText: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    flex: "1",
  },
  rowTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    lineHeight: leading.title,
    color: color.fg,
  },
  rowSub: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  rowMeta: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  horizon: { color: color.faint },
  open: { color: color.green },
  draft: { color: color.faint },
  note: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s12,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  connect: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    paddingInlineEnd: space.s8,
  },
  figureLine: {
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: space.s8,
    paddingInline: space.s8,
    marginBottom: space.s8,
  },
  figure: {
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    fontVariantNumeric: "tabular-nums",
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  figureSub: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  good: { color: color.green },
  bad: { color: color.red },
});
