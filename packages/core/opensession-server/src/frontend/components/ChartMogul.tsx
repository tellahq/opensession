import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { docTitle } from "../lib/brand";
import {
  connectChartMogul,
  disconnectChartMogul,
  fetchChartMogulStatus,
  fetchChartMogulSummary,
  fetchModels,
  type ChartMogulActivity,
  type ChartMogulInterval,
  type ChartMogulStatus,
  type ChartMogulSummary,
  type ModelOption,
} from "../lib/api";
import {
  bucketLabel,
  bucketTitle,
  CHARTMOGUL_EARLIEST,
  chartmogulSnapshot,
  completePoints,
  fmtCount,
  fmtRate,
  INTERVALS,
  intervalLabel,
  intervalsFor,
  lastBucketPartial,
  metricSeries,
  moneyFormat,
  monthTitle,
  movementKind,
  MOVEMENT_KINDS,
  pointDelta,
  parseStoredView,
  periodLabel,
  RANGE_PRESETS,
  RANGE_SHORTCUTS,
  relativeDelta,
  resolveView,
  relativeTime,
  sinceLabel,
  spansYears,
  storedViewFor,
  suggestedQuestions,
  type StoredView,
} from "../lib/chartmogul-view";
import { todayIsoDay } from "../lib/date-grid";
import { DateRangeField } from "../ui/date-picker";
import {
  resolveNewSessionEffort,
  resolveNewSessionModel,
} from "../lib/default-model-pref";
import { errorMessage } from "../lib/error-message";
import {
  parseMinibarItems,
  setMinibarItemShown,
  useMinibarItems,
} from "../lib/minibar-pref";
import type { PageAskRequest } from "../lib/page-ask";
import {
  onSidebarToolsChanged,
  readHiddenSidebarTools,
  setSidebarToolVisible,
} from "../lib/sidebar-tools";
import { chartmogulMedia, chartmogulScale } from "../lib/chartmogul.stylex";
import { analyticsScale, pageMedia } from "../lib/pages.stylex";
import { viewerScrim } from "../lib/viewer.stylex";
import { slot, VIZ_CLASS } from "../lib/viz";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { MENU_ICON, Menu } from "../ui/menu";
import { EmptyState, InlineAlert, Skeleton, SkeletonBar } from "../ui/state";
import { Dot } from "../ui/status";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import {
  blur,
  color,
  controlHeight,
  corner,
  geometry,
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
import {
  IconArrowUpRight,
  IconChart,
  IconCheck,
  IconDotsHorizontal,
  IconKey,
  IconLogOut,
  IconPin,
  IconRefresh,
} from "./icons";
import {
  ChartCard,
  StatTile,
  VizCard,
  VizStyle,
  type Series,
} from "./viz/chart-kit";
import { LineChart, MovementChart } from "./viz/trend-charts";

/**
 * ChartMogul (Library → ChartMogul): the company's subscription revenue,
 * drawn with the same chart kit as Analytics, and an Ask bar under it that
 * opens a session with the page's numbers and read-only ChartMogul tools.
 *
 * One API key serves the whole instance (src/server/chartmogul.ts), so
 * anyone signed in sees the same page; a teammate without a ChartMogul seat
 * included. Before a key exists the page is its own setup.
 */

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  // The dashboard column Analytics uses, so the two read as one family.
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
    width: "100%",
    maxWidth: chartmogulScale.connectWidth,
    gap: space.s8,
    flexDirection: { default: "row", [media.phone]: "column" },
  },
  connectError: {
    marginInline: "auto",
    marginTop: space.s12,
    maxWidth: chartmogulScale.connectWidth,
  },
  connectHint: {
    margin: 0,
    marginTop: space.s16,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  keepKey: {
    marginTop: space.s8,
    display: "flex",
    justifyContent: "center",
  },
  list: { display: "flex", flexDirection: "column" },
  breakdownRow: {
    display: "flex",
    minHeight: controlHeight.lg,
    alignItems: "center",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.line,
    paddingBlock: space.s6,
    fontSize: text.label,
  },
  breakdownLabel: { minWidth: 0, flex: 1, ...truncate, color: color.fg },
  count: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  amount: {
    width: chartmogulScale.amountColumn,
    textAlign: "right",
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
  },
  fg: { color: color.fg },
  faint: { color: color.faint },
  green: { color: color.green },
  red: { color: color.red },
  netRow: {
    display: "flex",
    minHeight: controlHeight.xl,
    alignItems: "center",
    gap: space.s10,
    paddingTop: space.s8,
    fontSize: text.itemTitle,
  },
  netLabel: {
    minWidth: 0,
    flex: 1,
    fontWeight: weight.strong,
    color: color.fg,
  },
  net: { fontWeight: weight.strong, fontVariantNumeric: "tabular-nums" },
  empty: {
    margin: 0,
    paddingBlock: space.s24,
    textAlign: "center",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  activityRow: {
    display: "flex",
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: color.line,
    paddingBlock: space.s6,
  },
  activityName: {
    ...truncate,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  activityMeta: {
    ...truncate,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  activityAmount: {
    fontSize: text.label,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
  },
  cardPad: { padding: space.s20 },
  tilePad: { paddingInline: space.s20, paddingBlock: space.s16 },
  ghostRows: {
    marginTop: space.s12,
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
  },
  ghostRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingBlock: space.s12,
  },
  ghostRowRule: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.line,
  },
  pushEnd: { marginInlineStart: "auto" },
  ghostValue: { marginTop: space.s8 },
  ghostPlot: { position: "relative", marginTop: space.s16 },
  ghostGrid: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
  },
  ghostGridLine: {
    display: "block",
    height: geometry.hairline,
    width: "100%",
  },
  ghostLine: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    overflow: "visible",
  },
  ghostColumns: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "flex-end",
    gap: space.s8,
    paddingInline: space.s8,
  },
  ghostColumn: {
    flex: 1,
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
  },
  tiles: {
    marginTop: space.s16,
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [pageMedia.md]: "repeat(3, minmax(0, 1fr))",
      [chartmogulMedia.xl]: "repeat(6, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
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
  headline: { textAlign: "right" },
  headlineValue: {
    fontSize: text.sectionTitle,
    fontWeight: weight.strong,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  source: {
    margin: 0,
    marginTop: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  askBar: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    paddingTop: space.s24,
    paddingBottom: {
      default: space.s16,
      [media.phone]: chartmogulScale.askPadBottomPhone,
    },
  },
  askColumn: { position: "relative", maxWidth: chartmogulScale.askWidth },
  // One row: centred and wrapping on a desktop, a strip that scrolls
  // sideways on a phone, where three rows of chips would push the cards
  // off the screen.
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
  controls: {
    marginLeft: { default: "auto", [media.phone]: 0 },
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    width: { default: null, [media.phone]: "100%" },
  },
  rangeField: { flex: { default: "0 1 auto", [media.phone]: 1 } },
  noUnderline: { textDecorationLine: "none" },
  body: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  scroll: { minHeight: 0, flex: 1, overflowY: "auto" },
  fade: {
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  loading: { opacity: opacity.glyphMuted },
  // Under the last row, on the names' left edge.
  more: { alignSelf: "flex-start", marginTop: space.s6 },
  chip: { flexShrink: 0 },
  // The cards pass under the input: frost them there, from a layer under
  // the composer, in its corner.
  frost: {
    position: "absolute",
    inset: 0,
    zIndex: chartmogulScale.frostLayer,
    borderRadius: radius.composer,
    ["cornerShape"]: corner.squircle,
    backdropFilter: blur.glassControl,
  },
  // The page's foot: cards scroll on under the Ask bar and dissolve only
  // into the window's bottom edge, behind the input.
  askFade: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    top: 0,
    pointerEvents: "none",
    backgroundImage: viewerScrim.toBottom,
  },
});

const VIEW_KEY = "opensession-chartmogul-view";
/** Where the page kept its span before it had a calendar: a preset name. */
const LEGACY_RANGE_KEY = "opensession-chartmogul-range";

function readStoredView(): StoredView | null {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (raw) return parseStoredView(raw);
    const legacy = localStorage.getItem(LEGACY_RANGE_KEY);
    return legacy ? { preset: legacy } : null;
  } catch {
    return null;
  }
}

function writeStoredView(view: StoredView) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(view));
    localStorage.removeItem(LEGACY_RANGE_KEY);
  } catch {
    // Private mode: the view just isn't kept.
  }
}

/** The bucket every chart on the page counts by, as the bar's other
 *  pickers are: a quiet button naming the choice, a menu of the rest.
 *  Only the buckets that chart the span well are offered. */
function IntervalMenu({
  value,
  choices,
  onChange,
  compact,
}: {
  value: ChartMogulInterval;
  choices: ChartMogulInterval[];
  onChange: (interval: ChartMogulInterval) => void;
  /** A phone bar: the name alone, so the range beside it stays whole. */
  compact: boolean;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="md"
            icon={compact ? undefined : <IconChart size={20} />}
            caret
            aria-label={`Interval, ${intervalLabel(value)}`}
            xstyle={styles.chip}
          >
            {intervalLabel(value)}
          </Button>
        }
      />
      <Menu.Popup align="end">
        <Menu.RadioGroup
          value={value}
          onValueChange={(next) => {
            const pick = INTERVALS.find((i) => i.value === next);
            if (pick) onChange(pick.value);
          }}
        >
          {INTERVALS.filter((i) => choices.includes(i.value)).map((i) => (
            <Menu.RadioItem key={i.value} value={i.value} closeOnClick>
              <span {...stylex.props(styles.grow)}>{i.label}</span>
              <Menu.Check on={value === i.value} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Popup>
    </Menu.Root>
  );
}

/** Whether ChartMogul has a place of its own in your navigation: the
 *  minibar on desktop, the tools list on phones. */
function usePinned(): [boolean, (pinned: boolean) => void] {
  const minibarShown = !useIsPhone();
  const minibar = parseMinibarItems(useMinibarItems());
  const [toolShown, setToolShown] = useState(
    () => !readHiddenSidebarTools().has("chartmogul"),
  );
  useEffect(
    () =>
      onSidebarToolsChanged(() =>
        setToolShown(!readHiddenSidebarTools().has("chartmogul")),
      ),
    [],
  );
  const pinned = minibarShown ? minibar.has("chartmogul") : toolShown;
  const setPinned = (next: boolean) => {
    if (minibarShown) setMinibarItemShown("chartmogul", next);
    else setSidebarToolVisible("chartmogul", next);
  };
  return [pinned, setPinned];
}

function ConnectForm({
  onConnected,
  error: initialError,
}: {
  onConnected: (status: ChartMogulStatus) => void;
  error?: string;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ?? "");
  const submit = () => {
    if (!key.trim() || busy) return;
    setBusy(true);
    setError("");
    connectChartMogul(key.trim())
      .then(onConnected)
      .catch((e) => setError(errorMessage(e, "Could not connect ChartMogul")))
      .finally(() => setBusy(false));
  };
  return (
    <EmptyState
      placement="page"
      art="chart"
      title="Connect ChartMogul"
      xstyle={styles.connect}
    >
      <p {...stylex.props(styles.flush)}>
        MRR, churn and customers for the whole company, and answers to any
        question about them. One key connects it for everyone here.
      </p>
      <form
        {...stylex.props(styles.connectForm)}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label="ChartMogul API key"
          placeholder="API key"
          size="lg"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          xstyle={styles.grow}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={!key.trim() || busy}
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
        In ChartMogul, open Profile, then API keys, and add a read-only key.
      </p>
    </EmptyState>
  );
}

function BreakdownCard({
  summary,
  money,
}: {
  summary: ChartMogulSummary;
  money: ReturnType<typeof moneyFormat>;
}) {
  const lines = MOVEMENT_KINDS.map((kind) => ({
    ...kind,
    line: summary.month.lines.find((line) => line.type === kind.type),
  }));
  return (
    <ChartCard
      title={monthTitle(summary.month, todayIsoDay())}
      subtitle="MRR movements, and how many customers made them"
    >
      <div {...stylex.props(styles.list)}>
        {lines.map(({ type, label, color, line }) => (
          <div key={type} {...stylex.props(styles.breakdownRow)}>
            <Dot tone="current" style={{ color }} />
            <span {...stylex.props(styles.breakdownLabel)}>{label}</span>
            {!!line?.count && (
              <span {...stylex.props(styles.count)}>
                {line.count} {line.count === 1 ? "customer" : "customers"}
              </span>
            )}
            <span
              {...stylex.props(
                styles.amount,
                line?.amount ? styles.fg : styles.faint,
              )}
            >
              {line?.amount ? money.signed(line.amount) : "–"}
            </span>
          </div>
        ))}
        <div {...stylex.props(styles.netRow)}>
          <span {...stylex.props(styles.netLabel)}>Net MRR change</span>
          <span
            {...stylex.props(
              styles.net,
              summary.month.net > 0
                ? styles.green
                : summary.month.net < 0
                  ? styles.red
                  : styles.fg,
            )}
          >
            {money.signed(summary.month.net)}
          </span>
        </div>
      </div>
    </ChartCard>
  );
}

function ActivityCard({
  activities,
  money,
}: {
  activities: ChartMogulActivity[];
  money: ReturnType<typeof moneyFormat>;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? activities : activities.slice(0, 7);
  return (
    <ChartCard
      title="Latest activity"
      subtitle="Customers who started, changed or left"
    >
      {activities.length === 0 ? (
        <p {...stylex.props(styles.empty)}>No activity in this range.</p>
      ) : (
        <div {...stylex.props(styles.list)}>
          {shown.map((activity) => {
            const kind = movementKind(activity.type);
            return (
              <div key={activity.id} {...stylex.props(styles.activityRow)}>
                <Dot tone="current" style={{ color: kind.color }} />
                <div {...stylex.props(styles.grow)}>
                  <div {...stylex.props(styles.activityName)}>
                    {activity.customerName}
                  </div>
                  <div {...stylex.props(styles.activityMeta)}>
                    {kind.label} · {relativeTime(activity.date)}
                  </div>
                </div>
                <span
                  {...stylex.props(
                    styles.activityAmount,
                    activity.amount >= 0 ? styles.fg : styles.red,
                  )}
                >
                  {money.signed(activity.amount)}
                </span>
              </div>
            );
          })}
          {activities.length > 7 && (
            <Button
              variant="ghost"
              size="sm"
              xstyle={styles.more}
              onClick={() => setAll(!all)}
            >
              {all ? "Show less" : `Show all ${activities.length}`}
            </Button>
          )}
        </div>
      )}
    </ChartCard>
  );
}

const TILE_LABELS = ["42%", "38%", "58%", "36%", "64%", "52%"];
// A rising line and uneven columns: the shapes the cards will draw.
const GHOST_TREND =
  "0,78 9,74 18,72 27,66 36,62 45,55 55,50 64,44 73,40 82,33 91,30 100,26";
const GHOST_ROWS = ["30%", "24%", "34%", "28%", "20%"];
const GHOST_COLUMNS = [62, 74, 58, 80, 66, 52, 70, 46, 60, 40, 54, 36];

/** A ghost card: its title, its line, and a faint chart on the grid the
 *  real one draws, so the page reads as charts before the numbers land. */
function ChartGhost({
  title,
  height,
  kind,
}: {
  title: string;
  height: number;
  kind: "line" | "bars" | "rows";
}) {
  if (kind === "rows")
    return (
      <VizCard xstyle={styles.cardPad}>
        <SkeletonBar width={title} />
        <SkeletonBar width="64%" line="supporting" />
        <div {...stylex.props(styles.ghostRows)} style={{ height }}>
          {GHOST_ROWS.map((width, index) => (
            <div
              key={width}
              {...stylex.props(
                styles.ghostRow,
                index > 0 && styles.ghostRowRule,
              )}
            >
              <Dot tone="current" style={{ color: "var(--hover)" }} />
              <SkeletonBar width={width} />
              <SkeletonBar width="12%" xstyle={styles.pushEnd} />
            </div>
          ))}
        </div>
      </VizCard>
    );
  return (
    <VizCard xstyle={styles.cardPad}>
      <SkeletonBar width={title} />
      <SkeletonBar width="52%" line="supporting" />
      <div {...stylex.props(styles.ghostPlot)} style={{ height }}>
        <div {...stylex.props(styles.ghostGrid)}>
          {[0, 1, 2, 3].map((line) => (
            <svg key={line} {...stylex.props(styles.ghostGridLine)} aria-hidden>
              <line
                x1="0"
                x2="100%"
                y1="0.5"
                y2="0.5"
                stroke="var(--border)"
                strokeDasharray="2 4"
              />
            </svg>
          ))}
        </div>
        {kind === "line" ? (
          <svg
            {...stylex.props(styles.ghostLine)}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
          >
            <polyline
              points={GHOST_TREND}
              fill="none"
              stroke="var(--hover)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : (
          <div {...stylex.props(styles.ghostColumns)}>
            {GHOST_COLUMNS.map((column, index) => (
              <div
                key={index}
                {...stylex.props(styles.ghostColumn)}
                style={{ height: `${column}%` }}
              />
            ))}
          </div>
        )}
      </div>
    </VizCard>
  );
}

/** The dashboard in outline while its numbers load, so they land in place
 *  instead of replacing a spinner. */
function DashboardSkeleton() {
  return (
    <Skeleton label="Loading ChartMogul">
      <div {...stylex.props(styles.tiles)}>
        {TILE_LABELS.map((width) => (
          <VizCard key={width} xstyle={styles.tilePad}>
            <SkeletonBar width={width} />
            <SkeletonBar
              width="72%"
              xstyle={styles.ghostValue}
              style={{ height: 22 }}
            />
            <SkeletonBar width="48%" line="supporting" />
          </VizCard>
        ))}
      </div>
      <div {...stylex.props(styles.charts)}>
        <div {...stylex.props(styles.wide)}>
          <ChartGhost title="12%" height={240} kind="line" />
        </div>
        <ChartGhost title="30%" height={220} kind="bars" />
        <ChartGhost title="38%" height={220} kind="rows" />
      </div>
    </Skeleton>
  );
}

function Dashboard({ summary }: { summary: ChartMogulSummary }) {
  const money = moneyFormat(summary.account.currency);
  const { points, movements, interval } = summary;
  const dates = points.map((point) => point.date);
  const years = spansYears(dates);
  const label = (iso: string) => bucketLabel(iso, interval, years);
  const title = (iso: string) => bucketTitle(iso, interval);
  const since = sinceLabel(points[0]?.date, interval, years);

  const mrr = metricSeries(points, (p) => p.mrr);
  const arr = metricSeries(points, (p) => p.arr);
  const customers = metricSeries(points, (p) => p.customers);
  const arpa = metricSeries(points, (p) => p.arpa);
  // Rates read whole periods only (completePoints): a churn rate over the
  // first days of a month is not a rate yet.
  const partial = lastBucketPartial(summary, todayIsoDay());

  const whole = completePoints(points, partial);
  const wholeDates = whole.map((point) => point.date);
  const customerChurn = metricSeries(whole, (p) => p.customerChurnRate);
  const mrrChurn = metricSeries(whole, (p) => p.mrrChurnRate);
  const rateSince = sinceLabel(whole[0]?.date, interval, years);
  // Named only when it is not the bucket the other tiles end on.
  const lastWhole = whole.at(-1)?.date;
  const ratePeriodShown =
    partial && lastWhole
      ? periodLabel(lastWhole, interval, todayIsoDay())
      : undefined;

  const gains: Series[] = MOVEMENT_KINDS.slice(0, 3).map((kind) => ({
    label: kind.label,
    color: kind.color,
  }));
  const losses: Series[] = MOVEMENT_KINDS.slice(3).map((kind) => ({
    label: kind.label,
    color: kind.color,
  }));
  const churnSeries: Series[] = [
    { label: "Customer churn", color: slot(8) },
    { label: "MRR churn", color: slot(4) },
  ];

  return (
    <>
      <div {...stylex.props(styles.tiles)}>
        <StatTile
          label="MRR"
          value={money.compact(mrr.last ?? 0)}
          delta={relativeDelta(mrr.first, mrr.last)}
          sub={since}
        />
        <StatTile
          label="ARR"
          value={money.compact(arr.last ?? 0)}
          delta={relativeDelta(arr.first, arr.last)}
          sub={since}
        />
        <StatTile
          label="Customers"
          value={fmtCount(customers.last ?? 0)}
          delta={relativeDelta(customers.first, customers.last)}
          sub={since}
        />
        <StatTile
          label="ARPA"
          value={money.compact(arpa.last ?? 0)}
          delta={relativeDelta(arpa.first, arpa.last)}
          sub={since}
        />
        <StatTile
          label="Customer churn"
          value={fmtRate(customerChurn.last ?? 0)}
          delta={pointDelta(customerChurn.first, customerChurn.last)}
          sub={rateSince}
          period={ratePeriodShown}
        />
        <StatTile
          label="MRR churn"
          value={fmtRate(mrrChurn.last ?? 0)}
          delta={pointDelta(mrrChurn.first, mrrChurn.last)}
          sub={rateSince}
          period={ratePeriodShown}
        />
      </div>

      <div {...stylex.props(styles.charts)}>
        <div {...stylex.props(styles.wide)}>
          <ChartCard
            title="MRR"
            subtitle="Monthly recurring revenue"
            actions={
              <div {...stylex.props(styles.headline)}>
                <div {...stylex.props(styles.headlineValue)}>
                  {money.full(mrr.last ?? 0)}
                </div>
              </div>
            }
          >
            <LineChart
              label="MRR over time"
              labels={dates}
              series={[{ label: "MRR", color: slot(1) }]}
              values={mrr.values}
              area
              height={240}
              formatValue={money.full}
              formatTick={money.tick}
              formatLabel={label}
              formatTitle={title}
            />
          </ChartCard>
        </div>
        <ChartCard
          title="Net MRR movements"
          subtitle="What came in and what went out. The dot is the net."
          series={[...gains, ...losses]}
        >
          <MovementChart
            label="Net MRR movements over time"
            labels={movements.map((m) => m.date)}
            gains={gains}
            losses={losses}
            values={movements.map((m) => [
              m.newBusiness,
              m.expansion,
              m.reactivation,
              m.contraction,
              m.churn,
            ])}
            net={movements.map((m) => m.net)}
            lastInProgress={partial}
            formatValue={money.signed}
            formatTick={money.tick}
            formatLabel={label}
            formatTitle={title}
          />
        </ChartCard>
        <BreakdownCard summary={summary} money={money} />
        <ChartCard title="Customers" subtitle="Paying customers">
          <LineChart
            label="Customers over time"
            labels={dates}
            series={[{ label: "Customers", color: slot(5) }]}
            values={customers.values}
            area
            formatValue={fmtCount}
            formatLabel={label}
            formatTitle={title}
          />
        </ChartCard>
        <ChartCard title="ARPA" subtitle="Average revenue per account">
          <LineChart
            label="ARPA over time"
            labels={dates}
            series={[{ label: "ARPA", color: slot(7) }]}
            values={arpa.values}
            area
            formatValue={money.full}
            formatTick={money.tick}
            formatLabel={label}
            formatTitle={title}
          />
        </ChartCard>
        <ChartCard
          title="Churn"
          subtitle="Share of customers and of MRR lost"
          series={churnSeries}
        >
          <LineChart
            label="Churn rates over time"
            labels={wholeDates}
            series={churnSeries}
            values={whole.map((p) => [p.customerChurnRate, p.mrrChurnRate])}
            zero
            formatValue={fmtRate}
            formatTick={(n) => `${n}%`}
            formatLabel={label}
            formatTitle={title}
          />
        </ChartCard>
        <ActivityCard activities={summary.activities} money={money} />
      </div>
      <p {...stylex.props(styles.source)}>
        From ChartMogul · {summary.account.name} · updated{" "}
        {new Date(summary.fetchedAt).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}
      </p>
    </>
  );
}

function AskBar({
  summary,
  connected,
  onAsk,
  onHeight,
}: {
  summary: ChartMogulSummary | null;
  connected: boolean;
  onAsk: (ask: PageAskRequest) => void;
  /** How tall the bar stands over the cards, for the scroller to clear. */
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

  const ask = (text: string, pastedTexts: string[] = []) => {
    const question = text.trim();
    if (!question && pastedTexts.length === 0) return false;
    if (!connected) {
      toast("Not connected. Try again in a moment.");
      return false;
    }
    onAsk({
      prompt: question,
      context: [
        ...pastedTexts,
        ...(summary ? [chartmogulSnapshot(summary)] : []),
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
        {!prompt && summary && (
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
          {/* The cards pass under the input: frost them there, from a
              layer of its own, since a backdrop filter on the input would
              take the blur from the menus that open inside it. */}
          <div aria-hidden {...stylex.props(styles.frost)} />
          <Composer
            value={prompt}
            onChange={setPrompt}
            config={{
              placeholder: "Ask anything about revenue, customers or churn",
              sendDisabled: !connected || !prompt.trim(),
              sendTitle: "Ask in a new session (Enter)",
              models,
              defaultModel,
              model,
              modelTitle: "Model for this question",
            }}
            actions={{
              onSend: (text, options) => ask(text, options?.pastedTexts),
              onModelChange: setModel,
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function ChartMogul({
  connected,
  onAsk,
}: {
  connected: boolean;
  onAsk: (ask: PageAskRequest) => void;
}) {
  const [status, setStatus] = useState<ChartMogulStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [view, setViewState] = useState(() =>
    resolveView(readStoredView(), todayIsoDay()),
  );
  const [summary, setSummary] = useState<ChartMogulSummary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [changingKey, setChangingKey] = useState(false);
  const [pinned, setPinned] = usePinned();
  const isPhone = useIsPhone();
  const togglePinned = () => {
    setPinned(!pinned);
    toast(pinned ? "Removed from your sidebar" : "Added to your sidebar");
  };
  const [askHeight, setAskHeight] = useState(0);

  useEffect(() => {
    document.title = docTitle("ChartMogul");
  }, []);

  useEffect(() => {
    let alive = true;
    fetchChartMogulStatus()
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
    fetchChartMogulSummary(
      { from: view.from, to: view.to, interval: view.interval },
      { refresh: reload > 0 },
    )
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
  }, [live, view.from, view.to, view.interval, reload]);

  /** A new span keeps a picked interval while it still fits, and otherwise
   *  takes the one that suits the span. */
  const setRange = (from: string, to: string) => {
    const today = todayIsoDay();
    const keep = view.pickedInterval ? view.interval : undefined;
    const next = resolveView(storedViewFor(from, to, today, keep), today);
    setViewState(next);
    writeStoredView(
      storedViewFor(
        from,
        to,
        today,
        next.pickedInterval ? next.interval : undefined,
      ),
    );
  };

  const setInterval = (interval: ChartMogulInterval) => {
    setViewState({ ...view, interval, pickedInterval: true });
    writeStoredView(storedViewFor(view.from, view.to, todayIsoDay(), interval));
  };

  const disconnect = async () => {
    try {
      setStatus(await disconnectChartMogul());
      setSummary(null);
      toast("ChartMogul disconnected");
    } catch (e) {
      toast(errorMessage(e, "Could not disconnect ChartMogul"));
    }
  };

  const account = summary?.account ?? status?.account;
  const showSetup =
    !!status && (!status.connected || !!status.error || changingKey);

  return (
    <Page
      title="ChartMogul"
      count={account && live ? account.name : null}
      width="full"
      scroll={false}
      // A hook for VizStyle's rules.
      className={VIZ_CLASS}
      // What is charted: the bucket and the span, one row of pickers.
      controls={
        live && (
          <div {...stylex.props(styles.controls)}>
            <IntervalMenu
              value={view.interval}
              choices={intervalsFor(view.from, view.to)}
              onChange={setInterval}
              compact={isPhone}
            />
            <DateRangeField
              label="Date range"
              from={view.from}
              to={view.to}
              min={CHARTMOGUL_EARLIEST}
              max={todayIsoDay()}
              presets={RANGE_PRESETS}
              shortcuts={RANGE_SHORTCUTS}
              onRangeChange={setRange}
              xstyle={styles.rangeField}
            />
          </div>
        )
      }
      // The page's own actions, at the row's end and, on a phone, beside the
      // title, so the pickers keep the row under it to themselves.
      action={
        <>
          <Tooltip
            label={
              pinned
                ? "In your sidebar. Click to remove it."
                : "Keep ChartMogul one click away"
            }
          >
            <Button
              variant="ghost"
              size="md"
              icon={pinned ? <IconCheck size={20} /> : <IconPin size={20} />}
              aria-pressed={pinned}
              aria-label={isPhone ? "Add to sidebar" : undefined}
              onClick={togglePinned}
            >
              {isPhone ? null : pinned ? "In sidebar" : "Add to sidebar"}
            </Button>
          </Tooltip>
          {status?.connected && (
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="md"
                    icon={<IconDotsHorizontal size={20} />}
                    aria-label="ChartMogul options"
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
                    <a
                      href="https://app.chartmogul.com"
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  <IconArrowUpRight size={20} className={MENU_ICON} />
                  Open in ChartMogul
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
          // The Ask bar floats over the cards, so the last one scrolls clear
          // of it instead of ending under it.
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
            {live && summary && (
              <div {...stylex.props(styles.fade, loading && styles.loading)}>
                <Dashboard summary={summary} />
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
