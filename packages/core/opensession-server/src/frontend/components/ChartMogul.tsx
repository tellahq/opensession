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
  DETAIL_TOPBAR_TITLE_TEXT,
  SCROLL_EDGE_DIVIDER,
} from "../lib/app-shell-classes";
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
import { viewerScrim } from "../lib/viewer.stylex";
import { slot, VIZ_CLASS } from "../lib/viz";
import { useIsPhone } from "../hooks/useIsPhone";
import { useScrollEdge } from "../hooks/useScrollEdge";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Input } from "../ui/input";
import { MENU_ICON, Menu } from "../ui/menu";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { EmptyState, InlineAlert, Skeleton, SkeletonBar } from "../ui/state";
import { Dot } from "../ui/status";
import { sx } from "../ui/sx";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { blur, space } from "../ui/tokens.stylex";
import { TopBar, TopBarActions, TopBarTitle } from "../ui/top-bar";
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

const styles = stylex.create({
  // Under the last row, on the names' left edge.
  more: { alignSelf: "flex-start", marginTop: space.s6 },
  chip: { flexShrink: 0 },
  frost: { backdropFilter: blur.glassControl },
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

/** The dashboard column Analytics uses, so the two read as one family. */
const COLUMN = "mx-auto w-full max-w-270 px-4 md:px-6";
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
            className="shrink-0"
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
              <span className="min-w-0 flex-1">{i.label}</span>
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
      className="mt-12 phone:mt-6"
    >
      <p className="m-0">
        MRR, churn and customers for the whole company, and answers to any
        question about them. One key connects it for everyone here.
      </p>
      <form
        className="mx-auto mt-6 flex w-full max-w-110 gap-2 phone:flex-col"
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
          className="min-w-0 flex-1"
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
        <InlineAlert appearance="plain" className="mx-auto mt-3 max-w-110">
          {error}
        </InlineAlert>
      )}
      <p className="m-0 mt-4 text-supporting text-faint">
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
      <div className="flex flex-col">
        {lines.map(({ type, label, color, line }) => (
          <div
            key={type}
            className="flex min-h-9 items-center gap-2.5 border-b border-line py-1.5 text-label"
          >
            <Dot tone="current" style={{ color }} />
            <span className="min-w-0 flex-1 truncate text-fg">{label}</span>
            {!!line?.count && (
              <span className="text-meta tabular-nums text-faint">
                {line.count} {line.count === 1 ? "customer" : "customers"}
              </span>
            )}
            <span
              className={cn(
                "w-24 text-right font-medium tabular-nums",
                line?.amount ? "text-fg" : "text-faint",
              )}
            >
              {line?.amount ? money.signed(line.amount) : "–"}
            </span>
          </div>
        ))}
        <div className="flex min-h-10 items-center gap-2.5 pt-2 text-item-title">
          <span className="min-w-0 flex-1 font-semibold text-fg">
            Net MRR change
          </span>
          <span
            className={cn(
              "font-semibold tabular-nums",
              summary.month.net > 0
                ? "text-green"
                : summary.month.net < 0
                  ? "text-red"
                  : "text-fg",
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
        <p className="m-0 py-6 text-center text-supporting text-dim">
          No activity in this range.
        </p>
      ) : (
        <div className="flex flex-col">
          {shown.map((activity) => {
            const kind = movementKind(activity.type);
            return (
              <div
                key={activity.id}
                className="flex min-h-11 items-center gap-2.5 border-b border-line py-1.5 last:border-b-0"
              >
                <Dot tone="current" style={{ color: kind.color }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-label font-medium text-fg">
                    {activity.customerName}
                  </div>
                  <div className="truncate text-meta text-faint">
                    {kind.label} · {relativeTime(activity.date)}
                  </div>
                </div>
                <span
                  className={cn(
                    "text-label font-medium tabular-nums",
                    activity.amount >= 0 ? "text-fg" : "text-red",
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
      <VizCard className="p-5">
        <SkeletonBar width={title} />
        <SkeletonBar width="64%" line="supporting" />
        <div className="mt-3 flex flex-col justify-between" style={{ height }}>
          {GHOST_ROWS.map((width, index) => (
            <div
              key={width}
              className={cn(
                "flex items-center gap-3 py-3",
                index > 0 && "border-t border-line",
              )}
            >
              <Dot tone="current" style={{ color: "var(--hover)" }} />
              <SkeletonBar width={width} />
              <SkeletonBar width="12%" className="ml-auto" />
            </div>
          ))}
        </div>
      </VizCard>
    );
  return (
    <VizCard className="p-5">
      <SkeletonBar width={title} />
      <SkeletonBar width="52%" line="supporting" />
      <div className="relative mt-4" style={{ height }}>
        <div className="absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2, 3].map((line) => (
            <svg key={line} className="block h-px w-full" aria-hidden>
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
            className="absolute inset-0 size-full overflow-visible"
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
          <div className="absolute inset-0 flex items-end gap-2 px-2">
            {GHOST_COLUMNS.map((column, index) => (
              <div
                key={index}
                className="flex-1 rounded-t-sm bg-hover"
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
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {TILE_LABELS.map((width) => (
          <VizCard key={width} className="px-5 py-4">
            <SkeletonBar width={width} />
            <SkeletonBar width="72%" className="mt-2" style={{ height: 22 }} />
            <SkeletonBar width="48%" line="supporting" />
          </VizCard>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="lg:col-span-2">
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
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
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

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <ChartCard
            title="MRR"
            subtitle="Monthly recurring revenue"
            actions={
              <div className="text-right">
                <div className="text-section-title font-semibold tabular-nums text-fg">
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
      <p className="m-0 mt-3 text-meta text-faint">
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
    <div
      ref={setBarEl}
      className="pointer-events-none absolute inset-x-0 bottom-0 pt-6 pb-4 phone:pb-[max(theme(spacing.3),env(safe-area-inset-bottom))]"
    >
      <div aria-hidden {...stylex.props(styles.askFade)} />
      <div className={cn(COLUMN, "relative max-w-200")}>
        {!prompt && summary && (
          <div
            // One row: centred and wrapping on a desktop, a strip that
            // scrolls sideways on a phone, where three rows of chips would
            // push the cards off the screen.
            className="pointer-events-auto mb-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none] desktop:mx-auto desktop:w-fit desktop:max-w-full desktop:flex-wrap desktop:justify-center phone:-mx-4 phone:px-4 [&::-webkit-scrollbar]:hidden"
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
        <div className="pointer-events-auto relative isolate">
          {/* The cards pass under the input: frost them there, from a
              layer of its own, since a backdrop filter on the input would
              take the blur from the menus that open inside it. */}
          <div
            aria-hidden
            {...sx(styles.frost, "absolute inset-0 -z-1 rounded-composer")}
          />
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
  // A phone bar fits the interval, the range and one button: with the
  // pickers up, the pin joins the other page actions under the dots.
  const pinInMenu = isPhone && Boolean(status?.connected);
  const togglePinned = () => {
    setPinned(!pinned);
    toast(pinned ? "Removed from your sidebar" : "Added to your sidebar");
  };
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  const [askHeight, setAskHeight] = useState(0);
  useScrollEdge(barEl, ".chartmogul-scroll");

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
    <div className={cn(VIZ_CLASS, "flex min-h-0 flex-1 flex-col bg-bg")}>
      <VizStyle />
      {/* Built the way the Analytics bar is: a sibling above the scroller,
			    the page's name on the cards' left edge and its controls on their
			    right, a hairline only once the charts pass under it. */}
      <TopBar
        as="header"
        ref={setBarEl}
        className={cn(
          "wco-chrome flex h-[var(--desktop-header-h)] shrink-0 items-center",
          "phone:h-auto phone:py-2.5",
          SCROLL_EDGE_DIVIDER,
        )}
      >
        <div
          className={cn(
            COLUMN,
            "flex flex-wrap items-center justify-between gap-x-3 gap-y-2",
          )}
        >
          <TopBarTitle
            className={cn(
              "flex min-w-0 items-baseline gap-2 text-item-title font-semibold text-fg phone:text-section-title",
              DETAIL_TOPBAR_TITLE_TEXT,
            )}
            data-shown=""
          >
            <span>ChartMogul</span>
            {account && live && (
              <span className="truncate text-label font-normal text-dim phone:hidden">
                {account.name}
              </span>
            )}
          </TopBarTitle>
          <TopBarActions className="gap-1.5 phone:w-full">
            {live && (
              <IntervalMenu
                value={view.interval}
                choices={intervalsFor(view.from, view.to)}
                onChange={setInterval}
                compact={isPhone}
              />
            )}
            {live && (
              <DateRangeField
                label="Date range"
                from={view.from}
                to={view.to}
                min={CHARTMOGUL_EARLIEST}
                max={todayIsoDay()}
                presets={RANGE_PRESETS}
                shortcuts={RANGE_SHORTCUTS}
                onRangeChange={setRange}
                className="phone:flex-1"
              />
            )}
            {!pinInMenu && (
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
                  icon={
                    pinned ? <IconCheck size={20} /> : <IconPin size={20} />
                  }
                  aria-pressed={pinned}
                  aria-label={isPhone ? "Add to sidebar" : undefined}
                  onClick={togglePinned}
                >
                  {isPhone ? null : pinned ? "In sidebar" : "Add to sidebar"}
                </Button>
              </Tooltip>
            )}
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
                  {pinInMenu && (
                    <Menu.Item onClick={togglePinned}>
                      <IconPin size={20} className={MENU_ICON} />
                      {pinned ? "Remove from sidebar" : "Add to sidebar"}
                    </Menu.Item>
                  )}
                  <Menu.Item onClick={() => setReload((n) => n + 1)}>
                    <IconRefresh size={20} className={MENU_ICON} />
                    Refresh
                  </Menu.Item>
                  <Menu.Item
                    render={
                      <a
                        href="https://app.chartmogul.com"
                        target="_blank"
                        rel="noreferrer"
                        className="no-underline"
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
          </TopBarActions>
        </div>
      </TopBar>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          className="chartmogul-scroll min-h-0 flex-1 overflow-y-auto"
          // The Ask bar floats over the cards, so the last one scrolls clear
          // of it instead of ending under it.
          style={live ? { paddingBottom: askHeight } : undefined}
        >
          <div className={cn(COLUMN, "pb-10")}>
            {statusError && (
              <InlineAlert appearance="plain" className="mt-4">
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
              <div className="mt-2 flex justify-center">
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
                className="mt-4"
                onRetry={() => setReload((n) => n + 1)}
              >
                {error}
              </InlineAlert>
            )}
            {live && !summary && !error && <DashboardSkeleton />}
            {live && summary && (
              <div
                className={cn("transition-opacity", loading && "opacity-60")}
              >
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
    </div>
  );
}
