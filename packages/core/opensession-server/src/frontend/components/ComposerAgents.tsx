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
import { agents as agentsGeometry } from "../lib/composer.stylex";
import { color, motion, space, text, weight } from "../ui/tokens.stylex";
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
  flap: {
    width: "100%",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  /** Open, the summary is a control bar under a list that scrolls: without a
   *  rule its last clipped item runs straight into it. Same gap, rule and
   *  padding the agents section takes from the plan above it. */
  ruled: {
    borderTopStyle: "solid",
    borderTopWidth: agentsGeometry.rule,
    borderTopColor: color.line,
    paddingTop: space.s10,
  },
  /** A list row, hung past the flap's padding by its own, so the text keeps
   *  the flap's edge and the wash reaches past it. */
  hang: {
    marginInline: `calc(-1 * ${space.s8})`,
    marginBlock: `calc(-1 * ${space.s6})`,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  /** The row's own gap is 10px; its parts sit 8px apart. */
  tight: { marginInlineEnd: `calc(-1 * ${space.s2})` },
  count: {
    flex: "none",
    fontWeight: weight.medium,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  /** flex-auto, not flex-1: with a zero basis the label would only ever take
   *  the free space left over, so a long phase name stopped pushing the
   *  caret and started truncating a step early. */
  label: {
    minWidth: 0,
    flex: "1 1 auto",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  strong: { fontWeight: weight.strong },
  quiet: { fontWeight: weight.medium, color: color.faint },
  caret: {
    flex: "none",
    color: color.faint,
    transitionProperty: "transform",
    transitionDuration: motion.standard,
    transitionTimingFunction: motion.ease,
  },
  caretUp: { transform: agentsGeometry.flip },
  /** The live dot breathes on the plan checklist's own rhythm, and the
   *  reduced-motion blanket in base.css deliberately stops it. */
  live: { animation: agentsGeometry.pulse },
  stack: { display: "flex", flexDirection: "column", gap: space.s10 },
  /** Its own scroller so a long plan doesn't push the composer down. */
  plan: {
    display: "flex",
    maxHeight: agentsGeometry.planMax,
    flexDirection: "column",
    gap: space.s8,
    overflowY: "auto",
  },
  steps: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
  },
  step: { display: "flex", alignItems: "center", gap: space.s8 },
  stepPast: { fontWeight: weight.medium, color: color.dim },
  stepNow: { fontWeight: weight.strong, color: color.fg },
  stepNext: { fontWeight: weight.medium, color: color.faint },
  stepMark: {
    display: "inline-flex",
    width: space.s16,
    height: space.s16,
    flex: "none",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "50%",
    borderStyle: "solid",
    borderWidth: agentsGeometry.rule,
    borderColor: color.line,
    fontSize: text.meta,
    fontWeight: weight.strong,
  },
  stepMarkPast: {
    borderColor: color.transparent,
    backgroundColor: color.greenSoft,
    color: color.green,
  },
  stepMarkNow: { borderColor: color.green, color: color.green },
  tally: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: space.s12,
    rowGap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
  },
  tallyItem: { display: "inline-flex", alignItems: "center", gap: space.s6 },
  dim: { color: color.dim },
  faint: { color: color.faint },
  red: { color: color.red },
  running: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    maxHeight: agentsGeometry.runningMax,
    flexDirection: "column",
    gap: space.s4,
    overflowY: "auto",
    fontSize: text.meta,
    fontWeight: weight.medium,
  },
  agent: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  agentMore: { flex: "none", color: color.faint },
  agentName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  none: { flex: "none" },
});

/** One StyleX class string, for a primitive that takes `className`. */
const cx = (...s: stylex.StyleXStyles[]) => stylex.props(...s).className;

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
    <div {...stylex.props(open && styles.ruled)}>
      <div {...stylex.props(styles.hang)}>
        <ListRow
          align="center"
          aria-expanded={open}
          aria-label={open ? "Collapse run status" : "Show run status"}
          onClick={toggle}
        >
          {!open && <Dot tone="yellow" xstyle={[styles.live, styles.tight]} />}
          {total === 0 && (
            <span {...stylex.props(styles.count, styles.tight)}>
              {planDone}/{planTotal}
            </span>
          )}
          <span {...stylex.props(styles.label, styles.tight)}>
            {total > 0 ? (
              <>
                <strong {...stylex.props(styles.strong)}>
                  {runningCount} running
                </strong>
                {total > runningCount ? (
                  <span {...stylex.props(styles.quiet)}>
                    {" "}
                    · {done}/{total} done
                  </span>
                ) : null}
                {planTotal > 0 ? (
                  <span {...stylex.props(styles.quiet)}>
                    {" "}
                    · Plan {planDone}/{planTotal}
                  </span>
                ) : !open && phase ? (
                  <span {...stylex.props(styles.quiet)}> · {phase}</span>
                ) : null}
              </>
            ) : (
              <strong {...stylex.props(styles.strong)}>
                {!open && planStep ? planStep : "Plan"}
              </strong>
            )}
          </span>
          {/* Points the way the card moves, not at the content: closed it opens
			    upward, open it folds back down into this row. */}
          <IconChevronDown
            size={20}
            className={cx(styles.caret, !open && styles.caretUp)}
          />
        </ListRow>
      </div>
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
      {...stylex.props(composerFlap.flap, styles.flap)}
      data-open={open ? "" : undefined}
    >
      {open && (
        <div {...stylex.props(styles.stack)}>
          {planTotal > 0 && (
            <div {...stylex.props(styles.plan)}>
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
            <div {...stylex.props(styles.stack, planTotal > 0 && styles.ruled)}>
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
                <ol {...stylex.props(styles.steps)}>
                  {steps.map((s, i) => (
                    <li
                      key={s}
                      {...stylex.props(
                        styles.step,
                        i < curIdx
                          ? styles.stepPast
                          : i === curIdx
                            ? styles.stepNow
                            : styles.stepNext,
                      )}
                    >
                      <span
                        {...stylex.props(
                          styles.stepMark,
                          i < curIdx
                            ? styles.stepMarkPast
                            : i === curIdx && styles.stepMarkNow,
                        )}
                      >
                        {i < curIdx ? "✓" : i + 1}
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              )}

              <div {...stylex.props(styles.tally)}>
                <span {...stylex.props(styles.tallyItem)}>
                  <Dot tone="yellow" xstyle={styles.live} />
                  {runningCount} running
                </span>
                {done > 0 && (
                  <span {...stylex.props(styles.tallyItem, styles.dim)}>
                    {done}/{total} done
                  </span>
                )}
                {pending > 0 && (
                  <span {...stylex.props(styles.tallyItem, styles.faint)}>
                    {pending} queued
                  </span>
                )}
                {error > 0 && (
                  <span {...stylex.props(styles.tallyItem, styles.red)}>
                    {error} failed
                  </span>
                )}
              </div>

              {running.length > 0 && (
                <ul {...stylex.props(styles.running)}>
                  {running.slice(0, 4).map((a) => (
                    <li key={a.key} {...stylex.props(styles.agent)}>
                      <Dot tone="yellow" size="sm" xstyle={styles.live} />
                      <span {...stylex.props(styles.agentName)}>{a.label}</span>
                      {a.phase && single?.phases?.length !== 1 ? (
                        <span {...stylex.props(styles.agentMore)}>
                          {" "}
                          · {a.phase}
                        </span>
                      ) : null}
                    </li>
                  ))}
                  {running.length > 4 && (
                    <li
                      {...stylex.props(styles.agent, styles.none, styles.faint)}
                    >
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
