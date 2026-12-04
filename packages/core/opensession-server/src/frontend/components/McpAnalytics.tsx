import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { docTitle } from "../lib/brand";
import {
  connectMcpAnalytics,
  deleteMcpChart,
  disconnectMcpAnalytics,
  fetchMcpCharts,
  pinMcpChart,
  fetchMcpAnalyticsStatus,
  fetchMcpAnalyticsSummary,
  fetchModels,
  type McpAnalyticsRange,
  type McpAnalyticsStatus,
  type McpAnalyticsSummary,
  type McpCharts,
  type ModelOption,
} from "../lib/api";
import {
  bucketLabel,
  bucketTitle,
  fmtCount,
  fmtPercent,
  journeyInsights,
  mcpAnalyticsSnapshot,
  RANGES,
  rangeLabel,
  suggestedQuestions,
} from "../lib/mcp-analytics-view";
import {
  resolveNewSessionEffort,
  resolveNewSessionModel,
} from "../lib/default-model-pref";
import { errorMessage } from "../lib/error-message";
import type { PageAskRequest } from "../lib/page-ask";
import { mcpAnalyticsScale } from "../lib/mcp-analytics.stylex";
import { analyticsScale, pageMedia } from "../lib/pages.stylex";
import { viewerScrim } from "../lib/viewer.stylex";
import { slot, VIZ_CLASS } from "../lib/viz";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { MENU_ICON, Menu } from "../ui/menu";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { EmptyState, InlineAlert, Skeleton, SkeletonBar } from "../ui/state";
import { Dot } from "../ui/status";
import { toast } from "../ui/toast";
import {
  blur,
  color,
  controlHeight,
  corner,
  media,
  motion,
  opacity,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { Page } from "../ui/page";
import { Composer } from "./Composer";
import { PinToSidebarButton } from "./PinToSidebarButton";
import {
  IconArrowUpRight,
  IconCalendar,
  IconDotsHorizontal,
  IconKey,
  IconLogOut,
  IconRefresh,
  IconWrench,
} from "./icons";
import { ChartCard, StatTile, VizCard, VizStyle } from "./viz/chart-kit";
import { JourneyChart } from "./viz/journey-chart";
import { McpChartCard } from "./viz/mcp-chart-card";
import { LineChart } from "./viz/trend-charts";

/**
 * PostHog (Library → PostHog): how agents use an MCP server, from
 * the `$mcp_tool_call` events PostHog's MCP analytics SDK records. Tool
 * calls and errors, the tools agents reach for, and session journeys: the
 * order agents call tools in and where sessions end or fail. An Ask bar
 * under it opens a session with the page's numbers.
 *
 * One PostHog key serves the whole instance (src/server/mcp-analytics.ts).
 * Before a key exists the page is its own setup.
 */

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: analyticsScale.column,
    paddingInline: { default: space.s16, [pageMedia.md]: space.s24 },
  },
  columnFoot: { paddingBottom: space.s40 },
  grow: { minWidth: 0, flex: 1 },
  flush: { margin: 0 },
  blockTop: { marginTop: space.s16 },
  connect: { marginTop: { default: space.s48, [media.phone]: space.s24 } },
  connectForm: {
    marginInline: "auto",
    marginTop: space.s24,
    display: "flex",
    flexDirection: "column",
    width: "100%",
    maxWidth: mcpAnalyticsScale.connectWidth,
    gap: space.s8,
  },
  connectRow: {
    display: "flex",
    gap: space.s8,
    flexDirection: { default: "row", [media.phone]: "column" },
  },
  connectError: {
    marginInline: "auto",
    marginTop: space.s12,
    maxWidth: mcpAnalyticsScale.connectWidth,
  },
  connectHint: {
    margin: 0,
    marginTop: space.s16,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  keepKey: { marginTop: space.s8, display: "flex", justifyContent: "center" },
  tiles: {
    marginTop: space.s16,
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [pageMedia.lg]: "repeat(4, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  tilePad: { paddingInline: space.s20, paddingBlock: space.s16 },
  charts: {
    marginTop: space.s12,
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      [pageMedia.lg]: "repeat(2, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  wide: { gridColumn: { default: null, [pageMedia.lg]: "span 2 / span 2" } },
  insights: {
    margin: 0,
    marginTop: space.s4,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    fontSize: text.label,
    color: color.dim,
  },
  insight: { display: "flex", alignItems: "baseline", gap: space.s8 },
  strong: { fontWeight: weight.medium, color: color.fg },
  list: { display: "flex", flexDirection: "column" },
  toolRow: {
    display: "flex",
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: color.line,
    paddingBlock: space.s6,
  },
  toolName: {
    ...truncate,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  toolMeta: {
    ...truncate,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  figure: {
    width: mcpAnalyticsScale.figureColumn,
    textAlign: "right",
    fontSize: text.label,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
  },
  red: { color: color.red },
  empty: {
    margin: 0,
    paddingBlock: space.s24,
    textAlign: "center",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  more: { alignSelf: "flex-start", marginTop: space.s6 },
  galleryRow: {
    display: "flex",
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s10,
    paddingBlock: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: color.line,
  },
  source: {
    margin: 0,
    marginTop: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  controls: {
    marginLeft: { default: "auto", [media.phone]: 0 },
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  chip: { flexShrink: 0 },
  noUnderline: { textDecorationLine: "none" },
  body: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  // Its own stacking context: a chart's readout rides the sticky layer to
  // clear the cards around it, and must stay under the header and the Ask
  // bar, which sit outside the scroller.
  scroll: { minHeight: 0, flex: 1, overflowY: "auto", isolation: "isolate" },
  fade: {
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  loading: { opacity: opacity.glyphMuted },
  askBar: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    paddingTop: space.s24,
    paddingBottom: {
      default: space.s16,
      [media.phone]: mcpAnalyticsScale.askPadBottomPhone,
    },
  },
  askColumn: { position: "relative", maxWidth: mcpAnalyticsScale.askWidth },
  suggestions: {
    pointerEvents: "auto",
    marginBottom: space.s8,
    display: "flex",
    gap: space.s6,
    overflowX: "auto",
    scrollbarWidth: "none",
    marginInline: {
      default: null,
      [media.phone]: `calc(-1 * ${space.s16})`,
      [media.desktop]: "auto",
    },
    paddingInline: { default: null, [media.phone]: space.s16 },
    width: { default: null, [media.desktop]: "fit-content" },
    maxWidth: { default: null, [media.desktop]: "100%" },
    flexWrap: { default: null, [media.desktop]: "wrap" },
    justifyContent: { default: null, [media.desktop]: "center" },
    "::-webkit-scrollbar": { display: "none" },
  },
  composerHost: {
    pointerEvents: "auto",
    position: "relative",
    isolation: "isolate",
  },
  frost: {
    position: "absolute",
    inset: 0,
    zIndex: mcpAnalyticsScale.frostLayer,
    borderRadius: radius.composer,
    ["cornerShape"]: corner.squircle,
    backdropFilter: blur.glassControl,
  },
  askFade: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    top: 0,
    pointerEvents: "none",
    backgroundImage: viewerScrim.toBottom,
  },
});

const RANGE_KEY = "opensession-mcp-analytics-range";
const TOOL_KEY = "opensession-mcp-analytics-tool";

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Private mode: the choice just isn't kept.
  }
}

function initialRange(): McpAnalyticsRange {
  const stored = readStored(RANGE_KEY);
  return RANGES.find((r) => r.value === stored)?.value ?? "7d";
}

function RangeMenu({
  value,
  onChange,
  compact,
}: {
  value: McpAnalyticsRange;
  onChange: (range: McpAnalyticsRange) => void;
  compact: boolean;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="md"
            icon={compact ? undefined : <IconCalendar size={20} />}
            caret
            aria-label={`Range, ${rangeLabel(value)}`}
            xstyle={styles.chip}
          >
            {rangeLabel(value)}
          </Button>
        }
      />
      <Menu.Popup align="end">
        <Menu.RadioGroup
          value={value}
          onValueChange={(next) => {
            const pick = RANGES.find((r) => r.value === next);
            if (pick) onChange(pick.value);
          }}
        >
          {RANGES.map((r) => (
            <Menu.RadioItem key={r.value} value={r.value} closeOnClick>
              <span {...stylex.props(styles.grow)}>{r.label}</span>
              <Menu.Check on={value === r.value} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
}

/** Which sessions the journeys are of: every one, or those that called one
 *  tool. */
function FocusMenu({
  value,
  tools,
  onChange,
}: {
  value: string | null;
  tools: string[];
  onChange: (tool: string | null) => void;
}) {
  const ALL = "__all__";
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="md"
            icon={<IconWrench size={20} />}
            caret
            aria-label={`Journeys of ${value ?? "all sessions"}`}
            xstyle={styles.chip}
          >
            {value ?? "All sessions"}
          </Button>
        }
      />
      <Menu.Popup align="end">
        <Menu.RadioGroup
          value={value ?? ALL}
          onValueChange={(next) => onChange(next === ALL ? null : String(next))}
        >
          <Menu.RadioItem value={ALL} closeOnClick>
            <span {...stylex.props(styles.grow)}>All sessions</span>
            <Menu.Check on={!value} />
          </Menu.RadioItem>
          <Menu.Separator />
          {tools.map((tool) => (
            <Menu.RadioItem key={tool} value={tool} closeOnClick>
              <span {...stylex.props(styles.grow)}>{tool}</span>
              <Menu.Check on={value === tool} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
}

function ConnectForm({
  onConnected,
  error: initialError,
}: {
  onConnected: (status: McpAnalyticsStatus) => void;
  error?: string;
}) {
  const [key, setKey] = useState("");
  const [projectId, setProjectId] = useState("");
  const [region, setRegion] = useState<"us" | "eu">("us");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ?? "");
  const ready = !!key.trim() && !!projectId.trim();
  const submit = () => {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    connectMcpAnalytics({
      apiKey: key.trim(),
      projectId: projectId.trim(),
      region,
    })
      .then(onConnected)
      .catch((e) => setError(errorMessage(e, "Could not connect PostHog")))
      .finally(() => setBusy(false));
  };
  return (
    <EmptyState
      placement="page"
      art="chart"
      title="Connect PostHog"
      xstyle={styles.connect}
    >
      <p {...stylex.props(styles.flush)}>
        See which tools agents call on your MCP server, in what order, and where
        their sessions fail. One key connects it for everyone here.
      </p>
      <form
        {...stylex.props(styles.connectForm)}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Segmented
          label="PostHog region"
          value={region}
          onValueChange={(next) => setRegion(next === "eu" ? "eu" : "us")}
          fill
        >
          <SegmentedOption value="us">US Cloud</SegmentedOption>
          <SegmentedOption value="eu">EU Cloud</SegmentedOption>
        </Segmented>
        <div {...stylex.props(styles.connectRow)}>
          <Input
            inputMode="numeric"
            autoComplete="off"
            aria-label="PostHog project ID"
            placeholder="Project ID"
            size="lg"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            xstyle={styles.grow}
          />
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            aria-label="PostHog personal API key"
            placeholder="Personal API key"
            size="lg"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            xstyle={styles.grow}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={!ready || busy}
        >
          {busy ? "Connecting" : "Connect"}
        </Button>
      </form>
      {error && (
        <InlineAlert appearance="plain" xstyle={styles.connectError}>
          {error}
        </InlineAlert>
      )}
      <p {...stylex.props(styles.connectHint)}>
        In PostHog, open Settings, then Personal API keys, and add a key with
        read access to Query and Project. The page reads the $mcp_tool_call
        events PostHog's MCP analytics SDK sends.
      </p>
    </EmptyState>
  );
}

function DashboardSkeleton() {
  return (
    <Skeleton label="Loading PostHog">
      <div {...stylex.props(styles.tiles)}>
        {["42%", "38%", "58%", "36%"].map((width) => (
          <VizCard key={width} xstyle={styles.tilePad}>
            <SkeletonBar width={width} />
            <SkeletonBar width="72%" line="figure" />
            <SkeletonBar width="48%" line="supporting" />
          </VizCard>
        ))}
      </div>
    </Skeleton>
  );
}

function ToolsCard({
  summary,
  onFocus,
}: {
  summary: McpAnalyticsSummary;
  onFocus: (tool: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? summary.tools : summary.tools.slice(0, 8);
  return (
    <ChartCard title="Tools" subtitle="Calls, sessions and error rate">
      {summary.tools.length === 0 ? (
        <p {...stylex.props(styles.empty)}>No tool calls in this range.</p>
      ) : (
        <div {...stylex.props(styles.list)}>
          {shown.map((tool) => {
            const rate = tool.calls ? tool.errors / tool.calls : 0;
            return (
              <div key={tool.tool} {...stylex.props(styles.toolRow)}>
                <div {...stylex.props(styles.grow)}>
                  <div {...stylex.props(styles.toolName)}>{tool.tool}</div>
                  <div {...stylex.props(styles.toolMeta)}>
                    {fmtCount(tool.sessions)} sessions
                  </div>
                </div>
                <span {...stylex.props(styles.figure)}>
                  {fmtCount(tool.calls)}
                </span>
                <span
                  {...stylex.props(styles.figure, rate >= 0.05 && styles.red)}
                >
                  {fmtPercent(tool.errors, tool.calls)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Journeys of sessions with ${tool.tool}`}
                  onClick={() => onFocus(tool.tool)}
                >
                  Journeys
                </Button>
              </div>
            );
          })}
          {summary.tools.length > 8 && (
            <Button
              variant="ghost"
              size="sm"
              xstyle={styles.more}
              onClick={() => setAll(!all)}
            >
              {all ? "Show less" : `Show all ${summary.tools.length}`}
            </Button>
          )}
        </div>
      )}
    </ChartCard>
  );
}

function Dashboard({
  summary,
  focus,
  onFocus,
  reload,
}: {
  summary: McpAnalyticsSummary;
  focus: string | null;
  onFocus: (tool: string | null) => void;
  reload: number;
}) {
  const { totals } = summary;
  const insights = journeyInsights(summary.journeys, summary.tool);
  const since = rangeLabel(summary.range);
  const callSeries = [
    { label: "Calls", color: slot(1) },
    { label: "Failed", color: slot(8) },
  ];
  return (
    <>
      <div {...stylex.props(styles.tiles)}>
        <StatTile
          label="Sessions"
          value={fmtCount(totals.sessions)}
          sub={since}
        />
        <StatTile
          label="Tool calls"
          value={fmtCount(totals.calls)}
          sub={since}
        />
        <StatTile
          label="Call error rate"
          value={fmtPercent(totals.errors, totals.calls)}
          sub={`${fmtCount(totals.errors)} failed calls`}
        />
        <StatTile
          label="Failing sessions"
          value={fmtPercent(totals.errorSessions, totals.sessions)}
          sub={`${fmtCount(totals.errorSessions)} sessions`}
        />
      </div>

      <div {...stylex.props(styles.charts)}>
        <div {...stylex.props(styles.wide)}>
          <ChartCard
            title="Session journeys"
            actions={
              <FocusMenu
                value={focus}
                tools={summary.tools.slice(0, 40).map((t) => t.tool)}
                onChange={onFocus}
              />
            }
          >
            {insights.length > 0 && (
              <ul {...stylex.props(styles.insights)}>
                {insights.map((insight) => (
                  <li
                    key={insight.parts.join("")}
                    {...stylex.props(styles.insight)}
                  >
                    <Dot tone={insight.tone === "error" ? "red" : "faint"} />
                    <span>
                      {insight.parts[0]}
                      <span {...stylex.props(styles.strong)}>
                        {insight.parts[1]}
                      </span>
                      {insight.parts[2]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {summary.journeys.length === 0 ? (
              <p {...stylex.props(styles.empty)}>
                No sessions to follow in this range.
              </p>
            ) : (
              <JourneyChart
                journeys={summary.journeys}
                focus={summary.tool}
                onSelectTool={onFocus}
              />
            )}
          </ChartCard>
        </div>
        <ChartCard
          title="Tool calls"
          subtitle={summary.bucket === "hour" ? "Per hour" : "Per day"}
          series={callSeries}
        >
          <LineChart
            label="Tool calls over time"
            labels={summary.buckets.map((b) => b.at)}
            series={callSeries}
            values={summary.buckets.map((b) => [b.calls, b.errors])}
            area
            zero
            lastInProgress
            formatValue={fmtCount}
            formatLabel={(at) => bucketLabel(at, summary.bucket)}
            formatTitle={(at) => bucketTitle(at, summary.bucket)}
          />
        </ChartCard>
        <ToolsCard summary={summary} onFocus={onFocus} />
      </div>
      <ChartsSection summary={summary} reload={reload} />
      <p {...stylex.props(styles.source)}>
        From PostHog · {summary.project.name} · updated{" "}
        {new Date(summary.fetchedAt).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}
      </p>
    </>
  );
}

/**
 * The dashboard's own charts, the standard ones and the team's, in the
 * order people put them there, and under them every chart that is not on
 * it: what sessions saved with opensession-mcp-analytics, a click from
 * the dashboard.
 */
function ChartsSection({
  summary,
  reload,
}: {
  summary: McpAnalyticsSummary;
  reload: number;
}) {
  const [charts, setCharts] = useState<McpCharts | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchMcpCharts()
      .then((next) => {
        if (!alive) return;
        setCharts(next);
        setError("");
      })
      .catch(
        (e) => alive && setError(errorMessage(e, "Failed to load charts")),
      );
    return () => {
      alive = false;
    };
  }, [reload]);

  if (error)
    return (
      <InlineAlert appearance="plain" xstyle={styles.blockTop}>
        {error}
      </InlineAlert>
    );
  if (!charts) return null;

  const byId = new Map(charts.charts.map((chart) => [chart.id, chart]));
  const onDashboard = charts.dashboard
    .map((id) => byId.get(id))
    .filter((chart) => !!chart);
  const pinned = new Set(onDashboard.map((chart) => chart.id));
  const rest = charts.charts.filter((chart) => !pinned.has(chart.id));

  const pin = (id: string, on: boolean) => {
    pinMcpChart(id, on)
      .then(({ dashboard }) => {
        setCharts({ ...charts, dashboard });
        toast(on ? "Added to the dashboard" : "Removed from the dashboard");
      })
      .catch((e) => toast(errorMessage(e, "Could not change the dashboard")));
  };
  const remove = (id: string) => {
    deleteMcpChart(id)
      .then(({ dashboard }) => {
        setCharts({
          charts: charts.charts.filter((chart) => chart.id !== id),
          dashboard,
        });
        toast("Chart deleted");
      })
      .catch((e) => toast(errorMessage(e, "Could not delete the chart")));
  };

  return (
    <>
      {onDashboard.length > 0 && (
        <div {...stylex.props(styles.charts)}>
          {onDashboard.map((chart) => (
            <McpChartCard
              key={chart.id}
              chart={chart}
              range={summary.range}
              bucket={summary.bucket}
              reload={reload}
              onUnpin={() => pin(chart.id, false)}
              onDelete={chart.standard ? undefined : () => remove(chart.id)}
            />
          ))}
        </div>
      )}
      <div {...stylex.props(styles.charts)}>
        <div {...stylex.props(styles.wide)}>
          <ChartCard
            title="More charts"
            subtitle={
              rest.length
                ? "Charts sessions saved, and standard ones off the dashboard"
                : undefined
            }
          >
            {rest.length === 0 ? (
              <p {...stylex.props(styles.empty)}>
                Ask below for a chart, like "Chart sessions per client each
                day". Charts sessions save land here.
              </p>
            ) : (
              <div {...stylex.props(styles.list)}>
                {rest.map((chart) => (
                  <div key={chart.id} {...stylex.props(styles.galleryRow)}>
                    <div {...stylex.props(styles.grow)}>
                      <div {...stylex.props(styles.toolName)}>
                        {chart.title}
                      </div>
                      <div {...stylex.props(styles.toolMeta)}>
                        {[
                          chart.description,
                          chart.standard
                            ? "Standard"
                            : chart.createdBy
                              ? `by ${chart.createdBy}`
                              : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => pin(chart.id, true)}
                    >
                      Add to dashboard
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </ChartCard>
        </div>
      </div>
    </>
  );
}

function AskBar({
  summary,
  connected,
  onAsk,
  onHeight,
}: {
  summary: McpAnalyticsSummary | null;
  connected: boolean;
  onAsk: (ask: PageAskRequest) => void;
  onHeight: (height: number) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [barEl, setBarEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!barEl) return;
    const observer = new ResizeObserver(() => onHeight(barEl.offsetHeight));
    observer.observe(barEl);
    return () => observer.disconnect();
  }, [barEl, onHeight]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [model, setModel] = useState("");

  useEffect(() => {
    fetchModels()
      .then(async (catalog) => {
        setModels(catalog.models);
        setDefaultModel(catalog.default);
        const preselect = await resolveNewSessionModel(catalog);
        if (preselect) setModel((current) => current || preselect);
      })
      .catch(() => {});
  }, []);

  const ask = (textValue: string, pastedTexts: string[] = []) => {
    const question = textValue.trim();
    if (!question && pastedTexts.length === 0) return false;
    if (!connected) {
      toast("Not connected. Try again in a moment.");
      return false;
    }
    onAsk({
      prompt: question,
      context: [
        ...pastedTexts,
        ...(summary ? [mcpAnalyticsSnapshot(summary)] : []),
      ],
      model,
      effort: resolveNewSessionEffort({ models, default: defaultModel }, model),
    });
    setPrompt("");
    return true;
  };

  return (
    <div ref={setBarEl} {...stylex.props(styles.askBar)}>
      <div aria-hidden {...stylex.props(styles.askFade)} />
      <div {...stylex.props(styles.column, styles.askColumn)}>
        {!prompt && summary && summary.totals.calls > 0 && (
          <div
            {...stylex.props(styles.suggestions)}
            aria-label="Suggested questions"
          >
            {suggestedQuestions(summary).map((question) => (
              <Button
                key={question}
                variant="glass"
                size="sm"
                xstyle={styles.chip}
                onClick={() => ask(question)}
              >
                {question}
              </Button>
            ))}
          </div>
        )}
        <div {...stylex.props(styles.composerHost)}>
          <div aria-hidden {...stylex.props(styles.frost)} />
          <Composer
            value={prompt}
            onChange={setPrompt}
            config={{
              placeholder: "Ask anything about tool usage, errors or journeys",
              sendDisabled: !connected || !prompt.trim(),
              sendTitle: "Ask in a new session (Enter)",
              models,
              defaultModel,
              model,
              modelTitle: "Model for this question",
            }}
            actions={{
              onSend: (value, options) => ask(value, options?.pastedTexts),
              onModelChange: setModel,
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function McpAnalytics({
  connected,
  onAsk,
}: {
  connected: boolean;
  onAsk: (ask: PageAskRequest) => void;
}) {
  const [status, setStatus] = useState<McpAnalyticsStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [range, setRangeState] = useState<McpAnalyticsRange>(initialRange);
  const [focus, setFocusState] = useState<string | null>(() =>
    readStored(TOOL_KEY),
  );
  const [summary, setSummary] = useState<McpAnalyticsSummary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [changingKey, setChangingKey] = useState(false);
  const isPhone = useIsPhone();
  const [askHeight, setAskHeight] = useState(0);

  useEffect(() => {
    document.title = docTitle("PostHog");
  }, []);

  useEffect(() => {
    let alive = true;
    fetchMcpAnalyticsStatus()
      .then((next) => alive && setStatus(next))
      .catch((e) => alive && setStatusError(errorMessage(e, "Failed to load")));
    return () => {
      alive = false;
    };
  }, []);

  const live = !!status?.connected && !status.error && !changingKey;

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    fetchMcpAnalyticsSummary(range, focus, { refresh: reload > 0 })
      .then((next) => {
        if (!alive) return;
        setSummary(next);
        setError("");
      })
      .catch((e) => alive && setError(errorMessage(e, "Failed to load")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [live, range, focus, reload]);

  const setRange = (next: McpAnalyticsRange) => {
    setRangeState(next);
    writeStored(RANGE_KEY, next);
  };
  const setFocus = (tool: string | null) => {
    setFocusState(tool);
    writeStored(TOOL_KEY, tool);
  };

  const disconnect = async () => {
    try {
      setStatus(await disconnectMcpAnalytics());
      setSummary(null);
      toast("PostHog disconnected");
    } catch (e) {
      toast(errorMessage(e, "Could not disconnect PostHog"));
    }
  };

  const project = summary?.project ?? status?.project;
  const showSetup =
    !!status && (!status.connected || !!status.error || changingKey);
  const empty = !!summary && summary.totals.calls === 0;

  return (
    <Page
      title="PostHog"
      count={project && live ? project.name : null}
      width="full"
      scroll={false}
      className={VIZ_CLASS}
      controls={
        live && (
          <div {...stylex.props(styles.controls)}>
            <RangeMenu value={range} onChange={setRange} compact={isPhone} />
          </div>
        )
      }
      action={
        <>
          <PinToSidebarButton page="mcpanalytics" name="PostHog" />
          {status?.connected && project && (
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="md"
                    icon={<IconDotsHorizontal size={20} />}
                    aria-label="PostHog options"
                  />
                }
              />
              <Menu.Popup align="end">
                <Menu.Item onClick={() => setReload((n) => n + 1)}>
                  <IconRefresh size={20} className={MENU_ICON} />
                  Refresh
                </Menu.Item>
                <Menu.Item
                  xstyle={styles.noUnderline}
                  render={
                    <a href={project.url} target="_blank" rel="noreferrer" />
                  }
                >
                  <IconArrowUpRight size={20} className={MENU_ICON} />
                  Open in PostHog
                </Menu.Item>
                <Menu.Separator />
                <Menu.Item onClick={() => setChangingKey(true)}>
                  <IconKey size={20} className={MENU_ICON} />
                  Change API key
                </Menu.Item>
                <Menu.Item onClick={() => void disconnect()} tone="danger">
                  <IconLogOut size={20} />
                  Disconnect
                </Menu.Item>
              </Menu.Popup>
            </Menu.Root>
          )}
        </>
      }
    >
      <VizStyle />

      <div {...stylex.props(styles.body)}>
        <div
          data-page-scroll
          {...stylex.props(styles.scroll)}
          style={live ? { paddingBottom: askHeight } : undefined}
        >
          <div {...stylex.props(styles.column, styles.columnFoot)}>
            {statusError && (
              <InlineAlert appearance="plain" xstyle={styles.blockTop}>
                {statusError}
              </InlineAlert>
            )}
            {!status && !statusError && <DashboardSkeleton />}
            {showSetup && (
              <ConnectForm
                error={changingKey ? undefined : status?.error}
                onConnected={(next) => {
                  setChangingKey(false);
                  setStatus(next);
                  setReload(0);
                }}
              />
            )}
            {showSetup && changingKey && (
              <div {...stylex.props(styles.keepKey)}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setChangingKey(false)}
                >
                  Keep the current key
                </Button>
              </div>
            )}
            {live && error && (
              <InlineAlert
                appearance="plain"
                xstyle={styles.blockTop}
                onRetry={() => setReload((n) => n + 1)}
              >
                {error}
              </InlineAlert>
            )}
            {live && !summary && !error && <DashboardSkeleton />}
            {live && empty && (
              <EmptyState
                placement="page"
                art="chart"
                title="No tool calls yet"
                xstyle={styles.connect}
              >
                <p {...stylex.props(styles.flush)}>
                  Nothing in {rangeLabel(range).toLowerCase()}. Install
                  PostHog's MCP analytics SDK in your MCP server to send
                  $mcp_tool_call events.
                </p>
              </EmptyState>
            )}
            {live && summary && !empty && (
              <div {...stylex.props(styles.fade, loading && styles.loading)}>
                <Dashboard
                  summary={summary}
                  focus={focus}
                  onFocus={setFocus}
                  reload={reload}
                />
              </div>
            )}
          </div>
        </div>

        {live && (
          <AskBar
            summary={summary}
            connected={connected}
            onAsk={onAsk}
            onHeight={setAskHeight}
          />
        )}
      </div>
    </Page>
  );
}
