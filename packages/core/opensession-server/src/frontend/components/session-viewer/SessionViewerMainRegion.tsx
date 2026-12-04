import { MenuLabel, PlainMenuItem } from "../../ui/menu";
import { FullPageFileDropOverlay } from "../FullPageFileDropOverlay";
import { FloatingPillButton } from "../../ui/floating-pill-button";
import type { TabStripPlacement } from "../../lib/split-tabs";
import { useSessionVoice } from "../../hooks/useSessionVoice";
import { useScrollEdge } from "../../hooks/useScrollEdge";
import { useComposerAutocompleteEnabled } from "../../hooks/useComposerAutocomplete";
import { composerCompleteApi } from "../../lib/api/composer-autocomplete";
import { SessionVoiceStatus } from "../SessionVoiceStatus";
import { SESSION_VOICE_STATUS } from "../../lib/session-voice-client";
import type { useSessionModelWorkflowController } from "../../hooks/useSessionModelWorkflowController";
import type {
  ComponentProps,
  CSSProperties,
  Dispatch,
  RefObject,
  SetStateAction,
} from "react";
import { useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { EmptyState, InlineAlert } from "../../ui/state";
import * as stylex from "@stylexjs/stylex";
import { sx, type Styles } from "../../ui/sx";
import {
  color,
  geometry,
  media,
  motion,
  space,
  stroke,
} from "../../ui/tokens.stylex";
import {
  floatingPillMarker,
  transcript,
  viewerScrim,
} from "../../lib/viewer.stylex";
import { AGENT_NAME } from "../../lib/brand";
import { withQuotes, type Quote } from "../../lib/quotes";
import { messageLink } from "../../lib/message-link";
import { runFailureText } from "../../lib/run-failure";
import { closeLightbox } from "../../lib/media-lightbox";
import {
  fetchFileMentions,
  fetchMentionSuggestions,
  fetchSkillMentions,
} from "../../lib/api";
import { fetchSlackChannels } from "../../lib/api/shipped-changes";
import { getCurrentUser } from "../UserPicker";
import { SessionPreviewSurface } from "../session/SessionPreviewSurface";
import { AssetsPanel } from "../AssetsPanel";
import { SandboxDesktopPane } from "../SandboxDesktopPane";
import { SubagentPane } from "../SubagentPane";
import { ConversationPane } from "../ConversationPane";
import { SlackChannelPane } from "../SlackChannelPane";
import { FeedWebPane } from "../FeedWebPane";
import { ShellPanel } from "../TerminalPanel";
import { PrPanel } from "../PrPanel";
import { QuoteSelection } from "../QuoteSelection";
import { StickyActivePrompt } from "../StickyActivePrompt";
import {
  ConversationLoading,
  BusyInline,
  TranscriptSyncing,
  WorkspaceWaiting,
} from "./busy-indicators";
import { LiveRunStatusContext, type LiveRunStatus } from "./live-run-status";
import { PhoneTopBarAction } from "../../ui/top-bar";
import { IconChevronLeft } from "../icons";
import { NextUnreadButton } from "../NextUnreadButton";
import { DeskEmptyState } from "../DeskEmptyState";
import { DeskLead } from "../DeskLead";
import { deskLatestExchange } from "../../lib/desk";
import { TranscriptView } from "../session/TranscriptView";
import { SessionSafetyNotice } from "../SessionSafetyNotice";
import { AskCard } from "../AskCard";
import { LocalFilesRequestCard } from "../LocalFilesRequestCard";
import { ForceMergeCard } from "../ForceMergeCard";
import { CredentialRegistrationCard } from "../CredentialRegistrationCard";
import { KeychainAskCard } from "../KeychainAskCard";
import {
  ShippedChangeComposer,
  SlackSentNotice,
  type SlackSent,
} from "../ShippedChangeComposer";
import { MessageRail } from "../MessageRail";
import { TranscriptFind } from "../TranscriptFind";
import { Tooltip } from "../../ui/tooltip";
import { ReplySuggestions } from "../ReplySuggestions";
import { SessionNextStepSlot } from "../SessionNextStep";
import { portalTargetFor } from "../../lib/portals";
import type { SidePanelPage } from "../../lib/side-panel-open";
import { TypingIndicator } from "../TypingIndicator";
import { Composer } from "../Composer";
import { SchedulePromptButton } from "../SchedulePrompt";
import { BrandMark } from "../BrandMark";
import { cn } from "../../ui/cn";
import { BrowserLoading } from "../BrowserPane";

import {
  IconArrowDown,
  IconArrowRight,
  IconArrowUp,
  IconChevronRight,
  IconEye,
} from "../icons";
import { TURN_SPACER } from "../../lib/app-shell-classes";
import {
  SUMMARY_STEP_ATTR,
  TRANSCRIPT_PILL_TOP,
  VIEWER_ACTION_ROW,
  VIEWER_ACTION_ROW_WITH_SCROLL,
  VIEWER_INPUT,
  VIEWER_MESSAGES,
  VIEWER_REVIEW_MAIN,
  VIEWER_REVIEW_MAIN_RELATIVE,
  VIEWER_REVIEW_MAIN_SAFE_TOP,
  VIEWER_SUGGESTIONS,
  viewerStyles,
} from "../../lib/session-viewer-classes";
import type { UnifiedSession } from "../../lib/types";
import type { SessionComments } from "../../lib/comment-threads";
import { InlineComments } from "../comments/InlineComments";
import { MessageCommentsPane } from "../comments/MessageCommentsPane";
import { CoordinatorMenuItems } from "../threads/CoordinatorMenuItems";
import { WorkspaceSettingsHost } from "../WorkspaceSettingsDialog";
import { anchorFromRange } from "../../lib/comment-anchor";
import { requestCommentDraft } from "../../lib/comment-draft";
import { toast as showToast } from "../../ui/toast";
import { ConnectFolderMenuItem } from "../LocalFoldersFlap";
import type { TypingPresence } from "../../lib/typing";
import type { SessionViewerProps } from "../../lib/session-viewer-bindings";
import type { QueueReceipt } from "../../lib/session-queue";
import type { FileAttachment } from "../../lib/images";
import type { QuickAction } from "../../lib/quick-actions";
import type { ReplySuggestion } from "../../lib/reply-suggestions";
import type { PrFocus } from "../../lib/pr-focus";
import type { PrReviewPage } from "../PrPanel";
import type { WorkspaceMediaItem } from "../../lib/api";
import type { useNavigation } from "../../hooks/useNavigation";
import { useLinkContextMenu } from "../LinkContextMenu";
import type { useSessionSocket } from "../../hooks/useSessionSocket";
import type { useSessionAssets } from "../AssetsPanel";
import type { useSessionRuntimeController } from "../../hooks/useSessionRuntimeController";
import type { useTranscriptHistoryController } from "../../hooks/useTranscriptHistoryController";
import type { useSessionComposerDraft } from "../../hooks/useSessionComposerController";

type Send = ReturnType<typeof useSessionSocket>["send"];
type Navigation = ReturnType<typeof useNavigation>;
type PreviewController = ReturnType<
  typeof useSessionRuntimeController
>["preview"];
type PreviewSurface = ComponentProps<typeof SessionPreviewSurface>["surface"];
type PreviewStatus = import("../../lib/api").PreviewStatus;
type ComposerProps = ComponentProps<typeof Composer>;
type TranscriptProps = ComponentProps<typeof TranscriptView>;
type PrPanelProps = ComponentProps<typeof PrPanel>;
type AssetFiles = ComponentProps<typeof AssetsPanel>["files"];
type SubagentStack = ComponentProps<typeof SubagentPane>["stack"];
type TranscriptEntries = TranscriptProps["entries"];
type LiveTurnStore = TranscriptProps["liveTurnStore"];
type ComposerPrefill = {
  seq: number;
  text: string;
  replace?: boolean;
  pastedTexts?: string[];
} | null;
type AskState =
  ComponentProps<typeof AskCard> extends {
    questions: infer Questions;
  }
    ? { questionId: string; questions: Questions } | null
    : never;
type SlackComposerDraft = {
  id: string;
  message: string;
  images: string[];
  channel?: string;
};

type BrowserTab = Pick<PreviewSurface, "kind"> & { url: string };

interface SurfaceRegion {
  showPortal: boolean;
  portalTarget: SessionViewerProps["viewTabs"]["portalTarget"];
  showDesktop: boolean;
  showStaging: boolean;
  staging: Extract<PreviewSurface, { kind: "staging" }>["deployment"];
  /** What the Browser tab shows: a link opened from the transcript, or the
   * PR's preview deployment. */
  browserTab: BrowserTab | null;
  shareLink: Extract<PreviewSurface, { kind: "staging" }>["shareLink"];
  showAssets: boolean;
  showTerminal: boolean;
  showReview: boolean;
  showConversation: boolean;
  showVideo: boolean;
  subagentOpen: boolean;
  conversationThreadId?: string | null;
  frameScope?: string;
}

interface PaneRegion {
  assetFiles: AssetFiles;
  refreshAssets: ComponentProps<typeof AssetsPanel>["refresh"];
  selectedAssetPath: ComponentProps<typeof AssetsPanel>["selectedPath"];
  setSelectedAssetPath: ComponentProps<typeof AssetsPanel>["onSelectPath"];
  navigation: Navigation;
  videoPanel: SessionViewerProps["viewTabs"]["videoPanel"];
  videoTitle: SessionViewerProps["viewTabs"]["videoTitle"];
  subagentStack: SubagentStack;
  openSubagent: ComponentProps<typeof SubagentPane>["onOpenSubagent"];
  onSubagentBack: SessionViewerProps["subagents"]["onSubagentBack"];
  nameSubagent: ComponentProps<typeof SubagentPane>["onLabel"];
  hasWorkspace: boolean;
  waitingForWorkspace: boolean;
  terminalTabOpen: boolean;
  previewStatus: PreviewStatus | null;
}

/** The phone keyboard is up (hooks/useAppDocumentInteractions). */
const KB_OPEN = ":is(body.kb-open *)";

const styles = stylex.create({
  /** The session column. `--session-under` is what the composer overlaps
   *  the transcript by, read by the transcript's bottom padding and by the
   *  scroll-to-bottom pill's offset. */
  sessionColumn: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    "--session-under": space.s16,
  },
  /** The span a floating pill rides in: the hover target for its glyph. */
  pillHost: { display: "inline-flex" },
  pillHostLive: { pointerEvents: "auto" },
  /** The glyph in a floating pill, nudged toward where the pill goes. */
  pillGlyph: {
    color: color.dim,
    transitionProperty: "transform, translate, scale, rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  pillGlyphDown: {
    translate: {
      default: null,
      [stylex.when.ancestor(":hover", floatingPillMarker)]: {
        default: null,
        [media.hover]: `0 ${stroke.hairline}`,
      },
    },
  },
  pillGlyphUp: {
    translate: {
      default: null,
      [stylex.when.ancestor(":hover", floatingPillMarker)]: {
        default: null,
        [media.hover]: `0 calc(-1 * ${stroke.hairline})`,
      },
    },
  },
  /** The phone scroll arrow when it floats alone over the transcript. */
  scrollFloat: {
    position: "absolute",
    bottom: transcript.scrollActionBottom,
    left: "50%",
    zIndex: 5,
  },
  /** With Next up the arrow rides in the lane beside it, and floats alone
   *  only while the keyboard hides that row. */
  scrollFloatBesideNext: {
    display: {
      default: "none",
      [media.phone]: { default: "none", [KB_OPEN]: "inline-flex" },
    },
  },
  /** Quick replies in the desktop grid's first track. */
  repliesInGrid: {
    gridColumnStart: { default: null, [media.desktop]: 1 },
    gridRowStart: { default: null, [media.desktop]: 1 },
    width: { default: null, [media.desktop]: "100%" },
  },
  /** Phone: quick replies span the stacked band. */
  repliesPhone: { width: "100%", flex: "none", alignSelf: "stretch" },
  /** The reading action, centred in the desktop grid's middle track. */
  scrollSlot: {
    pointerEvents: "auto",
    gridColumnStart: 2,
    gridRowStart: 1,
    flexShrink: 0,
    justifySelf: "center",
  },
  /** Next, at the desktop row's end. */
  nextSlot: {
    pointerEvents: "auto",
    gridColumnStart: 3,
    gridRowStart: 1,
    display: "flex",
    minWidth: 0,
    justifyContent: "flex-end",
    justifySelf: "end",
  },
  /** Phone: Next centred over the composer with the scroll arrow in a lane
   *  on its left; the matching right lane keeps the pill centred whether or
   *  not the arrow is up. The keyboard hides the row. */
  phoneActions: {
    display: {
      default: "grid",
      [media.phone]: { default: "grid", [KB_OPEN]: "none" },
    },
    width: "100%",
    gridTemplateColumns: transcript.phoneActionColumns,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
  },
  phoneScrollSlot: {
    pointerEvents: "auto",
    gridColumnStart: 1,
    gridRowStart: 1,
    justifySelf: "center",
  },
  phoneNextSlot: {
    pointerEvents: "auto",
    gridColumnStart: 2,
    gridRowStart: 1,
    display: "flex",
    minWidth: 0,
    justifyContent: "center",
  },
  /** The soft edge under the bar: an eased page-colour fade. */
  topFadeScrim: { backgroundImage: viewerScrim.toTop },
  /** A soft edge under the bar once the transcript scrolls
   *  (`data-scrolled`, useScrollEdge). It stops short of the scrollbar. */
  topFade: {
    pointerEvents: "none",
    position: "absolute",
    left: 0,
    right: space.s14,
    top: 0,
    zIndex: 1,
    height: space.s24,
    opacity: { default: 0, ":is([data-scrolled])": 1 },
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    display: { default: null, [media.phone]: "none" },
  },
  findScope: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: "1",
    flexDirection: "column",
  },
  fill: { minHeight: "100%" },
  // On the transcript's reading column, like the turns around it.
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.sessionColumn,
  },
  // As wide as the composer it sits on, not the whole pane.
  forkNotice: {
    marginInline: "auto",
    marginBottom: space.s8,
    width: "100%",
    maxWidth: geometry.sessionColumnPadded,
  },
  typing: {
    marginInline: "auto",
    marginBottom: space.s4,
    width: "100%",
    maxWidth: geometry.sessionColumnPadded,
    paddingInline: space.s20,
  },
  hidden: { display: "none" },
});

export interface ReviewRegion {
  openPr: PrPanelProps["onOpenPr"];
  allSessions: SessionViewerProps["workspace"]["allSessions"];
  workspaceSessions: SessionViewerProps["workspace"]["workspaceSessions"];
  reviewSessionActionTarget: PrPanelProps["sessionActionTarget"];
  connected: boolean;
  isBusy: boolean;
  noEngine: boolean;
  openCurrentWorkspace: PrPanelProps["onOpenSession"];
  /** Review's "New session": a session sharing this workspace. */
  openNewSession?: (mode: "share") => Promise<void> | void;
  setComposerPrefill: Dispatch<SetStateAction<ComposerPrefill>>;
  panelReviewRepos: PrPanelProps["repos"];
  discoveredPrs: PrPanelProps["discoveredPrs"];
  reviewFocus: PrFocus | undefined;
  reviewPage: PrReviewPage;
  setReviewPage: Dispatch<SetStateAction<PrReviewPage>>;
}

interface TranscriptState {
  loading: boolean;
  entries: TranscriptEntries;
  hasLiveConversation: boolean;
  inlineRunFailure: UnifiedSession["lastRunError"] | null | undefined;
  openSettlePending: boolean;
  optimisticTranscriptEntries: TranscriptProps["optimisticEntries"];
  pendingTranscriptDeliveryIds: TranscriptProps["pendingDeliveryIds"];
  transcriptIndex: TranscriptProps["transcriptIndex"] | null;
  transcriptRangeRetryGeneration: TranscriptProps["transcriptRangeRetryGeneration"];
  isBusy: boolean;
  shouldMaintainEnd: TranscriptProps["shouldMaintainEnd"];
  reviewResult: TranscriptProps["reviewResult"];
  /** Every comment thread on the session, and the team notes among them
   *  (threads with no passage) that the timeline interleaves. */
  comments: SessionComments;
  safety: ComponentProps<typeof SessionSafetyNotice>["safety"] | undefined;
}

interface TranscriptContent {
  assetPaths: TranscriptProps["assetPaths"];
  toolPathRoots: TranscriptProps["toolPathRoots"];
  liveSubagents: TranscriptProps["liveSubagents"];
  liveTurnStore: LiveTurnStore;
  sentMessages: ComponentProps<typeof MessageRail>["messages"];
  shippedChangeShare: TranscriptProps["slackShare"];
  ask: AskState;
  busySince: ComponentProps<typeof BusyInline>["since"];
  stopRequestedAt: ComponentProps<typeof BusyInline>["stoppingSince"];
  /** A new session's environment is still being prepared. Sends join the
   *  conversation right away instead of queueing behind the opening turn. */
  workspacePreparing: boolean;
  transcriptIndexExpected: boolean;
  historyTruncated: boolean;
  atTop: boolean;
  /** Older rows are on the wire: a legacy page walk or indexed ranges. */
  loadingHistory: boolean;
  /** Cached entries are on screen while the watch handshake catches them up. */
  syncing: boolean;
}

interface TranscriptActions {
  openAssetFromTranscript: TranscriptProps["openAsset"];
  onTranscriptRender: TranscriptProps["onRender"];
  loadTranscriptRanges: TranscriptProps["onLoadTranscriptRanges"];
  onVisibleRangesSettled: TranscriptProps["onVisibleRangesSettled"];
  relayout: TranscriptProps["onLayout"];
  editSentMessageInComposer: TranscriptProps["onEditMessage"];
  continueAfterFailure: NonNullable<TranscriptProps["onContinue"]>;
  continuePausedSession: ComponentProps<
    typeof SessionSafetyNotice
  >["onContinue"];
  repairSafetyPause: NonNullable<
    ComponentProps<typeof SessionSafetyNotice>["onRepair"]
  >;
  handleFork: NonNullable<TranscriptProps["onFork"]>;
  handleMessagesScroll: ComponentProps<"div">["onScroll"];
  handleMessagesClick: ComponentProps<"div">["onClick"];
  cancelIndexAnchorHold: () => void;
  scrollToLatest: (behavior: ScrollBehavior) => void;
  loadAllHistory: () => void;
}

interface TranscriptInteraction {
  messagesRef: RefObject<HTMLDivElement | null>;
  setMessagesRef: (node: HTMLDivElement | null) => void;
  spacerRef: RefObject<HTMLDivElement | null>;
  tailActionNeedsLayoutScrollRef: RefObject<boolean>;
  fileDragActive: boolean;
  canForkSession: boolean;
  typingPresence: TypingPresence;
  setQuote: Dispatch<SetStateAction<Quote | null>>;
  focusComposerForQuote: () => HTMLTextAreaElement | null;
}

interface SlackRegion {
  slackComposer: SlackComposerDraft | null;
  slackComposerStatus: ComponentProps<typeof ShippedChangeComposer>["status"];
  slackComposerReconnect: boolean;
  sendComposedSlackMessage: ComponentProps<
    typeof ShippedChangeComposer
  >["onShare"];
  reconnectComposedSlack: ComponentProps<
    typeof ShippedChangeComposer
  >["onReconnectSlack"];
  cancelComposedSlackMessage: ComponentProps<
    typeof ShippedChangeComposer
  >["onCancel"];
  slackComposerSent: SlackSent | null;
  handleOpenSlackComposer: () => void | Promise<void>;
  undoComposedSlackMessage: (sent: SlackSent) => void | Promise<void>;
}

/** What the next-step row needs from the viewer to act: archive, and open
 *  the Changes page or the PR in Review. */
interface NextStepActions {
  onArchive?: () => void;
  openActivePanel: (page?: SidePanelPage) => void;
  focusPrInReview: (
    ref?: { repo: string; branch: string },
    view?: "checks",
  ) => void;
  refreshTick?: number;
  openAssets?: () => void;
}

interface ActionBandRegion {
  actionBand: boolean;
  quickReplies: boolean;
  nextAction: boolean;
  scrollAction: boolean;
  isPhone: boolean;
  replySuggestions: ReplySuggestion[];
  quickActions?: QuickAction[];
  pickReplySuggestion: (text: string) => void;
  prediction: string | null;
  transcriptDownKeys: string[] | null;
  /** The session's next step at the front of the reply row, where the
   *  session has repo work to act on. It reports whether it drew anything,
   *  which is what the transcript clears room for. */
  nextStep: NextStepActions | null;
  nextStepShown: boolean;
  onNextStepShown: (shown: boolean) => void;
}

interface ComposerState {
  forkFrom: ReturnType<typeof useSessionComposerDraft>["fork"]["forkFrom"];
  composerResetSeq: number | undefined;
  draftKey: string;
  images: string[];
  files: FileAttachment[];
  uploadStaging: ComposerProps["config"]["staging"];
  focused: boolean;
  voiceReady: boolean;
  quote: Quote | null;
  promoting: boolean;
  isAsk: boolean;
}

/** Standing context every turn carries: the pinned goal and pstack mode. */
interface ComposerStanding {
  goal: string | null;
  pstackMode: boolean;
}

interface ComposerConfiguration {
  stopRequestedAt: number | null;
  stopRequest: number;
  escStopRequest: number;
  composerPrefill: ComposerProps["config"]["prefill"];
  models: ComposerProps["config"]["models"];
  defaultModel: string;
  model: string;
  runPreferences: ReturnType<
    typeof useSessionModelWorkflowController
  >["model"]["runPreferences"];
  accounts: NonNullable<ComposerProps["config"]["accounts"]>;
  accountId: string;
  standing: ComposerStanding;
  usage: ComposerProps["config"]["usage"];
  composerRef: RefObject<HTMLTextAreaElement | null>;
  noteMode: boolean;
  attachedComposer: ComposerProps["attached"];
}

interface ComposerActions {
  setTyping: SessionViewerProps["composer"]["setTyping"];
  setForkFrom: ReturnType<
    typeof useSessionComposerDraft
  >["fork"]["setForkFrom"];
  handleSend: ComposerProps["onTyping"] extends never
    ? never
    : ComposerProps["actions"]["onSend"];
  setImages: ComposerProps["actions"]["onImagesChange"];
  setFiles: ComposerProps["actions"]["onFilesChange"];
  addSessionAttachments: ComposerProps["actions"]["onAddAttachments"];
  cancelPendingImage: ComposerProps["actions"]["onRemovePendingImage"];
  cancelPendingFile: ComposerProps["actions"]["onRemovePendingFile"];
  clearQuote: () => void;
  handlePromote: (close?: () => void) => void | Promise<void>;
  setNoteMode: ComposerProps["actions"]["onNoteModeChange"];
  handleCancel: ComposerProps["actions"]["onStop"];
  handleModelChange: ComposerProps["actions"]["onModelChange"];
}

interface ComposerMoreActions {
  handleAccountChange: NonNullable<ComposerProps["actions"]["onAccountChange"]>;
  handleSetGoal: NonNullable<ComposerProps["actions"]["onSetGoal"]>;
  handlePstackModeChange: NonNullable<
    ComposerProps["actions"]["onPstackModeChange"]
  >;
}

interface LayoutRegion {
  actionClearance?: string;
  summaryStep: number;
  summaryStepStyle?: CSSProperties;
  summaryVisible: boolean;
  tabStripVisible: TabStripPlacement | undefined;
  setViewerInput: (node: HTMLDivElement | null) => void;
  leaveLatest: ComponentProps<typeof MessageRail>["leaveLatest"];
}

interface TranscriptRegion {
  state: TranscriptState;
  content: TranscriptContent;
  actions: TranscriptActions;
  interaction: TranscriptInteraction;
}

interface ComposerRegion {
  state: ComposerState;
  configuration: ComposerConfiguration;
  actions: ComposerActions;
  moreActions: ComposerMoreActions;
}

interface SessionViewerMainRegionProps {
  session: UnifiedSession;
  surfaces: SurfaceRegion;
  panes: PaneRegion;
  review: ReviewRegion;
  transcript: TranscriptRegion;
  slack: SlackRegion;
  actionBand: ActionBandRegion;
  composer: ComposerRegion;
  layout: LayoutRegion;
  send: Send;
  canRepairSafety: boolean;
}

export function SessionViewerMainRegion({
  session,
  surfaces,
  panes,
  review,
  transcript,
  slack,
  actionBand,
  composer,
  layout,
  send,
  canRepairSafety,
}: SessionViewerMainRegionProps) {
  const {
    showPortal,
    portalTarget,
    showDesktop,
    showStaging,
    staging,
    browserTab,
    shareLink,
    showAssets,
    showTerminal,
    showReview,
    showConversation,
    showVideo,
    subagentOpen,
    conversationThreadId,
    frameScope,
  } = surfaces;
  const {
    assetFiles,
    refreshAssets,
    selectedAssetPath,
    setSelectedAssetPath,
    navigation,
    videoPanel,
    videoTitle,
    subagentStack,
    openSubagent,
    onSubagentBack,
    nameSubagent,
    hasWorkspace,
    waitingForWorkspace,
    terminalTabOpen,
    previewStatus,
  } = panes;
  const linkMenu = useLinkContextMenu(navigation.openBrowser);
  const {
    openPr,
    allSessions,
    workspaceSessions,
    reviewSessionActionTarget,
    connected,
    isBusy,
    noEngine,
    openCurrentWorkspace,
    openNewSession,
    setComposerPrefill,
    panelReviewRepos,
    discoveredPrs,
    reviewFocus,
    reviewPage,
    setReviewPage,
  } = review;
  const {
    loading,
    entries,
    hasLiveConversation,
    inlineRunFailure,
    openSettlePending,
    optimisticTranscriptEntries,
    pendingTranscriptDeliveryIds,
    transcriptIndex,
    transcriptRangeRetryGeneration,
    shouldMaintainEnd,
    reviewResult,
    comments: { threads, notes },
    safety,
  } = transcript.state;
  const {
    assetPaths,
    toolPathRoots,
    liveSubagents,
    liveTurnStore,
    sentMessages,
    shippedChangeShare,
    ask,
    busySince,
    stopRequestedAt,
    workspacePreparing,
    transcriptIndexExpected,
    historyTruncated,
    atTop,
    loadingHistory,
    syncing,
  } = transcript.content;
  const liveRunStatus = useMemo<LiveRunStatus>(
    () => ({
      store: liveTurnStore,
      since: isBusy ? busySince : null,
      stoppingSince: stopRequestedAt,
    }),
    [liveTurnStore, isBusy, busySince, stopRequestedAt],
  );
  const {
    openAssetFromTranscript,
    onTranscriptRender,
    loadTranscriptRanges,
    onVisibleRangesSettled,
    relayout,
    editSentMessageInComposer,
    continueAfterFailure,
    continuePausedSession,
    repairSafetyPause,
    handleFork,
    handleMessagesScroll,
    handleMessagesClick,
    cancelIndexAnchorHold,
    scrollToLatest,
    loadAllHistory,
  } = transcript.actions;
  const {
    messagesRef,
    setMessagesRef,
    spacerRef,
    tailActionNeedsLayoutScrollRef,
    fileDragActive,
    canForkSession,
    typingPresence,
    setQuote,
    focusComposerForQuote,
  } = transcript.interaction;
  const {
    slackComposer,
    slackComposerStatus,
    slackComposerReconnect,
    sendComposedSlackMessage,
    reconnectComposedSlack,
    cancelComposedSlackMessage,
    slackComposerSent,
    handleOpenSlackComposer,
    undoComposedSlackMessage,
  } = slack;
  const {
    actionBand: hasActionBand,
    quickReplies,
    nextAction,
    scrollAction: scrollReady,
    isPhone,
    replySuggestions,
    quickActions,
    pickReplySuggestion,
    prediction,
    transcriptDownKeys,
    nextStep,
    nextStepShown,
    onNextStepShown,
  } = actionBand;
  const scrollAction = scrollReady;
  const {
    forkFrom,
    composerResetSeq,
    draftKey,
    images,
    files,
    uploadStaging,
    focused,
    quote,
    promoting,
    isAsk,
  } = composer.state;
  // The next step answers a finished turn like the replies do, so it steps
  // aside for an ask card (which carries its own choices) and a fork.
  const leadRow = !!nextStep && !ask && !forkFrom;
  const replyRow = quickReplies || (leadRow && nextStepShown);
  const {
    stopRequestedAt: composerStopRequestedAt,
    stopRequest,
    escStopRequest,
    composerPrefill,
    models,
    defaultModel,
    model,
    runPreferences,
    accounts,
    accountId,
    standing,
    usage,
    composerRef,
    noteMode,
    attachedComposer,
  } = composer.configuration;
  const {
    effort,
    setEffort,
    speed,
    setSpeed,
    autoFallback,
    changeAutoFallback,
  } = runPreferences;
  const {
    setTyping,
    setForkFrom,
    handleSend,
    setImages,
    setFiles,
    addSessionAttachments,
    cancelPendingImage,
    cancelPendingFile,
    clearQuote,
    handlePromote,
    setNoteMode,
    handleCancel,
    handleModelChange,
  } = composer.actions;
  const { handleAccountChange, handleSetGoal, handlePstackModeChange } =
    composer.moreActions;
  const {
    actionClearance,
    summaryStep,
    summaryStepStyle,
    summaryVisible,
    tabStripVisible,
    setViewerInput,
    leaveLatest,
  } = layout;

  const voiceAvailable =
    !noEngine &&
    !noteMode &&
    !forkFrom &&
    !session.archived &&
    (session.source === "opensession" || session.source === "slack");
  const chatVisible =
    !showPortal &&
    !showDesktop &&
    !showStaging &&
    !showAssets &&
    !subagentOpen &&
    !(showConversation && conversationThreadId) &&
    !showReview &&
    !showVideo &&
    !showTerminal;
  const autocompleteEnabled = useComposerAutocompleteEnabled();
  const [topFade, setTopFade] = useState<HTMLDivElement | null>(null);
  // The Desk shows its latest exchange under the board; older turns are
  // compacted out of its context and stay one click away (lib/desk).
  const [deskShowAll, setDeskShowAll] = useState(false);
  const deskExchange =
    session.desk && !deskShowAll
      ? deskLatestExchange(entries, transcriptIndex ?? undefined)
      : {
          entries,
          index: transcriptIndex ?? undefined,
          trimmed: false,
        };
  useScrollEdge(topFade, ".viewer-messages");
  const sessionWorkspaceId = session.workspaceId;
  const linkToMessage = (entryId: string) =>
    messageLink({ id: session.id, workspaceId: sessionWorkspaceId }, entryId);
  const voice = useSessionVoice({
    sessionId: session.id,
    title: session.title,
    enabled:
      voiceAvailable &&
      focused &&
      composer.state.voiceReady &&
      !safety &&
      chatVisible,
    busy: isBusy,
    entries,
  });

  // The slot places the circle (and, in the phone lane beside Next up,
  // grows it to the lane's 44px); the circle's look is the primitive's.
  const scrollToBottom = (place?: Styles, touch = false) => (
    <Tooltip
      label="Scroll to the bottom"
      shortcut={transcriptDownKeys ?? undefined}
    >
      <span {...stylex.props(floatingPillMarker, styles.pillHost, place)}>
        <FloatingPillButton
          kind="icon"
          // A 44px touch target in the phone lane.
          touch={touch}
          aria-label="Scroll to the bottom"
          onClick={() => {
            cancelIndexAnchorHold();
            scrollToLatest("auto");
          }}
        >
          <IconArrowDown
            size={20}
            {...stylex.props(styles.pillGlyph, styles.pillGlyphDown)}
            aria-hidden
          />
        </FloatingPillButton>
      </span>
    </Tooltip>
  );

  return (
    <>
      <div
        /* The last class is what the floating action band covers, paid for
					   by the transcript's bottom padding and by the scroll-to-bottom
					   pill's offset. Set here so both read one value. */
        className={cn(
          stylex.props(styles.sessionColumn).className,
          actionClearance,
        )}
      >
        {showPortal && portalTarget ? (
          <SessionPreviewSurface
            surface={{ kind: "portal", target: portalTarget }}
            frameScope={frameScope}
            commentSessionId={session.id}
          />
        ) : showDesktop ? (
          // The Sandbox desktop, full-width like a Portal. Mounted only while
          // in front: the pane mints a one-viewer URL each time it opens.
          <div className={VIEWER_REVIEW_MAIN}>
            <SandboxDesktopPane sessionId={session.id} />
          </div>
        ) : showStaging && browserTab?.kind === "browser" ? (
          <SessionPreviewSurface
            surface={{ kind: "browser", url: browserTab.url }}
            frameScope={frameScope}
            commentSessionId={session.id}
          />
        ) : showStaging && browserTab ? (
          <SessionPreviewSurface
            surface={{
              kind: "staging",
              deployment: staging,
              url: browserTab.url,
              shareLink,
            }}
            frameScope={frameScope}
            commentSessionId={session.id}
          />
        ) : showStaging ? (
          // The Browser tab is in front but its page is not known yet: the PR's
          // preview is still loading. Hold the tab's place rather than show the
          // chat under it; the tab closes itself if no preview turns up.
          <div className={VIEWER_REVIEW_MAIN_RELATIVE}>
            <BrowserLoading name="Browser" />
          </div>
        ) : showAssets ? (
          // The session's scratch assets, full-width (same component
          // the Info panel's Assets button opens). AssetsPanel is
          // `h-full`, so the flex-column viewer-review-main gives it
          // height exactly like the Review PrPanel.
          <div className={VIEWER_REVIEW_MAIN}>
            <AssetsPanel
              sessionId={session.id}
              files={assetFiles}
              refresh={refreshAssets}
              selectedPath={selectedAssetPath}
              onSelectPath={setSelectedAssetPath}
              onOpenNewSession={navigation.openPrefilledSession}
            />
          </div>
        ) : subagentOpen ? (
          // A sub-agent's conversation, full-width like Review — it reads
          // as a conversation, so it gets the session column instead of being
          // squeezed into the right sidebar. Nested Task calls push onto
          // the same tab's breadcrumb.
          <div className={VIEWER_REVIEW_MAIN}>
            <SubagentPane
              sessionId={session.id}
              stack={subagentStack}
              onOpenSubagent={openSubagent}
              onBack={() => onSubagentBack?.(session.id)}
              onLabel={nameSubagent}
            />
          </div>
        ) : showConversation && conversationThreadId ? (
          // The workspace's Plain ticket thread, full-width — same
          // ConversationPane the session-less workspace route renders, so
          // the session stays mounted underneath exactly like Review.
          <div className={VIEWER_REVIEW_MAIN}>
            <ConversationPane
              threadId={conversationThreadId}
              onOpenSession={() => {}}
              hideTriage
            />
          </div>
        ) : showVideo && videoPanel ? (
          // The workspace's feed panel: a web embed or a custom
          // component (Slack channel Conversation) via the panel
          // registry (the feeds design).
          <div className={VIEWER_REVIEW_MAIN}>
            {videoPanel.component === "slack-channel" ? (
              <SlackChannelPane channelId={videoPanel.refId} />
            ) : (
              <FeedWebPane panel={videoPanel} title={videoTitle || undefined} />
            )}
          </div>
        ) : showTerminal ? (
          // Nothing here on purpose: the shells are mounted once below,
          // outside this chain, so switching tabs doesn't kill their PTYs.
          // This branch only stops the transcript rendering under them.
          waitingForWorkspace ? (
            <div className={VIEWER_REVIEW_MAIN}>
              <WorkspaceWaiting detail="This takes a moment." />
            </div>
          ) : null
        ) : showReview && hasWorkspace ? (
          <div
            className={
              isPhone && !tabStripVisible
                ? VIEWER_REVIEW_MAIN_SAFE_TOP
                : VIEWER_REVIEW_MAIN
            }
          >
            <PrPanel
              onOpenPr={openPr}
              sessionId={session.id}
              sessions={allSessions || workspaceSessions || []}
              onStartSession={
                openNewSession ? () => void openNewSession("share") : undefined
              }
              sessionActionTarget={
                isPhone ? undefined : reviewSessionActionTarget
              }
              editGate={connected && !isBusy && !noEngine}
              onOpenSession={openCurrentWorkspace}
              openSessionLabel="Back to session"
              onAddToInput={(text) =>
                setComposerPrefill((p) => ({
                  seq: (p?.seq ?? 0) + 1,
                  text,
                }))
              }
              repos={panelReviewRepos}
              linkedPrs={session.linkedPrs}
              discoveredPrs={discoveredPrs}
              prRefs={session.prs}
              focusTarget={reviewFocus}
              linkable
              walkthrough={session.walkthrough}
              page={reviewPage}
              onPageChange={setReviewPage}
              flushToolbarTop={!tabStripVisible}
              phoneNavigation={
                openCurrentWorkspace ? (
                  <PhoneTopBarAction
                    onClick={openCurrentWorkspace}
                    aria-label="Back to session"
                    icon={<IconChevronLeft size={22} />}
                  />
                ) : undefined
              }
            />
          </div>
        ) : (
          // data-session-find-scope: where ⌘F means "find in this session"
          // (TranscriptFind). Focus anywhere else keeps the browser's find.
          <div {...stylex.props(styles.findScope)} data-session-find-scope>
            <FullPageFileDropOverlay active={fileDragActive} />
            {/* The step lives here rather than on the scroller alone, so the
					    pills floating beside it inherit it too and stay on the reading
					    column instead of the middle of the pane. */}
            <div {...stylex.props(styles.findScope)} style={summaryStepStyle}>
              {/* Selecting transcript text offers actions without changing either
						    composer until the person chooses where to use it. */}
              {linkMenu.element}
              <QuoteSelection
                containerRef={messagesRef}
                disabled={noEngine}
                quote={quote}
                onQuote={setQuote}
                onStartNewChat={(selection) =>
                  navigation.startNewChat(session, withQuotes([selection], ""))
                }
                onClear={clearQuote}
                onInputIntent={focusComposerForQuote}
                onComment={(range) => {
                  const anchor = anchorFromRange(range);
                  if (!anchor) {
                    showToast("Select text inside one message to comment");
                    return false;
                  }
                  requestCommentDraft(session.id, { anchor, range });
                  return true;
                }}
              />
              <div
                ref={setTopFade}
                {...stylex.props(styles.topFade, styles.topFadeScrim)}
                aria-hidden
              />
              <StickyActivePrompt
                containerRef={messagesRef}
                entries={entries}
                sessionId={session.id}
              />
              <div
                className={VIEWER_MESSAGES}
                // The open card and the reading column share the pane, so the
                // messages take a visible step left instead of staying under
                // the card's side of the composition.
                {...{ [SUMMARY_STEP_ATTR]: summaryStep > 0 || undefined }}
                ref={setMessagesRef}
                data-lightbox-session-id={session.id}
                onScroll={handleMessagesScroll}
                onClick={handleMessagesClick}
                onContextMenu={linkMenu.onContextMenu}
              >
                {/* The outgoing loading canvas owns min-h-full. Waiting for its
							    short fade before mounting transcript rows prevents both surfaces
							    occupying the phone scroller for one frame and pushing a just-sent
							    message from the composer edge to the top. A new session's
							    workspace setup has no canvas of its own: the opening message
							    is already the first bubble and the busy row sits under it. */}
                <AnimatePresence initial={false} mode="wait">
                  {loading ? (
                    <ConversationLoading key="conversation-loading" />
                  ) : entries.length === 0 &&
                    !hasLiveConversation &&
                    !inlineRunFailure &&
                    !session.transcriptPath ? (
                    // A fresh session with no run yet is just an empty conversation —
                    // blank canvas, the composer below is the UI. Only a session
                    // that *ran*, has no transcript file, and has nothing in flight
                    // gets the notice: the first turn of a just-created session
                    // flips `ran` the moment it starts, seconds before its first
                    // entry lands, so a live conversation reads as "no transcript"
                    // unless it wins here. A session with anything live falls
                    // through to the transcript below, which is where the sent
                    // bubble and the streaming reply render.
                    session.ran ? (
                      <EmptyState>
                        No transcript available for this session
                      </EmptyState>
                    ) : session.desk ? (
                      <DeskLead refreshKey={isBusy}>
                        <DeskEmptyState
                          onPick={(text) =>
                            setComposerPrefill((p) => ({
                              seq: (p?.seq ?? 0) + 1,
                              text,
                              replace: true,
                            }))
                          }
                        />
                      </DeskLead>
                    ) : (
                      // The composer below is the whole UI of a fresh session.
                      // The agent learns the workspace's other sessions on its
                      // own (server workspace-siblings.ts), so nothing to pick.
                      <div {...stylex.props(styles.fill)} />
                    )
                  ) : entries.length === 0 &&
                    !hasLiveConversation &&
                    !inlineRunFailure ? (
                    <EmptyState>Empty transcript</EmptyState>
                  ) : (
                    <LiveRunStatusContext.Provider value={liveRunStatus}>
                      {session.desk && (
                        <DeskLead
                          refreshKey={isBusy}
                          history={
                            deskExchange.trimmed || deskShowAll
                              ? {
                                  showing: deskShowAll,
                                  onToggle: () => setDeskShowAll((on) => !on),
                                }
                              : undefined
                          }
                        />
                      )}
                      <TranscriptView
                        openSettlePending={openSettlePending}
                        assetPaths={assetPaths}
                        toolPathRoots={toolPathRoots}
                        liveSubagents={liveSubagents}
                        openAsset={openAssetFromTranscript}
                        messageLink={linkToMessage}
                        onRender={onTranscriptRender}
                        entries={deskExchange.entries}
                        optimisticEntries={optimisticTranscriptEntries}
                        pendingDeliveryIds={pendingTranscriptDeliveryIds}
                        transcriptIndex={deskExchange.index}
                        historyLoading={loadingHistory}
                        transcriptRangeRetryGeneration={
                          transcriptRangeRetryGeneration
                        }
                        onLoadTranscriptRanges={loadTranscriptRanges}
                        onVisibleRangesSettled={onVisibleRangesSettled}
                        live={isBusy}
                        sessionId={session.id}
                        liveTurnStore={liveTurnStore}
                        shouldMaintainEnd={shouldMaintainEnd}
                        onLayout={relayout}
                        reviewResult={reviewResult}
                        onEditMessage={editSentMessageInComposer}
                        onDeletePendingMessage={(entryId) =>
                          send({
                            type: "delete_queued_prompt",
                            sessionId: session.id,
                            entryId,
                          })
                        }
                        onEditPendingMessage={(entryId) =>
                          send({
                            type: "take_queued_prompt",
                            sessionId: session.id,
                            queueId: entryId,
                            entryId,
                          })
                        }
                        // Same gate the composer sends under: a busy session
                        // is already continuing, and one you cannot type into
                        // must not offer a button that types for you.
                        onContinue={
                          connected && !isBusy && !noEngine
                            ? continueAfterFailure
                            : undefined
                        }
                        notes={notes}
                        slackShare={shippedChangeShare}
                        onFork={canForkSession ? handleFork : undefined}
                        onOpenSubagent={openSubagent}
                        // For automation-owned sessions (e.g. a GitHub PR run), the
                        // automation never *types* a user turn — humans steer them.
                        // So don't credit un-attributed turns to the automation
                        // ("GitHub (automation)"); leave the owner unset so they read
                        // as "You" (explicit [Name] steers still show the teammate).
                        owner={
                          session.automation
                            ? undefined
                            : session.startedBy || undefined
                        }
                      />
                    </LiveRunStatusContext.Provider>
                  )}
                </AnimatePresence>

                {safety && (
                  <SessionSafetyNotice
                    safety={safety}
                    onContinue={continuePausedSession}
                    onRepair={canRepairSafety ? repairSafetyPause : undefined}
                  />
                )}

                {/* The failure belongs after the conversation it ended. Shown
                    under the loading ghosts, it reads as all the session has. */}
                {inlineRunFailure && !loading && (
                  <InlineAlert
                    title="Run failed"
                    {...stylex.props(styles.column)}
                  >
                    {runFailureText(inlineRunFailure.message)}
                  </InlineAlert>
                )}

                <AnimatePresence initial={false}>
                  {isBusy && (
                    <BusyInline
                      key="busy"
                      since={busySince}
                      stoppingSince={stopRequestedAt}
                      liveTurnStore={liveTurnStore}
                      onLayout={relayout}
                    />
                  )}
                </AnimatePresence>

                {ask && (
                  <AskCard
                    key={ask.questionId}
                    questions={ask.questions}
                    active={focused}
                    onAnswer={(answers) => {
                      tailActionNeedsLayoutScrollRef.current = true;
                      send({
                        type: "answer_question",
                        sessionId: session.id,
                        questionId: ask.questionId,
                        answers,
                      });
                      // Answering is explicit intent to watch the resumed
                      // turn, even if the ask was only partly in view.
                      cancelIndexAnchorHold();
                      scrollToLatest("auto");
                    }}
                    onDismiss={() => {
                      // Null is the protocol's dismissal. The server answers
                      // with ask_resolved, even for a stale card it no longer
                      // holds, which clears it on every open client.
                      send({
                        type: "answer_question",
                        sessionId: session.id,
                        questionId: ask.questionId,
                        answers: null,
                      });
                    }}
                  />
                )}

                <LocalFilesRequestCard sessionId={session.id} />

                <CredentialRegistrationCard sessionId={session.id} />

                <KeychainAskCard sessionId={session.id} />

                <ForceMergeCard sessionId={session.id} />

                {slackComposer && (
                  <ShippedChangeComposer
                    key={slackComposer.id}
                    sessionId={session.id}
                    defaultMessage={slackComposer.message}
                    initialScreenshots={slackComposer.images}
                    defaultChannel={slackComposer.channel}
                    draftId={slackComposer.id}
                    status={slackComposerStatus}
                    reconnectRequired={slackComposerReconnect}
                    loadChannels={() => fetchSlackChannels(session.id)}
                    onShare={sendComposedSlackMessage}
                    onReconnectSlack={reconnectComposedSlack}
                    onCancel={cancelComposedSlackMessage}
                  />
                )}

                {!slackComposer && slackComposerSent && (
                  <SlackSentNotice
                    {...slackComposerSent}
                    onSendAnother={handleOpenSlackComposer}
                    onUndo={
                      slackComposerSent.channelId && slackComposerSent.ts
                        ? () => undoComposedSlackMessage(slackComposerSent)
                        : undefined
                    }
                  />
                )}

                {/* Reserves room so a freshly-sent turn can sit near the top while its
                reply streams into the space below; sized by the scroll hook. */}
                <div
                  ref={spacerRef}
                  className={TURN_SPACER}
                  aria-hidden="true"
                />
              </div>

              {/* Comment highlights, margin cards and the comments list. A
							    sibling of the scroller for the same reason as the rail. */}
              {!loading && (
                <InlineComments
                  key={session.id}
                  sessionId={session.id}
                  threads={threads}
                  containerRef={messagesRef}
                  isPhone={isPhone}
                />
              )}
              <WorkspaceSettingsHost />
              {/* Comments on a whole message (its hover Comment action). */}
              {!loading && (
                <MessageCommentsPane
                  sessionId={session.id}
                  threads={threads}
                  containerRef={messagesRef}
                  isPhone={isPhone}
                />
              )}

              {/* Sibling of the scroller, not a child: a press on the rail
							    must never reach the transcript container, whose scroll hook
							    reads one in the scrollbar strip as "the reader took over". */}
              {!loading && (
                <MessageRail
                  messages={sentMessages}
                  containerRef={messagesRef}
                  leaveLatest={leaveLatest}
                />
              )}

              {!loading && (
                <TranscriptFind
                  focused={focused}
                  entries={entries}
                  containerRef={messagesRef}
                  leaveLatest={leaveLatest}
                  besideSummary={summaryVisible}
                  onLoadAll={
                    !transcriptIndexExpected &&
                    historyTruncated &&
                    !loadingHistory
                      ? loadAllHistory
                      : undefined
                  }
                />
              )}

              {/* The action belongs to the transcript head. While it loads, the
                session-context slot reports the request without adding a row. */}
              {!transcriptIndexExpected &&
                historyTruncated &&
                atTop &&
                !loadingHistory && (
                  <div className={TRANSCRIPT_PILL_TOP}>
                    <span
                      {...stylex.props(
                        floatingPillMarker,
                        styles.pillHost,
                        styles.pillHostLive,
                      )}
                    >
                      <FloatingPillButton onClick={loadAllHistory}>
                        <IconArrowUp
                          size={20}
                          {...stylex.props(
                            styles.pillGlyph,
                            styles.pillGlyphUp,
                          )}
                          aria-hidden
                        />
                        Load all
                      </FloatingPillButton>
                    </span>
                  </div>
                )}

              {/* The grey catch-up dot steps aside for the busy row's working
                  dot: one dot at a time, and "working" already says live. */}
              <AnimatePresence initial={false}>
                {syncing && !isBusy && !loading && !workspacePreparing && (
                  <TranscriptSyncing key="transcript-syncing" />
                )}
              </AnimatePresence>

              {scrollAction &&
                isPhone &&
                /* With Next up, the arrow rides in the lane beside it and only
								   floats alone while the keyboard hides that row, as in the
								   native app. Without Next it always floats here. */
                scrollToBottom([
                  styles.scrollFloat,
                  viewerStyles.pillCentred,
                  nextAction && styles.scrollFloatBesideNext,
                ])}
            </div>

            <div
              ref={setViewerInput}
              data-lightbox-composer-host=""
              className={VIEWER_INPUT}
              // Moves with the transcript above it, or the composer would
              // sit off the column it belongs to.
              {...{ [SUMMARY_STEP_ATTR]: summaryStep > 0 || undefined }}
              style={summaryStepStyle}
            >
              {noEngine ? (
                <EmptyState placement="row" {...stylex.props(styles.column)}>
                  No engine session to resume
                </EmptyState>
              ) : (
                <>
                  {forkFrom && (
                    <InlineAlert
                      variant="info"
                      role="status"
                      retryLabel="Cancel"
                      onRetry={() => setForkFrom(null)}
                      {...stylex.props(styles.forkNotice)}
                    >
                      {forkFrom.kind === "tip"
                        ? "Duplicating this session from the current context. Type the new direction."
                        : "Duplicating this session from the selected message. Type the new direction."}
                    </InlineAlert>
                  )}
                  {/* Reading, reply and unread actions float above the composer,
                      led by the session's next step. The step stays mounted
                      while it may show, so it can tell whether it drew. */}
                  {(hasActionBand || leadRow) && (
                    <div className={VIEWER_SUGGESTIONS}>
                      <div
                        className={
                          scrollAction
                            ? VIEWER_ACTION_ROW_WITH_SCROLL
                            : VIEWER_ACTION_ROW
                        }
                      >
                        {(quickReplies || leadRow) && (
                          <ReplySuggestions
                            className={
                              stylex.props(
                                viewerStyles.suggestionsRow,
                                styles.repliesInGrid,
                                isPhone && styles.repliesPhone,
                              ).className
                            }
                            suggestions={quickReplies ? replySuggestions : []}
                            quickActions={quickReplies ? quickActions : []}
                            onPick={pickReplySuggestion}
                            lead={
                              leadRow && nextStep ? (
                                <SessionNextStepSlot
                                  session={session}
                                  send={connected ? send : undefined}
                                  running={isBusy}
                                  refreshTick={nextStep.refreshTick}
                                  onArchive={nextStep.onArchive}
                                  onOpenChanges={() =>
                                    nextStep.openActivePanel("changes")
                                  }
                                  onOpenPr={() => nextStep.focusPrInReview()}
                                  onOpenChecks={() =>
                                    nextStep.focusPrInReview(
                                      undefined,
                                      "checks",
                                    )
                                  }
                                  portalCount={
                                    (previewStatus?.services ?? []).filter(
                                      (service) =>
                                        portalTargetFor(session.id, service),
                                    ).length
                                  }
                                  onOpenPortals={() =>
                                    nextStep.openActivePanel("portals")
                                  }
                                  assetCount={assetFiles.length}
                                  onOpenAssets={nextStep.openAssets}
                                  onShownChange={onNextStepShown}
                                />
                              ) : undefined
                            }
                            leadShown={nextStepShown}
                          />
                        )}
                        {scrollAction && !isPhone && (
                          <div
                            {...stylex.props(
                              styles.scrollSlot,
                              replyRow && viewerStyles.besideReplies,
                            )}
                          >
                            {scrollToBottom()}
                          </div>
                        )}
                        {nextAction && !isPhone && (
                          <div
                            {...stylex.props(
                              styles.nextSlot,
                              replyRow && viewerStyles.besideReplies,
                            )}
                          >
                            <NextUnreadButton key={session.id} />
                          </div>
                        )}
                        {isPhone &&
                          nextAction && (
                            // Next centred over the composer with the scroll
                            // arrow in a lane on its left. The matching right
                            // lane keeps the pill centred whether or not the
                            // arrow is up. The keyboard hides the row.
                            <div {...stylex.props(styles.phoneActions)}>
                              {scrollAction && (
                                <div {...stylex.props(styles.phoneScrollSlot)}>
                                  {scrollToBottom(undefined, true)}
                                </div>
                              )}
                              <div {...stylex.props(styles.phoneNextSlot)}>
                                <NextUnreadButton key={session.id} phone />
                              </div>
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                  <TypingIndicator
                    presence={typingPresence}
                    className={stylex.props(styles.typing).className}
                  />
                  <Composer
                    // Uncontrolled: the draft lives in the Composer (persisted
                    // per session via draftKey). Remount on the tab-bar +
                    // after its persisted draft has been cleared.
                    key={composerResetSeq ?? 0}
                    onTyping={(active, text) =>
                      setTyping(session.id, active, text)
                    }
                    config={{
                      draftKey,
                      call: voiceAvailable
                        ? {
                            active: voice.active,
                            status: SESSION_VOICE_STATUS[voice.state],
                          }
                        : undefined,
                      images,
                      files,
                      staging: uploadStaging,
                      attachmentShortcutActive: focused,
                      quote,
                      placeholder: safety
                        ? "Paused for safety"
                        : !connected
                          ? "Send when reconnected…"
                          : forkFrom
                            ? "New direction…"
                            : promoting
                              ? "Setting up code workspace…"
                              : isBusy && !workspacePreparing
                                ? "Queue for when it finishes…"
                                : session.desk
                                  ? "Ask about your sessions…"
                                  : isAsk
                                    ? `Ask ${AGENT_NAME}, read-only…`
                                    : `Ask ${AGENT_NAME}…`,
                      // Same conditions as the chips: it answers a finished
                      // turn, and an ask card or a fork is a different reply.
                      // Tab takes it, or a double tap on phones.
                      prediction:
                        safety ||
                        promoting ||
                        isBusy ||
                        ask ||
                        forkFrom ||
                        !connected
                          ? null
                          : prediction,
                      complete:
                        autocompleteEnabled && !safety && connected
                          ? (draft, signal) =>
                              composerCompleteApi(session.id, draft, signal)
                          : undefined,
                      disabled: !!safety || (!connected && !!forkFrom),
                      sendDisabled: (text) =>
                        !!safety ||
                        promoting ||
                        (!text.trim() &&
                          images.length === 0 &&
                          (noteMode || files.length === 0) &&
                          !forkFrom),
                      // Names the mode in a green chip above
                      // the field. Only opensession sessions can promote. The
                      // Desk is always read-only, with no code to switch to.
                      askMode: isAsk && !session.desk,
                      askExitPending: promoting,
                      // Team notes post to the human transcript, never to the agent.
                      noteMode,
                      busy: isBusy && !forkFrom,
                      stopping: stopRequestedAt != null,
                      // Bumped by the ⌘. listener above; the composer opens the
                      // same confirmation Escape does.
                      stopRequest,
                      escStopRequest,
                      prefill: composerPrefill,
                      models,
                      defaultModel,
                      model,
                      modelDisabled:
                        session.source !== "opensession" &&
                        session.source !== "slack",
                      modelTitle:
                        session.source === "opensession" ||
                        session.source === "slack"
                          ? "Switch the model for this session"
                          : "Set the model from the owning agent (its session file is agent-owned)",
                      effort,
                      autoFallback,
                      speed,
                      // Account pinning is a backstage-session affordance. The
                      // picker filters the combined pool by the active model.
                      accounts:
                        session.source === "opensession" ? accounts : undefined,
                      accountId,
                      goal: standing.goal,
                      pstackMode: standing.pstackMode,
                      usage,
                      textareaRef: composerRef,
                    }}
                    actions={{
                      // Sent from beside an open image: close it so the
                      // turn it starts is in view.
                      onSend: (...args) => {
                        closeLightbox();
                        return handleSend(...args);
                      },
                      onToggleCall: voiceAvailable ? voice.toggle : undefined,
                      onImagesChange: setImages,
                      onFilesChange: setFiles,
                      onAddAttachments: addSessionAttachments,
                      onRemovePendingImage: cancelPendingImage,
                      onRemovePendingFile: cancelPendingFile,
                      onQuoteClear: clearQuote,
                      onAskModeExit:
                        isAsk &&
                        session.source === "opensession" &&
                        !session.desk
                          ? () => void handlePromote()
                          : undefined,
                      onNoteModeChange: setNoteMode,
                      onStop: handleCancel,
                      onModelChange: handleModelChange,
                      onEffortChange: setEffort,
                      onAutoFallbackChange: changeAutoFallback,
                      onSpeedChange: setSpeed,
                      onAccountChange:
                        session.source === "opensession"
                          ? handleAccountChange
                          : undefined,
                      onSetGoal:
                        session.source === "opensession"
                          ? handleSetGoal
                          : undefined,
                      onPstackModeChange:
                        session.source === "opensession"
                          ? handlePstackModeChange
                          : undefined,
                      mentionFetch: (query) =>
                        fetchFileMentions(query, session.id),
                      paletteFetch: (query) =>
                        fetchMentionSuggestions(
                          query,
                          session.id,
                          getCurrentUser(),
                        ),
                      skillsFetch: (query) =>
                        fetchSkillMentions(query, session.id),
                    }}
                    // Leaving ask mode is a setting of this session, so it sits in
                    // the composer's "+" with the rest of them. It disappears as
                    // soon as selected; workspace setup reports progress on the
                    // code surfaces that are waiting for it.
                    menuExtra={({ close }) => (
                      <>
                        <PlainMenuItem
                          icon={<BrandMark name="slack" size={16} />}
                          disabled={!!slackComposer}
                          title="Review a message before sending it to Slack"
                          onClick={() => {
                            close();
                            void handleOpenSlackComposer();
                          }}
                        >
                          <MenuLabel>Send to Slack…</MenuLabel>
                        </PlainMenuItem>
                        {session.source === "opensession" && !session.desk && (
                          <CoordinatorMenuItems
                            session={session}
                            close={close}
                          />
                        )}
                        {session.source === "opensession" && (
                          <ConnectFolderMenuItem
                            sessionId={session.id}
                            close={close}
                          />
                        )}
                        {isAsk && session.source === "opensession" && (
                          <PlainMenuItem
                            icon={<IconEye size={20} />}
                            disabled={promoting}
                            title="Ask mode: this session can read the code but not change it"
                            onClick={() => void handlePromote(close)}
                          >
                            <MenuLabel>
                              {promoting
                                ? "Switching to code…"
                                : "Switch to code"}
                            </MenuLabel>
                          </PlainMenuItem>
                        )}
                      </>
                    )}
                    attached={
                      voice.active || voice.error ? (
                        <>
                          <SessionVoiceStatus
                            state={voice.state}
                            levels={voice.levels}
                            error={voice.error}
                            onTogglePause={voice.togglePause}
                            onDismiss={voice.dismissError}
                          />
                          {attachedComposer}
                        </>
                      ) : (
                        attachedComposer
                      )
                    }
                    sendMenu={
                      session.source === "opensession"
                        ? ({ text, disabled, onScheduled }) => (
                            <SchedulePromptButton
                              sessionId={session.id}
                              text={withQuotes(quote ? [quote] : [], text)}
                              disabled={disabled}
                              onScheduled={() => {
                                clearQuote();
                                onScheduled();
                              }}
                              variant="menu-item"
                            />
                          )
                        : undefined
                    }
                  />
                </>
              )}
            </div>
          </div>
        )}
        {/* Shells keep their PTYs alive across view-tab switches: mounted
					    for as long as the Terminal tab exists, hidden while another
					    surface is in front. Closing the tab unmounts them, which is what
					    tears the PTYs down; they also die with the socket. */}
        {hasWorkspace && !waitingForWorkspace && terminalTabOpen ? (
          <div
            {...sx(
              !showTerminal && styles.hidden,
              showTerminal ? VIEWER_REVIEW_MAIN : undefined,
            )}
          >
            <ShellPanel sessionId={session.id} visible={showTerminal} />
          </div>
        ) : null}
      </div>
    </>
  );
}
