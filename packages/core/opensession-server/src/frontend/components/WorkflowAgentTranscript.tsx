import React, { useEffect, useState } from "react";
import { BASE_PATH } from "../lib/base";
import type { TranscriptEntry } from "../lib/types";
import type { WorkflowAgentSnapshot } from "../../server/workflow-types";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { InlineAlert } from "../ui/state";
import { PulseDot } from "../ui/status";
import { IconChevronLeft } from "./icons";
import { TranscriptBlocks } from "./TranscriptBlocks";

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
    <div className="flex min-h-0 flex-col">
      <div className="sticky top-0 z-sticky border-b border-divider bg-panel px-2 py-1.5">
        {/* The same back row a thread opens with (ThreadPanelView). */}
        <div className="flex items-center gap-1">
          <Tooltip label="Back to agents">
            <Button
              size="sm"
              variant="ghost"
              aria-label="Back to agents"
              icon={<IconChevronLeft size={20} />}
              className="shrink-0"
              onClick={onBack}
            />
          </Tooltip>
          <span className="flex min-w-0 flex-1 items-center gap-2 px-1">
            {agent.status === "running" && <PulseDot />}
            <span
              className="truncate text-label font-semibold text-fg"
              title={agent.label}
            >
              {agent.label}
            </span>
          </span>
        </div>
        <div className="mt-0.5 px-2 text-meta text-faint tabular-nums">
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
      <div className="min-w-0 px-2 py-2">
        {load.kind === "loading" ? (
          <Placeholder>Loading the agent&rsquo;s conversation…</Placeholder>
        ) : load.kind === "error" ? (
          <InlineAlert appearance="plain" className="px-1 py-3">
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
    <div className="px-1 py-3 text-xs leading-relaxed text-faint">
      {children}
    </div>
  );
}
