import React from "react";
import * as stylex from "@stylexjs/stylex";
import type { TranscriptEntry } from "@tellahq/opensession-protocol/session";
import { ListRow } from "../ui/list-row";
import { Spinner } from "../ui/spinner";
import {
  color,
  geometry,
  leading,
  media,
  motion,
  space,
  text,
} from "../ui/tokens.stylex";
import { toolStyles, workHeadingRow } from "../lib/tool-classes";
import { stepRowStyles } from "../lib/transcript-rows";
import { transcriptRail } from "../lib/transcript.stylex";
import {
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconClock,
  IconStatusRing,
} from "./icons";
import { useLoopOpen } from "./ReviewLoopBlock";
import {
  isCheckTopic,
  parseProgressUpdate,
  type FoldStatus,
  type ProgressGroup,
} from "../lib/progress-updates";

/** Agent-reported status, not an inferred verdict from a turn ending. One row
 * per task: it shows the latest update and, opened, the earlier updates and
 * the check-back work behind them. Agents no longer write these, so it only
 * draws older transcripts, as quietly as the "Worked for" row: one gray line,
 * no glyph or bold topic, then a trailing chevron and a spinner while a
 * check-back runs. */
export function ProgressStatusRow({
  group,
  live = false,
  meta,
  defaultOpen = false,
  onOpenChange,
  children,
}: {
  group: ProgressGroup;
  /** A check-back folded under this row is still running. */
  live?: boolean;
  /** How long the folded work took, kept whole after the status. */
  meta?: string;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The check-back work this row reports on. */
  children?: React.ReactNode;
}) {
  const { latest, entries } = group;
  const [open, toggle] = useLoopOpen(defaultOpen, onOpenChange);
  const history = entries.slice(0, -1);
  const work = React.Children.toArray(children).some(Boolean);
  const label = `${latest.topic}: ${latest.text}`;
  const status = (
    <span {...stylex.props(styles.status)}>
      <span {...stylex.props(styles.statusText)}>{label}</span>
      {meta && <span {...stylex.props(styles.fixed)}>· {meta}</span>}
    </span>
  );
  return (
    <section
      {...stylex.props(styles.section)}
      data-progress-topic={latest.topic}
    >
      <span {...stylex.props(styles.srOnly)} role="status" aria-atomic="true">
        {label}
      </span>
      {history.length || work ? (
        <ListRow
          variant="bare"
          aria-expanded={open}
          aria-label={`${label}. Show ${work ? "work and earlier updates" : "update history"}`}
          onClick={toggle}
          {...workHeadingRow(stepRowStyles.center)}
        >
          {status}
          <span
            aria-hidden="true"
            {...stylex.props(styles.chevron, open && styles.chevronOpen)}
          >
            <IconChevronRight
              size={20}
              className={stylex.props(styles.block).className}
            />
          </span>
          {live && (
            <Spinner
              // Placement and ink only: the spinner sets neither.
              className={stylex.props(styles.spinner).className}
              role="img"
              aria-hidden={false}
              aria-label="Check-back in progress"
            />
          )}
        </ListRow>
      ) : (
        // The same line at rest: nothing earlier to open.
        <div {...stylex.props(toolStyles.workHeading, styles.restRow)}>
          {status}
        </div>
      )}
      {open && (
        // `data-progress-work`: base-global.css drops the last block's
        // bottom margin, so the section's own margin closes it.
        <div {...stylex.props(styles.work)} data-progress-work="">
          {history.length > 0 && (
            <ol {...stylex.props(styles.history)} aria-label="Earlier updates">
              {history.map((entry) => {
                const update = parseProgressUpdate(entry)!;
                // Same topic reads as a step of the latest; a different one
                // says what that step was about.
                const sameTopic =
                  update.topic.toLowerCase() === latest.topic.toLowerCase();
                return (
                  <StatusStep
                    key={entry.id}
                    as="li"
                    topic={update.topic}
                    done={update.state === "done"}
                  >
                    {sameTopic
                      ? update.text
                      : `${update.topic}: ${update.text}`}
                  </StatusStep>
                );
              })}
            </ol>
          )}
          {children}
        </div>
      )}
    </section>
  );
}

/** A status message inside a work fold, drawn as one more step: the tool
 * row's 22px glyph slot, type and pitch, so "CI passed · 4m" between two runs
 * of commands reads as part of the same list. `foldStatuses` words it. */
export function ProgressStatusLine({ status }: { status: FoldStatus }) {
  return (
    <StatusStep topic={status.topic} done={status.done}>
      {status.text}
    </StatusStep>
  );
}

/** One status as a fold step. An open status row's earlier updates use it
 * too, so the two lists keep one pitch. Like a tool row, it hangs its glyph
 * slot 4px into the gutter, where the icon's ink starts inside the slot. */
function StatusStep({
  topic,
  done,
  as: Row = "div",
  children,
}: {
  topic: string;
  done: boolean;
  as?: "div" | "li";
  children: React.ReactNode;
}) {
  return (
    <Row {...stylex.props(styles.step)}>
      <StatusIcon topic={topic} done={done} />
      {/* 1px each side centres a one-line status on the 22px glyph slot and
          still lets a long one wrap under itself. */}
      <span {...stylex.props(styles.stepText)}>{children}</span>
    </Row>
  );
}

/** A clock while waiting, a check once done. A CI or test status takes a
 * check run's own marks instead, as GitHub draws them: a dashed ring while it
 * runs, a circled check once it passes, so it reads as CI at a glance rather
 * than as one more timer. */
function StatusIcon({ topic, done }: { topic: string; done: boolean }) {
  const checks = isCheckTopic(topic);
  return (
    <span {...stylex.props(styles.stepIcon)} aria-hidden="true">
      {checks ? (
        done ? (
          <IconCheckCircle size={20} />
        ) : (
          <IconStatusRing size={20} />
        )
      ) : done ? (
        <IconCheck size={20} />
      ) : (
        <IconClock size={20} />
      )}
    </span>
  );
}

const styles = stylex.create({
  section: {
    marginInline: "auto",
    marginBottom: space.s12,
    width: "100%",
    maxWidth: geometry.sessionColumn,
    fontSize: text.label,
    lineHeight: leading.box20,
  },
  srOnly: {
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
  status: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s6,
  },
  statusText: { minWidth: 0, overflowWrap: "break-word" },
  fixed: { flex: "none" },
  chevron: {
    display: "grid",
    width: space.s20,
    height: space.s20,
    flex: "none",
    placeItems: "center",
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevronOpen: { rotate: "90deg" },
  block: { display: "block" },
  spinner: { marginLeft: space.s4, color: color.dim },
  /** The same line at rest, with nothing earlier to open: the heading's
   *  type and inset, and no hover change. */
  restRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    paddingInline: space.s4,
    paddingBlock: space.s2,
    color: { default: color.faint, ":hover": color.faint },
  },
  work: { marginTop: space.s2 },
  history: {
    marginTop: 0,
    marginInline: 0,
    marginBottom: space.s8,
    listStyleType: "none",
    padding: 0,
  },
  step: {
    marginLeft: `-${space.s4}`,
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s8,
    paddingBlock: space.s2,
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    color: color.dim,
  },
  stepIcon: {
    display: "flex",
    width: transcriptRail.stepGlyph,
    height: space.s20,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  /** 1px each side centres a one-line status on the 22px glyph slot and
   *  still lets a long one wrap under itself. */
  stepText: {
    minWidth: 0,
    overflowWrap: "break-word",
    paddingBlock: geometry.hairline,
  },
});
