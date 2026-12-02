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
import { fetchAllMeetingNotes } from "../lib/api/meeting-notes";
import { fetchOpenPrs } from "../lib/api/prs";
import { fetchHomeStats, fetchReportGroups } from "../lib/api/reports";
import { relativeTime } from "../lib/api/request";
import { fetchRoadmap } from "../lib/api/roadmap";
import type { Route } from "../lib/app-route";
import { docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { shortWhen } from "../lib/channel-messages";
import type { ChartMogulSummary } from "../lib/api/chartmogul";
import { moneyFormat, relativeDelta } from "../lib/chartmogul-view";
import { addDays, todayIsoDay } from "../lib/date-grid";
import { libraryHomeScale } from "../lib/library-home.stylex";
import { repoLabel } from "../lib/repo-label";
import { slot, VIZ_CLASS } from "../lib/viz";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { Page } from "../ui/page";
import { SkeletonBar } from "../ui/state";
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
} from "./icons";
import { VizStyle } from "./viz/chart-kit";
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
 * Library's home: a quiet look at what is in the Library. The sidebar beside
 * it already lists every page, so the home only reads: four figures, then a
 * section per source (meetings, pull requests, revenue, the roadmap, files)
 * with its latest few rows. A section's name opens its page; a row opens the
 * thing itself. Every section loads on its own.
 *
 * One size for every line of text and one for figures, no cards: rows on the
 * page, as in Library's lists.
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
            label="Agent time this week"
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
                  .slice(0, 5)
                  .map((note) => (
                    <HomeRow
                      key={note.id}
                      lead={<IconNote size={20} />}
                      title={note.title}
                      sub={note.place || note.gist}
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
                  .slice(0, 5)
                  .map((pr) => (
                    <HomeRow
                      key={`${pr.repo}#${pr.number}`}
                      lead={<IconPullRequest size={20} />}
                      title={pr.title}
                      sub={`${repoLabel(pr.repo)} #${pr.number}`}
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
            title="Revenue"
            wide
            onOpen={() => navigate({ view: "chartmogul" })}
          >
            <Revenue
              revenue={revenue}
              onConnect={() => navigate({ view: "chartmogul" })}
            />
          </Section>

          <Section title="Roadmap" onOpen={() => navigate({ view: "roadmap" })}>
            <SectionRows
              loaded={roadmap}
              empty="Nothing on the roadmap yet."
              render={(map) =>
                nowFirst(map.initiatives)
                  .slice(0, 5)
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

          <Section title="Files" onOpen={() => navigate({ view: "reports" })}>
            <SectionRows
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
          </Section>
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

/** A figure across the top: its name over its number, opening the page it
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
      {...stylex.props(styles.figure, focusStyles.ringInset)}
    >
      <span {...stylex.props(styles.figureLabel)}>{label}</span>
      {loaded.state === "loading" ? (
        <SkeletonBar width="48%" line="figure" />
      ) : (
        <span {...stylex.props(styles.figureValue)}>
          {loaded.state === "ready" ? value(loaded.data) : "–"}
        </span>
      )}
    </ListRow>
  );
}

/** A source on the home: its name, which opens its page, over its rows. */
function Section({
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
    <section {...stylex.props(styles.section, wide && styles.wide)}>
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
    </section>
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

const GHOST_WIDTHS = ["62%", "48%", "71%", "54%", "66%"];

/** One line: a glyph, the title, a quiet word on where it is from, and when. */
function HomeRow({
  lead,
  title,
  sub,
  meta,
  onClick,
}: {
  lead: React.ReactNode;
  title: string;
  sub?: string;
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
        height={140}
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

// Every line of text on the home is `text.label`; the figures are the one
// larger size. Rows and section names share one inset (`space.s8`), and the
// lists outdent by it so their text sits on the page title's edge.
const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: space.s40,
    width: "100%",
    maxWidth: libraryHomeScale.maxWidth,
    // A full-width page's body owns its inset: the header's, so the rows'
    // text sits under the title. A phone's page column already has one.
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
    gap: space.s8,
    marginInline: `calc(-1 * ${space.s8})`,
  },
  figure: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s4,
    minWidth: 0,
    borderWidth: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.hover },
    },
    paddingInline: space.s8,
    paddingBlock: space.s6,
    textAlign: "left",
    cursor: "pointer",
  },
  figureLabel: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  figureValue: {
    fontSize: text.sectionTitle,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
    letterSpacing: tracking.tight,
    lineHeight: leading.title,
    color: color.fg,
  },
  sections: {
    display: "grid",
    gridTemplateColumns: {
      default: libraryHomeScale.columns,
      [media.phone]: libraryHomeScale.column,
    },
    columnGap: space.s40,
    rowGap: space.s40,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    minWidth: 0,
    marginInline: `calc(-1 * ${space.s8})`,
  },
  wide: { gridColumn: "1 / -1" },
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
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
    cursor: "pointer",
  },
  chevron: { color: color.faint },
  rows: { display: "flex", flexDirection: "column" },
  ghostRow: {
    display: "flex",
    alignItems: "center",
    minHeight: controlHeight.md,
    paddingInline: space.s8,
  },
  row: { gap: space.s10 },
  lead: { display: "flex", flexShrink: 0, color: color.faint },
  // One line: the title truncates only when it alone is too long, and the
  // quiet word after it shows whole or wraps out of sight below the clip.
  rowText: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s8,
    minWidth: 0,
    flex: "1",
    height: libraryHomeScale.line,
    overflow: "hidden",
    fontSize: text.label,
  },
  rowTitle: {
    minWidth: 0,
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  rowSub: {
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  quiet: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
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
    paddingBlock: space.s6,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  connect: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s8,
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
