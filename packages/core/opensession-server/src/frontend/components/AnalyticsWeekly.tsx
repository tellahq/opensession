import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useState } from "react";
import { color, media, space, stroke, text, weight } from "../ui/tokens.stylex";
import { analyticsScale, pageMedia } from "../lib/pages.stylex";
import { docTitle, PRODUCT_NAME } from "../lib/brand";
import { fetchWeeklyUsage } from "../lib/api";
import { fmt, shortDate, slot, VIZ_CLASS } from "../lib/viz";
import {
  DETAIL_COUNTING_START,
  FAILURE_REASON_LABELS,
  USAGE_APPS,
  USAGE_APP_LABELS,
  USAGE_MODES,
  USAGE_MODE_LABELS,
  placeLabel,
  type UsageWeek,
  type WeeklyUsage,
} from "../../shared/usage-weekly";
import { Page } from "../ui/page";
import { InlineAlert } from "../ui/state";
import { OptionSelect } from "../ui/select";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { PinToSidebarButton } from "./PinToSidebarButton";
import { UserAvatar } from "./UserAvatar";
import {
  BarChart,
  ChartCard,
  StatTile,
  VizStyle,
  type Series,
} from "./viz/chart-kit";

/**
 * Analytics → Weekly: per week (Monday to Sunday, UTC) and per person, from
 * GET /api/analytics/weekly (src/server/analytics-weekly.ts). Agents read
 * the same numbers through the roadmap's usage_numbers tool.
 */

export type AnalyticsTab = "daily" | "weekly";

const fmtInt = (n: number) => n.toLocaleString("en-US");
const fmtUsd = (n: number) =>
  n >= 1000 ? `$${fmt(n)}` : n > 0 ? `$${n.toFixed(2)}` : "–";
const fmtRate = (n: number | null) => (n === null ? "–" : n.toFixed(1));

const STAT_LABELS = [
  "People active",
  "Sessions started",
  "Turns",
  "Failed per 100 turns",
  "Automation runs",
  "PRs merged",
  "Cost at list price",
  "Model requests",
] as const;

const MODE_SERIES: Series[] = USAGE_MODES.map((mode, i) => ({
  label: USAGE_MODE_LABELS[mode],
  color: slot(i + 1),
  value: mode,
}));

function weekLabel(w: UsageWeek): string {
  return `Week of ${shortDate(w.week)}${w.partial ? " (so far)" : ""}`;
}

/** The change from the week before, as a tile's delta. */
function change(
  now: number | null,
  before: number | null | undefined,
  upIsGood: boolean | null,
): { label: string; good: boolean | null } | undefined {
  if (now === null || before === null || before === undefined) return;
  if (before === 0) return;
  const pctChange = Math.round((100 * (now - before)) / before);
  if (pctChange === 0) return { label: "same as week before", good: null };
  return {
    label: `${pctChange > 0 ? "+" : ""}${pctChange}% vs week before`,
    good: upIsGood === null ? null : pctChange > 0 === upIsGood,
  };
}

function modeSplit(m: Record<string, number>): string {
  return (
    USAGE_MODES.filter((k) => m[k])
      .map((k) => `${fmtInt(m[k]!)} ${k}`)
      .join(" · ") || "none"
  );
}

/** Daily (a date range) or Weekly, in the page's controls. */
export function AnalyticsViewSwitch({
  tab,
  onTab,
}: {
  tab: AnalyticsTab;
  onTab: (tab: AnalyticsTab) => void;
}) {
  return (
    <Segmented
      label="Analytics view"
      size="sm"
      value={tab}
      onValueChange={(value) => onTab(value === "weekly" ? "weekly" : "daily")}
    >
      <SegmentedOption value="daily">Daily</SegmentedOption>
      <SegmentedOption value="weekly">Weekly</SegmentedOption>
    </Segmented>
  );
}

export function AnalyticsWeekly({
  onTab,
}: {
  onTab: (tab: AnalyticsTab) => void;
}) {
  const [data, setData] = useState<WeeklyUsage | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    document.title = docTitle("Analytics");
    let alive = true;
    fetchWeeklyUsage()
      .then((next) => alive && setData(next))
      .catch(
        (e) => alive && setError(e?.message || "Failed to load weekly numbers"),
      );
    return () => {
      alive = false;
    };
  }, []);

  const weeks = data?.weeks ?? [];
  // The last whole week by default: it is the one a weekly update reports,
  // and a week still running compares badly with every finished one.
  const fallback =
    weeks.length > 1 && weeks.at(-1)?.partial ? weeks.at(-2) : weeks.at(-1);
  const index = Math.max(
    0,
    weeks.findIndex((w) => w.week === (picked ?? fallback?.week)),
  );
  const week = weeks[index];
  const prior = index > 0 ? weeks[index - 1] : undefined;
  const t = week?.totals;
  // Apps, reasons, stuck turns and places exist from this day on.
  const counted = !!week && week.to >= DETAIL_COUNTING_START;
  const sinceCounting = `Counted from ${shortDate(DETAIL_COUNTING_START)}.`;
  const p = !week?.partial ? prior?.totals : undefined;
  const newestFirst = [...weeks].reverse();

  return (
    <Page
      title="Analytics"
      width="full"
      scroll={false}
      // A hook for VizStyle's rules.
      className={VIZ_CLASS}
      controls={
        <div {...stylex.props(styles.controls)}>
          <AnalyticsViewSwitch tab="weekly" onTab={onTab} />
          {weeks.length > 0 && week && (
            <div {...stylex.props(styles.weekPicker)}>
              <OptionSelect
                label="Week"
                size="sm"
                value={week.week}
                options={newestFirst.map((w) => ({
                  value: w.week,
                  label: weekLabel(w),
                }))}
                onChange={setPicked}
              />
            </div>
          )}
        </div>
      }
      action={<PinToSidebarButton page="analytics" name="Analytics" />}
    >
      <VizStyle />
      <div data-page-scroll {...stylex.props(styles.scroll)}>
        <div {...stylex.props(styles.column)}>
          {error && (
            <InlineAlert appearance="plain" xstyle={styles.blockTop}>
              {error}
            </InlineAlert>
          )}
          {!t && !error && (
            <div
              {...stylex.props(styles.grid)}
              role="status"
              aria-label="Loading weekly numbers"
            >
              {STAT_LABELS.map((label) => (
                <StatTile key={label} label={label} loading />
              ))}
            </div>
          )}
          {week && t && (
            <>
              <div {...stylex.props(styles.grid)}>
                <StatTile
                  label="People active"
                  value={fmtInt(t.activePeople)}
                  delta={change(t.activePeople, p?.activePeople, true)}
                />
                <StatTile
                  label="Sessions started"
                  value={fmtInt(t.sessionsStarted)}
                  delta={change(t.sessionsStarted, p?.sessionsStarted, true)}
                  sub={modeSplit(t.sessionsByMode)}
                />
                <StatTile
                  label="Turns"
                  value={fmtInt(t.turns)}
                  delta={change(t.turns, p?.turns, true)}
                  sub={
                    counted
                      ? `${fmtInt(t.cancelledTurns)} cancelled · ${fmtInt(t.stuckTurns)} stuck`
                      : `${fmtInt(t.cancelled)} cancelled`
                  }
                />
                <StatTile
                  label="Failed per 100 turns"
                  value={fmtRate(t.failedPer100)}
                  delta={change(t.failedPer100, p?.failedPer100, false)}
                  sub={`${fmtInt(t.failedTurns)} failed turns`}
                />
                <StatTile
                  label="Automation runs"
                  value={fmtInt(t.automationRuns)}
                  delta={change(t.automationRuns, p?.automationRuns, null)}
                  sub={`${fmtInt(t.failedAutomationRuns)} with a failed turn`}
                />
                <StatTile
                  label="PRs merged"
                  value={fmtInt(t.prsMerged)}
                  delta={change(t.prsMerged, p?.prsMerged, true)}
                  sub={`${fmtInt(t.prsOpened)} opened`}
                />
                <StatTile
                  label="Cost at list price"
                  value={fmtUsd(t.costUsd)}
                  delta={change(t.costUsd, p?.costUsd, null)}
                  sub={
                    t.unmeasuredDays
                      ? `${t.unmeasuredDays} days not measured`
                      : "not what was paid"
                  }
                />
                <StatTile
                  label="Model requests"
                  value={fmt(t.requests)}
                  delta={change(t.requests, p?.requests, null)}
                  sub={`${fmt(t.totalTokens)} tokens`}
                />
              </div>

              <div {...stylex.props(styles.grid1)}>
                <ChartCard
                  title="Week by week"
                  subtitle="Newest first, Monday to Sunday (UTC)"
                >
                  <div {...stylex.props(styles.tableBox)}>
                    <table {...stylex.props(styles.table)}>
                      <thead>
                        <tr {...stylex.props(styles.headRow)}>
                          <th {...stylex.props(styles.head)}>Week</th>
                          <th {...stylex.props(styles.headNum)}>People</th>
                          <th {...stylex.props(styles.headNum)}>Sessions</th>
                          <th {...stylex.props(styles.headNum)}>Turns</th>
                          <th {...stylex.props(styles.headNum)}>Failed</th>
                          <th {...stylex.props(styles.headNum)}>Runs</th>
                          <th {...stylex.props(styles.headNum)}>Failed runs</th>
                          <th {...stylex.props(styles.headNum)}>PRs</th>
                          <th {...stylex.props(styles.headNum)}>Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {newestFirst.map((w) => (
                          <tr key={w.week} {...stylex.props(styles.row)}>
                            <td
                              {...stylex.props(
                                styles.cell,
                                w.week === week.week && styles.cellStrong,
                              )}
                            >
                              {shortDate(w.week)}
                              {w.partial && (
                                <span {...stylex.props(styles.faint)}>
                                  {" "}
                                  so far
                                </span>
                              )}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(w.totals.activePeople)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(w.totals.sessionsStarted)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(w.totals.turns)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtRate(w.totals.failedPer100)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(w.totals.automationRuns)}
                            </td>
                            <td
                              {...stylex.props(
                                styles.num,
                                w.totals.failedAutomationRuns > 0 && styles.red,
                              )}
                            >
                              {fmtInt(w.totals.failedAutomationRuns)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(w.totals.prsMerged)}
                              <span {...stylex.props(styles.faint)}>
                                {" "}
                                / {fmtInt(w.totals.prsOpened)}
                              </span>
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtUsd(w.totals.costUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p {...stylex.props(styles.note)}>
                    Failed = failed turns per 100. Failed runs = automation runs
                    with a failed turn. PRs = merged / opened from{" "}
                    {PRODUCT_NAME} sessions.
                  </p>
                </ChartCard>
              </div>

              <div {...stylex.props(styles.grid2)}>
                <ChartCard
                  title="Turns per week"
                  subtitle="By session mode"
                  series={MODE_SERIES}
                >
                  <BarChart
                    labels={weeks.map((w) => w.week)}
                    series={MODE_SERIES}
                    values={weeks.map((w) =>
                      USAGE_MODES.map((mode) => w.totals.turnsByMode[mode]),
                    )}
                    mode="stacked"
                    formatValue={fmtInt}
                  />
                </ChartCard>
                <ChartCard
                  title="Models"
                  subtitle={`${weekLabel(week)} · cost at list price by provider and model`}
                >
                  <div {...stylex.props(styles.tableBox)}>
                    <table {...stylex.props(styles.table)}>
                      <thead>
                        <tr {...stylex.props(styles.headRow)}>
                          <th {...stylex.props(styles.head)}>Model</th>
                          <th {...stylex.props(styles.headNum)}>Requests</th>
                          <th {...stylex.props(styles.headNum)}>Tokens</th>
                          <th {...stylex.props(styles.headNum)}>Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {week.providers.map((prov) => (
                          <React.Fragment key={prov.provider}>
                            <tr {...stylex.props(styles.row)}>
                              <td
                                {...stylex.props(
                                  styles.nameCell,
                                  styles.cellStrong,
                                )}
                              >
                                {prov.provider}
                              </td>
                              <td {...stylex.props(styles.numStrong)}>
                                {fmt(prov.requests)}
                              </td>
                              <td {...stylex.props(styles.numStrong)}>
                                {fmt(prov.totalTokens)}
                              </td>
                              <td {...stylex.props(styles.numStrong)}>
                                {fmtUsd(prov.costUsd)}
                              </td>
                            </tr>
                            {week.models
                              .filter((m) => m.provider === prov.provider)
                              .slice(0, 6)
                              .map((m) => (
                                <tr key={m.model}>
                                  <td {...stylex.props(styles.modelCell)}>
                                    {m.model}
                                  </td>
                                  <td {...stylex.props(styles.num)}>
                                    {fmt(m.requests)}
                                  </td>
                                  <td {...stylex.props(styles.num)}>
                                    {fmt(m.totalTokens)}
                                  </td>
                                  <td {...stylex.props(styles.num)}>
                                    {fmtUsd(m.costUsd)}
                                  </td>
                                </tr>
                              ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p {...stylex.props(styles.note)}>
                    {week.providers.length
                      ? "What this traffic would cost on the API, not what was paid."
                      : "No model usage recorded this week."}
                  </p>
                </ChartCard>
              </div>

              <div {...stylex.props(styles.grid2)}>
                <ChartCard
                  title="Why turns failed"
                  subtitle={`${weekLabel(week)} · failed turns by reason`}
                >
                  <ShareTable
                    head="Reason"
                    unit="Turns"
                    rows={t.failureReasons.map((r) => ({
                      key: r.reason,
                      label: FAILURE_REASON_LABELS[r.reason] ?? r.reason,
                      value: r.turns,
                    }))}
                    empty={
                      counted
                        ? "No failed turns this week."
                        : `No reasons for this week. ${sinceCounting}`
                    }
                  />
                </ChartCard>
                <ChartCard
                  title="Messages by app"
                  subtitle={`${weekLabel(week)} · where people sent messages from`}
                >
                  <ShareTable
                    head="App"
                    unit="Messages"
                    rows={USAGE_APPS.filter(
                      (app) => t.messagesByApp[app] > 0,
                    ).map((app) => ({
                      key: app,
                      label: USAGE_APP_LABELS[app],
                      value: t.messagesByApp[app],
                    }))}
                    empty={
                      counted
                        ? "No messages this week."
                        : `No apps for this week. ${sinceCounting}`
                    }
                  />
                </ChartCard>
              </div>

              <div {...stylex.props(styles.grid1)}>
                <ChartCard
                  title="People"
                  subtitle={`${weekLabel(week)} · sessions, turns, failures, PRs and cost per person`}
                >
                  <div {...stylex.props(styles.tableBox)}>
                    <table {...stylex.props(styles.table)}>
                      <thead>
                        <tr {...stylex.props(styles.headRow)}>
                          <th {...stylex.props(styles.head)}>Person</th>
                          <th {...stylex.props(styles.headNum)}>Started</th>
                          <th {...stylex.props(styles.headWide)}>By mode</th>
                          <th {...stylex.props(styles.headNum)}>Turns</th>
                          <th {...stylex.props(styles.headNum)}>
                            Failed / 100
                          </th>
                          {counted && (
                            <th {...stylex.props(styles.headNum)}>Stuck</th>
                          )}
                          <th {...stylex.props(styles.headNum)}>PRs</th>
                          <th {...stylex.props(styles.headNum)}>Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {week.people.map((person) => (
                          <tr key={person.name} {...stylex.props(styles.row)}>
                            <td
                              {...stylex.props(
                                styles.personCell,
                                person.unattributed && styles.faint,
                              )}
                            >
                              <span {...stylex.props(styles.person)}>
                                {!person.unattributed && (
                                  <UserAvatar name={person.name} size={18} />
                                )}
                                <span {...stylex.props(styles.ellipsis)}>
                                  {person.unattributed
                                    ? `${person.name} (no person)`
                                    : person.name}
                                </span>
                              </span>
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(person.sessionsStarted)}
                            </td>
                            <td {...stylex.props(styles.wide)}>
                              {modeSplit(person.sessionsByMode)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(person.turns)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtRate(person.failedPer100)}
                            </td>
                            {counted && (
                              <td {...stylex.props(styles.num)}>
                                {fmtInt(person.stuckTurns)}
                              </td>
                            )}
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(person.prsMerged)}
                              <span {...stylex.props(styles.faint)}>
                                {" "}
                                / {fmtInt(person.prsOpened)}
                              </span>
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtUsd(person.costUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {week.people.length === 0 && (
                    <p {...stylex.props(styles.note)}>
                      Nobody used {PRODUCT_NAME} this week.
                    </p>
                  )}
                </ChartCard>
              </div>

              <div {...stylex.props(styles.grid2)}>
                <ChartCard
                  title="Places opened"
                  subtitle={`${weekLabel(week)} · pages and places people opened`}
                >
                  <ShareTable
                    head="Place"
                    unit="Opens"
                    extra="People"
                    rows={week.places.slice(0, 15).map((place) => ({
                      key: place.place,
                      label: placeLabel(place.place),
                      value: place.opens,
                      extra: place.people,
                    }))}
                    empty={
                      counted
                        ? "No places opened this week."
                        : `No places for this week. ${sinceCounting}`
                    }
                  />
                </ChartCard>
                <ChartCard
                  title="Automations"
                  subtitle={`${weekLabel(week)} · runs and failures`}
                >
                  <div {...stylex.props(styles.tableBox)}>
                    <table {...stylex.props(styles.table)}>
                      <thead>
                        <tr {...stylex.props(styles.headRow)}>
                          <th {...stylex.props(styles.head)}>Automation</th>
                          <th {...stylex.props(styles.headNum)}>Runs</th>
                          <th {...stylex.props(styles.headNum)}>Failed</th>
                          <th {...stylex.props(styles.headNum)}>Turns</th>
                          <th {...stylex.props(styles.headNum)}>Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {week.automations.slice(0, 15).map((a) => (
                          <tr key={a.name} {...stylex.props(styles.row)}>
                            <td {...stylex.props(styles.nameCell)}>{a.name}</td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(a.runs)}
                            </td>
                            <td
                              {...stylex.props(
                                styles.num,
                                a.failedRuns > 0 && styles.red,
                              )}
                            >
                              {fmtInt(a.failedRuns)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtInt(a.turns)}
                            </td>
                            <td {...stylex.props(styles.num)}>
                              {fmtUsd(a.costUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p {...stylex.props(styles.note)}>
                    Failed = runs with a failed turn.
                  </p>
                </ChartCard>
              </div>

              <p {...stylex.props(styles.note, styles.foot)}>
                Apps, failure reasons, stuck and cancelled turns, and places
                opened are counted from {shortDate(DETAIL_COUNTING_START)}. A
                stuck turn is one a timeout ended or a restart had to recover.
              </p>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}

/** A few labelled counts with each one's share of the total. */
function ShareTable({
  head,
  unit,
  extra,
  rows,
  empty,
}: {
  head: string;
  unit: string;
  extra?: string;
  rows: Array<{ key: string; label: string; value: number; extra?: number }>;
  empty: string;
}) {
  if (!rows.length) return <p {...stylex.props(styles.note)}>{empty}</p>;
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <div {...stylex.props(styles.tableBox)}>
      <table {...stylex.props(styles.table)}>
        <thead>
          <tr {...stylex.props(styles.headRow)}>
            <th {...stylex.props(styles.head)}>{head}</th>
            <th {...stylex.props(styles.headNum)}>{unit}</th>
            {extra && <th {...stylex.props(styles.headNum)}>{extra}</th>}
            <th {...stylex.props(styles.headNum)}>Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} {...stylex.props(styles.row)}>
              <td {...stylex.props(styles.nameCell)}>{r.label}</td>
              <td {...stylex.props(styles.num)}>{fmtInt(r.value)}</td>
              {extra && (
                <td {...stylex.props(styles.num)}>{fmtInt(r.extra ?? 0)}</td>
              )}
              <td {...stylex.props(styles.num)}>
                {total ? `${Math.round((100 * r.value) / total)}%` : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const styles = stylex.create({
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: analyticsScale.column,
    paddingInline: { default: space.s16, [pageMedia.md]: space.s24 },
    paddingBottom: space.s40,
  },
  controls: {
    marginInlineStart: { default: "auto", [media.phone]: space.s0 },
    display: "flex",
    alignItems: "center",
    // On a phone the picker takes its own row under the switch.
    flexWrap: { default: "nowrap", [media.phone]: "wrap" },
    gap: space.s8,
  },
  weekPicker: {
    display: "flex",
    flexShrink: 0,
    flexBasis: { default: "auto", [media.phone]: "100%" },
  },
  scroll: { minHeight: 0, flex: 1, overflowY: "auto", isolation: "isolate" },
  blockTop: { marginTop: space.s16 },
  grid: {
    marginTop: space.s16,
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [pageMedia.md]: "repeat(4, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  grid1: {
    marginTop: space.s16,
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: space.s12,
  },
  grid2: {
    marginTop: space.s16,
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [pageMedia.lg]: "repeat(2, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  tableBox: { overflowX: "auto" },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: text.label,
  },
  headRow: {
    textAlign: "left",
    fontSize: text.meta,
    color: color.faint,
  },
  head: {
    paddingBottom: space.s6,
    fontWeight: weight.medium,
    whiteSpace: "nowrap",
  },
  headNum: {
    paddingBottom: space.s6,
    paddingInlineStart: space.s12,
    textAlign: "right",
    fontWeight: weight.medium,
    whiteSpace: "nowrap",
  },
  headWide: {
    display: { default: "none", [pageMedia.md]: "table-cell" },
    paddingBottom: space.s6,
    paddingInlineStart: space.s12,
    textAlign: "left",
    fontWeight: weight.medium,
  },
  row: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
  },
  cell: {
    paddingBlock: space.s6,
    color: color.fg,
    whiteSpace: "nowrap",
  },
  cellStrong: { fontWeight: weight.medium, color: color.fg },
  num: {
    paddingBlock: space.s6,
    paddingInlineStart: space.s12,
    textAlign: "right",
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  numStrong: {
    paddingBlock: space.s6,
    paddingInlineStart: space.s12,
    textAlign: "right",
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  wide: {
    display: { default: "none", [pageMedia.md]: "table-cell" },
    paddingBlock: space.s6,
    paddingInlineStart: space.s12,
    color: color.dim,
    whiteSpace: "nowrap",
  },
  personCell: {
    maxWidth: analyticsScale.personCellMax,
    paddingBlock: space.s6,
    color: color.fg,
  },
  person: { display: "flex", alignItems: "center", gap: space.s8 },
  ellipsis: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  nameCell: {
    maxWidth: analyticsScale.automationCellMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingBlock: space.s6,
    color: color.fg,
  },
  modelCell: {
    maxWidth: analyticsScale.automationCellMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingBlock: space.s4,
    paddingInlineStart: space.s12,
    color: color.dim,
  },
  faint: { color: color.faint },
  red: { color: color.red },
  note: {
    margin: 0,
    marginTop: space.s8,
    fontSize: text.label,
    color: color.faint,
  },
  foot: { marginTop: space.s16 },
});
