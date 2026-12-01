import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { sessionAgentName } from "../lib/markdown";
import { useAgentName } from "../hooks/useAgentName";
import type { TranscriptEntry } from "../lib/types";
import { CodeHighlight } from "./LazyCode";
import { ToolInputDiff } from "./DeferredDiff";
import { langForFile, langForGrep } from "../lib/lang";
import { toolInputDiff } from "../lib/tool-input-diff";
import {
  currentPlanItem,
  parsePlanItems,
  planDoneCount,
} from "@tellahq/opensession-protocol/todo-plan";
import { PlanChecklist } from "./PlanChecklist";
import { resolveEntryImageSrc } from "../lib/osBlob";
import { BASE_PATH } from "../lib/base";
import * as stylex from "@stylexjs/stylex";
import { cn } from "../ui/cn";
import { focusStyles } from "../ui/focus-styles";
import type { Styles } from "../ui/sx";
import {
  color,
  corner,
  leading,
  media,
  motion,
  opacity,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { toolStyles } from "../lib/tool-classes";
import { stepRow } from "../lib/transcript-rows";
import {
  toolCallScale,
  toolRowMarker,
  transcriptRail,
} from "../lib/transcript.stylex";
import { tidyPath, type PathRoot } from "../lib/tidy-path";
import {
  assetToolPath,
  canonicalToolName,
  codemodeScript,
  formatToolDetail,
  isHiddenToolInputKey,
  mcpLabelParts,
  parseMcpTool,
  sessionToolId,
  toolCommand as commandOf,
  toolDetail,
  toolFamily,
  toolFilePath as filePathOf,
  toolInputString as pickStr,
  toolLineStats,
  unwrapMcpDispatcher,
} from "@tellahq/opensession-protocol/tool-presentation";
import { formatDuration, fullTime } from "../lib/time";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { Fold } from "../ui/fold";
import { TextShimmer } from "../ui/text-shimmer";
import { MediaExpandButton } from "../ui/media-expand";
import { ListRow } from "../ui/list-row";
import { msgStyles } from "../lib/msg-classes";
import { ExtBadge, fileExt } from "./lang-marks";
import { openGalleryFrom } from "../lib/media-lightbox-gallery";
import { useOpenAsset, useOpenAssetPaths } from "../lib/open-asset";
import { assetPathForMediaSrc } from "../lib/asset-preview";
import { transcriptDisclosureLedger } from "../lib/transcript-disclosures";
import { z } from "zod";
// Re-exported so the session view keeps one import for the transcript's
// context providers; the context itself lives with the rest of the
// open-an-asset behaviour, which the turn footer shares.
export { OpenAssetProvider } from "../lib/open-asset";
import {
  IconArrowUpRight,
  IconBook,
  IconBranches,
  IconChevronRight,
  IconConnections,
  IconFile,
  IconGlobe,
  IconListCircles,
  IconPencil,
  IconSearch,
  type IconSize,
  IconSparkle,
  IconTerminal,
  IconWrench,
} from "./icons";

interface Props {
  entry: TranscriptEntry;
  result?: TranscriptEntry;
  /** The run is live and this call hasn't returned yet. */
  pending?: boolean;
  /** A pending call's name shimmers only while it is the turn's newest step,
   *  so one live row shimmers at a time. Defaults to `pending`. */
  shimmer?: boolean;
  /** For Task/Agent calls with a known sub-agent id: open its conversation. */
  onOpenSubagent?: (agentId: string, label: string) => void;
  /** Lets os-blob: image markers (transcript-v2 bounded entries) resolve to
   *  the transcript-image route. Optional — without it markers pass through. */
  sessionId?: string;
}

const fullEntryDetailSchema = z.object({
  content: z.string(),
  toolInput: z.json().optional(),
  images: z.array(z.string()).optional(),
  featuredMedia: z.array(z.string()).optional(),
});

const toolInputValueSchema = z.json().optional();
const toolArgumentsSchema = z.record(z.string(), z.json());
const boundedToolInputSchema = z.object({
  toolName: z.string(),
  byteSize: z.number(),
  keys: z.array(z.json()),
});

type ToolInputValue = z.infer<typeof toolInputValueSchema>;
type ToolArguments = z.infer<typeof toolArgumentsSchema>;

interface ToolInput {
  value: ToolInputValue;
  arguments: ToolArguments;
}

function parseToolInput(input: TranscriptEntry["toolInput"]): ToolInput {
  const parsedValue = toolInputValueSchema.safeParse(input);
  const value = parsedValue.success ? parsedValue.data : undefined;
  const parsedArguments = toolArgumentsSchema.safeParse(value);
  return {
    value,
    arguments: parsedArguments.success ? parsedArguments.data : {},
  };
}

function useHydratedTranscriptEntry(
  target: TranscriptEntry | undefined,
  enabled: boolean,
  sessionId: string | undefined,
  legacyVoiceInput = false,
): TranscriptEntry | null {
  const [hydrated, setHydrated] = useState<{
    sessionId: string;
    source: TranscriptEntry;
    entry: TranscriptEntry;
  } | null>(null);
  const current =
    hydrated && hydrated.sessionId === sessionId && hydrated.source === target
      ? hydrated.entry
      : null;

  useEffect(() => {
    if (!enabled || !sessionId || !target || current) return;
    const controller = new AbortController();
    void fetch(
      `${BASE_PATH}/api/sessions/${encodeURIComponent(sessionId)}/entry/${encodeURIComponent(target.id)}`,
      { signal: controller.signal },
    )
      .then(async (res) => {
        if (!res.ok) return;
        const detail = fullEntryDetailSchema.parse(await res.json());
        let toolInput = detail.toolInput;
        if (legacyVoiceInput && toolInput === undefined && detail.content) {
          await (async () => {
            toolInput = toolInputValueSchema.parse(JSON.parse(detail.content));
          })().catch(async () => {
            toolInput = detail.content;
          });
        }
        const hydratedEntry: TranscriptEntry = { ...target, ...detail };
        if (toolInput !== undefined) hydratedEntry.toolInput = toolInput;
        setHydrated({
          sessionId,
          source: target,
          entry: hydratedEntry,
        });
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        // Keep the bounded transcript row visible if full-detail loading fails.
      });
    return () => controller.abort();
  }, [current, enabled, legacyVoiceInput, sessionId, target]);
  return current;
}

/**
 * The session's worktree roots, so absolute paths in tool rows can render
 * repo-relative ("src/server/chat.ts", not "~/projects/opensession/src/
 * server/chat.ts"). Attached repos carry their project id as a label and keep
 * a "<project>:" prefix, the same form @-mentions use. Context rather than a
 * prop so the preview rows inside TurnBlock get it for free.
 */
const PathRootsContext = createContext<readonly PathRoot[]>([]);
export type { PathRoot };
export {
  assetToolPath,
  canonicalToolName,
  mcpLabelParts,
  mcpServerDisplayName,
  mcpToolDisplayName,
  parseMcpTool,
  sessionToolId,
  toolDisplayName,
  toolFamily,
  toolLineStats,
  unwrapMcpDispatcher,
} from "@tellahq/opensession-protocol/tool-presentation";
export const ToolPathRootsProvider = PathRootsContext.Provider;
export function useToolPathRoots(): readonly PathRoot[] {
  return useContext(PathRootsContext);
}

/**
 * Live sub-agent snapshots keyed by the spawning Task call's tool_use id
 * (SessionViewer's subagent poll feeds it). A completed Task call carries its
 * child session id in the result text, but a RUNNING one has no result yet —
 * this map is how the row learns the child id early enough to offer the
 * drill-in while the sub-agent is still working. Context rather than a prop so
 * it skips the memoized TurnBlock layers.
 */
export type LiveSubagent = { id?: string; status: string };
const LiveSubagentsContext = createContext<ReadonlyMap<string, LiveSubagent>>(
  new Map(),
);
export const LiveSubagentsProvider = LiveSubagentsContext.Provider;

/**
 * One-line human summary of a tool call (also used for collapsed previews).
 *
 * Identity and content come from the protocol's shared derivation, which the
 * server also runs — so a call reads the same here, on the phone and in the
 * terminal. Only the path shortening is the viewer's own: it depends on the
 * worktrees this client knows about.
 */
export function toolSummary(
  rawName: string,
  rawInput: TranscriptEntry["toolInput"],
  fallback: string,
  roots: readonly PathRoot[] = [],
  agentName?: string,
): string {
  // Pi routes every bridged MCP call through its `mcp_call` dispatcher, so the
  // envelope is what a transcript stores. Summarize the call inside it.
  const outerInput = parseToolInput(rawInput);
  const unwrapped = unwrapMcpDispatcher(rawName, outerInput.value);
  const input = parseToolInput(unwrapped.input);
  const detail = formatToolDetail(
    toolDetail(unwrapped.toolName, input.value),
    (p) => tidyPath(p, roots),
  );
  const sessionId = sessionToolId(unwrapped.toolName, input.value);
  if (detail)
    return sessionId
      ? detail.replaceAll(sessionId, agentName ?? sessionAgentName(sessionId))
      : detail;
  if (
    parseMcpTool(unwrapped.toolName) &&
    fallback.trim() === `Using ${unwrapped.toolName}`
  )
    return "";
  return fallback;
}

export function ToolGlyph({
  toolName,
  size = 20,
}: {
  toolName: string;
  size?: IconSize;
}) {
  switch (toolFamily(toolName)) {
    case "run":
      return <IconTerminal size={size} />;
    case "file":
      return <IconFile size={size} />;
    case "edit":
      return <IconPencil size={size} />;
    case "find":
      return <IconSearch size={size} />;
    case "web":
      return <IconGlobe size={size} />;
    case "agent":
      return <IconSparkle size={size} />;
    // Full size, like every other family. The three nodes do fill more of the
    // 24-grid than the sparse glyphs, but both ways of pulling it in read
    // worse: a smaller `size` does nothing (icons clamp at 20px, MIN_SIZE in
    // icons.tsx), and a tighter drawing loses the row's rhythm.
    case "mcp":
      return <IconConnections size={size} />;
    case "skill":
      return <IconBook size={size} />;
    default:
      switch (canonicalToolName(toolName)) {
        case "EnterWorktree":
        case "ExitWorktree":
          return <IconBranches size={size} />;
        case "TaskCreate":
        case "TaskUpdate":
        case "TaskList":
        case "TaskGet":
        case "TodoWrite":
          return <IconListCircles size={size} />;
        default:
          return <IconWrench size={size} />;
      }
  }
}

/** Split a path so its directory can stay quiet while the row truncates as one line. */
export function pathSummaryParts(path: string) {
  const slash = path.lastIndexOf("/");
  if (slash < 0) return { directory: "", separator: "", filename: path };
  return {
    directory: path.slice(0, slash),
    separator: "/",
    filename: path.slice(slash + 1),
  };
}

export function PathSummary({ path }: { path: string }) {
  const { directory, separator, filename } = pathSummaryParts(path);
  if (!separator) return <>{filename}</>;
  return (
    <span {...stylex.props(styles.pathSummary)} title={path}>
      {directory && <span {...stylex.props(styles.pathDir)}>{directory}</span>}
      <span {...stylex.props(styles.pathDir)}>{separator}</span>
      <span>{filename}</span>
    </span>
  );
}

export function toolDurationMs(
  entry: TranscriptEntry,
  result?: TranscriptEntry,
  nowMs?: number,
): number | null {
  const startedAt = new Date(entry.timestamp).getTime();
  const endedAt = result ? new Date(result.timestamp).getTime() : nowMs;
  if (!isFinite(startedAt) || endedAt === undefined || !isFinite(endedAt))
    return null;
  const durationMs = endedAt - startedAt;
  return durationMs >= 0 ? durationMs : null;
}

function formatToolDuration(durationMs: number): string {
  return formatDuration(durationMs) ?? "0s";
}

function stepDuration(
  entry: TranscriptEntry,
  result?: TranscriptEntry,
): string | null {
  const durationMs = toolDurationMs(entry, result);
  if (durationMs === null || durationMs < 1500) return null;
  return formatToolDuration(durationMs);
}

function RunningToolDuration({ entry }: { entry: TranscriptEntry }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const durationMs = toolDurationMs(entry, undefined, nowMs);
  if (durationMs === null) return null;
  return (
    <span data-tool-duration {...stylex.props(styles.duration)}>
      {formatToolDuration(durationMs)}
    </span>
  );
}

// Memoized: a live turn re-renders on every stream event, and a turn holds
// tens to hundreds of these rows. Every prop is identity-stable: the entries
// themselves are (mergeTranscriptEntries replaces rather than mutates), and
// TurnBlock's only caller passes a memoized onOpenSubagent. So a shallow
// compare bails out for every row the event did not touch.
export const ToolCallBlock = function ToolCallBlock({
  entry,
  result,
  pending,
  shimmer = pending,
  onOpenSubagent,
  sessionId,
}: Props) {
  const entryInput = parseToolInput(entry.toolInput);
  const entryNeedsHydration =
    entry.contentClamped || isBoundedToolInput(entryInput.value);
  const resultNeedsHydration = Boolean(result?.contentClamped);
  // Default closed, and open only for media the agent asked to SHOW. Keep an
  // explicit choice on the transcript entry rather than this component: the
  // history virtualizer unmounts off-screen rows, and a live turn remounts its
  // children whenever its last-entry key changes. Component-local state made
  // either path forget that a person had opened or closed this detail.
  const [rememberedExpanded] = useState(() =>
    transcriptDisclosureLedger.read("tool-call", sessionId, [entry.id]),
  );
  const [expanded, setExpanded] = useState(
    rememberedExpanded ?? Boolean(result?.featuredMedia?.length),
  );
  const userToggledRef = useRef(rememberedExpanded !== undefined);
  const [durationVisible, setDurationVisible] = useState(false);
  function rememberExpansion(next: boolean) {
    userToggledRef.current = true;
    transcriptDisclosureLedger.write("tool-call", sessionId, [entry.id], next);
    setExpanded(next);
  }
  const fullEntry = useHydratedTranscriptEntry(
    entry,
    expanded && Boolean(entryNeedsHydration),
    sessionId,
    entry.id.startsWith("voice-tu-"),
  );
  const fullResult = useHydratedTranscriptEntry(
    result,
    expanded && resultNeedsHydration,
    sessionId,
  );
  const shownInput = parseToolInput(fullEntry?.toolInput ?? entry.toolInput);
  const shownResult = fullResult ?? result;
  const imageCount = shownResult?.images?.length ?? 0;
  const videoCount = shownResult?.videos?.length ?? 0;
  const hasMedia = imageCount + videoCount > 0;
  const mediaLabel = !hasMedia
    ? ""
    : videoCount === 0
      ? `${imageCount} image${imageCount === 1 ? "" : "s"}`
      : imageCount === 0
        ? `${videoCount} video${videoCount === 1 ? "" : "s"}`
        : `${imageCount + videoCount} media`;
  // Featured media streaming in later opens an untouched row. Once a person
  // has chosen either state, that choice wins across later results and remounts.
  const hasFeaturedMedia = Boolean(shownResult?.featuredMedia?.length);
  useEffect(() => {
    if (hasFeaturedMedia && !userToggledRef.current) setExpanded(true);
  }, [hasFeaturedMedia]);
  // The transcript stores pi's dispatcher envelope for every bridged MCP call,
  // so the row resolves the call inside it once and derives everything from
  // that: the label, the glyph, the summary, the expanded input.
  const unwrappedCall = unwrapMcpDispatcher(
    entry.toolName || "Tool",
    shownInput.value,
  );
  const { toolName } = unwrappedCall;
  const callInput = parseToolInput(unwrappedCall.input);
  const canonical = canonicalToolName(toolName);
  const roots = useToolPathRoots();
  const mcp = parseMcpTool(toolName);
  const mcpParts = mcp ? mcpLabelParts(mcp.server, mcp.tool) : [];
  const scopedOpenSession =
    mcpParts[0] === "Open Session" && mcpParts.length > 2;
  const linkedSessionId = sessionToolId(toolName, callInput.value);
  const agentName = useAgentName(linkedSessionId || undefined);
  const summary = toolSummary(
    toolName,
    callInput.value,
    entry.content,
    roots,
    agentName,
  );
  const isFileTool =
    canonical === "Read" || canonical === "Edit" || canonical === "Write";
  const lineStats = toolLineStats(toolName, callInput.value);
  const duration = stepDuration(entry, result);
  const failed = Boolean(shownResult?.isError);
  // The language mark a file row wears in front of its path, the same one the
  // turn's file chips wear: the family glyph says a file was read or written,
  // and this says which kind of file, so a fold full of reads and edits is
  // scanned by language rather than by reading every path to its last word.
  // A name with no extension has no mark, and keeps the path it always had.
  const baseName = isFileTool
    ? (filePathOf(callInput.arguments).split("/").pop() ?? "")
    : "";
  const fileMark = fileExt(baseName) ? baseName : "";
  const resultContent = visibleResultContent(
    shownResult?.content,
    hasMedia,
    failed,
  );

  // A scratch file this call named: openable straight from the row, because
  // assets live outside every worktree and nothing else in the transcript can
  // say what the path means. A delete names one too, with nothing left to open.
  const assetPath = assetToolPath(toolName, callInput.value);
  const asset = useOpenAsset();
  const assetPaths = useOpenAssetPaths();
  const canOpenAsset =
    Boolean(assetPath && asset.available) && mcp?.tool !== "delete_asset";
  function showAsset() {
    asset.open(assetPath);
  }

  // A sessions call names the session it is about only by id, and the id is
  // the one thing on the row a reader cannot act on by reading it: the chip is
  // the way into that session. Not offered when the call is about this very
  // session, where it would only reload the page the reader is on.
  const canOpenSession =
    Boolean(linkedSessionId) && linkedSessionId !== sessionId;

  // A Task/Agent call whose sub-agent transcript we can open in the sidebar.
  // Claude-SDK results carry a structured agentId; pi's task tool only
  // embeds the child session id in the result text (<task id="ses_…">) — the
  // subagent route accepts either. Before the result exists, the live
  // subagents map (fed by SessionViewer's poll) supplies the child id so a
  // still-running sub-agent can be watched mid-flight.
  const isAgent = canonical === "Task" || canonical === "Agent";
  const liveSubs = useContext(LiveSubagentsContext);
  const liveSub =
    isAgent && entry.toolUseId ? liveSubs.get(entry.toolUseId) : undefined;
  const agentId =
    result?.agentId ??
    (isAgent
      ? (result?.content?.match(/<task id="(ses_[A-Za-z0-9]+)"/)?.[1] ??
        liveSub?.id)
      : undefined);
  const canOpenSubagent = isAgent && agentId && onOpenSubagent;
  // No result yet = the sub-agent is still working: surface the drill-in
  // unconditionally instead of hover-gated, so its progress is one click away.
  const subagentLive = canOpenSubagent && !result;

  return (
    <div {...stylex.props(styles.root)} data-eid={entry.id}>
      {/* Tool rows have no spare inline space for a timestamp, so reveal the
          call's wall-clock time on hover or keyboard focus. */}
      <Tooltip label={fullTime(entry.timestamp)}>
        <ListRow
          variant="bare"
          aria-expanded={expanded}
          onClick={(e) => {
            // The session chip sits inside this button, and its click has to
            // bubble on to the transcript's delegated handler, which opens
            // the session in place: so it is not stopped there, and must not
            // fold the row on the way through here.
            if (
              e.target instanceof Element &&
              e.target.closest("[data-session-id]")
            )
              return;
            rememberExpansion(!expanded);
          }}
          onMouseEnter={pending ? () => setDurationVisible(true) : undefined}
          onMouseLeave={pending ? () => setDurationVisible(false) : undefined}
          onFocus={pending ? () => setDurationVisible(true) : undefined}
          onBlur={pending ? () => setDurationVisible(false) : undefined}
          // Baseline, not centre: the 14px tool name, the 13px mono path and
          // the 11px trailing meta all ride this row, and centring aligns
          // their boxes rather than their text. Items with no text baseline
          // (the glyph, the failure mark) opt back into centring.
          {...stepRow(styles.row, toolRowMarker)}
        >
          <span {...stylex.props(styles.glyphSlot)}>
            <span {...stylex.props(styles.glyph)}>
              <ToolGlyph toolName={toolName} size={20} />
            </span>
            <IconChevronRight
              size={20}
              className={
                stylex.props(
                  // ui-audit-keep: the row's glyph swaps for its disclosure chevron; the row itself is the control.
                  styles.chevron,
                  expanded && styles.chevronOpen,
                ).className
              }
            />
          </span>

          {mcp ? (
            // Most general part first, leaf last, and only the leaf at full
            // strength: down a fold of Open Session calls the product name is the
            // same on every row, so it should read as the path to the part that
            // differs rather than compete with it.
            <span
              {...stylex.props(styles.nameType, styles.nameInk, styles.mcpName)}
              title={mcpParts.join(" · ")}
            >
              {mcpParts.map((part, i) => {
                const context = i < mcpParts.length - 1;
                return (
                  <React.Fragment key={i}>
                    {i > 0 && (
                      <span
                        {...stylex.props(
                          styles.mcpSeparator,
                          scopedOpenSession && i === 1 && styles.phoneHidden,
                        )}
                      >
                        ·
                      </span>
                    )}
                    {shimmer && !context ? (
                      // The leaf is never part 0 of a scoped Open Session
                      // call (that takes three parts), so it never hides.
                      // `shimmer-truncate`: base-global.css truncates the
                      // band's copy of the words too.
                      <TextShimmer
                        className={cn(
                          "shimmer-truncate",
                          stylex.props(
                            styles.truncate,
                            styles.mcpLeaf,
                            msgStyles.activityShimmer,
                          ).className,
                        )}
                      >
                        {part}
                      </TextShimmer>
                    ) : (
                      <span
                        {...stylex.props(
                          context
                            ? styles.mcpContext
                            : [styles.truncate, styles.mcpLeaf],
                          scopedOpenSession && i === 0 && styles.phoneHidden,
                        )}
                      >
                        {part}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </span>
          ) : shimmer ? (
            // Running, the tool's own name shimmers rather than a spinner
            // waiting at the far end of the row.
            <TextShimmer
              className={
                stylex.props(
                  styles.fixed,
                  styles.nameType,
                  msgStyles.activityShimmer,
                ).className
              }
            >
              {toolName}
            </TextShimmer>
          ) : (
            <span
              {...stylex.props(styles.fixed, styles.nameType, styles.nameInk)}
            >
              {toolName}
            </span>
          )}

          {/* Baseline, not centre: the path is mono and the ± counts are sans, so
            at one size their line boxes still centre to different baselines.
            The mark opts back out: it has no text baseline of its own, so
            aligning it to one hangs the drawn logo below the path it labels.
            Nothing grows into spare room here: changes and duration should
            follow the tool summary instead of lining up against the right edge. */}
          <span {...stylex.props(styles.detail, mcp && styles.detailMcp)}>
            <span {...stylex.props(styles.summary)}>
              {fileMark && (
                <ExtBadge name={fileMark} xstyle={styles.selfCenter} />
              )}
              <span
                {...stylex.props(
                  isFileTool ? styles.summaryPath : styles.truncate,
                  styles.summaryText,
                )}
              >
                {isFileTool ? <PathSummary path={summary} /> : summary}
              </span>
            </span>
            {lineStats && (
              <span {...stylex.props(styles.lineStats)}>
                {lineStats.additions > 0 && (
                  <span {...stylex.props(styles.added)}>
                    +{lineStats.additions}
                  </span>
                )}
                {lineStats.deletions > 0 && (
                  <span {...stylex.props(styles.removed)}>
                    -{lineStats.deletions}
                  </span>
                )}
              </span>
            )}
          </span>

          {canOpenAsset && (
            // Never hover-gated: the artifact is the point of the call, and a
            // hover-only way to it doesn't exist on a phone at all.
            <span
              role="button"
              tabIndex={0}
              {...stylex.props(toolStyles.rowChip, focusStyles.ring)}
              onClick={(e) => {
                e.stopPropagation();
                showAsset();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                e.stopPropagation();
                showAsset();
              }}
              title="Open this file"
            >
              Open
              <IconArrowUpRight
                className={stylex.props(styles.chipGlyph).className}
              />
            </span>
          )}

          {canOpenSession && (
            // No handler of its own: the transcript's delegated click handler
            // navigates on data-session-id, so the click is left to bubble and
            // the session opens in place. A span, not an anchor, because the
            // row is a button and an anchor nested in one is dropped from the
            // accessibility tree. Never hover-gated: a phone has no hover, and
            // the id is not a way in.
            <span
              role="button"
              tabIndex={0}
              {...stylex.props(toolStyles.rowChip, focusStyles.ring)}
              data-session-id={linkedSessionId}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.click();
              }}
              title={`Open ${agentName}`}
              aria-label={`Open ${agentName}'s session`}
            >
              {agentName}
              <IconArrowUpRight
                className={stylex.props(styles.chipGlyph).className}
              />
            </span>
          )}

          {canOpenSubagent && (
            <span
              role="button"
              tabIndex={0}
              {...stylex.props(toolStyles.rowChip, focusStyles.ring)}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSubagent!(agentId!, summary);
              }}
              title="Open this sub-agent's conversation"
            >
              {subagentLive ? "Watch" : "Open"}
              <IconArrowUpRight
                className={stylex.props(styles.chipGlyph).className}
              />
            </span>
          )}

          {!expanded &&
            hasMedia && (
              // The only sign a folded row is holding a screenshot. Always shown,
              // never hover-gated — hover isn't a way to discover anything on a
              // phone, and this is the whole discovery path now that incidental
              // media no longer opens its own row.
              <span {...stylex.props(toolStyles.rowMediaHint)}>
                {mediaLabel}
              </span>
            )}

          {duration && (
            <span {...stylex.props(styles.duration)}>{duration}</span>
          )}
          {pending && durationVisible && <RunningToolDuration entry={entry} />}

          {!pending && !result && (
            <span {...stylex.props(styles.fixed, styles.meta)}>–</span>
          )}
        </ListRow>
      </Tooltip>

      <Fold open={expanded}>
        <div {...stylex.props(styles.detailBody)}>
          <ToolInputDetail toolName={canonical} input={callInput} />
          {shownResult &&
            (resultContent ||
              shownResult.images?.length ||
              shownResult.videos?.length) && (
              <>
                {resultContent && (
                  <div {...stylex.props(styles.result)}>
                    <div {...stylex.props(styles.resultLabel)}>
                      {failed ? "Error" : "Output"}
                    </div>
                    <div {...stylex.props(toolStyles.codeWell)}>
                      {renderResultContent(
                        canonical,
                        shownInput,
                        resultContent,
                      )}
                    </div>
                  </div>
                )}
                {shownResult.images && shownResult.images.length > 0 && (
                  <div {...stylex.props(toolStyles.resultMedia, styles.media)}>
                    {shownResult.images.map((raw, i) => {
                      const src = resolveEntryImageSrc(raw, sessionId);
                      return (
                        <a
                          key={i}
                          href={src}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="md-image-link"
                        >
                          {/* md-image is what opens the lightbox
                              (MediaLightbox.tsx). */}
                          <img
                            className={cn(
                              "md-image",
                              !resultContent &&
                                stylex.props(styles.imageFlush).className,
                            )}
                            src={src}
                            alt=""
                            loading="lazy"
                          />
                        </a>
                      );
                    })}
                  </div>
                )}
                {shownResult.videos && shownResult.videos.length > 0 && (
                  <div {...stylex.props(toolStyles.resultMedia, styles.media)}>
                    {shownResult.videos.map((src, i) => {
                      // A recording the call saved to the scratch folder opens as
                      // that asset, so the file is one press from Download instead
                      // of something to hunt for in the Assets tab.
                      const videoAsset = assetPathForMediaSrc(src, assetPaths);
                      const opensAsset = Boolean(videoAsset) && asset.available;
                      return (
                        <div key={i} className="md-video-wrap">
                          <video
                            className="md-video"
                            src={src}
                            controls
                            playsInline
                            preload="metadata"
                          />
                          <MediaExpandButton
                            label={opensAsset ? "Open asset" : "Expand"}
                            onClick={(e) => {
                              if (opensAsset) {
                                asset.open(videoAsset!);
                                return;
                              }
                              const vid =
                                e.currentTarget.parentElement?.querySelector(
                                  "video",
                                );
                              if (vid) openGalleryFrom(vid);
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
        </div>
      </Fold>
    </div>
  );
};

/** Drop engine acknowledgements when the media itself is the useful result. */
export function visibleResultContent(
  content: string | undefined,
  hasMedia: boolean,
  failed: boolean,
): string {
  if (!content) return "";
  if (
    !failed &&
    hasMedia &&
    /^Image read successfully\.?$/.test(content.trim())
  )
    return "";
  return content;
}

function ToolInputDetail({
  toolName,
  input,
}: {
  toolName: string;
  input: ToolInput;
}) {
  const inputNode = toolInputNode(toolName, input);
  if (!inputNode) return null;
  return (
    <div {...stylex.props(toolName === "TodoWrite" && styles.plan)}>
      {inputNode}
    </div>
  );
}

/**
 * The call's input, rendered by what it is rather than as raw JSON where we
 * can: Bash and Codemode as highlighted scripts, Edit as a unified diff,
 * Write as the file content in the file's language. Everything else falls
 * back to pretty JSON.
 * All variants sit on a code well (its own surface in both themes).
 */
function toolInputNode(
  toolName: string,
  input: ToolInput,
): React.ReactNode | null {
  const inp = input.arguments;
  const command = bashCommand(input);

  if (toolName === "Bash" && command) {
    return (
      <div {...stylex.props(toolStyles.codeWell)}>
        <CodeHighlight code={command} lang="bash" />
      </div>
    );
  }

  if (toolName === "Codemode") {
    const script = codemodeScript(inp);
    if (script) {
      return (
        <div {...stylex.props(toolStyles.codeWell)}>
          <ExpandableCode code={script} lang="javascript" />
        </div>
      );
    }
  }

  if (toolName === "Edit" || toolName === "Write") {
    // Replacement snippets become a real read-only diff: the same renderer,
    // syntax highlighting and changed-line treatment as Files changed. This
    // also covers multi-edit schemas (`edits: [{ oldText, newText }]`) that
    // used to fall through to a raw JSON payload.
    const inputDiff = toolInputDiff(toolName, input.value);
    if (inputDiff) return <ToolInputDiff patch={inputDiff.patch} />;

    // Codex apply_patch bodies are already diff-shaped, but not unified
    // patches that @pierre/diffs can parse. Keep their highlighted fallback.
    const patch = pickStr(inp, "patchText", "patch");
    if (patch) {
      return (
        <div {...stylex.props(toolStyles.codeWell)}>
          <ExpandableCode code={patch} lang="diff" />
        </div>
      );
    }
  }

  // The plan is a checklist, not a payload — render it as one (same component
  // the status flap above the composer uses).
  if (toolName === "TodoWrite") {
    const items = parsePlanItems(input.value);
    if (items.length > 0)
      return <PlanChecklist items={items} xstyle={styles.planList} />;
  }

  // Read's input is fully covered by the row summary (plus offset/limit when
  // present — only show those).
  if (toolName === "Read") {
    const extras = Object.entries(inp).filter(
      ([k]) =>
        k !== "file_path" && k !== "filePath" && !isHiddenToolInputKey(k),
    );
    if (extras.length === 0) return null;
    return (
      <pre {...stylex.props(toolStyles.pre, toolStyles.codeWell)}>
        {extras.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n")}
      </pre>
    );
  }

  const text = formatInput(input);
  if (!text) return null;
  return (
    <ExpandablePre text={text} xstyle={[toolStyles.pre, toolStyles.codeWell]} />
  );
}

/**
 * Tool outputs that carry code get syntax highlighting: Read (cat -n format,
 * lang from file_path) and Grep content output (rg -n format, lang inferred
 * from path/glob/type — only highlighted when the gutter format is detected,
 * so file-list output stays plain).
 */
function renderResultContent(
  toolName: string,
  input: ToolInput,
  content: string,
) {
  const text = content;
  const lang =
    toolName === "Read"
      ? langForFile(filePathOf(input.arguments))
      : toolName === "Grep"
        ? langForGrep(input.value)
        : null;
  if (lang) {
    return (
      <ExpandableCode
        code={text}
        lang={lang}
        gutter
        requireGutter={toolName === "Grep"}
      />
    );
  }
  // Unified diffs (git diff/show in Bash output) highlight as diff
  if (
    toolName === "Bash" &&
    (text.startsWith("diff --git") || /^@@ -\d/m.test(text))
  ) {
    return <ExpandableCode code={text} lang="diff" />;
  }
  return <ExpandablePre text={text} xstyle={toolStyles.pre} />;
}

const TOOL_DETAIL_PREVIEW_CHARS = 32 * 1024;

function detailPreview(text: string): string {
  if (text.length <= TOOL_DETAIL_PREVIEW_CHARS) return text;
  const slice = text.slice(0, TOOL_DETAIL_PREVIEW_CHARS);
  const newline = slice.lastIndexOf("\n");
  return `${newline > TOOL_DETAIL_PREVIEW_CHARS / 2 ? slice.slice(0, newline) : slice}\n…`;
}

function DetailDisclosure({
  expanded,
  length,
  onClick,
}: {
  expanded: boolean;
  length: number;
  onClick: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="quiet"
      aria-expanded={expanded}
      xstyle={styles.disclosure}
      onClick={onClick}
    >
      {expanded
        ? "Show preview"
        : `Show full detail · ${Math.round(length / 1024)} KB`}
    </Button>
  );
}

function ExpandableCode(props: {
  code: string;
  lang: string;
  gutter?: boolean;
  requireGutter?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const long = props.code.length > TOOL_DETAIL_PREVIEW_CHARS;
  return (
    <>
      <CodeHighlight
        {...props}
        code={showAll ? props.code : detailPreview(props.code)}
      />
      {long && (
        <DetailDisclosure
          expanded={showAll}
          length={props.code.length}
          onClick={() => setShowAll(!showAll)}
        />
      )}
    </>
  );
}

function ExpandablePre({ text, xstyle }: { text: string; xstyle: Styles }) {
  const [showAll, setShowAll] = useState(false);
  const long = text.length > TOOL_DETAIL_PREVIEW_CHARS;
  return (
    <>
      <pre {...stylex.props(xstyle)}>
        {showAll ? text : detailPreview(text)}
      </pre>
      {long && (
        <DetailDisclosure
          expanded={showAll}
          length={text.length}
          onClick={() => setShowAll(!showAll)}
        />
      )}
    </>
  );
}

function isBoundedToolInput(input: ToolInputValue): boolean {
  return boundedToolInputSchema.safeParse(input).success;
}

/**
 * Bash input rendered as a script: description and flags become `#` comments
 * above the command, so the whole block highlights as bash without losing info.
 */
function bashCommand(input: ToolInput): string | null {
  const inp = input.arguments;
  const command = commandOf(inp);
  if (!command) return null;

  const comments: string[] = [];
  const description = z.string().safeParse(inp.description);
  if (description.success && description.data) {
    comments.push(`# ${description.data}`);
  }
  for (const [key, value] of Object.entries(inp)) {
    if (key === "command" || key === "cmd" || key === "description") continue;
    if (isHiddenToolInputKey(key)) continue;
    comments.push(`# ${key}: ${JSON.stringify(value)}`);
  }
  return [...comments, command].join("\n");
}

function formatInput(input: ToolInput): string {
  if (!input.value) return "";
  const text = z.string().safeParse(input.value);
  if (text.success) return text.data;
  const parsedArguments = toolArgumentsSchema.safeParse(input.value);
  if (parsedArguments.success) {
    const visible = Object.fromEntries(
      Object.entries(parsedArguments.data).filter(
        ([key]) => !isHiddenToolInputKey(key),
      ),
    );
    return JSON.stringify(visible, null, 2);
  }
  return JSON.stringify(input.value, null, 2);
}

function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max) + "…";
}

const styles = stylex.create({
  pathSummary: {
    display: "block",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  pathDir: { opacity: toolCallScale.pathDirOpacity },
  duration: {
    flexShrink: 0,
    fontSize: text.meta,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  root: { position: "relative" },
  /** Baseline, not centre: see the row's own comment. */
  row: { alignItems: "baseline" },
  glyphSlot: {
    position: "relative",
    zIndex: toolCallScale.overWash,
    display: "flex",
    width: transcriptRail.stepGlyph,
    height: transcriptRail.stepGlyph,
    flexShrink: 0,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  glyph: {
    opacity: {
      default: 1,
      [stylex.when.ancestor(":hover", toolRowMarker)]: {
        default: 1,
        [media.hover]: 0,
      },
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevron: {
    position: "absolute",
    display: "block",
    color: color.dim,
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", toolRowMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
    transitionProperty: "opacity, transform",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevronOpen: { rotate: "90deg" },
  nameType: {
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    fontWeight: weight.medium,
  },
  /** The tool's name: dim, firming with the row's hover. */
  nameInk: {
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", toolRowMarker)]: {
        default: color.dim,
        [media.hover]: color.fg,
      },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  mcpName: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s4,
    overflow: "hidden",
    flexShrink: { default: null, [media.phone]: 0 },
  },
  mcpSeparator: { flexShrink: 0, color: color.faint },
  mcpContext: {
    flexShrink: 0,
    fontWeight: weight.regular,
    opacity: opacity.quiet,
  },
  mcpLeaf: { flexShrink: { default: null, [media.phone]: 0 } },
  phoneHidden: { display: { default: null, [media.phone]: "none" } },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fixed: { flexShrink: 0 },
  meta: { fontSize: text.meta, color: color.faint },
  detail: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  /** An MCP call's name already fills a phone's row. */
  detailMcp: { display: { default: "flex", [media.phone]: "none" } },
  summary: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s6,
  },
  selfCenter: { alignSelf: "center" },
  summaryPath: { display: "flex", overflow: "hidden" },
  summaryText: {
    minWidth: 0,
    fontSize: text.label,
    lineHeight: leading.box16,
    color: color.dim,
  },
  lineStats: {
    display: "flex",
    flexShrink: 0,
    gap: space.s6,
    fontSize: text.label,
    lineHeight: leading.box16,
  },
  added: { color: color.green },
  removed: { color: color.red },
  chipGlyph: {
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
    opacity: opacity.quiet,
  },
  /** The opened detail, lined up under the title past the glyph slot. A
   *  flex column, so `gap` spaces its blocks as `space-y` did. */
  detailBody: {
    position: "relative",
    zIndex: toolCallScale.overWash,
    marginTop: space.s4,
    marginBottom: space.s6,
    marginLeft: transcriptRail.stepGlyph,
    paddingLeft: space.s8,
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
  },
  result: { display: "flex", flexDirection: "column", gap: space.s4 },
  resultLabel: {
    paddingInline: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    lineHeight: leading.box16,
    color: color.faint,
  },
  /** The detail column's gap spaces the media; its own top margin would
   *  add to it (margins collapsed in the old block flow). */
  media: { marginTop: 0 },
  /** With no text above, a lone image drops markdown's 6px margins. */
  imageFlush: { marginBlock: 0 },
  plan: {
    overflow: "hidden",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s6,
  },
  planList: { paddingInline: space.s4, paddingBlock: space.s6 },
  disclosure: { marginTop: space.s4, alignSelf: "flex-start" },
});
