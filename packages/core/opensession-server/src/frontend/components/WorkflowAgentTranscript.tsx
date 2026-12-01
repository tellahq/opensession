import React, { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { BASE_PATH } from "../lib/base";
import type { TranscriptEntry } from "../lib/types";
import type { WorkflowAgentSnapshot } from "../../server/workflow-types";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { InlineAlert } from "../ui/state";
import { PulseDot } from "../ui/status";
import { IconChevronLeft } from "./icons";
import { TranscriptBlocks } from "./TranscriptBlocks";
import {
  color,
  layer,
  leading,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

/**
 * The workflow-agent drill-in: one workflow agent's FULL conversation — every
 * tool call it made, not just its final text — rendered with the same
 * TranscriptBlocks the main thread and SubagentPane use, behind a
 * breadcrumb-back header (mirrors SubagentPane's pattern).
 *
 * Source: GET /api/workflows/:runId/agents/:seq/transcript →
 * { entries: TranscriptEntry[] }, read off the agent's pi session
 * (outcome.engineSessionId). While the agent is running we poll every 2s so you
 * watch it work live; once it terminates the transcript is final and polling
 * stops. A 404 means the agent has no engine session yet (it hasn't started, or
 * the run predates engineSessionId capture) — that's a placeholder, not an
 * error.
 *
 * Scrolling is deliberately NOT auto-followed: the scroll container is the
 * shared right-panel body owned by SessionViewer, and yanking it is exactly the
 * reader-intent hijack we removed elsewhere.
 */

interface Props {
  runId: string;
  /** Live snapshot from the WS-fed run list — status/duration keep updating. */
  agent: WorkflowAgentSnapshot;
  onBack: () => void;
}

type Load =
  | { kind: "loading" }
  | { kind: "ready"; entries: TranscriptEntry[] }
  /** No engine session (yet) — the agent hasn't started, or it's an old run. */
  | { kind: "none" }
  | { kind: "error"; message: string };

const POLL_MS = 2000;

export function WorkflowAgentTranscript({ runId, agent, onBack }: Props) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const running = agent.status === "running" || agent.status === "pending";

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll(initial: boolean) {
      if (initial) setLoad({ kind: "loading" });
      await (async () => {
        const res = await fetch(
          `${BASE_PATH}/api/workflows/${encodeURIComponent(runId)}/agents/${agent.seq}/transcript`,
        );
        if (cancelled) return;
        if (res.status === 404) setLoad({ kind: "none" });
        else if (!res.ok) throw new Error(`HTTP ${res.status}`);
        else {
          const data: { entries?: TranscriptEntry[] } | null = await res.json();
          if (cancelled) return;
          setLoad({ kind: "ready", entries: data?.entries ?? [] });
        }
      })().catch(async (e) => {
        if (cancelled) return;
        // A transient miss on a live agent just retries on the next tick.
        if (initial || !running)
          setLoad({
            kind: "error",
            message:
              e instanceof Error ? e.message : "Failed to load the transcript",
          });
      });
      // Keep watching only while the agent is still working.
      if (!cancelled && running) timer = setTimeout(() => poll(false), POLL_MS);
    }

    poll(true);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [runId, agent.seq, running]);

  const entries = load.kind === "ready" ? load.entries : [];

  return (
    <div {...stylex.props(styles.pane)}>
      <div {...stylex.props(styles.header)}>
        {/* The same back row a thread opens with (ThreadPanelView). */}
        <div {...stylex.props(styles.backRow)}>
          <Tooltip label="Back to agents">
            <Button
              size="sm"
              variant="ghost"
              aria-label="Back to agents"
              icon={<IconChevronLeft size={20} />}
              xstyle={styles.back}
              onClick={onBack}
            />
          </Tooltip>
          <span {...stylex.props(styles.titleRow)}>
            {agent.status === "running" && <PulseDot />}
            <span {...stylex.props(styles.title)} title={agent.label}>
              {agent.label}
            </span>
          </span>
        </div>
        <div {...stylex.props(styles.meta)}>
          {[
            `agent ${agent.seq}`,
            agent.status,
            agent.write ? "write" : undefined,
            agent.phase,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <div {...stylex.props(styles.body)}>
        {load.kind === "loading" ? (
          <Placeholder>Loading the agent&rsquo;s conversation…</Placeholder>
        ) : load.kind === "error" ? (
          <InlineAlert
            appearance="plain"
            // The plain alert sets no padding of its own.
            className={stylex.props(styles.placeholder).className}
          >
            {load.message}
          </InlineAlert>
        ) : load.kind === "none" ? (
          <Placeholder>
            {running
              ? "This agent hasn’t started yet."
              : "No conversation recorded for this agent."}
          </Placeholder>
        ) : entries.length === 0 ? (
          <Placeholder>
            {running ? "Waiting for the first step…" : "Nothing to show."}
          </Placeholder>
        ) : (
          // The workspace panel scrolls through PANEL_BODY, not the main
          // transcript's `.viewer-messages` container. Its virtualizer cannot
          // measure against that panel and would mount zero rows even though
          // the API returned entries. Workflow conversations are capped at
          // 500 entries, so render this bounded drill-in statically.
          <TranscriptBlocks
            entries={entries}
            live={running}
            virtualize={false}
          />
        )}
      </div>
    </div>
  );
}

function Placeholder({ children }: { children: React.ReactNode }) {
  return (
    <div {...stylex.props(styles.placeholder, styles.placeholderText)}>
      {children}
    </div>
  );
}

const styles = stylex.create({
  pane: { display: "flex", minHeight: 0, flexDirection: "column" },
  header: {
    position: "sticky",
    top: 0,
    zIndex: layer.sticky,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    backgroundColor: color.panel,
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  backRow: { display: "flex", alignItems: "center", gap: space.s4 },
  back: { flexShrink: 0 },
  titleRow: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  meta: {
    marginTop: space.s2,
    paddingInline: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  body: { minWidth: 0, padding: space.s8 },
  placeholder: { paddingInline: space.s4, paddingBlock: space.s12 },
  placeholderText: {
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.faint,
  },
});
