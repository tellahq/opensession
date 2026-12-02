import * as stylex from "@stylexjs/stylex";
import {
  color,
  leading,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import React, { useEffect, useEffectEvent, useState } from "react";
import { BASE_PATH } from "../lib/base";
import { fetchSessionReports } from "../lib/api";
import type { ReportMeta, WSServerMessage } from "../lib/types";
import { type NewSessionPrefill } from "../lib/new-session-link";
import { Button } from "../ui/button";
import { OptionSelect } from "../ui/select";
import { ReportFrame } from "./ReportFrame";
import { errorMessage } from "../lib/error-message";
import { clockOptions } from "../lib/time";

export function useSessionReports(
  sessionId: string,
  addHandler: (handler: (message: WSServerMessage) => void) => () => void,
) {
  const [reports, setReports] = useState<ReportMeta[]>([]);
  const refresh = useEffectEvent(async () => {
    try {
      setReports(await fetchSessionReports(sessionId));
    } catch (error) {
      // Reports are an optional secondary panel. On the first failed load
      // there is no panel to own an error, while refresh failures leave the
      // current report list visible and usable.
      console.warn(errorMessage(error, "Failed to refresh session reports"));
    }
  });
  useEffect(() => {
    setReports([]);
    refresh();
  }, [sessionId]);
  useEffect(
    () =>
      addHandler((message) => {
        if (
          message.type === "reports_changed" &&
          message.sessionId === sessionId
        )
          refresh();
      }),
    [addHandler, sessionId],
  );
  return reports;
}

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

function reportKey(report: ReportMeta): string {
  return `${report.automationId}/${report.id}`;
}

export function SessionReportsPanel({
  reports,
  onOpenNewSession,
}: {
  reports: ReportMeta[];
  onOpenNewSession: (prefill: NewSessionPrefill) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected =
    reports.find((report) => reportKey(report) === selectedKey) ||
    reports[0] ||
    null;

  useEffect(() => {
    if (
      !selectedKey ||
      !reports.some((report) => reportKey(report) === selectedKey)
    )
      setSelectedKey(reports[0] ? reportKey(reports[0]) : null);
  }, [reports, selectedKey]);

  if (!selected) return null;
  const fullReportUrl =
    `${BASE_PATH}/reports/${encodeURIComponent(selected.automationId)}` +
    `/${encodeURIComponent(selected.id)}`;

  return (
    <div {...stylex.props(styles.panel)}>
      <div {...stylex.props(styles.header)}>
        <div {...stylex.props(styles.headerRow)}>
          <div {...stylex.props(styles.headerText)}>
            <div {...stylex.props(styles.title)}>{selected.title}</div>
            <div {...stylex.props(styles.date)}>
              {formatDate(selected.createdAt)}
            </div>
          </div>
          <Button
            variant="quiet"
            size="sm"
            xstyle={styles.action}
            render={<a href={fullReportUrl} />}
          >
            Open full report
          </Button>
        </div>
        {reports.length > 1 && (
          <OptionSelect
            size="sm"
            label="Report from this session"
            className={stylex.props(styles.picker).className}
            value={reportKey(selected)}
            options={reports.map((report) => ({
              value: reportKey(report),
              label: `${report.title} · ${formatDate(report.createdAt)}`,
            }))}
            onChange={setSelectedKey}
          />
        )}
        {selected.summary && (
          <p {...stylex.props(styles.summary)}>{selected.summary}</p>
        )}
      </div>
      <ReportFrame
        automationId={selected.automationId}
        reportId={selected.id}
        title={selected.title}
        onOpenNewSession={onOpenNewSession}
      />
    </div>
  );
}

const styles = stylex.create({
  action: { flexShrink: 0 },
  picker: { marginTop: space.s8 },
  panel: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  header: {
    flexShrink: 0,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
  headerRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: space.s8,
  },
  headerText: {
    minWidth: 0,
    flex: 1,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  date: {
    marginTop: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  summary: {
    margin: 0,
    marginTop: space.s8,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
});
