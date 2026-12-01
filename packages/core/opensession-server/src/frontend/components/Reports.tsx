import * as stylex from "@stylexjs/stylex";
import {
  color,
  geometry,
  leading,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { docTitle } from "../lib/brand";
import { fetchReportGroups, fetchReports } from "../lib/api";
import type { ReportGroup, ReportMeta, WSServerMessage } from "../lib/types";
import { useIsPhone } from "../hooks/useIsPhone";
import { BASE_PATH } from "../lib/base";
import { absoluteLink } from "../lib/share-link";
import { type NewSessionPrefill } from "../lib/new-session-link";
import { ReportFrame } from "./ReportFrame";
import { ReportTasksDialog } from "./ReportTasksDialog";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { CopyCheck, useCopy } from "../ui/copy";
import { IconChevronLeft, IconChevronRight, IconFile, IconLink } from "./icons";
import { OptionSelect } from "../ui/select";
import { Dot } from "../ui/status";
import { TopBar, TopBarActions } from "../ui/top-bar";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { SIDEBAR_RAIL } from "../lib/sidebar-classes";
import { reportUrgencyLabel, reportUrgencyTone } from "../lib/report-urgency";
import { shortTime, clockOptions } from "../lib/time";
import { errorMessage } from "../lib/error-message";
import {
  PAGE_ROW,
  pageRowStyles,
  reportsStyles as rs,
} from "../lib/reports-classes";
import { reportsRowMarker, reportsScale } from "../lib/pages.stylex";

interface Props {
  selectedAutomationId?: string;
  selectedReportId?: string;
  onSelect: (automationId: string, reportId?: string) => void;
  /** Phone list/detail navigation: clear the selection to return to the list. */
  onBack: () => void;
  onOpenSession: (id: string) => void;
  onOpenSupport: (threadId: string) => void;
  onOpenNewSession: (prefill: NewSessionPrefill) => void;
  addHandler: (handler: (message: WSServerMessage) => void) => () => void;
}

/** When a report landed, spelled out. Only the history picker says this now. */
function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  }).format(new Date(value));
}

export function Reports({
  selectedAutomationId,
  selectedReportId,
  onSelect,
  onBack,
  onOpenSession,
  onOpenSupport,
  onOpenNewSession,
  addHandler,
}: Props) {
  const [groups, setGroups] = useState<ReportGroup[] | null>(null);
  const [history, setHistory] = useState<ReportMeta[]>([]);
  const [error, setError] = useState("");
  const isPhone = useIsPhone();

  // loadGroups is also invoked from the mount-scoped ws handler, where props
  // from that first render would be stale — read the live values via refs.
  const selectionRef = useRef(selectedAutomationId);
  const isPhoneRef = useRef(isPhone);
  useLayoutEffect(() => {
    selectionRef.current = selectedAutomationId;
    isPhoneRef.current = isPhone;
  });

  async function loadGroups() {
    try {
      const next = await fetchReportGroups();
      setGroups(next);
      setError("");
      // On phones the bare /reports route IS the list page, so don't
      // auto-select — that would skip straight past it into the detail.
      if (!selectionRef.current && !isPhoneRef.current && next[0])
        onSelect(next[0].automationId);
    } catch (error) {
      setError(errorMessage(error, "Failed to load reports"));
      setGroups([]);
    }
  }

  // Effect-event wrapper: effects can call it with a stable trigger set
  // while always reaching the latest props.
  const loadGroupsEvent = useEffectEvent(() => loadGroups());

  useEffect(() => {
    document.title = docTitle("Reports");
    loadGroupsEvent();
    return addHandler((message) => {
      if (message.type !== "reports_changed") return;
      loadGroupsEvent();
      const selectedId = selectionRef.current;
      if (selectedId && message.automationId === selectedId)
        fetchReports(selectedId)
          .then(setHistory)
          .catch(() => {});
    });
  }, [addHandler]);

  const syncHistory = useEffectEvent(() => {
    if (!selectedAutomationId) {
      setHistory([]);
      return;
    }
    let alive = true;
    fetchReports(selectedAutomationId)
      .then((reports) => {
        if (!alive) return;
        setHistory(reports);
        if (!selectedReportId && reports[0])
          onSelect(selectedAutomationId, reports[0].id);
      })
      .catch((e) => alive && setError(e?.message || "Failed to load history"));
    return () => {
      alive = false;
    };
  });
  useEffect(() => {
    syncHistory();
  }, [selectedAutomationId]);

  const selected =
    history.find((report) => report.id === selectedReportId) || history[0];
  // Both headers offer the same list, so it is built once. The labels also
  // size the trigger, so a closed picker does not resize when an older
  // report is chosen.
  const historyOptions = history.map((report) => ({
    value: report.id,
    label: formatDate(report.createdAt),
  }));
  // The report a fan-out is being picked from. Held by id rather than by
  // value so a `reports_changed` refresh mid-pick cannot swap the list under
  // the checkboxes.
  const [fanOutId, setFanOutId] = useState("");
  const fanOut = history.find((report) => report.id === fanOutId);
  const { copied, share } = useCopy();
  const shareSelected = () => {
    if (!selected) return;
    const link = absoluteLink(
      `${BASE_PATH}/reports/${encodeURIComponent(selected.automationId)}/${encodeURIComponent(selected.id)}`,
    );
    share(link, { toast: true, title: selected.title });
  };

  if (groups === null)
    return (
      <div {...stylex.props(styles.reportsRow)}>
        <LoadingState>Loading reports…</LoadingState>
      </div>
    );

  // An empty page keeps the header the list column wears, so the page is
  // named in the same place with or without reports.
  if (!groups.length)
    return (
      <div {...stylex.props(styles.reportsStack)}>
        <TopBar
          as="header"
          xstyle={rs.columnHeader}
          // base.css hangs the desktop shell's drag region off this name.
          className="wco-chrome"
        >
          <h1 {...stylex.props(rs.columnTitle)}>Reports</h1>
        </TopBar>
        <div {...stylex.props(styles.reportsStack2)}>
          <EmptyState
            placement="page"
            icon={<IconFile size={22} />}
            title="No reports yet"
          >
            Recurring automation reports collect here, with the latest result
            and the full history in one place.
          </EmptyState>
          {error && (
            <InlineAlert className={stylex.props(styles.emptyAlert).className}>
              {error}
            </InlineAlert>
          )}
        </div>
      </div>
    );

  // Phone: the two panes become separate pages — the list at bare /reports,
  // the detail once an automation is selected, with a back button between.
  const showList = !isPhone || !selectedAutomationId;
  const showDetail = !isPhone || !!selectedAutomationId;

  return (
    <div {...stylex.props(styles.reportsRow2)}>
      {showList && (
        <aside {...stylex.props(rs.column)}>
          {/* The bar sits above the scroller, not in it, so it holds its
					    place edge to edge while the rows travel out of sight
					    beneath it. */}
          <TopBar
            as="header"
            xstyle={rs.columnHeader}
            // base.css hangs the desktop shell's drag region off this name.
            className="wco-chrome"
          >
            <h1 {...stylex.props(rs.columnTitle)}>Reports</h1>
            {/* The right of the bar is the column's action slot. Today it
						    holds the one thing the column can say about itself: how
						    many automations are reporting. A control that acts on the
						    whole list belongs beside it. */}
            <TopBarActions>
              <span {...stylex.props(rs.columnCount)}>{groups.length}</span>
            </TopBarActions>
          </TopBar>
          <div {...stylex.props(rs.list)}>
            {groups.map((group) => {
              const urgency = reportUrgencyLabel(group.latest.urgency);
              return (
                <ListRow
                  key={group.automationId}
                  variant="bare"
                  className={
                    stylex.props(
                      PAGE_ROW,
                      pageRowStyles.plain,
                      rs.row,
                      reportsRowMarker,
                    ).className
                  }
                  data-active={
                    (!isPhone && selectedAutomationId === group.automationId) ||
                    undefined
                  }
                  aria-current={
                    (!isPhone && selectedAutomationId === group.automationId) ||
                    undefined
                  }
                  onClick={() => onSelect(group.automationId)}
                >
                  <span className={SIDEBAR_RAIL}>
                    <Dot tone={reportUrgencyTone(group.latest.urgency)} />
                  </span>
                  <span {...stylex.props(styles.reportsText)}>
                    <span {...stylex.props(rs.rowHead)}>
                      <span {...stylex.props(rs.rowName)}>
                        {group.automationName}
                      </span>
                      {/* The dot is the only urgency signal on the row, and a
											    colour is nothing to a screen reader. Named here
											    rather than in the rail so the row reads "Cassandra,
											    low urgency" instead of leading with it. */}
                      {urgency && (
                        <span {...stylex.props(styles.reportsText2)}>
                          {urgency}
                        </span>
                      )}
                      <span
                        {...stylex.props(rs.rowTime)}
                        title={new Date(
                          group.latest.createdAt,
                        ).toLocaleString()}
                      >
                        {shortTime(group.latest.createdAt)}
                      </span>
                    </span>
                    <span {...stylex.props(rs.rowLatest)}>
                      {group.latest.title}
                    </span>
                  </span>
                  {isPhone && (
                    <IconChevronRight
                      size={20}
                      className={stylex.props(styles.chevron).className}
                    />
                  )}
                </ListRow>
              );
            })}
          </div>
        </aside>
      )}

      {showDetail && (
        <section {...stylex.props(styles.reportsStack3)}>
          {isPhone ? (
            <TopBar as="header" xstyle={styles.phoneBar}>
              <Button
                variant="ghost"
                xstyle={styles.back}
                icon={<IconChevronLeft size={20} />}
                onClick={onBack}
              >
                Reports
              </Button>
              {selected && (
                <>
                  {/* Same argument as the desktop header below: the name,
									    and nothing the row in the list or the picker under
									    it already says. */}
                  <h2 {...stylex.props(styles.reportsHeading)}>
                    {selected.title}
                  </h2>
                  <div {...stylex.props(styles.reportsRow3)}>
                    <OptionSelect
                      label="Report history"
                      className={stylex.props(styles.historyPhone).className}
                      value={selected.id}
                      options={historyOptions}
                      onChange={(id) => onSelect(selected.automationId, id)}
                    />
                    {!!selected.tasks?.length && (
                      <Button
                        size="md"
                        variant="primary"
                        xstyle={styles.noShrink}
                        onClick={() => setFanOutId(selected.id)}
                      >
                        Fix each
                      </Button>
                    )}
                    {selected.sessionId && (
                      <Button
                        size="md"
                        xstyle={styles.noShrink}
                        onClick={() => onOpenSession(selected.sessionId!)}
                      >
                        Open run
                      </Button>
                    )}
                    <Button
                      size="md"
                      xstyle={styles.noShrink}
                      icon={
                        <CopyCheck
                          copied={copied}
                          size={20}
                          idle={<IconLink size={20} />}
                        />
                      }
                      aria-label="Share report"
                      onClick={shareSelected}
                    />
                  </div>
                </>
              )}
            </TopBar>
          ) : (
            selected && (
              <TopBar
                as="header"
                xstyle={styles.detailBar}
                className="wco-chrome"
              >
                {/* The name, and nothing else. Quiet on purpose: the report
								    below opens with these same words as its own first
								    heading, so a bold black copy of them an inch above was
								    the page saying its name twice. This one is here to say
								    WHICH report is open once the document has scrolled,
								    which is a label's job.
								    It carried a second line too: the date, the summary and
								    an urgency pill. That is three more answers than the
								    question "which report is this" has. The date is on the
								    picker at the other end of this bar and on the row in
								    the list, the urgency is that row's dot (the single
								    mark language report-urgency.ts exists to hold), and
								    the summary was a truncated copy of a document that is
								    open directly underneath it.
								    The height is `--desktop-header-h`, what the list
								    column's header takes and the chat header beside it, so
								    the two seams meet across the window instead of stepping
								    down by the height of a line this no longer draws. */}
                <h2 {...stylex.props(styles.reportsHeading2)}>
                  {selected.title}
                </h2>
                {/* The report's own proposal, so it sits with the actions
								    rather than inside the document: a report is read in a
								    sandboxed frame that cannot start anything itself. */}
                <TopBarActions
                  className={stylex.props(styles.actions).className}
                >
                  {!!selected.tasks?.length && (
                    <Button
                      size="md"
                      variant="primary"
                      xstyle={styles.noShrink}
                      onClick={() => setFanOutId(selected.id)}
                    >
                      Fix each
                    </Button>
                  )}
                  {/* No hand-set box on any of the three. They were pinned to
								    30px, which is off the control scale in both directions:
								    the buttons kept `size="sm"`'s 26px padding inside a 30px
								    square, and the icon-only one fought the primitive's own
								    square. One size for the row, from the scale. */}
                  <Button
                    size="md"
                    xstyle={styles.noShrink}
                    icon={
                      <CopyCheck
                        copied={copied}
                        size={20}
                        idle={<IconLink size={20} />}
                      />
                    }
                    aria-label="Share report"
                    title="Share report"
                    onClick={shareSelected}
                  />
                  {selected.sessionId && (
                    <Button
                      size="md"
                      xstyle={styles.noShrink}
                      onClick={() => onOpenSession(selected.sessionId!)}
                    >
                      Open run
                    </Button>
                  )}
                  <OptionSelect
                    label="Report history"
                    className={stylex.props(styles.historyDesktop).className}
                    value={selected.id}
                    options={historyOptions}
                    onChange={(id) => onSelect(selected.automationId, id)}
                  />
                </TopBarActions>
              </TopBar>
            )
          )}
          {selected && (
            <ReportFrame
              automationId={selected.automationId}
              reportId={selected.id}
              title={selected.title}
              onOpenNewSession={onOpenNewSession}
              onOpenSupport={onOpenSupport}
            />
          )}
          {fanOut && (
            <ReportTasksDialog
              report={fanOut}
              onClose={() => setFanOutId("")}
            />
          )}
        </section>
      )}
    </div>
  );
}

const styles = stylex.create({
  emptyAlert: { marginTop: space.s8, maxWidth: reportsScale.alertMax },
  chevron: { marginTop: space.s2, flexShrink: 0, color: color.faint },
  phoneBar: {
    display: "block",
    flexShrink: 0,
    paddingInline: space.s12,
    paddingTop: space.s8,
    paddingBottom: space.s12,
  },
  back: { marginInlineStart: `-${space.s4}` },
  historyPhone: { minWidth: 0, flex: 1 },
  historyDesktop: { maxWidth: reportsScale.historyMax, flexShrink: 0 },
  detailBar: {
    height: geometry.desktopHeaderHeight,
    flexShrink: 0,
    gap: space.s16,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s20,
  },
  actions: { gap: space.s16 },
  noShrink: { flexShrink: 0 },
  reportsRow: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reportsStack: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  reportsStack2: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    paddingInline: space.s32,
    paddingBottom: space.s32,
  },
  reportsRow2: {
    display: "flex",
    minHeight: 0,
    flex: 1,
  },
  reportsText: {
    minWidth: 0,
    flex: 1,
  },
  reportsText2: {
    position: "absolute",
    width: geometry.hairline,
    height: geometry.hairline,
    padding: 0,
    margin: `-${geometry.hairline}`,
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  reportsStack3: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  reportsHeading: {
    margin: 0,
    marginTop: space.s4,
    paddingInline: space.s4,
    fontSize: text.itemTitle,
    lineHeight: leading.snug,
    fontWeight: weight.medium,
    color: color.dim,
  },
  reportsRow3: {
    marginTop: space.s10,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
  },
  reportsHeading2: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.dim,
  },
});
