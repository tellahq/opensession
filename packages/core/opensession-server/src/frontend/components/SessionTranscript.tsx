import * as stylex from "@stylexjs/stylex";
import React, { useLayoutEffect, useSyncExternalStore } from "react";
import { renderMarkdown } from "../lib/markdown";
import type { LiveTurnStore } from "../lib/live-turn-store";
import {
  msgBodyStreamingMarkdown,
  msgReasoningShimmer,
  msgReasoningTitle,
  msgRow,
  msgStepRowBare,
  msgStreamingRow,
} from "../lib/msg-classes";
import { useOpenAssetPaths } from "../lib/open-asset";
import { cn } from "../ui/cn";
import { TextShimmer } from "../ui/text-shimmer";
import {
  liveReasoningHeading,
  normalizeFragmentedReasoning,
} from "../lib/reasoning-display";
import {
  MarkdownBody,
  useMarkdownOwnPrs,
  useMarkdownRepo,
} from "./MarkdownBody";
import { TranscriptBlocks } from "./TranscriptBlocks";
import { space } from "../ui/tokens.stylex";

const styles = stylex.create({
  /** A live reasoning heading sits closer to what follows than a turn. */
  reasoningRow: { marginBottom: space.s8 },
});

type TranscriptBlocksProps = React.ComponentProps<typeof TranscriptBlocks>;

type SessionTranscriptProps = Omit<TranscriptBlocksProps, "sessionId"> & {
  sessionId: string;
  liveTurnStore: LiveTurnStore;
  /** Re-measure the host scroll region after transcript geometry commits. */
  onLayout?: () => void;
};

/**
 * The durable transcript and the live assistant tail for any session surface.
 * Full sessions and compact session views use this component so markdown,
 * stream reconciliation, and transcript grouping cannot drift apart.
 */
export const SessionTranscript = function SessionTranscript({
  sessionId,
  liveTurnStore,
  onLayout,
  ...blocks
}: SessionTranscriptProps) {
  return (
    <>
      <TranscriptBlocks {...blocks} sessionId={sessionId} onLayout={onLayout} />
      <StreamingMessage
        store={liveTurnStore}
        sessionId={sessionId}
        onLayout={onLayout}
      />
    </>
  );
};

function StreamingMessage({
  store,
  sessionId,
  onLayout,
}: {
  store: LiveTurnStore;
  sessionId: string;
  onLayout?: () => void;
}) {
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const repo = useMarkdownRepo();
  const ownPrs = useMarkdownOwnPrs();
  const assetPaths = useOpenAssetPaths();
  useLayoutEffect(() => {
    onLayout?.();
  }, [snapshot.revision, onLayout]);
  if (!snapshot.text) return null;
  const reasoningHeading = liveReasoningHeading(snapshot.text);
  if (reasoningHeading) {
    return (
      <div
        className={cn(
          msgStepRowBare,
          msgStreamingRow,
          stylex.props(styles.reasoningRow).className,
        )}
        role="status"
      >
        <TextShimmer className={cn(msgReasoningTitle, msgReasoningShimmer)}>
          {reasoningHeading}
        </TextShimmer>
      </div>
    );
  }

  const displayText = normalizeFragmentedReasoning(snapshot.text);
  const markdown = { repo, sessionId, assetPaths, ownPrs };
  const html = renderMarkdown(displayText, markdown);
  // Always rendered, never raw source: the server cuts frames at block
  // boundaries, so what arrives here is markdown that stands on its own.
  return (
    /* .msg-streaming + .msg-body-assistant stay as hooks: the streaming caret
		   is a ::after on that pair, and the reduced-motion exception names it. */
    <div className={cn(msgRow, msgStreamingRow)}>
      <MarkdownBody
        className={msgBodyStreamingMarkdown}
        html={html}
        enhance={false}
        markdown={markdown}
      />
    </div>
  );
}
