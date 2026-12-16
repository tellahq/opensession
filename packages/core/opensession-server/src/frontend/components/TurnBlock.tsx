import { agentMessageText } from "../lib/agent-message";
import { MARKDOWN, markdownStyles, mediaStyles } from "../lib/markdown-classes";
import React, { useState, useEffect, useRef } from "react";
import type { TranscriptEntry } from "../lib/types";
import {
  assetToolPath,
  canonicalToolName,
  ToolCallBlock,
  toolFamily,
  toolLineStats,
} from "./ToolCallBlock";
import {
  liveElapsed,
  liveStepLabel,
  runningToolLabel,
} from "../lib/busy-activity";
import {
  useLiveRunActivity,
  useLiveWorkHeading,
} from "./session-viewer/live-run-status";
import { useRunClock } from "../hooks/useRunClock";
import { PulseDot } from "../ui/status";
import { a11y } from "../ui/visually-hidden";
import {
  MessageBubble,
  ReasoningStep,
  ClampedBody,
  EntryImages,
  EntryVideos,
} from "./MessageBubble";
import { SuggestedTaskCard } from "./SuggestedTaskCard";
import { HtmlRenderFrame } from "./HtmlRenderFrame";
import { DocPageCard } from "./DeferredPanes";
import {
  docsPagesFromResult,
  mayBeDocsPageTool,
  type DocsPageReference,
} from "@tellahq/opensession-protocol/docs-page";
import {
  htmlRendersFromResult,
  mayBeHtmlRenderTool,
  type HtmlRenderReference,
} from "@tellahq/opensession-protocol/html-render";
import {
  markSuggestedTaskStarted,
  suggestedTaskKey,
  useStartedSuggestedTasks,
} from "../lib/started-suggested-tasks";
import {
  suggestedTaskOf,
  type SuggestedTask,
} from "@tellahq/opensession-protocol/tool-presentation";
import { unplacedMedia } from "../lib/placed-media";
import {
  spawnedThreadId,
  spawnedThreadPrompt,
  startedGoalId,
  startedGoalName,
} from "../lib/session-threads";
import { ThreadCards, type SpawnedThread } from "./threads/ThreadCards";
import {
  IconChevronDown,
  IconChevronRight,
  IconHistory,
  IconStack,
} from "./icons";
import * as stylex from "@stylexjs/stylex";
import { cn } from "../ui/cn";
import { resolveEntryImageSrc } from "../lib/osBlob";
import { SELECTABLE } from "../ui/dialog-styles";
import { Fold } from "../ui/fold";
import { TextShimmer } from "../ui/text-shimmer";
import { Tooltip } from "../ui/tooltip";
import { ListRow } from "../ui/list-row";
import { Button } from "../ui/button";
import { msgStyles } from "../lib/msg-classes";
import { workHeadingRow } from "../lib/tool-classes";
import { stepRow, stepRowStyles } from "../lib/transcript-rows";
import { useCalmLayout } from "../lib/calm-layout";
import { toolRunMarker, transcriptRail } from "../lib/transcript.stylex";
import {
  color,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
  corner,
} from "../ui/tokens.stylex";
import {
  isLegacyReasoningHeading,
  reasoningDisplay,
} from "../lib/reasoning-display";
import { formatDuration, fullTime, workSpan } from "../lib/time";
import {
  getTurnActivityPrefs,
  onTurnActivityChanged,
  type TurnActivityPrefs,
} from "../lib/turn-activity";
import {
  collectTouchedFiles,
  LineStats,
  TurnLineStatsCard,
} from "./TurnFooter";
import { transcriptDisclosureLedger } from "../lib/transcript-disclosures";
import { plainStatusText } from "../lib/progress-updates";
import { workSummary, workSummaryTitle } from "../lib/work-summary";
import { turnScrollAnchor } from "../lib/transcript-block-identity";

interface Props {
  /** One turn's tool calls, provider reasoning, and intermediate narration.
   * The final assistant output is never passed here. */
  items: TranscriptEntry[];
  toolResults: Map<string, TranscriptEntry>;
  live: boolean; // this is the active block of a running stream
  /** A model message exists in this turn, so "Expand while running" has
   * distinct output and tool rows to reveal instead of repeating one count. */
  expandWhileRunning?: boolean;
  onOpenSubagent?: (agentId: string, label: string) => void;
  /** Lets wire-clamped intermediate notes fetch their full content. */
  sessionId?: string;
  /** Nothing but a footer follows this block in the transcript, so the
   * hairline that divides the work from what comes next has nothing to
   * divide. */
  last?: boolean;
}

/** The two Settings → Preferences answers for how work folds, kept live. */
export function useTurnActivityPrefs(): TurnActivityPrefs {
  const [pref, setPref] = useState(getTurnActivityPrefs);
  useEffect(
    () => onTurnActivityChanged(() => setPref(getTurnActivityPrefs())),
    [],
  );
  return pref;
}

/**
 * One turn's work, folded into one quiet gray line, "Worked for 12m ›", so
 * the conversation reads as question, then answer. It stays open while
 * working, showing intermediate narration and reasoning beside the tools they
 * describe. Counts, ±lines and tool details live inside the fold. The final
 * assistant output never enters it, and explicitly surfaced media and
 * delegated threads remain directly reachable.
 */
// Memoized with a custom comparator: TranscriptBlocks rebuilds the `items`
// arrays and the `toolResults` Map on every render, so plain shallow-prop memo
// would never bail. The entries themselves keep stable references (mergeEntries
// reuses objects), so compare element-wise — and only the results this block's
// items actually read — letting untouched history blocks skip re-rendering on
// each stream event.
export const TurnBlock = function TurnBlock({
  items,
  toolResults,
  live,
  expandWhileRunning = false,
  onOpenSubagent,
  sessionId,
  last = false,
}: Props) {
  const allTools = items.filter((it) => it.type === "tool_use");
  const tools = allTools.filter((it) => agentMessageText(it) === null);
  const agentMessages = items.filter((it) => agentMessageText(it) !== null);
  const messages = items.filter((it) => it.type === "assistant");
  const lastMessage = messages[messages.length - 1];
  const activeReasoning =
    live && lastMessage && reasoningEntry(lastMessage)
      ? lastMessage
      : undefined;
  const hasNarration = messages.length > 0;

  // Default fold state follows the two preferences (Settings → Preferences),
  // except that routine tool-only work stays one calm summary row. Opening a
  // tool-only turn by default produced the same count twice: "Working 57
  // steps" followed by "57 steps". "Always open" and a person's manual choice
  // still win. Failures stay one click away, and explicitly surfaced media
  // outlives the fold on its own (featuredTurnMedia).
  const pref = useTurnActivityPrefs();
  const calm = useCalmLayout();
  const defaultExpanded =
    pref.work === "open" ||
    (pref.work === "running" && live && expandWhileRunning);
  const [rememberedExpanded] = useState(() =>
    transcriptDisclosureLedger.read(
      "turn",
      sessionId,
      items.map((item) => item.id),
    ),
  );
  const [expanded, setExpanded] = useState(
    rememberedExpanded ?? defaultExpanded,
  );
  // `tools` owns the nested grouped-call disclosures. Open renders each call
  // in place; folded keeps routine runs behind their compact step rows.
  // ToolCallBlock owns its own detail disclosure either way, so this never
  // expands a Bash input (including generated comment metadata).

  // Once the user has toggled the fold by hand, their choice wins — the
  // auto-sync below must not reopen/collapse it on a later default change
  // (the turn settling, or the preference itself changing).
  const userToggledRef = useRef(rememberedExpanded !== undefined);
  useEffect(() => {
    if (userToggledRef.current) return;
    setExpanded(defaultExpanded);
  }, [defaultExpanded]);
  function rememberExpansion(next: boolean) {
    userToggledRef.current = true;
    transcriptDisclosureLedger.write(
      "turn",
      sessionId,
      items.map((item) => item.id),
      next,
    );
    setExpanded(next);
  }

  // At the transcript's end the heading is the run's one live line: the
  // busy dot, the current step and the time, where a "Working" heading and a
  // separate "● 17s" row under the steps said the same thing twice.
  const liveSince = useLiveWorkHeading(live && last);

  const timing = blockTiming(items, toolResults);
  const duration = timing.duration;
  const lastTool = allTools[allTools.length - 1];
  // The collapsed live line names the current activity: the thought the rail
  // ends on, otherwise its newest step.
  const lastItem = items[items.length - 1];
  const activity =
    !live || !hasNarration || !lastItem || liveSince !== null
      ? null
      : lastItem.type === "assistant" && reasoningEntry(lastItem)
        ? reasoningDisplay(lastItem.content).title || "Thinking"
        : lastTool
          ? // In words, not "Bash: <the whole command>": opening the fold
            // shows the command itself.
            runningToolLabel(lastTool.toolName)
          : null;

  // Memoized against the house rule: a live turn re-renders on every stream
  // event, and this walks every step it has taken so far (collectTouchedFiles
  // skips non-tool entries itself, so `items` and `tools` give the same set).
  const editedFiles = collectTouchedFiles(items);
  // Presentation stats cover code-writing tools that do not expose their input
  // as a plain Edit or Write call. Keep the parsed files for the hover card,
  // but let the server-derived aggregate own the summary's total.
  const toolAggregate =
    allTools.length > 0 ? toolRunAggregate(allTools, toolResults, live) : null;
  const additions = toolAggregate?.additions ?? 0;
  const deletions = toolAggregate?.deletions ?? 0;
  // A tool-only turn has no inner summary row anymore, so keep the small bits
  // of aggregate status that do add information on the one remaining row.
  const toolOnlyAggregate = !hasNarration ? toolAggregate : null;

  const workCountsLabel =
    tools.length > 0
      ? workSummary(tools)
      : messages.length > 0
        ? `${messages.length} message${messages.length === 1 ? "" : "s"}`
        : "";
  // One run of faint meta rather than three separately-shrinking ones, so the
  // line collapses by dropping characters off its tail instead of overflowing.
  const countsLabel = [
    workCountsLabel,
    agentMessages.length
      ? `${agentMessages.length} agent message${agentMessages.length === 1 ? "" : "s"}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // Tool calls render flat only when the Tool calls preference keeps them
  // open. Otherwise every fold, narrated or not, shows the same closed "Ran 4
  // commands" rows: a tool-only fold that opened to a lowercase "ran 4
  // commands" line and its calls read differently from the fold below it.
  // Grouped rows name their own counts and ±lines, so the turn-wide meta line
  // stays only with flat calls.
  const flatTools = pref.tools === "open";
  const title = live
    ? "Working"
    : duration
      ? `Worked for ${duration}`
      : "Worked";

  // Interleave tools, intermediate narration, and provider reasoning. Adjacent
  // reasoning summaries are status revisions rather than separate moments:
  // keep their latest heading while retaining prose and media. Narration stays
  // as ordinary readable output inside the work rail.
  const sections: Array<
    | { kind: "message"; entry: TranscriptEntry }
    | { kind: "tools"; items: TranscriptEntry[] }
    | { kind: "reasoning"; items: TranscriptEntry[] }
    | { kind: "narration"; entry: TranscriptEntry }
    | { kind: "notice"; entry: TranscriptEntry }
  > = [];
  for (const entry of items) {
    if (agentMessageText(entry) !== null) {
      sections.push({ kind: "message", entry });
    } else if (entry.notice) {
      // A context compaction between steps (compactsMidTurn).
      sections.push({ kind: "notice", entry });
    } else if (entry.type === "tool_use") {
      const last = sections[sections.length - 1];
      if (last?.kind === "tools") last.items.push(entry);
      else sections.push({ kind: "tools", items: [entry] });
    } else if (reasoningEntry(entry)) {
      const last = sections[sections.length - 1];
      if (last?.kind === "reasoning") last.items.push(entry);
      else sections.push({ kind: "reasoning", items: [entry] });
    } else {
      sections.push({ kind: "narration", entry });
    }
  }
  // Only the turn's newest step shimmers. A call can still be pending while
  // the model has moved on to a thought after it, and two shimmering rows read
  // as two things happening at once.
  const currentSection = sections[sections.length - 1];
  // Survives the fold: a marked screenshot is the answer to "show me", so
  // closing the turn takes the steps and leaves the picture. Only while the
  // steps are hidden — expanded, the media renders in the row that produced
  // it, and a strip as well would show it twice.
  const featured = expanded
    ? { images: [], videos: [] }
    : featuredTurnMedia(items, toolResults);
  // Also survives the fold, and unlike media stays put when the fold opens:
  // the row inside only names the suggestion, the card is the only place to
  // read it and start it, so it never shows twice.
  const suggested = suggestedTurnTasks(items);
  // Pages the turn rendered with html_render: the answer itself, so like a
  // suggestion they stay put whether the fold is open or closed.
  const renders = turnHtmlRenders(items, toolResults);
  // Docs pages the turn created or wrote: the live page, to edit in place.
  // Like a render, the answer itself, so they stay put with the fold.
  const docPages = turnDocsPages(items, toolResults);
  // Threads the turn started remain reachable beside the work fold.
  const threads = turnSpawnedThreads(items, toolResults);

  const dividesFromBelow =
    !last ||
    renders.length > 0 ||
    docPages.length > 0 ||
    featured.images.length > 0 ||
    featured.videos.length > 0 ||
    suggested.length > 0 ||
    threads.length > 0;

  return (
    <div
      {...stylex.props(styles.turn)}
      // Anchor identity for the history scroll hold: the LAST item survives a
      // history page merging older items into this turn (the first doesn't).
      data-eid={turnScrollAnchor(items)}
    >
      <ListRow
        variant="bare"
        aria-expanded={expanded}
        aria-label={title}
        onClick={() => rememberExpansion(!expanded)}
        // One quiet gray line, "Worked for 22s ›": the title, then the
        // chevron. Counts and ±lines sit inside the fold. A shut live turn
        // adds its current step. The chevron carries no baseline of its own,
        // so it centres individually.
        {...workHeadingRow(
          styles.headingRow,
          calm && liveSince === null && styles.calmHeading,
          liveSince !== null && styles.liveHeadingRow,
        )}
      >
        {liveSince !== null ? (
          <LiveWorkStatus
            since={liveSince}
            // Shut, the heading names the step the hidden rows would show;
            // open, those rows do, and only the newest one shimmers.
            step={!expanded}
            thought={
              lastItem && reasoningEntry(lastItem)
                ? reasoningDisplay(lastItem.content).title || null
                : null
            }
          />
        ) : (
          <Tooltip label={!live ? fullTime(timing.completedAt) : ""}>
            <span {...stylex.props(styles.fixed)}>{title}</span>
          </Tooltip>
        )}
        <span
          {...stylex.props(
            styles.headingChevron,
            calm && liveSince === null && styles.calmChevron,
            expanded && styles.turned,
          )}
        >
          <IconChevronRight
            size={20}
            className={stylex.props(styles.block).className}
          />
        </span>
        {!expanded && activity && (
          <span {...stylex.props(styles.truncate, styles.activity)}>
            {activity}
          </span>
        )}
      </ListRow>

      <Fold open={expanded}>
        <div
          {...stylex.props(
            styles.fold,
            // Open, the work's rows sit flush under the header, and a
            // hairline closes the fold, so where the work ends and the
            // turn's final answer begins stays legible. With nothing below
            // it, the line would divide the work from empty space.
            dividesFromBelow && styles.foldDivided,
          )}
        >
          {flatTools && (
            <div {...stylex.props(styles.counts)}>
              {countsLabel && <span>{countsLabel}</span>}
              {additions + deletions > 0 && (
                <TurnLineStatsCard
                  files={editedFiles}
                  additions={additions}
                  deletions={deletions}
                />
              )}
              {toolOnlyAggregate?.mediaLabel && (
                <span>{toolOnlyAggregate.mediaLabel}</span>
              )}
            </div>
          )}
          {sections.map((sec) =>
            sec.kind === "message" ? (
              <MessageBubble
                key={sec.entry.id}
                entry={sec.entry}
                sessionId={sessionId}
                toolResult={
                  sec.entry.toolUseId
                    ? toolResults.get(sec.entry.toolUseId)
                    : undefined
                }
                step
              />
            ) : sec.kind === "reasoning" ? (
              <ReasoningStep
                key={sec.items[0].id}
                entries={sec.items}
                active={
                  sec === currentSection &&
                  activeReasoning !== undefined &&
                  sec.items.includes(activeReasoning)
                }
                expandAll={flatTools}
                sessionId={sessionId}
              />
            ) : sec.kind === "notice" ? (
              <StepNotice key={sec.entry.id} entry={sec.entry} />
            ) : sec.kind === "narration" ? (
              <NarrationMessage
                key={sec.entry.id}
                entry={sec.entry}
                sessionId={sessionId}
              />
            ) : (
              // Tool icons sit flush with the column on desktop. Phones add
              // a 1px optical correction for the icon's inset glyph.
              <div
                key={sec.items[0].id}
                {...stylex.props(styles.toolSection)}
                data-eid={`${sec.items[sec.items.length - 1].id}#sec`}
              >
                <ToolSection
                  items={sec.items}
                  toolResults={toolResults}
                  live={live}
                  current={sec === currentSection}
                  expandAll={flatTools}
                  sessionId={sessionId}
                  onOpenSubagent={onOpenSubagent}
                />
              </div>
            ),
          )}
        </div>
      </Fold>

      {/* Flush with the reply column: a page lines up with the reply text. */}
      {renders.length > 0 && (
        <div>
          {renders.map(({ id, render }) => (
            <HtmlRenderFrame key={id} render={render} />
          ))}
        </div>
      )}

      {docPages.map((page) => (
        <DocPageCard
          key={`${page.space}:${page.path}`}
          space={page.space}
          path={page.path}
          version={page.version}
        />
      ))}

      {/* Explicitly surfaced media survives the work fold, flush with the
          reply column like the text and renders around it. */}
      {(featured.images.length > 0 || featured.videos.length > 0) && (
        <div {...stylex.props(styles.featured)} data-featured-media="">
          <EntryImages images={featured.images} sessionId={sessionId} />
          <EntryVideos videos={featured.videos} />
        </div>
      )}

      {/* A proposal addressed to the reader: the agent suggests, the person
          starts it. See suggestedTurnTasks. */}
      {suggested.length > 0 && (
        <SuggestedTasks suggested={suggested} sessionId={sessionId} />
      )}

      {threads.length > 0 && <ThreadCards threads={threads} />}
    </div>
  );
};

const COMPACT_TOOL_FAMILIES = new Set([
  "run",
  "file",
  "find",
  "web",
  // Loading a skill or updating a plan is routine setup inside the same run.
  // Keeping either direct splits the surrounding work without adding an action.
  "skill",
  "checklist",
  // MCP calls are routine work too. Keeping them direct split otherwise
  // uninterrupted runs into a noisy sequence of verbose call rows.
  "mcp",
  // Edits fold with everything else: four passes over a file are as mechanical
  // as the Bash calls around them, and splitting a run at each one left the
  // turn as a ladder of alternating rows. What an edit adds to the folded row
  // is its ±lines, which the count carries for the whole run.
  "edit",
]);

export interface ToolSectionProps {
  items: TranscriptEntry[];
  toolResults: Map<string, TranscriptEntry>;
  live: boolean;
  /** This section is the turn's newest step, so its running call shimmers.
   *  An earlier section keeps its running state without the shimmer. */
  current?: boolean;
  /** Work always open with its tool calls open: every call renders in place,
   *  with no grouped row to open and no indent under one. */
  expandAll: boolean;
  onOpenSubagent?: (agentId: string, label: string) => void;
  sessionId?: string;
}

/**
 * Routine tool calls are evidence of the work, not the conversation itself.
 * Keep uninterrupted runs to one line, while calls with their own important
 * affordance (a worker, an asset, or explicitly featured media) stay direct.
 */
export function ToolSection(props: ToolSectionProps) {
  const runs: Array<{ compact: boolean; items: TranscriptEntry[] }> = [];
  for (const entry of props.items) {
    const result = entry.toolUseId
      ? props.toolResults.get(entry.toolUseId)
      : undefined;
    const compact = isCompactTool(entry, result);
    const last = runs[runs.length - 1];
    if (last?.compact && compact) last.items.push(entry);
    else runs.push({ compact, items: [entry] });
  }
  // One shimmer at a time: the newest call still running.
  const shimmerId =
    props.live && props.current !== false
      ? props.items.findLast(
          (entry) => entry.toolUseId && !props.toolResults.has(entry.toolUseId),
        )?.id
      : undefined;

  // The rows keep 4px of padding so a hover fill has room around the glyph,
  // and the wrapper hangs that padding into the gutter. The 22px glyph slot
  // also hangs out by the 4px its icon's ink sits inside it, so the drawn
  // glyph, not its box, starts at the reply column's edge.
  return (
    <div {...stylex.props(styles.toolRail)}>
      {runs.map((run) =>
        // With the work and its tool calls both always open there is nothing to
        // disclose, so a header and its indent would only wrap rows already on
        // screen. Otherwise even a run of one folds: "Ran 1 command" reads as
        // part of the conversation, where the call's own row dumped the tool
        // name and its whole command between two messages.
        run.compact && !props.expandAll ? (
          <ToolRunBlock
            key={run.items[0].id}
            {...props}
            items={run.items}
            shimmerId={shimmerId}
          />
        ) : (
          <React.Fragment key={run.items[0].id}>
            {run.items.map((entry) => (
              <ToolCallBlock
                key={entry.id}
                entry={entry}
                sessionId={props.sessionId}
                result={
                  entry.toolUseId
                    ? props.toolResults.get(entry.toolUseId)
                    : undefined
                }
                pending={
                  props.live &&
                  !!entry.toolUseId &&
                  !props.toolResults.has(entry.toolUseId)
                }
                shimmer={entry.id === shimmerId}
                onOpenSubagent={props.onOpenSubagent}
              />
            ))}
          </React.Fragment>
        ),
      )}
    </div>
  );
}

function ToolRunBlock({
  items,
  toolResults,
  live,
  onOpenSubagent,
  sessionId,
  shimmerId,
}: ToolSectionProps & { shimmerId?: string }) {
  // Start closed unless this overlapping set of steps was toggled before. A
  // live run grows one entry at a time, and its parent can be replaced as that
  // happens, so component-local state alone loses the person's choice.
  const [expanded, setExpanded] = useState(
    () =>
      transcriptDisclosureLedger.read(
        "tool-run",
        sessionId,
        items.map((item) => item.id),
      ) ?? false,
  );
  function rememberExpansion(next: boolean) {
    transcriptDisclosureLedger.write(
      "tool-run",
      sessionId,
      items.map((item) => item.id),
      next,
    );
    setExpanded(next);
  }

  const { label, pending, additions, deletions, statusLabel, images, videos } =
    toolRunAggregate(items, toolResults, live);
  const summary = workSummaryTitle(items);
  const groupedSteps = `${items.length} grouped step${items.length === 1 ? "" : "s"}`;
  // Folded, the sentence alone hides what a longer run is waiting on. A long
  // build looked like nothing was happening, so say what the running step is
  // doing. A run of one already says it, and the shimmer says it is live.
  const running =
    pending > 0 && !expanded && items.length > 1
      ? items.findLast(
          (entry) => entry.toolUseId && !toolResults.has(entry.toolUseId),
        )
      : undefined;

  // Open, the running step's own row shimmers instead of the heading.
  const shimmerSummary =
    !expanded &&
    shimmerId !== undefined &&
    items.some((entry) => entry.id === shimmerId);

  return (
    <div data-tool-run="true" data-eid={`${items[items.length - 1].id}#run`}>
      <ListRow
        variant="bare"
        aria-expanded={expanded}
        aria-label={`${expanded ? "Hide" : "Show"} ${groupedSteps}: ${label}${statusLabel ? `. ${statusLabel}` : ""}`}
        title={groupedSteps}
        onClick={() => rememberExpansion(!expanded)}
        {...stepRow(stepRowStyles.center, styles.runRow, toolRunMarker)}
      >
        {/* Open, the row is a heading for the steps under it, so it keeps the
            chevron rather than a stack of what is already on screen. Closed,
            the stack stands in until a hover offers the chevron. */}
        <span {...stylex.props(styles.runGlyph)}>
          <span {...stylex.props(styles.runStack, expanded && styles.hidden)}>
            <IconStack
              dense
              size={16}
              className={stylex.props(styles.runStackIcon).className}
            />
          </span>
          <IconChevronDown
            dense
            size={16}
            className={
              stylex.props(
                styles.runChevron,
                expanded ? styles.shown : styles.runChevronShut,
              ).className
            }
          />
        </span>
        {/* What the run did, as a sentence: "Ran 3 commands, read 2 files".
            It may shrink (the line stats and the running step beside it may
            not), so a narrow column loses the tail of the sentence first. The
            tool names stay in the aria-label for a screen reader. */}
        {shimmerSummary ? (
          // Live, the sentence itself shimmers, the way a thinking title does,
          // instead of a spinner at the far end of the row.
          <TextShimmer
            truncate
            xstyle={[styles.runSummary, msgStyles.activityShimmer]}
          >
            {summary}
          </TextShimmer>
        ) : (
          // Quieter than the narration around it: the commands are the
          // record of the work, not something to read on the way past.
          <span
            {...stylex.props(
              styles.truncate,
              styles.runSummary,
              styles.runSummaryRest,
            )}
          >
            {summary}
          </span>
        )}
        {/* What the count can't say: a run that edited files moved lines, in
            the same green/red the turn header and the diff surfaces use. */}
        {additions + deletions > 0 && (
          <LineStats additions={additions} deletions={deletions} />
        )}
        <span {...stylex.props(styles.truncate, styles.liveStep)}>
          {running && runningToolLabel(running.toolName)}
        </span>
        {/* Pictures show themselves under the row; a recording still needs
            the fold opened to play, so it is only counted. */}
        {videos > 0 && (
          <span {...stylex.props(styles.fixed, styles.meta)}>
            {`${videos} video${videos === 1 ? "" : "s"}`}
          </span>
        )}
      </ListRow>
      <RunImages images={images} sessionId={sessionId} />
      <Fold open={expanded}>
        {/* A small step in, so the opened steps read as the run's own rather
            than more rows of the turn. */}
        <div {...stylex.props(styles.runSteps)}>
          {items.map((entry) => (
            <ToolCallBlock
              key={entry.id}
              entry={entry}
              sessionId={sessionId}
              result={
                entry.toolUseId ? toolResults.get(entry.toolUseId) : undefined
              }
              pending={
                live && !!entry.toolUseId && !toolResults.has(entry.toolUseId)
              }
              shimmer={entry.id === shimmerId}
              onOpenSubagent={onOpenSubagent}
            />
          ))}
        </div>
      </Fold>
    </div>
  );
}

/**
 * What a run of steps looked at, as a strip of thumbnails under its row, so
 * the screenshots the work is driven by are on the page without opening it.
 * One row however many there are: a long verification loop scrolls sideways
 * instead of stacking down the transcript. Each opens the media lightbox.
 */
function RunImages({
  images,
  sessionId,
}: {
  images: string[];
  sessionId?: string;
}) {
  // A thumbnail whose file is gone drops out of the strip: the message that
  // showed it still says so in place (lib/missing-still.ts).
  const [gone, setGone] = useState<readonly string[]>([]);
  const shown = images.filter((raw) => !gone.includes(raw));
  if (shown.length === 0) return null;
  return (
    <div {...stylex.props(runImages.strip)} data-run-images="">
      {shown.map((raw) => {
        const src = resolveEntryImageSrc(raw, sessionId);
        return (
          // md-image-link and md-image are what open the lightbox
          // (MediaLightbox.tsx) and put the picture in its gallery.
          <a
            key={raw}
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open image"
            className={cn(
              "md-image-link",
              stylex.props(mediaStyles.imageLink, runImages.link).className,
            )}
          >
            <img
              className={cn(
                "md-image",
                stylex.props(
                  mediaStyles.image,
                  mediaStyles.zoom,
                  runImages.thumb,
                ).className,
              )}
              src={src}
              alt=""
              loading="lazy"
              onError={() => setGone((prev) => [...prev, raw])}
            />
          </a>
        );
      })}
    </div>
  );
}

const runImages = stylex.create({
  strip: {
    display: "flex",
    gap: space.s6,
    overflowX: "auto",
    scrollbarWidth: "thin",
    // Under the row's words, past its glyph slot, so the pictures read as
    // that run's.
    marginInlineStart: geometry.stepTextIndent,
    paddingBlock: space.s4,
    marginBottom: space.s4,
  },
  link: {
    flexShrink: 0,
    borderRadius: radius.sm,
  },
  thumb: {
    display: "block",
    height: geometry.runThumbHeight,
    width: "auto",
    maxWidth: geometry.runThumbMaxWidth,
    maxHeight: "none",
    margin: 0,
    objectFit: "cover",
    objectPosition: "top",
    backgroundColor: color.panel,
  },
});

function isCompactTool(
  entry: TranscriptEntry,
  result: TranscriptEntry | undefined,
): boolean {
  const name = entry.toolName || "Tool";
  const routine =
    canonicalToolName(name) === "ListAgents" ||
    COMPACT_TOOL_FAMILIES.has(toolFamily(name));
  if (!routine) return false;
  if (assetToolPath(name, entry.toolInput)) return false;
  return !result?.featuredMedia?.length;
}

/** The run's tools in call order, each with how often it ran. */
function groupedTools(
  items: TranscriptEntry[],
): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const entry of items) {
    const name = canonicalToolName(entry.toolName || "Tool");
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}

function groupedToolName(name: string, count: number): string {
  return count > 1 ? `${name} ×${count}` : name;
}

/** Same run, spelled out for a screen reader: the glyphs carry no text. */
function groupedToolLabel(items: TranscriptEntry[]): string {
  return groupedTools(items)
    .map(({ name, count }) => groupedToolName(name, count))
    .join(" · ");
}

/** Everything the folded run's row says, derived once per run. */
interface ToolRunAggregate {
  label: string;
  pending: number;
  additions: number;
  deletions: number;
  statusLabel: string;
  mediaLabel: string;
  /** The run's pictures, deduped by src, in call order: the strip under its
   *  row (RunImages). */
  images: string[];
  videos: number;
}

// Keyed on the run's LAST entry, the way turnTouchedFiles is, because the
// caller has no stable array to key on: ToolSection rebuilds its runs in its
// render body, so a hook there could never hold. Entries are
// replaced rather than mutated when they change (mergeTranscriptEntries), so
// identity is a sound key. But a call earlier in the run can be replaced while
// the last one stands, and so can the RESULT a call is waiting on, which is
// what decides pending and the media counts. Both are compared on a hit, and
// `live` with them.
//
// Worth caching because the work is repeated rather than one-off: a live turn
// re-renders on every stream event and this walks every step it has taken so
// far, where toolLineStats splits a whole apply_patch body per edit call and
// groupedToolLabel builds a Map and two arrays.
const aggregateByRun = new WeakMap<
  TranscriptEntry,
  {
    items: TranscriptEntry[];
    results: Array<TranscriptEntry | undefined>;
    live: boolean;
    value: ToolRunAggregate;
  }
>();

function toolRunAggregate(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
  live: boolean,
): ToolRunAggregate {
  const key = items[items.length - 1];
  const hit = key ? aggregateByRun.get(key) : undefined;
  if (hit && hit.live === live && sameRunInputs(hit, items, toolResults))
    return hit.value;

  const results = items.map((entry) =>
    entry.toolUseId ? toolResults.get(entry.toolUseId) : undefined,
  );
  let pending = 0;
  let images = 0;
  let videos = 0;
  const imageSrcs: string[] = [];
  const seenImages = new Set<string>();
  let additions = 0;
  let deletions = 0;
  for (let i = 0; i < items.length; i++) {
    const entry = items[i];
    const result = results[i];
    if (live && entry.toolUseId && !result) pending++;
    images += result?.images?.length ?? 0;
    for (const src of result?.images ?? []) {
      if (seenImages.has(src)) continue;
      seenImages.add(src);
      imageSrcs.push(src);
    }
    videos += result?.videos?.length ?? 0;
    // Summed from what the rows themselves show, so opening the fold adds up
    // to the number that was on it.
    const stats =
      entry.presentation?.lineStats ??
      toolLineStats(entry.toolName || "Tool", entry.toolInput);
    additions += stats?.additions ?? 0;
    deletions += stats?.deletions ?? 0;
  }
  const mediaCount = images + videos;
  const value: ToolRunAggregate = {
    label: groupedToolLabel(items),
    pending,
    additions,
    deletions,
    statusLabel: [
      mediaCount > 0 ? `${mediaCount} media` : "",
      pending > 0 ? "running" : "",
    ]
      .filter(Boolean)
      .join(", "),
    mediaLabel:
      mediaCount === 0
        ? ""
        : videos === 0
          ? `${images} image${images === 1 ? "" : "s"}`
          : images === 0
            ? `${videos} video${videos === 1 ? "" : "s"}`
            : `${mediaCount} media`,
    images: imageSrcs,
    videos,
  };
  if (key)
    aggregateByRun.set(key, { items: items.slice(), results, live, value });
  return value;
}

function sameRunInputs(
  cached: {
    items: TranscriptEntry[];
    results: Array<TranscriptEntry | undefined>;
  },
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
): boolean {
  if (cached.items.length !== items.length) return false;
  for (let i = 0; i < items.length; i++) {
    const entry = items[i];
    if (cached.items[i] !== entry) return false;
    const id = entry.toolUseId;
    if (cached.results[i] !== (id ? toolResults.get(id) : undefined))
      return false;
  }
  return true;
}

/**
 * A live work heading at the transcript's end: the busy dot in the steps'
 * glyph column, what the run is doing, then its elapsed time. The step
 * shimmers only while the fold is shut; open, the newest step below does.
 * Ticks by itself so the turn does not re-render every second.
 */
function LiveWorkStatus({
  since,
  step,
  thought,
}: {
  since: number;
  step: boolean;
  thought: string | null;
}) {
  const activity = useLiveRunActivity();
  const now = useRunClock(since, true);
  const phase = liveStepLabel(activity);
  const label = !step
    ? "Working"
    : thought && (activity === null || activity.kind === "thinking")
      ? thought
      : phase;
  return (
    <>
      <span {...stylex.props(styles.liveDot)}>
        <PulseDot size={9} />
      </span>
      {step ? (
        <TextShimmer
          truncate
          xstyle={[styles.liveWorkStep, msgStyles.activityShimmer]}
        >
          {label}
        </TextShimmer>
      ) : (
        <span {...stylex.props(styles.fixed)}>{label}</span>
      )}
      <span aria-hidden="true" {...stylex.props(styles.liveTime)}>
        {liveElapsed(now - since)}
      </span>
      <span role="status" {...stylex.props(a11y.visuallyHidden)}>
        {phase}
      </span>
    </>
  );
}

function reasoningEntry(entry: TranscriptEntry): boolean {
  return Boolean(entry.isReasoning || isLegacyReasoningHeading(entry.content));
}

/** Ordinary intermediate output inside the work rail. It keeps answer styling
 * so grouping changes placement only, never the meaning or readability. */
function NarrationMessage({
  entry,
  sessionId,
}: {
  entry: TranscriptEntry;
  sessionId?: string;
}) {
  return (
    <div
      {...stylex.props(styles.narration)}
      data-eid={entry.id}
      data-narration=""
    >
      <ClampedBody
        // `msg-body` and `markdown` are hooks: base.css's selection policy
        // and the markdown container's first/last child trim.
        className={cn(
          "msg-body markdown",
          stylex.props(markdownStyles.root, msgStyles.body, msgStyles.fg)
            .className,
        )}
        content={entry.content}
        entry={entry}
        sessionId={sessionId}
      />
      <EntryImages
        images={unplacedMedia(entry.images, entry.content)}
        sessionId={sessionId}
      />
      <EntryVideos videos={unplacedMedia(entry.videos, entry.content)} />
    </div>
  );
}

/** A notice that happened between two steps, such as a context compaction,
 * drawn as one more step: the tool row's glyph slot and type, at rest. Outside
 * a fold the same notice is a centered line between turns. */
function StepNotice({ entry }: { entry: TranscriptEntry }) {
  const [open, setOpen] = useState(false);
  const hasRecap =
    entry.notice?.kind === "compaction" && entry.content.trim().length > 0;
  return (
    <div {...stylex.props(styles.notice)} data-eid={entry.id}>
      <div {...stylex.props(styles.noticeLine)}>
        <span {...stylex.props(styles.noticeGlyph)}>
          <IconHistory size={20} />
        </span>
        <span {...stylex.props(styles.truncate)}>{entry.notice?.title}</span>
        {hasRecap && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Hide recap" : "Recap"}
          </Button>
        )}
      </div>
      {hasRecap &&
        open && (
          // Under the notice's words: past the glyph slot and its 8px gap.
          <div {...stylex.props(styles.recapIndent)}>
            <div
              className={cn(SELECTABLE, stylex.props(styles.recap).className)}
            >
              <ClampedBody
                className={MARKDOWN}
                content={entry.content}
                entry={entry}
              />
            </div>
          </div>
        )}
    </div>
  );
}

/**
 * The media a turn's steps explicitly SURFACED, deduped and in call order.
 *
 * An OPENSESSION_IMAGE/_VIDEO/_COMPARE marker, in a step's output or in the
 * narration between steps, is the agent saying "look at this", which
 * makes the picture an artifact addressed to the reader rather than part of
 * the work — so the fold hides the steps and keeps it (see the strip under the
 * fold header). Media a step merely touched, a Read of a PNG or a path that
 * turned up in output, is not featured and stays inside the fold, as
 * thumbnails under its run (RunImages): a forty-screenshot verification loop
 * must not put forty full-size images on the page.
 *
 * A loop that captures to one path over and over features the same src each
 * time, so dedupe by src: the strip is what the turn produced, not how many
 * times it wrote the file.
 */
interface FeaturedTurnMedia {
  images: string[];
  videos: string[];
}

function featuredTurnMedia(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
): FeaturedTurnMedia {
  const images: string[] = [];
  const videos: string[] = [];
  const seen = new Set<string>();
  for (const entry of items) {
    // A tool's markers live on its result. Narration's live on the message
    // itself: an agent answering "show me the screenshots" mid-turn writes
    // the markers in prose, and the fold used to take them away with it.
    const source =
      entry.type === "tool_use"
        ? entry.toolUseId
          ? toolResults.get(entry.toolUseId)
          : undefined
        : entry;
    if (!source?.featuredMedia?.length) continue;
    // Take the srcs off images[]/videos[] rather than off featuredMedia, so
    // what renders is always something the entry can resolve — bounded entries
    // rewrite images[] to os-blob: markers and leave featuredMedia at the
    // original path.
    const featured = new Set(source.featuredMedia);
    for (const src of source.images || []) {
      if (!featured.has(src) || seen.has(src)) continue;
      seen.add(src);
      images.push(src);
    }
    for (const src of source.videos || []) {
      if (!featured.has(src) || seen.has(src)) continue;
      seen.add(src);
      videos.push(src);
    }
  }
  return { images, videos };
}

/**
 * The pages a turn showed with `html_render`, in call order, whether called
 * directly, through `mcp_call`, or from a codemode script. The reference
 * is in the result, so a call still running shows nothing yet, and a failed
 * one never does.
 */
function turnHtmlRenders(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
): Array<{ id: string; render: HtmlRenderReference }> {
  const out: Array<{ id: string; render: HtmlRenderReference }> = [];
  for (const entry of items) {
    if (entry.type !== "tool_use" || !entry.toolUseId) continue;
    if (!mayBeHtmlRenderTool(entry.toolName || "", entry.toolInput)) continue;
    const result = toolResults.get(entry.toolUseId);
    if (!result || result.isError) continue;
    // A script can show several pages from one call.
    htmlRendersFromResult(result.content).forEach((render, index) =>
      out.push({ id: index ? `${entry.id}:${index}` : entry.id, render }),
    );
  }
  return out;
}

/**
 * The Docs pages a turn created or wrote, once each, in the order it last
 * wrote them. The reference is in the result, so a call still running
 * shows nothing yet and a failed one never does.
 */
function turnDocsPages(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
): DocsPageReference[] {
  const pages = new Map<string, DocsPageReference>();
  for (const entry of items) {
    if (entry.type !== "tool_use" || !entry.toolUseId) continue;
    if (!mayBeDocsPageTool(entry.toolName || "", entry.toolInput)) continue;
    const result = toolResults.get(entry.toolUseId);
    if (!result || result.isError) continue;
    for (const page of docsPagesFromResult(result.content)) {
      const key = `${page.space}:${page.path}`;
      pages.delete(key);
      pages.set(key, page);
    }
  }
  return [...pages.values()];
}

/**
 * The sessions a turn started with `spawn_task` or `create_session`, and the
 * goals it started with `create_goal`, in call order. The id is in the
 * result, so a call still running shows nothing yet and a refused one never
 * does.
 */
function turnSpawnedThreads(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
): SpawnedThread[] {
  const out: SpawnedThread[] = [];
  for (const entry of items) {
    if (entry.type !== "tool_use" || !entry.toolUseId) continue;
    const name = entry.toolName || "";
    if (
      !name.includes("spawn_task") &&
      !name.includes("request_review") &&
      !name.includes("create_session") &&
      !name.includes("create_goal") &&
      name.toLowerCase() !== "mcp_call"
    )
      continue;
    const result = toolResults.get(entry.toolUseId);
    if (!result || result.isError) continue;
    const goalId = startedGoalId(name, entry.toolInput, result.content);
    if (goalId) {
      out.push({
        id: entry.id,
        threadId: null,
        goalId,
        prompt: startedGoalName(name, entry.toolInput),
      });
      continue;
    }
    const threadId = spawnedThreadId(name, entry.toolInput, result.content);
    if (threadId)
      out.push({
        id: entry.id,
        threadId,
        prompt: spawnedThreadPrompt(name, entry.toolInput),
      });
  }
  return out;
}

/**
 * The follow-ups a turn proposed with `suggest_task`, in call order. Like a
 * featured screenshot, a suggestion is an artifact addressed to the reader
 * rather than a step of the work, so the fold hides the steps and keeps the
 * card. The proposal lives entirely in the call's input, which is why a
 * still-pending call already renders one.
 */
function suggestedTurnTasks(
  items: TranscriptEntry[],
): Array<{ id: string; task: SuggestedTask }> {
  const out: Array<{ id: string; task: SuggestedTask }> = [];
  for (const entry of items) {
    if (entry.type !== "tool_use") continue;
    const task = suggestedTaskOf(entry.toolName || "", entry.toolInput);
    if (task) out.push({ id: entry.id, task });
  }
  return out;
}

/** The turn's suggestions, minus any already started from this browser:
 *  starting one closes its card. Its own component so only a turn that
 *  proposed something subscribes to the started list. */
function SuggestedTasks({
  suggested,
  sessionId,
}: {
  suggested: Array<{ id: string; task: SuggestedTask }>;
  sessionId?: string;
}) {
  const started = useStartedSuggestedTasks();
  const open = suggested.filter(
    ({ id }) => !sessionId || !started.has(suggestedTaskKey(sessionId, id)),
  );
  if (open.length === 0) return null;
  return (
    <div {...stylex.props(styles.suggested)}>
      {open.map(({ id, task }) => (
        <SuggestedTaskCard
          key={id}
          task={task}
          onStarted={
            sessionId
              ? () => markSuggestedTaskStarted(suggestedTaskKey(sessionId, id))
              : undefined
          }
        />
      ))}
    </div>
  );
}

function turnBlockPropsEqual(prev: Props, next: Props): boolean {
  if (prev.live !== next.live) return false;
  if (prev.last !== next.last) return false;
  if (prev.expandWhileRunning !== next.expandWhileRunning) return false;
  if (prev.onOpenSubagent !== next.onOpenSubagent) return false;
  if (prev.sessionId !== next.sessionId) return false;
  if (prev.items.length !== next.items.length) return false;
  for (let i = 0; i < next.items.length; i++) {
    if (prev.items[i] !== next.items[i]) return false;
    const id = next.items[i].toolUseId;
    if (id && prev.toolResults.get(id) !== next.toolResults.get(id))
      return false;
  }
  return true;
}

interface BlockTiming {
  duration: string | null;
  completedAt: string;
}

function blockTiming(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
): BlockTiming {
  const span = workSpan(items, toolResults);
  if (!span) return { duration: null, completedAt: "" };
  return { duration: formatDuration(span.ms), completedAt: span.completedAt };
}

const styles = stylex.create({
  turn: {
    marginInline: "auto",
    marginBottom: space.s12,
    width: "100%",
    maxWidth: geometry.sessionColumn,
  },
  /** "Worked for 22s ›": baseline on a desktop, centred on the phone's
   *  taller target. */
  headingRow: {
    alignItems: { default: "baseline", [media.phone]: "center" },
  },
  calmHeading: { fontSize: text.label, color: color.faint },
  calmChevron: { order: -1, width: space.s14, scale: "0.75" },
  fixed: { flexShrink: 0 },
  /** Live, the row's gap matches the step rows', so the words line up, and
   *  its parts centre on one line so the dot sits on the words' middle. */
  liveHeadingRow: { alignItems: "center", gap: space.s8 },
  /** The busy dot in the step glyph column: the heading's box starts 4px in
   *  from the steps' rows, so the slot hangs back by that much. */
  liveDot: {
    marginLeft: `calc(-1 * ${space.s4})`,
    display: "grid",
    width: transcriptRail.stepGlyph,
    height: transcriptRail.stepGlyph,
    flexShrink: 0,
    alignSelf: "center",
    placeItems: "center",
  },
  liveWorkStep: { minWidth: 0, flexShrink: 1 },
  liveTime: {
    flexShrink: 0,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  headingChevron: {
    display: "grid",
    width: space.s20,
    height: space.s20,
    flexShrink: 0,
    alignSelf: "center",
    placeItems: "center",
    lineHeight: leading.none,
    transitionProperty: "transform, translate, scale, rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  turned: { rotate: "90deg" },
  block: { display: "block" },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  activity: { fontSize: text.label, lineHeight: leading.box16 },
  fold: { marginTop: space.s2 },
  foldDivided: {
    marginBottom: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.line,
    paddingBottom: space.s8,
  },
  counts: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s8,
    rowGap: space.s4,
    paddingBlock: space.s4,
    fontSize: text.meta,
    color: color.faint,
  },
  /** Tool icons sit flush with the column on desktop; a phone takes a 1px
   *  optical correction for the icon's inset glyph. */
  toolSection: {
    marginLeft: { default: `-${stroke.hairline}`, [media.desktop]: 0 },
  },
  featured: { paddingRight: space.s4 },
  toolRail: { marginLeft: `-${space.s8}`, marginRight: `-${space.s4}` },
  runRow: { minHeight: { default: null, [media.phone]: space.s40 } },
  runGlyph: {
    position: "relative",
    display: "grid",
    width: transcriptRail.stepGlyph,
    height: transcriptRail.stepGlyph,
    flexShrink: 0,
    placeItems: "center",
    color: color.faint,
  },
  runStack: {
    position: "absolute",
    inset: 0,
    opacity: {
      default: 1,
      [stylex.when.ancestor(":hover", toolRunMarker)]: {
        default: 1,
        [media.hover]: 0,
      },
      [stylex.when.ancestor(":focus-visible", toolRunMarker)]: 0,
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  runStackIcon: {
    position: "absolute",
    left: "50%",
    top: "50%",
    translate: "-50% -50%",
  },
  runChevron: {
    position: "absolute",
    display: "block",
    // ui-audit-keep: the row's glyph swaps for its disclosure chevron; the row itself is the control.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", toolRunMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
      [stylex.when.ancestor(":focus-visible", toolRunMarker)]: 1,
    },
    transitionProperty: "opacity, transform",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  runChevronShut: { rotate: "-90deg" },
  hidden: { opacity: 0 },
  shown: { opacity: 1 },
  runSummary: {
    flexShrink: 1,
    fontSize: text.label,
    lineHeight: leading.box20,
  },
  runSummaryRest: {
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", toolRunMarker)]: {
        default: color.faint,
        [media.hover]: color.dim,
      },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  liveStep: {
    flex: "1",
    fontSize: text.label,
    lineHeight: leading.box16,
    color: color.faint,
  },
  meta: { fontSize: text.meta, color: color.faint },
  runSteps: { marginLeft: space.s8 },
  narration: { marginBlock: space.s8 },
  notice: {
    marginLeft: `-${space.s4}`,
    minWidth: 0,
    paddingBlock: space.s2,
  },
  noticeLine: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    color: color.faint,
  },
  noticeGlyph: {
    display: "flex",
    width: transcriptRail.stepGlyph,
    height: transcriptRail.stepGlyph,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  /** Under the notice's words: past the glyph slot and its 8px gap. */
  recapIndent: {
    marginLeft: transcriptRail.stepGlyph,
    marginTop: space.s6,
    paddingLeft: space.s8,
  },
  recap: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.double,
    borderLeftColor: color.accent,
    backgroundColor: color.panel,
    paddingInline: space.s14,
    paddingBlock: space.s10,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  suggested: {
    marginTop: space.s4,
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    paddingRight: space.s4,
  },
});
