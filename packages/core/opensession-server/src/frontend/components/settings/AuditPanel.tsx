import { AgentName } from "../AgentIdentity";
import { useEffect, useState } from "react";
import { z } from "zod";
import { fetchAudit } from "../../lib/api";
import { BASE_PATH } from "../../lib/base";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Button } from "../../ui/button";
import { SettingCard, SettingsHeader, SettingsPanel } from "../../ui/settings";
import { EmptyState } from "../../ui/state";
import { Switch } from "../../ui/switch";
import { Select } from "./shared";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

const auditEventSchema = z.looseObject({
  tool_name: z.json().optional(),
  action: z.json().optional(),
  context: z.json().optional(),
  decision: z.json().optional(),
  account: z.json().optional(),
  model: z.json().optional(),
  ok: z.boolean().optional().catch(undefined),
  error: z.json().optional(),
  text_snippet: z.json().optional(),
  time: z.json().optional(),
  kind: z.json().optional(),
  msg: z.json().optional(),
  bks_session_id: z.string().optional().catch(undefined),
  run_kind: z.json().optional(),
});
const auditEventsSchema = z.array(auditEventSchema);
type AuditEvent = z.infer<typeof auditEventSchema>;

/** Summarize one audit event for its row (the details live in the expand). */
function auditSummary(e: AuditEvent): string {
  const parts: string[] = [];
  if (e.tool_name) parts.push(String(e.tool_name));
  if (e.action) parts.push(`${e.context ? `${e.context}.` : ""}${e.action}`);
  if (e.decision) parts.push(`decision: ${e.decision}`);
  if (e.account) parts.push(`account: ${e.account}`);
  if (e.model) parts.push(String(e.model));
  if (e.ok !== undefined) parts.push(e.ok ? "ok" : "failed");
  if (e.error) parts.push(`error: ${String(e.error).slice(0, 80)}`);
  if (e.text_snippet) parts.push(`“${String(e.text_snippet).slice(0, 100)}”`);
  return parts.join(" · ");
}

/** Read-only viewer over ~/.opensession-audit daily JSONL (agent flight recorder). */
export function AuditPanel() {
  const [dates, setDates] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [type, setType] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Debounced reload on any filter change.
  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      fetchAudit({
        date: date || undefined,
        type: type || undefined,
        q: q || undefined,
        all,
      })
        .then((page) => {
          setDates(page.dates);
          if (!date && page.dates.length) {
            setDate(page.dates[0]);
            return; // effect re-runs with the date set
          }
          setEvents(auditEventsSchema.parse(page.events || []));
          setTotal(page.total || 0);
          setTypes(page.types || []);
          setExpanded(null);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [date, type, q, all]);

  async function loadMore() {
    const page = await fetchAudit({
      date,
      type: type || undefined,
      q: q || undefined,
      all,
      offset: events.length,
    });
    setEvents([...events, ...auditEventsSchema.parse(page.events || [])]);
  }

  return (
    <SettingsPanel>
      <SettingsHeader title="Audit log" />

      <div {...stylex.props(styles.filters)}>
        <Select
          {...stylex.props(styles.filter)}
          label="Date"
          value={date}
          options={dates.map((d) => ({ value: d, label: d }))}
          onChange={setDate}
        />
        <Select
          {...stylex.props(styles.filter)}
          label="Event type"
          value={type}
          options={[
            { value: "", label: all ? "All events" : "Significant events" },
            ...types.map((t) => ({ value: t, label: t })),
          ]}
          onChange={setType}
        />
        <label {...stylex.props(styles.toggle)}>
          <Switch checked={all} onCheckedChange={setAll} />
          Include tool firehose
        </label>
        <Input
          {...stylex.props(styles.search)}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search (session id, tool, text…)"
          aria-label="Search audit log"
        />
      </div>

      <div {...stylex.props(styles.count)}>
        {loading
          ? "Loading…"
          : `${events.length} of ${total} events (newest first)`}
      </div>

      <SettingCard>
        {events.map((e, i) => {
          const time = String(e.time || "").slice(11, 19);
          const t = String(e.kind || e.msg || "event");
          const sid = e.bks_session_id ?? "";
          return (
            <div
              key={i}
              {...stylex.props(expanded === i ? styles.expanded : null)}
            >
              <ListRow
                {...stylex.props(styles.row)}
                onClick={() => setExpanded(expanded === i ? null : i)}
              >
                <span {...stylex.props(styles.time)}>{time}</span>
                <span {...stylex.props(styles.type)}>{t}</span>
                {e.run_kind ? (
                  <span {...stylex.props(styles.time)}>
                    {String(e.run_kind)}
                  </span>
                ) : null}
                <span {...stylex.props(styles.summary)}>{auditSummary(e)}</span>
                {sid && (
                  <a
                    {...stylex.props(styles.link)}
                    href={`${BASE_PATH}/session/${sid}`}
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    <AgentName sessionId={sid} />
                  </a>
                )}
              </ListRow>
              {expanded === i && (
                <pre {...stylex.props(styles.detail)}>
                  {JSON.stringify(e, null, 2)}
                </pre>
              )}
            </div>
          );
        })}
        {!loading && events.length === 0 && (
          <EmptyState placement="row">No events match.</EmptyState>
        )}
      </SettingCard>

      {events.length < total && (
        <div {...stylex.props(styles.more)}>
          <Button size="sm" onClick={loadMore}>
            Load more ({total - events.length} left)
          </Button>
        </div>
      )}
    </SettingsPanel>
  );
}

const styles = stylex.create({
  filters: {
    marginBottom: space.s12,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s20,
  },
  filter: {
    // Over Select's own value (settingsMedia.over).
    width: { default: null, [settingsMedia.over]: "auto" },
  },
  toggle: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  search: {
    minWidth: settingsSize.auditSearchMin,
    flex: 1,
  },
  count: {
    marginBottom: space.s8,
    paddingInline: space.s20,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  expanded: {
    backgroundColor: color.pressed,
  },
  row: {
    // Over ListRow's own alignment, gap, corner and padding (settingsMedia.over).
    alignItems: { default: null, [settingsMedia.over]: "baseline" },
    gap: { default: null, [settingsMedia.over]: space.s8 },
    borderRadius: { default: null, [settingsMedia.over]: 0 },
    paddingInline: { default: null, [settingsMedia.over]: space.s20 },
    paddingBlock: { default: null, [settingsMedia.over]: space.s6 },
    fontSize: text.label,
  },
  time: {
    flexShrink: 0,
    color: color.faint,
  },
  type: {
    flexShrink: 0,
    fontWeight: weight.medium,
    color: color.fg,
  },
  summary: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
  link: {
    marginLeft: "auto",
    maxWidth: {
      default: settingsSize.auditLink,
      [media.phone]: settingsSize.auditLinkPhone,
    },
    minWidth: 0,
    flexShrink: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    textDecorationLine: "underline",
  },
  detail: {
    margin: 0,
    overflowX: "auto",
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s20,
    paddingBlock: space.s10,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  more: {
    marginTop: space.s8,
  },
});
