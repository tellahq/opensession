import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  font,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { workflowPanel } from "../lib/workspace.stylex";
import { section } from "../ui/section";
import { useAgentName } from "../hooks/useAgentName";
import React, { useEffect, useState } from "react";
import { z } from "zod";
import { BASE_PATH } from "../lib/base";
import type {
  WorkflowAgentSnapshot,
  WorkflowRunSnapshot,
  WorkflowSessionSnapshot,
} from "../../server/workflow-types";
import type { SessionSubagentSnapshot } from "../lib/api";
import { cn } from "../ui/cn";
import { Button } from "../ui/button";
import { CardList } from "../ui/card";
import { EmptyState, InlineAlert } from "../ui/state";
import { IconCheck, IconStack, IconX } from "./icons";
import { ListRow, listRowClass } from "../ui/list-row";
import { Dot, PulseDot } from "../ui/status";
import { PanelPageHeader } from "./PanelPageHeader";
import { formatDuration } from "../lib/time";

import { friendlyModelSlug, routedModelParts } from "./ModelEffortSelect";
import { WorkflowAgentTranscript } from "./WorkflowAgentTranscript";
import { Badge } from "../ui/badge";
import { workflowPhaseStats } from "../../shared/workflow-observability";

const workflowAgentDetailSchema = z.object({
  prompt: z.string(),
  outcome: z.object({
    error: z.string().optional(),
    structured: z.unknown().optional(),
    text: z.string().optional(),
  }),
});
const workflowAgentDetailEnvelopeSchema = z.object({
  entry: workflowAgentDetailSchema.optional(),
});
type WorkflowAgentDetail = z.infer<typeof workflowAgentDetailSchema>;

/**
 * Agents tab: live view of a session's dynamic workflow runs (the
 * opensession-workflows MCP). Renders WorkflowRunSnapshot cards — newest run
 * first — with agents grouped by phase, a narrator log feed, and a per-agent
 * drill-in that lazily fetches the full journal entry
 * (/api/workflows/:runId/agents/:seq). Snapshots arrive via the
 * workflow_update WS broadcast; this component is a pure renderer plus the
 * drill-in fetch. Never mounted with zero runs (the tab itself hides).
 *
 * Two levels of drill-in:
 *  - the row expands in place to the full prompt/result (journal entry), and
 *  - "View conversation" swaps the whole panel for WorkflowAgentTranscript —
 *    the agent's real conversation (its tool calls / steps), live while it
 *    runs. The selected agent is re-resolved from `runs` every render so the
 *    WS snapshot keeps its header status/duration honest.
 *
 * Write agents (opts.write — code mode in their own isolated worktree) carry a
 * branch chip + diffstat + merge badge on their row.
 */

interface Props {
  sessionId: string;
  runs: WorkflowRunSnapshot[];
  onAction: (
    runId: string,
    action: "cancel" | "pause" | "resume" | "skip" | "retry",
    seq?: number,
  ) => void;
  /** Sub-agents the session spawned directly (task tool) — rendered as their
   *  own card above the workflow runs. */
  subagents?: SessionSubagentSnapshot[];
  /** Opens a sub-agent's conversation in its own view tab. */
  onOpenSubagent?: (agentId: string, label: string) => void;
  /** Opens a nested workflow session through the app router. */
  onOpenSession?: (sessionId: string) => void;
  /** Set when this renders as a page pushed on top of the workspace panel
   *  (the Agents item in its tab strip). Page mode shows the empty state and
   *  can carry a back header; without it this is a section of the phone info
   *  page, which renders nothing until a run exists. */
  onBack?: () => void;
  /** The desktop panel's standing tab strip already names this page. */
  hideHeader?: boolean;
}

/** A finished run says so with its green marks and its totals, so `done` gets
 *  no badge. The badge is for a run that still wants your attention. */
const RUN_TONE: Record<
  WorkflowRunSnapshot["status"],
  "warning" | "danger" | "neutral" | null
> = {
  running: "warning",
  done: null,
  error: "danger",
  cancelled: "neutral",
  paused: "warning",
  interrupted: "warning",
};

/** The card's plate and the rows inside it: the Info panel's list grammar
 *  (the panel plate, ui/section), so an agent row lines up with a portal or a changed
 *  file rather than inventing a third row shape. */
/** An agent row: a ListRow holding its label line and, under it, a second
 *  line for what it wrote or what it runs on. */
/** A toggle under the agent rows (tool calls, the result): the same ListRow,
 *  in the quieter ink a reading gets. */

/** Status mark: glyphs for the terminal states (✓/✕ stay legible at a glance
 *  — a red accent dot and an error dot would read the same), pulsing yellow
 *  dot = running (matches the run pill, and the "In progress" lane), dim dot =
 *  pending/cancelled. */
function StatusMark({ status }: { status: WorkflowAgentSnapshot["status"] }) {
  if (status === "done" || status === "error") {
    const ok = status === "done";
    const Glyph = ok ? IconCheck : IconX;
    return (
      // 16, not 12: a 24-grid glyph at 12px is ~5px of ink, too small to
      // read as done or failed at a glance.
      <Glyph
        size={16}
        dense
        {...stylex.props(styles.noShrink, ok ? styles.okInk : styles.failInk)}
      />
    );
  }
  return (
    <span {...stylex.props(styles.k129)}>
      {status === "running" ? <PulseDot /> : <Dot tone="line" />}
    </span>
  );
}

function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "";
  return formatDuration(ms) ?? "0s";
}

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** "pi/anthropic/claude-sonnet-5" → "Sonnet 5", and
 *  "…/claude-haiku-4-5-20251001" → "Haiku 4.5": the trailing release date is
 *  version noise that doubles the width of every row's model readout. */
function shortModel(id: string): string {
  const oc = routedModelParts(id);
  return friendlyModelSlug((oc ? oc.model : id).replace(/-\d{8}$/, ""));
}

function agentDuration(a: WorkflowAgentSnapshot, now: number): string {
  if (!a.startedAt) return "";
  const end = a.endedAt
    ? new Date(a.endedAt).getTime()
    : a.status === "running"
      ? now
      : undefined;
  if (end === undefined) return "";
  return fmtDuration(end - new Date(a.startedAt).getTime());
}

/** Row chips report an outcome worth a second look: a branch, a merge, a cache
 *  hit. Everything a row always carries (its model, its tokens, its duration)
 *  is plain text in the rail instead, because a chip on every row in every
 *  column made this list read as a table of boxes. */
function Chip({
  children,
  tone,
  title,
}: {
  children: React.ReactNode;
  /** Merge outcome tints; default is the neutral outlined chip. */
  tone?: "green" | "red";
  title?: string;
}) {
  return (
    <Badge
      title={title}
      tone={
        tone === "green" ? "success" : tone === "red" ? "danger" : "neutral"
      }
      variant={tone ? CHIP_VARIANT.toned : CHIP_VARIANT.plain}
      xstyle={styles.chipWidth}
      // A separate class: the badge only sets `nowrap` of the truncation.
      className={stylex.props(styles.truncate).className}
    >
      {children}
    </Badge>
  );
}

/** Write-agent readout: branch, diffstat (or "no changes") and merge outcome.
 *  Its own line under the label rather than more cargo on the row, because a
 *  branch name and a diffstat beside a model and two numbers left nothing of
 *  the filename in a panel this narrow. */
function WriteLine({ a }: { a: WorkflowAgentSnapshot }) {
  const files = a.filesChanged ?? 0;
  return (
    <div {...stylex.props(styles.k200)}>
      {a.branch && (
        <span {...stylex.props(styles.k202)} title={a.branch}>
          ⑂ {a.branch}
        </span>
      )}
      {a.changed ? (
        <span {...stylex.props(styles.k207)}>
          <span {...stylex.props(styles.k208)}>+{a.insertions ?? 0}</span>{" "}
          <span {...stylex.props(styles.k209)}>−{a.deletions ?? 0}</span>
          {files > 0 && (
            <span>
              {" "}
              · {files} file{files === 1 ? "" : "s"}
            </span>
          )}
        </span>
      ) : (
        a.status === "done" && (
          <span {...stylex.props(styles.k218)}>no changes</span>
        )
      )}
      {a.merged === "merged" && (
        <span {...stylex.props(styles.k221)}>merged</span>
      )}
      {a.merged === "conflict" && (
        <span {...stylex.props(styles.k224)}>conflict</span>
      )}
    </div>
  );
}

/** The readout every agent row ends with: model, tokens, duration. The two
 *  numbers keep fixed columns so a list of rows reads down as well as across,
 *  and they hold their width when a row has nothing to report. */
function AgentRail({
  model,
  tokens,
  duration,
}: {
  model?: string;
  tokens?: number;
  duration: string;
}) {
  return (
    <>
      {model && <span {...stylex.props(styles.k245)}>{shortModel(model)}</span>}
      <span {...stylex.props(styles.k249)}>
        {tokens ? `${fmtTokens(tokens)} tok` : ""}
      </span>
      <span {...stylex.props(styles.k252)}>{duration}</span>
    </>
  );
}

function NestedSessionRow({
  session,
  onOpen,
}: {
  session: WorkflowSessionSnapshot;
  onOpen?: (sessionId: string) => void;
}) {
  const agentName = useAgentName(session.id);
  const markStatus =
    session.status === "error"
      ? "error"
      : session.status === "running" || session.status === "waiting"
        ? "running"
        : session.status === "cancelled"
          ? "cancelled"
          : "done";
  const details = [
    session.branch,
    session.worktreeDir?.split("/").filter(Boolean).at(-1),
  ].filter(Boolean);
  return (
    <a
      href={session.url}
      onClick={(event) => {
        if (
          !onOpen ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onOpen(session.id);
      }}
      className={cn(listRowClass(), stylex.props(styles.noUnderline).className)}
      title={`Open ${agentName}`}
    >
      <span {...stylex.props(styles.agentRowBody)}>
        <span {...stylex.props(styles.k298)}>
          <StatusMark status={markStatus} />
          <span {...stylex.props(styles.k300)}>
            {session.label && session.label !== session.id
              ? session.label
              : agentName}
          </span>
          <span {...stylex.props(styles.k305)}>
            {session.status.replace("_", " ")}
          </span>
        </span>
        <span {...stylex.props(styles.k309)}>
          <span {...stylex.props(styles.k310)} title={details.join(" · ")}>
            {details.join(" · ")}
          </span>
          {session.prUrl && (
            <Badge tone="success" variant="soft" xstyle={styles.prBadge}>
              PR
            </Badge>
          )}
        </span>
      </span>
    </a>
  );
}

function DetailPre({ text }: { text: string }) {
  return <pre {...stylex.props(styles.k325)}>{text}</pre>;
}

export function WorkflowPanel({
  sessionId: _sessionId,
  runs,
  onAction,
  subagents,
  onOpenSubagent,
  onOpenSession,
  onBack,
  hideHeader = false,
}: Props) {
  // Server list + WS prepends both keep newest-first; re-sorting is cheap
  // insurance against an out-of-order upsert.
  const ordered = [...runs].sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
  );
  const subs = subagents ?? [];
  const anyRunning =
    ordered.some((r) => r.status === "running") ||
    subs.some((s) => s.status === "running");
  // 1s heartbeat for elapsed/duration readouts, only while something is live.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!anyRunning) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [anyRunning]);

  // The open agent conversation, if any. Held as ids (not the snapshot) so the
  // drilled-in view tracks the live WS snapshot rather than a frozen copy.
  const [openConvo, setOpenConvo] = useState<{
    runId: string;
    seq: number;
  } | null>(null);
  const onOpenAgent = (runId: string, seq: number) =>
    setOpenConvo({ runId, seq });
  const closeConvo = () => setOpenConvo(null);
  const convoAgent = (() => {
    if (!openConvo) return undefined;
    return ordered
      .find((r) => r.runId === openConvo.runId)
      ?.agents.find((a) => a.seq === openConvo.seq);
  })();

  if (openConvo && convoAgent)
    return (
      <WorkflowAgentTranscript
        runId={openConvo.runId}
        agent={convoAgent}
        onBack={closeConvo}
      />
    );

  const empty = ordered.length === 0 && subs.length === 0;
  const cards = (
    <>
      {subs.length > 0 && (
        <SubagentsCard subagents={subs} now={now} onOpen={onOpenSubagent} />
      )}
      {ordered.map((run) => (
        <RunCard
          key={run.runId}
          run={run}
          now={now}
          onAction={onAction}
          onOpenAgent={onOpenAgent}
          onOpenSession={onOpenSession}
        />
      ))}
    </>
  );

  // Page mode: selected in the workspace panel's tab strip, the same level
  // that Portals opens to. It owns the whole column, so
  // it carries the back header and can afford the empty state.
  if (onBack)
    return (
      <>
        {!hideHeader && (
          <PanelPageHeader
            title="Agents"
            onBack={onBack}
            trailing={
              anyRunning && (
                <Badge
                  tone="warning"
                  dot
                  xstyle={styles.runningBadge}
                  // A separate class: the badge sets no animation.
                  className={stylex.props(styles.pulse).className}
                >
                  running
                </Badge>
              )
            }
          />
        )}
        <div {...stylex.props(styles.k421)}>
          {empty ? (
            <WorkflowsEmptyState />
          ) : (
            <div {...stylex.props(styles.k425)}>{cards}</div>
          )}
        </div>
      </>
    );

  if (empty) return null;
  // Section mode (the phone info page): a faint label over a stack of plates,
  // like Git status or the changed-files list. No padding of its own, because
  // the page owns the inset.
  return (
    <div {...stylex.props(section.panelStack)}>
      <div
        {...stylex.props(
          section.label,
          section.panelLabel,
          section.panelLabelRow,
        )}
      >
        <span>Agents</span>
        {anyRunning && (
          <span {...stylex.props(styles.k446)}>
            <PulseDot size={7} />
            running
          </span>
        )}
      </div>
      {cards}
    </div>
  );
}

/** Sub-agents the session spawned directly with the task tool (pi child
 *  sessions / Claude-SDK Task agents) — one card in the same visual grammar as
 *  a workflow run: StatusMark rows with agent-type/model chips, tokens and
 *  duration. Clicking a row opens the sub-agent's real conversation in the
 *  sub-agent view tab (the id doubles as the fetchSubagent key). */
function SubagentsCard({
  subagents,
  now,
  onOpen,
}: {
  subagents: SessionSubagentSnapshot[];
  now: number;
  onOpen?: (agentId: string, label: string) => void;
}) {
  const runningN = subagents.filter((s) => s.status === "running").length;
  const errorN = subagents.filter((s) => s.status === "error").length;
  const tokens = subagents.reduce((n, s) => n + (s.tokensOut ?? 0), 0);
  const meta: string[] = [
    `${subagents.length} sub-agent${subagents.length === 1 ? "" : "s"}`,
  ];
  if (runningN) meta.push(`${runningN} running`);
  if (errorN) meta.push(`${errorN} failed`);
  if (tokens) meta.push(`${fmtTokens(tokens)} tok`);
  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.k482)}>
        <div {...stylex.props(styles.k483)}>
          <span {...stylex.props(styles.k484)}>Sub-agents</span>
          {runningN > 0 && (
            <Badge
              tone="warning"
              dot
              // A separate class: the badge sets no animation.
              className={stylex.props(styles.pulse).className}
            >
              running
            </Badge>
          )}
        </div>
        <div {...stylex.props(styles.k493)}>{meta.join(" · ")}</div>
      </div>
      <div {...stylex.props(styles.k497)}>
        {subagents.map((s, i) => {
          const openable = Boolean(s.id && onOpen);
          const durMs =
            s.startedAt !== undefined
              ? (s.endedAt ?? (s.status === "running" ? now : undefined)) !==
                undefined
                ? (s.endedAt ?? now) - s.startedAt
                : undefined
              : undefined;
          return (
            <ListRow
              key={s.id ?? `pending-${i}`}
              // A row with nowhere to open draws no hover wash: its whole
              // look is its own (`staticRow`), not the plain row's.
              variant={openable ? "plain" : "bare"}
              className={
                openable ? undefined : stylex.props(styles.staticRow).className
              }
              onClick={() => {
                if (s.id && onOpen) onOpen(s.id, s.label);
              }}
              title={
                openable ? "Open this sub-agent's conversation" : undefined
              }
            >
              <span {...stylex.props(styles.agentRowBody)}>
                <span {...stylex.props(styles.k521)}>
                  <StatusMark status={s.status} />
                  <span {...stylex.props(styles.k523)}>{s.label}</span>
                  <AgentRail
                    tokens={s.tokensOut}
                    duration={durMs !== undefined ? fmtDuration(durMs) : ""}
                  />
                </span>
                {/* A sub-agent is asked for in a sentence, so its label wants
							    the whole line. What kind it is and what it runs on go
							    under it, the same second line a write agent gets. */}
                {(s.agentType || s.model) && (
                  <span {...stylex.props(styles.k535)}>
                    {[s.agentType, s.model && shortModel(s.model)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
            </ListRow>
          );
        })}
      </div>
    </div>
  );
}

/** The discovery surface: with nothing running, this page is the only place
 *  that says workflows exist and how to start one. Same shape as every other
 *  empty surface, the EmptyState block over one card of rows, and short enough
 *  to read in a panel column. */
function WorkflowsEmptyState() {
  return (
    <div {...stylex.props(styles.k555)}>
      <EmptyState
        icon={<IconStack size={22} />}
        title="No agents yet"
        // paddingTop/Bottom are longhands, which StyleX ranks over the
        // block state's own paddingBlock; it sets no paddingInline.
        className={stylex.props(styles.emptyPad).className}
      >
        Ask this session to{" "}
        <span {...stylex.props(styles.k561)}>use a workflow</span> and it fans
        out many small agents at once, then combines what they find.
      </EmptyState>
      <div {...stylex.props(styles.k564)}>
        <div {...stylex.props(section.label, section.panelLabel)}>Try</div>
        <CardList
          as="ul"
          // Corner longhands, which StyleX ranks over the card's own
          // borderRadius: the list keeps the step under a card's.
          className={stylex.props(styles.tryCorner).className}
        >
          {[
            "Use a workflow to audit every route for missing auth checks.",
            "Use a workflow to compare 3 approaches and pick a winner.",
            "Use a workflow with write agents: one per file, then merge.",
          ].map((s) => (
            <li key={s} {...stylex.props(styles.k574)}>
              {s}
            </li>
          ))}
        </CardList>
      </div>
      <p {...stylex.props(styles.k581)}>
        Agents read this worktree. Write agents each get their own branch, and
        merging back is explicit.
      </p>
    </div>
  );
}

function RunCard({
  run,
  now,
  onAction,
  onOpenAgent,
  onOpenSession,
}: {
  run: WorkflowRunSnapshot;
  now: number;
  onAction: Props["onAction"];
  onOpenAgent: (runId: string, seq: number) => void;
  onOpenSession?: (sessionId: string) => void;
}) {
  // Expanded agent rows (by seq) + their lazily-fetched journal entries.
  const [openAgents, setOpenAgents] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [details, setDetails] = useState<
    Record<number, WorkflowAgentDetail | "loading" | "missing">
  >({});
  const [allLogs, setAllLogs] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [showMcp, setShowMcp] = useState(false);

  // Phase order: meta-seeded titles first, then first-seen agent phases;
  // agents without a phase render as a leading ungrouped block.
  const groups = (() => {
    const order: string[] = [];
    const seen = new Set<string>();
    for (const t of run.phases)
      if (!seen.has(t)) {
        seen.add(t);
        order.push(t);
      }
    for (const a of run.agents)
      if (a.phase && !seen.has(a.phase)) {
        seen.add(a.phase);
        order.push(a.phase);
      }
    for (const title of Object.keys(run.phaseToolTotals || {}))
      if (!seen.has(title)) {
        seen.add(title);
        order.push(title);
      }
    const byPhase = new Map<string, WorkflowAgentSnapshot[]>();
    for (const t of order) byPhase.set(t, []);
    const loose: WorkflowAgentSnapshot[] = [];
    for (const a of run.agents) {
      if (a.phase && byPhase.has(a.phase)) byPhase.get(a.phase)!.push(a);
      else loose.push(a);
    }
    return { order, byPhase, loose };
  })();

  const toggleAgent = (seq: number) => {
    setOpenAgents((prev) => {
      const next = new Set(prev);
      if (next.has(seq)) next.delete(seq);
      else next.add(seq);
      return next;
    });
  };

  const loadDetail = async (seq: number) => {
    setDetails((prev) => ({ ...prev, [seq]: "loading" }));
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/workflows/${encodeURIComponent(run.runId)}/agents/${seq}`,
      );
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const bareEntry = workflowAgentDetailSchema.safeParse(data);
      // Tolerate both a bare journal entry and an { entry } envelope.
      const entry = bareEntry.success
        ? bareEntry.data
        : workflowAgentDetailEnvelopeSchema.parse(data).entry;
      if (!entry) throw new Error("bad shape");
      setDetails((prev) => ({ ...prev, [seq]: entry }));
    })().catch(async () => {
      setDetails((prev) => ({ ...prev, [seq]: "missing" }));
    });
  };

  const startMs = new Date(run.startedAt).getTime();
  const currentPauseMs = run.pausedAt
    ? Math.max(0, now - new Date(run.pausedAt).getTime())
    : 0;
  const elapsedMs = Math.max(
    0,
    (run.endedAt
      ? new Date(run.endedAt).getTime()
      : run.status === "running" || run.status === "paused"
        ? now
        : startMs) -
      startMs -
      (run.totalPausedMs || 0) -
      currentPauseMs,
  );
  const phaseStats = new Map(
    workflowPhaseStats(run, now).map((stats) => [stats.title, stats]),
  );
  const hasPhaseActivity = [...phaseStats.values()].some(
    (stats) => stats.agents > 0 || stats.toolCalls > 0,
  );
  const runningN = run.agents.filter((a) => a.status === "running").length;
  const errorN = run.agents.filter((a) => a.status === "error").length;
  const meta: string[] = [
    `${run.totals.agents} agent${run.totals.agents === 1 ? "" : "s"}`,
  ];
  if (runningN) meta.push(`${runningN} running`);
  if (errorN) meta.push(`${errorN} failed`);
  if (run.sessions?.length)
    meta.push(
      `${run.sessions.length} session${run.sessions.length === 1 ? "" : "s"}`,
    );
  // Direct mcp.* calls the script made — cheap work that never became an
  // agent row, so without this the panel understates what the run did.
  if (run.totals.mcpCalls) {
    const failed = run.totals.mcpErrors
      ? `, ${run.totals.mcpErrors} failed`
      : "";
    meta.push(
      `${run.totals.mcpCalls} tool call${run.totals.mcpCalls === 1 ? "" : "s"}${failed}`,
    );
  }
  if (run.totals.tokensOut) meta.push(`${fmtTokens(run.totals.tokensOut)} tok`);
  if (elapsedMs > 0 || run.status === "running" || run.status === "paused")
    meta.push(fmtDuration(elapsedMs));

  const openConversation = (seq: number) => onOpenAgent(run.runId, seq);

  function agentRow(a: WorkflowAgentSnapshot) {
    return (
      <AgentRow
        key={a.seq}
        a={a}
        open={openAgents.has(a.seq)}
        detail={details[a.seq]}
        // Precomputed string so the 1s ticker only re-renders rows whose
        // readout actually changes (running rows) — done rows memo-bail.
        duration={agentDuration(a, now)}
        onToggle={toggleAgent}
        onLoadDetail={loadDetail}
        onOpenConversation={openConversation}
        onAction={(seq, action) => onAction(run.runId, action, seq)}
      />
    );
  }

  const tone = RUN_TONE[run.status];
  const stringResult = z.string().safeParse(run.result);
  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.k742)}>
        <div {...stylex.props(styles.k743)}>
          <div {...stylex.props(styles.k744)}>
            <span {...stylex.props(styles.k745)}>{run.name}</span>
            {tone && (
              <Badge
                tone={tone}
                dot={run.status === "running"}
                // A separate class: the badge sets no animation.
                className={
                  stylex.props(run.status === "running" && styles.pulse)
                    .className
                }
              >
                {run.status}
              </Badge>
            )}
          </div>
          <div {...stylex.props(styles.k758)}>{meta.join(" · ")}</div>
        </div>
        <div {...stylex.props(styles.k762)}>
          {run.status === "running" && (
            <Button
              variant="soft"
              size="sm"
              onClick={() => onAction(run.runId, "pause")}
            >
              Pause
            </Button>
          )}
          {(run.status === "paused" || run.status === "interrupted") && (
            <Button
              variant="default"
              size="sm"
              onClick={() => onAction(run.runId, "resume")}
            >
              Resume
            </Button>
          )}
          {(run.status === "running" || run.status === "paused") && (
            <Button
              variant="default"
              size="sm"
              onClick={() => onAction(run.runId, "cancel")}
            >
              Stop
            </Button>
          )}
        </div>
      </div>
      {run.warnings?.map((warning) => (
        <div key={warning.kind} {...stylex.props(styles.k795)}>
          {warning.message}
        </div>
      ))}
      {!!run.sessions?.length && (
        <div {...stylex.props(styles.k801)}>
          <div {...stylex.props(styles.k802)}>
            <span {...stylex.props(styles.k803)}>Sessions</span>
            <span {...stylex.props(styles.k806)}>{run.sessions.length}</span>
          </div>
          {run.sessions.map((session) => (
            <NestedSessionRow
              key={session.id}
              session={session}
              onOpen={onOpenSession}
            />
          ))}
        </div>
      )}
      {(hasPhaseActivity ||
        ((run.status === "running" || run.status === "paused") &&
          groups.order.length > 0)) && (
        <div {...stylex.props(styles.k822)}>
          {groups.loose.map(agentRow)}
          {groups.order.map((title) => {
            const agents = groups.byPhase.get(title)!;
            const stats = phaseStats.get(title);
            // Empty phases only preview upcoming work on a live run. A phase
            // with direct tool calls is real work even when it has no agents.
            if (
              agents.length === 0 &&
              !stats?.toolCalls &&
              run.status !== "running" &&
              run.status !== "paused"
            )
              return null;
            const phaseMeta = [
              agents.length
                ? `${(stats?.done || 0) + (stats?.error || 0) + (stats?.cancelled || 0)}/${agents.length}`
                : "queued",
              stats && stats.tokensIn + stats.tokensOut
                ? `${fmtTokens(stats.tokensIn + stats.tokensOut)} tok`
                : "",
              stats?.toolCalls ? `${stats.toolCalls} tools` : "",
              stats?.durationMs ? fmtDuration(stats.durationMs) : "",
            ].filter(Boolean);
            return (
              <div key={title}>
                {/* The phase label sits quieter than the agent names under
								    it, and its count holds the rail's right edge, so a
								    group reads as a heading over rows. */}
                <div {...stylex.props(styles.k851)}>
                  <span
                    {...stylex.props(
                      styles.k853,
                      run.status === "running" && title === run.currentPhase
                        ? styles.k853_1
                        : styles.k853_2,
                    )}
                  >
                    {title}
                  </span>
                  <span {...stylex.props(styles.k862)}>
                    {phaseMeta.join(" · ")}
                  </span>
                </div>
                {agents.map(agentRow)}
              </div>
            );
          })}
        </div>
      )}
      {/* What the run left behind: its tool calls, its narration, its result.
			    One rule under the agent rows separates the readings from the work,
			    and each toggle is a row in the same shape as an agent above it
			    rather than a band of its own. */}
      {(!!run.mcpCalls?.length ||
        run.logs.length > 0 ||
        (run.status === "error" && run.error) ||
        (run.status === "done" && run.result !== undefined)) && (
        <div {...stylex.props(styles.k880)} />
      )}
      {!!run.mcpCalls?.length && (
        <div>
          <ListRow
            align="center"
            xstyle={[styles.footerRow]}
            onClick={() => setShowMcp((v) => !v)}
          >
            {showMcp ? "Hide" : "Show"} tool calls
            <span {...stylex.props(styles.k890)}>
              {run.totals.mcpCalls ?? run.mcpCalls.length}
            </span>
          </ListRow>
          {showMcp && (
            <div {...stylex.props(styles.k895)}>
              {run.mcpCalls.map((c, i) => (
                <div key={`${c.seq}-${i}`} {...stylex.props(styles.k899)}>
                  <span
                    {...stylex.props(
                      styles.k902,
                      c.ok ? styles.k902_1 : styles.k902_2,
                    )}
                  >
                    {c.ok ? "·" : "✗"}
                  </span>
                  <span {...stylex.props(styles.k906)}>
                    {c.server}.{c.tool}
                  </span>
                  <span {...stylex.props(styles.k909)}>
                    {c.cached ? "cached" : `${c.ms}ms`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {run.logs.length > 0 && (
        <div {...stylex.props(styles.k919)}>
          <div {...stylex.props(styles.k920)}>
            {(allLogs ? run.logs : run.logs.slice(-20)).map((l, i) => (
              <div key={`${l.ts}-${i}`} {...stylex.props(styles.k924)}>
                {l.message}
              </div>
            ))}
          </div>
          {run.logs.length > 20 && (
            <Button
              variant="quiet"
              size="sm"
              xstyle={styles.logsToggle}
              onClick={() => setAllLogs((v) => !v)}
            >
              {allLogs ? "Show recent" : `Show all ${run.logs.length}`}
            </Button>
          )}
        </div>
      )}
      {run.status === "error" && run.error && (
        <InlineAlert
          appearance="plain"
          // A separate class: the plain alert sets no padding.
          className={stylex.props(styles.errorPad).className}
        >
          {run.error}
        </InlineAlert>
      )}
      {run.status === "done" && run.result !== undefined && (
        <div>
          <ListRow
            align="center"
            xstyle={[styles.footerRow]}
            onClick={() => setShowResult((v) => !v)}
          >
            {showResult ? "Hide result" : "Show result"}
          </ListRow>
          {showResult && (
            <div {...stylex.props(styles.k957)}>
              <DetailPre
                text={
                  stringResult.success
                    ? stringResult.data
                    : JSON.stringify(run.result, null, 2)
                }
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** One agent row + its lazy drill-in. Memoized so the 1s elapsed ticker only
 *  re-renders rows whose props change (running rows get a new `duration`
 *  string; settled rows bail) — a 200-agent run must not re-render thousands
 *  of nodes per second. The drill-in body mounts only while expanded: the 0fr
 *  grid wrapper stays mounted so the expand still animates (enter-only —
 *  collapse unmounts the content immediately). */
const AgentRow = function AgentRow({
  a,
  open,
  detail,
  duration,
  onToggle,
  onLoadDetail,
  onOpenConversation,
  onAction,
}: {
  a: WorkflowAgentSnapshot;
  open: boolean;
  detail: WorkflowAgentDetail | "loading" | "missing" | undefined;
  duration: string;
  onToggle: (seq: number) => void;
  onLoadDetail: (seq: number) => void;
  onOpenConversation: (seq: number) => void;
  onAction: (seq: number, action: "skip" | "retry") => void;
}) {
  const full =
    detail === "loading" || detail === "missing" ? undefined : detail;
  const promptText = full?.prompt ?? a.promptPreview;
  const resultText = full
    ? (full.outcome.error ??
      (full.outcome.structured !== undefined
        ? JSON.stringify(full.outcome.structured, null, 2)
        : full.outcome.text))
    : (a.error ?? a.resultPreview);
  return (
    <>
      <ListRow aria-expanded={open} onClick={() => onToggle(a.seq)}>
        <span {...stylex.props(styles.agentRowBody)}>
          <span {...stylex.props(styles.k1014)}>
            <StatusMark status={a.status} />
            <span
              {...stylex.props(
                styles.k1017,
                a.status === "cancelled" ? styles.k1017_1 : styles.k1017_2,
              )}
            >
              {a.label}
            </span>
            {a.cached && <Chip>cached</Chip>}
            {a.modelSubstitutedFrom && (
              <Chip title={`Requested ${shortModel(a.modelSubstitutedFrom)}`}>
                switched
              </Chip>
            )}
            <AgentRail
              model={a.model}
              tokens={a.tokens?.output}
              duration={duration}
            />
          </span>
          {a.write && <WriteLine a={a} />}
        </span>
      </ListRow>
      <div
        {...stylex.props(styles.k1039, open ? styles.k1039_1 : styles.k1039_2)}
      >
        <div {...stylex.props(styles.k1044)}>
          {open && (
            <div {...stylex.props(styles.k1046)}>
              {/* The headline affordance: what the agent actually DID, not
							    just what it said at the end. Available even while it runs
							    (the transcript view polls). */}
              <div {...stylex.props(styles.k1050)}>
                {a.status !== "pending" && (
                  <Button size="sm" onClick={() => onOpenConversation(a.seq)}>
                    View conversation
                    <span {...stylex.props(styles.k1054)}>→</span>
                  </Button>
                )}
                {a.status === "running" && (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => onAction(a.seq, "retry")}
                  >
                    Retry
                  </Button>
                )}
                {(a.status === "running" || a.status === "pending") && (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => onAction(a.seq, "skip")}
                  >
                    Stop agent
                  </Button>
                )}
              </div>
              <div {...stylex.props(styles.k1076)}>Prompt</div>
              <DetailPre text={promptText} />
              {(resultText || a.status === "error") && (
                <>
                  <div
                    {...stylex.props(
                      styles.k1081,
                      a.status === "error" || full?.outcome.error
                        ? styles.k1081_1
                        : styles.k1081_2,
                    )}
                  >
                    {a.status === "error" || full?.outcome.error
                      ? "Error"
                      : "Result"}
                  </div>
                  <DetailPre text={resultText || "(no output)"} />
                </>
              )}
              {detail === undefined &&
                (a.status === "done" || a.status === "error") && (
                  <Button
                    variant="soft"
                    size="sm"
                    xstyle={styles.selfStart}
                    onClick={() => onLoadDetail(a.seq)}
                  >
                    Show full prompt & result
                  </Button>
                )}
              {detail === "loading" && (
                <span {...stylex.props(styles.k1107)}>Loading…</span>
              )}
              {detail === "missing" && (
                // Transient failures happen (the snapshot flips done before
                // the journal entry lands) — keep the miss retryable.
                <InlineAlert
                  appearance="plain"
                  onRetry={() => onLoadDetail(a.seq)}
                  retryLabel="Retry"
                >
                  Couldn't load the full record.
                </InlineAlert>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

/** An agent chip's Badge variant: soft when it has a tone, outlined when
 *  it does not. */
const CHIP_VARIANT = { toned: "soft", plain: "outline" } as const;

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

const styles = stylex.create({
  /** A card of agent rows. */
  card: {
    overflow: "hidden",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s4,
  },
  /** An agent row's contents: its label line and, under it, a second line
   *  for what it wrote or what it runs on. */
  agentRowBody: {
    display: "flex",
    flex: "1",
    minWidth: 0,
    flexDirection: "column",
    alignItems: "stretch",
    gap: space.s2,
  },
  /** A sub-agent row with nowhere to open: the plain row's box, no wash. */
  staticRow: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s10,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderWidth: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.transparent,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    font: "inherit",
    color: "inherit",
    textAlign: "left",
    cursor: "default",
  },
  noUnderline: { textDecorationLine: "none" },
  noShrink: { flexShrink: 0 },
  okInk: { color: color.green },
  failInk: { color: color.red },
  chipWidth: { maxWidth: workflowPanel.chipMaxWidth },
  truncate: { overflow: "hidden", textOverflow: "ellipsis" },
  emptyPad: {
    paddingInline: space.s8,
    paddingTop: space.s24,
    paddingBottom: space.s24,
  },
  tryCorner: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  prBadge: { marginInlineStart: "auto", flexShrink: 0 },
  runningBadge: { marginInlineEnd: space.s4 },
  pulse: {
    animationName: pulse,
    animationDuration: workflowPanel.pulseDuration,
    animationTimingFunction: "cubic-bezier(0.4, 0, 0.6, 1)",
    animationIterationCount: "infinite",
  },
  /** A toggle under the agent rows (tool calls, the result): the same
   *  ListRow, in the quieter ink a reading gets. */
  footerRow: {
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
  },
  logsToggle: { marginTop: space.s4, marginInlineStart: `-${space.s12}` },
  errorPad: { paddingInline: space.s8, paddingBlock: space.s6 },
  selfStart: { alignSelf: "flex-start" },
  k129: {
    display: "flex",
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  k200: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    paddingLeft: space.s20,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  k202: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  k207: {
    flexShrink: 0,
    fontVariantNumeric: "tabular-nums",
  },
  k208: {
    color: color.green,
  },
  k209: {
    color: color.red,
  },
  k218: {
    flexShrink: 0,
  },
  k221: {
    flexShrink: 0,
    fontWeight: weight.medium,
    color: color.green,
  },
  k224: {
    flexShrink: 0,
    fontWeight: weight.medium,
    color: color.red,
  },
  k245: {
    maxWidth: geometry.emptySheetHeight,
    minWidth: 0,
    flexShrink: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  k249: {
    width: space.s48,
    flexShrink: 0,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    whiteSpace: "nowrap",
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k252: {
    width: controlHeight.touch,
    flexShrink: 0,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    whiteSpace: "nowrap",
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k298: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  k300: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.fg,
  },
  k305: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  k309: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    paddingLeft: space.s20,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  k310: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  k325: {
    maxHeight: workflowPanel.detailMaxHeight,
    overflow: "auto",
    borderRadius: radius.sm,
    backgroundColor: color.hover,
    padding: space.s8,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  k421: {
    display: "grid",
    gap: space.s16,
    paddingInline: space.s8,
    paddingTop: space.s4,
    paddingBottom: space.s24,
  },
  k425: {
    display: "grid",
    gap: space.s12,
  },
  k446: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
    color: color.yellow,
  },
  k482: {
    paddingInline: space.s8,
    paddingTop: space.s4,
    paddingBottom: space.s10,
  },
  k483: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  k484: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  k493: {
    marginTop: space.s2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k497: {
    display: "flex",
    flexDirection: "column",
  },
  k521: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  k523: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.fg,
  },
  k535: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingLeft: space.s20,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  k555: {
    display: "grid",
    gap: space.s16,
  },
  k561: {
    color: color.fg,
  },
  k564: {
    display: "grid",
    gap: space.s6,
  },
  k574: {
    paddingInline: space.s12,
    paddingBlock: space.s10,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.dim,
  },
  k581: {
    paddingInline: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
  k742: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    paddingInline: space.s8,
    paddingTop: space.s4,
    paddingBottom: space.s10,
  },
  k743: {
    minWidth: 0,
  },
  k744: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
  },
  k745: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  k758: {
    marginTop: space.s2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k762: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  k795: {
    paddingInline: space.s8,
    paddingBottom: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.yellow,
  },
  k801: {
    display: "flex",
    flexDirection: "column",
  },
  k802: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    paddingInline: space.s8,
    paddingTop: space.s2,
    paddingBottom: geometry.hairline,
  },
  k803: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  k806: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k822: {
    display: "flex",
    flexDirection: "column",
  },
  k851: {
    display: "flex",
    alignItems: {
      default: "baseline",
      [media.phone]: "stretch",
    },
    gap: {
      default: space.s8,
      [media.phone]: 0,
    },
    paddingInline: space.s8,
    paddingTop: {
      default: space.s8,
      ":first-child": space.s2,
    },
    paddingBottom: geometry.hairline,
    flexDirection: {
      default: null,
      [media.phone]: "column",
    },
  },
  k853: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.medium,
  },
  k862: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
    overflow: {
      default: null,
      [media.phone]: "hidden",
    },
    textOverflow: {
      default: null,
      [media.phone]: "ellipsis",
    },
    whiteSpace: {
      default: null,
      [media.phone]: "nowrap",
    },
  },
  k880: {
    marginInline: space.s8,
    marginTop: space.s4,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.divider,
  },
  k890: {
    marginLeft: "auto",
    flexShrink: 0,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k895: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    paddingInline: space.s8,
    paddingTop: space.s2,
    paddingBottom: space.s6,
  },
  k899: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
  },
  k902: {
    flexShrink: 0,
  },
  k906: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
  k909: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  k919: {
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  k920: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  k924: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
  k957: {
    paddingInline: space.s8,
    paddingTop: space.s2,
    paddingBottom: space.s6,
  },
  k1014: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  k1017: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
  },
  k1039: {
    display: "grid",
    transitionProperty: "grid-template-rows",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  k1044: {
    minHeight: 0,
    overflow: "hidden",
  },
  k1046: {
    marginInline: space.s4,
    marginTop: space.s2,
    marginBottom: space.s6,
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
    borderRadius: radius.md,
    backgroundColor: color.hover,
    padding: space.s8,
    ["cornerShape"]: corner.squircle,
  },
  k1050: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
  },
  k1054: {
    color: color.faint,
  },
  k1076: {
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  k1081: {
    fontSize: text.meta,
    fontWeight: weight.medium,
  },
  k1107: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  k853_1: {
    color: color.dim,
  },
  k902_1: {
    color: color.faint,
  },
  k1081_1: {
    color: color.red,
  },
  k1017_1: {
    color: color.faint,
    textDecorationLine: "line-through",
  },
  k1039_1: {
    gridTemplateRows: "1fr",
  },
  k853_2: {
    color: color.faint,
  },
  k902_2: {
    color: color.red,
  },
  k1081_2: {
    color: color.faint,
  },
  k1017_2: {
    color: color.fg,
  },
  k1039_2: {
    gridTemplateRows: "0fr",
  },
});
