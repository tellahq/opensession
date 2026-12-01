import * as stylex from "@stylexjs/stylex";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { fetchSubagent, type SubagentTranscript } from "../lib/api";
import { friendlyModelSlug, routedModelParts } from "./ModelEffortSelect";
import { TranscriptBlocks } from "./TranscriptBlocks";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { PANEL_BODY } from "../lib/session-panel-classes";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { PulseDot } from "../ui/status";
import { IconChevronLeft, IconRobot } from "./icons";
import { errorMessage } from "../lib/error-message";
import { cn } from "../ui/cn";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  leading,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  pane: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  head: {
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    backgroundColor: color.raised,
    paddingInline: space.s10,
    paddingTop: space.s8,
    paddingBottom: space.s10,
  },
  headLine: { display: "flex", alignItems: "center", gap: space.s8 },
  back: {
    marginBlock: `calc(-1 * ${space.s4})`,
    marginInlineStart: `calc(-1 * ${space.s4})`,
    flexShrink: 0,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  model: {
    flexShrink: 0,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontSize: text.meta,
    color: color.dim,
  },
  running: { display: "inline-flex" },
  description: {
    marginTop: space.s6,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.dim,
  },
  body: { paddingInline: space.s14, paddingBlock: space.s12 },
  error: { margin: space.s16 },
  entries: { minWidth: 0 },
});

export interface SubagentRef {
  agentId: string;
  /** Human label for the breadcrumb (the Task summary, e.g. "Explore: find X"). */
  label: string;
}

interface Props {
  sessionId: string;
  /** Breadcrumb stack; the last entry is the sub-agent currently shown. */
  stack: SubagentRef[];
  /** Open a nested sub-agent (a Task call inside this sub-agent). */
  onOpenSubagent: (agentId: string, label: string) => void;
  /** Pop back to the parent sub-agent in the stack. */
  onBack: () => void;
  /** The name read off the sub-agent's own transcript. A link into a sub-agent
   *  carries ids only, so this is what gives its tab a real label. */
  onLabel?: (agentId: string, label: string) => void;
}

/**
 * A sub-agent's conversation, rendered full-width as its own view tab beside
 * the session tabs — a sub-agent run is a conversation, so it reads like one
 * instead of being squeezed into the right sidebar. Fetches over REST and,
 * while the parent session is still running, polls so a live sub-agent's
 * transcript fills in. Sub-agents that spawn their own sub-agents are
 * navigable via the breadcrumb stack.
 */

export function SubagentPane({
  sessionId,
  stack,
  onOpenSubagent,
  onBack,
  onLabel,
}: Props) {
  const current = stack[stack.length - 1];
  const [data, setData] = useState<SubagentTranscript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [bodyElement, setBodyElement] = useState<HTMLDivElement | null>(null);
  const setBodyRef = useCallback((node: HTMLDivElement | null) => {
    bodyRef.current = node;
    setBodyElement(node);
  }, []);
  // Stick to the bottom only while the reader is already there, so polling a
  // live sub-agent doesn't yank them up from scrollback.
  const followRef = useRef(true);
  const shouldMaintainEnd = () => followRef.current;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load(initial: boolean) {
      if (initial) {
        setLoading(true);
        setError(null);
        setData(null);
        followRef.current = true;
      }
      await (async () => {
        const next = await fetchSubagent(sessionId, current.agentId);
        if (cancelled) return;
        setData(next);
        setLoading(false);
        // Keep polling only while the parent session is live (the sub-agent may
        // still be streaming); once idle the transcript is final.
        if (next.sessionRunning) timer = setTimeout(() => load(false), 1500);
      })().catch(async (error) => {
        if (cancelled) return;
        setError(errorMessage(error, "Failed to load sub-agent"));
        setLoading(false);
      });
    }

    load(true);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, current.agentId]);

  // After new content lands, keep a following reader pinned to the live edge.
  useEffect(() => {
    const el = bodyRef.current;
    if (el && followRef.current) el.scrollTop = el.scrollHeight;
  }, [data]);

  function onScroll() {
    const el = bodyRef.current;
    if (!el) return;
    followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  const meta = data?.meta;
  const title = meta?.agentType || current.label || "Sub-agent";
  // Hand the name up for the tab. A drill-in already arrived carrying the Task
  // call's summary; a link arrived with an agent id and nothing to call it.
  const resolvedLabel = meta?.description || meta?.agentType || null;
  useEffect(() => {
    if (resolvedLabel) onLabel?.(current.agentId, resolvedLabel);
  }, [current.agentId, resolvedLabel, onLabel]);
  const modelLabel = meta?.model
    ? friendlyModelSlug(routedModelParts(meta.model)?.model ?? meta.model)
    : null;

  return (
    <div {...stylex.props(styles.pane)}>
      <div {...stylex.props(styles.head)}>
        <div {...stylex.props(styles.headLine)}>
          {stack.length > 1 && (
            <Tooltip label={`Back to ${stack[stack.length - 2].label}`}>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Back to ${stack[stack.length - 2].label}`}
                icon={<IconChevronLeft size={20} />}
                xstyle={styles.back}
                onClick={onBack}
              />
            </Tooltip>
          )}
          <Badge tone="accent">sub-agent</Badge>
          <span
            {...stylex.props(styles.title)}
            title={meta?.description || current.label}
          >
            {title}
          </span>
          {modelLabel && (
            <span {...stylex.props(styles.model)} title={meta?.model}>
              {modelLabel}
            </span>
          )}
          {/* No close button: the tab's × owns that, like Review and Assets. */}
          {data?.sessionRunning && (
            // Yellow, the app's in-progress tone, like every running dot.
            <span {...stylex.props(styles.running)} title="Session running">
              <PulseDot size={7} />
            </span>
          )}
        </div>
        {meta?.description && (
          // Copy, not chrome: base.css opts it back into selection.
          <div {...sx(styles.description, SELECTABLE)}>{meta.description}</div>
        )}
      </div>

      <div
        className={cn(PANEL_BODY, stylex.props(styles.body).className)}
        ref={setBodyRef}
        onScroll={onScroll}
      >
        {loading ? (
          <LoadingState>Loading sub-agent…</LoadingState>
        ) : error ? (
          <InlineAlert className={stylex.props(styles.error).className}>
            {error}
          </InlineAlert>
        ) : data && data.entries.length > 0 ? (
          <div {...stylex.props(styles.entries)}>
            <TranscriptBlocks
              entries={data.entries}
              scrollElement={bodyElement}
              shouldMaintainEnd={shouldMaintainEnd}
              live={data.sessionRunning}
              onOpenSubagent={onOpenSubagent}
            />
          </div>
        ) : (
          <EmptyState
            placement="page"
            icon={<IconRobot size={22} />}
            title="Nothing yet"
          >
            This sub-agent hasn't written anything.
          </EmptyState>
        )}
      </div>
    </div>
  );
}
