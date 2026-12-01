import React from "react";
import * as stylex from "@stylexjs/stylex";
import { OpenAssetPathsProvider } from "../../lib/open-asset";
import { MessageLinkProvider } from "../../lib/message-link";
import { MessageCommentsSession } from "../../lib/message-comments";
import { media, motion } from "../../ui/tokens.stylex";
import { SessionTranscript } from "../SessionTranscript";
import {
  LiveSubagentsProvider,
  OpenAssetProvider,
  ToolPathRootsProvider,
} from "../ToolCallBlock";

type SessionTranscriptProps = React.ComponentProps<typeof SessionTranscript>;

type TranscriptViewProps = SessionTranscriptProps & {
  openSettlePending: boolean;
  assetPaths: readonly string[];
  toolPathRoots: React.ComponentProps<typeof ToolPathRootsProvider>["value"];
  liveSubagents: React.ComponentProps<typeof LiveSubagentsProvider>["value"];
  openAsset: (path: string) => void;
  /** Builds a link to one message; null offers no "Copy link". */
  messageLink: ((entryId: string) => string) | null;
  onRender: React.ProfilerOnRenderCallback;
};

/** The virtualized transcript and live stream tail with their shared contexts. */
export function TranscriptView({
  openSettlePending,
  assetPaths,
  toolPathRoots,
  liveSubagents,
  openAsset,
  messageLink,
  onRender,
  ...transcript
}: TranscriptViewProps) {
  return (
    <div {...stylex.props(styles.view, openSettlePending && styles.settling)}>
      <OpenAssetPathsProvider value={assetPaths}>
        <React.Profiler id="transcript" onRender={onRender}>
          <ToolPathRootsProvider value={toolPathRoots}>
            <LiveSubagentsProvider value={liveSubagents}>
              <OpenAssetProvider value={openAsset}>
                <MessageLinkProvider value={messageLink}>
                  <MessageCommentsSession value={transcript.sessionId}>
                    <SessionTranscript {...transcript} />
                  </MessageCommentsSession>
                </MessageLinkProvider>
              </OpenAssetProvider>
            </LiveSubagentsProvider>
          </ToolPathRootsProvider>
        </React.Profiler>
      </OpenAssetPathsProvider>
    </div>
  );
}

const styles = stylex.create({
  view: {
    width: "100%",
    flexShrink: 0,
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  settling: { opacity: 0 },
});
