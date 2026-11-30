import React, { useState } from "react";
import type { WorkflowRunSnapshot } from "../../server/workflow-types";
import type { SessionSubagentSnapshot } from "../lib/api";
import {
  currentPlanItem,
  planDoneCount,
  type PlanItem,
} from "@tellahq/opensession-protocol/todo-plan";
import * as stylex from "@stylexjs/stylex";
import { composerFlap } from "../ui/composer-flap";
import { section } from "../ui/section";
import { sx } from "../ui/sx";
import { cn } from "../ui/cn";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { Dot } from "../ui/status";
import { IconChevronDown, IconChevronRight } from "./icons";
import { PlanChecklist } from "./PlanChecklist";

/**
 * The run-status flap above the composer: what this session is doing right
 * now, as a three-step progression.
 *
 *   collapsed pill  →  expanded mini-card  →  full Agents panel
 *
 * It carries two things the transcript hides:
 *
 * - **Plan** — the model's own `todowrite` checklist (packages/core/protocol/src/todo-plan.ts).
 *   Otherwise it exists only as one dim row inside a collapsed turn fold, so
 *   this is its only glance. Shown at every width, and only while the run is
 *   live (the caller gates that) — a finished turn's plan belongs to the
 *   transcript.
 * - **Agents** — running workflow runs and task-tool sub-agents. Phone-only,
 *   because on desktop the Agents panel tab is always visible with its own
 *   pulsing dot; on a phone that panel is behind a closed overlay.
 *
 * Either half can be absent: with no agents the card is just the plan, and the
 * "Open full panel" hand-off (which is agent-scoped) drops out with them. The
 * parent unmounts us when both are empty.
 *
 * The queue flap next door is deliberately separate: that one is pending user
 * input with destructive/drag actions, this one is read-only run status.
 */
interface Props {
  runs: WorkflowRunSnapshot[];
  subagents?: SessionSubagentSnapshot[];
  plan?: readonly PlanItem[];
  onOpenPanel: () => void;
}

/** The tally/label subset both agent flavors share. */
interface GlanceAgent {
  key: string;
  label: string;
  status: string;
  phase?: string;
}

// Expanded/collapsed sticks across turns: the flap unmounts whenever the run
// ends, so without this someone watching a long plan re-expands every turn.
const OPEN_KEY = "opensession-composer-status-open";

/** Section captions inside the expanded card (the workflow's name,
 *  "Plan · 2/5") are the app's one section label, kept to a line. */
const styles = stylex.create({
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  start: { alignSelf: "flex-start" },
});

/** The live dot breathes on the plan checklist's own rhythm, and the
 *  reduced-motion blanket in base.css deliberately stops it. */
const LIVE = "animate-agents";

export function ComposerAgents({ runs, subagents, plan, onOpenPanel }: Props) {
  const [open, setOpen] = useState(
    () => localStorage.getItem(OPEN_KEY) === "1",
  );
  function toggle() {
    setOpen((v) => {
      const next = !v;
      if (next) localStorage.setItem(OPEN_KEY, "1");
      else localStorage.removeItem(OPEN_KEY);
      return next;
    });
  }

  const stats = (() => {
    const agents: GlanceAgent[] = [
      ...runs.flatMap((r) =>
        r.agents.map((a) => ({
          key: `wf-${r.runId}-${a.seq}`,
          label: a.label,
          status: a.status,
          phase: a.phase,
        })),
      ),
      ...(subagents ?? []).map((s, i) => ({
        key: s.id ?? `sub-${i}`,
        label: s.label,
        status: s.status,
      })),
    ];
    const running = agents.filter((a) => a.status === "running");
    const done = agents.filter((a) => a.status === "done").length;
    const pending = agents.filter((a) => a.status === "pending").length;
    const error = agents.filter((a) => a.status === "error").length;
    const single = runs.length === 1 ? runs[0] : null;
    const steps = single?.phases ?? [];
    // currentPhase is a title; its index in the ordered phases list is the
    // step number. -1 (unknown/absent) → treat as the first step.
    const curIdx = single?.currentPhase
      ? Math.max(0, steps.indexOf(single.currentPhase))
      : 0;
    return {
      total: agents.length,
      running,
      runningCount: running.length,
      done,
      pending,
      error,
      single,
      steps,
      curIdx,
      phase: single?.currentPhase,
    };
  })();

  const {
    total,
    running,
    runningCount,
    done,
    pending,
    error,
    single,
    steps,
    curIdx,
    phase,
  } = stats;

  const planItems = plan ?? [];
  const planTotal = planItems.length;
  const planDone = planDoneCount(planItems);
  const planStep = currentPlanItem(planItems);
  const summary = (
    // Open, this row is a control bar under a list that scrolls: without a
    // rule its last clipped item runs straight into it. Same gap + rule +
    // padding the agents section takes from the plan above it.
    <div className={cn(open && "border-t border-line pt-2.5")}>
      {/* A list row, hung past the flap's padding by its own, so the text
          keeps the flap's edge and the wash reaches past it. */}
      <ListRow
        className="-mx-2 -my-1.5 w-[calc(100%+16px)] items-center gap-2 text-label font-medium text-fg"
        aria-expanded={open}
        aria-label={open ? "Collapse run status" : "Show run status"}
        onClick={toggle}
      >
        {!open && <Dot tone="yellow" className={LIVE} />}
        {total === 0 && (
          <span className="flex-none font-medium text-faint tabular-nums">
            {planDone}/{planTotal}
          </span>
        )}
        {/* flex-auto, not flex-1: with a zero basis the label would only ever
			    take the free space left over, so a long phase name stopped pushing
			    the caret and started truncating a step early. */}
        <span className="min-w-0 flex-auto truncate">
          {total > 0 ? (
            <>
              <strong className="font-semibold">{runningCount} running</strong>
              {total > runningCount ? (
                <span className="font-medium text-faint">
                  {" "}
                  · {done}/{total} done
                </span>
              ) : null}
              {planTotal > 0 ? (
                <span className="font-medium text-faint">
                  {" "}
                  · Plan {planDone}/{planTotal}
                </span>
              ) : !open && phase ? (
                <span className="font-medium text-faint"> · {phase}</span>
              ) : null}
            </>
          ) : (
            <strong className="font-semibold">
              {!open && planStep ? planStep : "Plan"}
            </strong>
          )}
        </span>
        {/* Points the way the card moves, not at the content: closed it opens
			    upward, open it folds back down into this row. */}
        <IconChevronDown
          size={20}
          className={cn(
            "flex-none text-faint transition-transform duration-standard",
            !open && "rotate-180",
          )}
        />
      </ListRow>
    </div>
  );

  return (
    // A flap that folds out from behind the composer: inset from its edges,
    // rounded only on top, bottom tucked under the composer box (negative
    // margin — the composer is a later positioned sibling, so it paints on
    // top).
    //
    // The summary comes LAST, so the detail unfurls above it. Only the flap's
    // top edge moves when it opens (the bottom is pinned to the composer), so
    // a summary rendered first travels the whole height of the plan on every
    // toggle and you have to chase the caret with the mouse to fold back in.
    // Rendered last it sits the same distance above the composer in both
    // states: open and close are the same click, in the same place.
    <div
      {...sx(composerFlap.flap, "w-full text-label font-medium text-fg")}
      data-open={open ? "" : undefined}
    >
      {open && (
        <div className="flex flex-col gap-2.5">
          {planTotal > 0 && (
            // Its own scroller so a long plan doesn't push the composer down.
            <div className="flex max-h-42 flex-col gap-2 overflow-y-auto">
              {/* The pill right below already reads "Plan · 2/5"; the title
							    only earns its line when there's an agents section under
							    it to be told apart from. */}
              {total > 0 && (
                <div {...stylex.props(section.label, styles.truncate)}>
                  Plan · {planDone}/{planTotal}
                </div>
              )}
              <PlanChecklist items={planItems} max={6} live />
            </div>
          )}

          {total > 0 && (
            // Agent half of the card. Carries a rule when the plan sits above
            // it — without one the two sections read as a single list.
            <div
              className={cn(
                "flex flex-col gap-2.5",
                planTotal > 0 && "border-t border-line pt-2.5",
              )}
            >
              <div {...stylex.props(section.label, styles.truncate)}>
                {single
                  ? single.name
                  : runs.length > 0
                    ? `${runs.length} workflows active`
                    : "Sub-agents"}
              </div>

              {/* Phase stepper: current step green, past steps checked + dim,
							    future faint. */}
              {steps.length > 1 && (
                <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {steps.map((s, i) => (
                    <li
                      key={s}
                      className={cn(
                        "flex items-center gap-2",
                        i < curIdx && "font-medium text-dim",
                        i === curIdx && "font-semibold text-fg",
                        i > curIdx && "font-medium text-faint",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex size-4 flex-none items-center justify-center rounded-full text-meta font-semibold",
                          i < curIdx
                            ? "border border-transparent bg-green-soft text-green"
                            : i === curIdx
                              ? "border border-green text-green"
                              : "border border-line",
                        )}
                      >
                        {i < curIdx ? "✓" : i + 1}
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              )}

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-meta font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Dot tone="yellow" className={LIVE} />
                  {runningCount} running
                </span>
                {done > 0 && (
                  <span className="inline-flex items-center text-dim">
                    {done}/{total} done
                  </span>
                )}
                {pending > 0 && (
                  <span className="inline-flex items-center text-faint">
                    {pending} queued
                  </span>
                )}
                {error > 0 && (
                  <span className="inline-flex items-center text-red">
                    {error} failed
                  </span>
                )}
              </div>

              {running.length > 0 && (
                <ul className="m-0 flex max-h-27 list-none flex-col gap-1 overflow-y-auto p-0 text-meta font-medium">
                  {running.slice(0, 4).map((a) => (
                    <li
                      key={a.key}
                      className="flex min-w-0 items-center gap-1.5"
                    >
                      <Dot tone="yellow" size="sm" className={LIVE} />
                      <span className="truncate">{a.label}</span>
                      {a.phase && single?.phases?.length !== 1 ? (
                        <span className="flex-none text-faint">
                          {" "}
                          · {a.phase}
                        </span>
                      ) : null}
                    </li>
                  ))}
                  {running.length > 4 && (
                    <li className="flex min-w-0 flex-none items-center gap-1.5 text-faint">
                      +{running.length - 4} more
                    </li>
                  )}
                </ul>
              )}

              <Button
                variant="soft"
                size="sm"
                trailing={<IconChevronRight size={20} />}
                xstyle={styles.start}
                onClick={onOpenPanel}
              >
                Open full panel
              </Button>
            </div>
          )}
        </div>
      )}
      {summary}
    </div>
  );
}
