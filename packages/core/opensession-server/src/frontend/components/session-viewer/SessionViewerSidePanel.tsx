import { type ComponentProps, type CSSProperties, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color, space } from "../../ui/tokens.stylex";
import type { PanelBrowserTarget } from "../../lib/portal-pin";
import { ChangesNotStarted, DiffPanel } from "../DiffPanel";
import { PortalsPage } from "../PortalsPanel";
import { PanelPortals } from "../session/PanelPortals";
import { PrPanel } from "../PrPanel";
import { SessionPreviewSurface } from "../session/SessionPreviewSurface";
import type { ReviewRegion } from "./SessionViewerMainRegion";
import { SidePanelHost } from "../session/SidePanelHost";
import { sidePanelKey } from "../../lib/side-panel-store";
import { WorkflowPanel } from "../WorkflowPanel";
import { WorkspaceSummaryBody } from "../WorkspaceSummary";
import { ThreadsPanel } from "../threads/ThreadsPanel";
import { SlackThreadPane } from "../channels/ChannelsPage";
import { useSessionRecord } from "../../lib/session-records";
import { sessionSlackThread } from "../../lib/slack-thread-prompt";
import type { SidePanelThreads } from "../../hooks/useSidePanelTabs";

type HostProps = ComponentProps<typeof SidePanelHost>;
type SummaryProps = ComponentProps<typeof WorkspaceSummaryBody>;
type DiffProps = ComponentProps<typeof DiffPanel>;
type PortalsProps = ComponentProps<typeof PortalsPage>;
type PanelPortalsProps = ComponentProps<typeof PanelPortals>;
type AgentsProps = ComponentProps<typeof WorkflowPanel>;

interface SidePanelShell {
  hidden: HostProps["hidden"];
  isPhone: HostProps["isPhone"];
  available: HostProps["available"];
  open: HostProps["open"];
  onOpenChange: HostProps["onOpenChange"];
  portalTarget: HostProps["portalTarget"];
  style: HostProps["style"];
  onResizeStart: HostProps["onResizeStart"];
  hasWorkspace: HostProps["hasWorkspace"];
  page: HostProps["page"];
  onPageChange: HostProps["onPageChange"];
  livePortals: HostProps["livePortals"];
  runningAgents: HostProps["runningAgents"];
  terminalMounted: HostProps["terminalMounted"];
  onTerminalMount: HostProps["onTerminalMount"];
}

type PreviewSurface = ComponentProps<typeof SessionPreviewSurface>["surface"];
type StagingSurface = Extract<PreviewSurface, { kind: "staging" }>;

const styles = stylex.create({
  contents: { display: "contents" },
  rule: {
    marginTop: space.s8,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
  },
});

/** The Browser tab: a link handed to the panel, else the PR's preview. A
 *  Portal handed to it shows in the Portals tab. */
export interface PanelBrowserContent {
  target: Exclude<PanelBrowserTarget, { kind: "portal" }> | null;
  sessionId: string;
  staging: StagingSurface["deployment"];
  stagingUrl: string | null | undefined;
  shareLink: StagingSurface["shareLink"];
}

/** The panel's own tab strip. */
/** The new layout's summary card and panel as one surface (SidePanelHost). */
interface SummarySurfaceActions {
  onShowAsCard?: HostProps["onShowAsCard"];
  onClose?: HostProps["onClose"];
}

interface SidePanelTabs {
  tabs: HostProps["tabs"];
  availableTabs: HostProps["availableTabs"];
  onCloseTab: HostProps["onCloseTab"];
  onMoveToMain: HostProps["onMoveToMain"];
  movableTabs: HostProps["movableTabs"];
  portalsLabel: HostProps["portalsLabel"];
  entering: HostProps["entering"];
}

interface WorkspaceSummaryContent {
  session: SummaryProps["session"];
  onOpenPanelTab: SummaryProps["onOpenPanelTab"];
  onOpenPr: SummaryProps["onOpenPr"];
  onOpenStackPr: SummaryProps["onOpenStackPr"];
  onOpenChecks: SummaryProps["onOpenChecks"];
  onOpenAsset: SummaryProps["onOpenAsset"];
  onOpenAssets: SummaryProps["onOpenAssets"];
  onOpenSession: SummaryProps["onOpenSession"];
  onArchive: SummaryProps["onArchive"];
  reviewRequest: SummaryProps["reviewRequest"];
  reviewRequestSessionId: SummaryProps["reviewRequestSessionId"];
  onReviewChange: SummaryProps["onReviewChange"];
  prReviewRequested: SummaryProps["prReviewRequested"];
  running: SummaryProps["running"];
  workspacePreparing: SummaryProps["workspacePreparing"];
}

interface WorkspaceSummaryRuntime {
  send: SummaryProps["send"];
  refreshTick: SummaryProps["refreshTick"];
  liveMedia: SummaryProps["liveMedia"];
  close: SummaryProps["close"];
}

interface WorkspaceChangesContent {
  waitingForWorkspace: boolean;
  sessionId: DiffProps["sessionId"];
  isRunning: DiffProps["isRunning"];
  canSend: DiffProps["canSend"];
  send: DiffProps["send"];
  diff: DiffProps["diff"];
  source: DiffProps["source"];
  onSourceChange: DiffProps["onSourceChange"];
  onShareShipped?: DiffProps["onShareShipped"];
}

interface PortalContent {
  sessionId: PortalsProps["sessionId"];
  status: PortalsProps["status"];
  /** The app the Portals tab shows; see useSidePanelTabs. */
  portal: PanelPortalsProps["portal"];
  onShowPortal: PanelPortalsProps["onShowPortal"];
  onStartPortal: PortalsProps["onStartPortal"];
  onPortalAction: PortalsProps["onPortalAction"];
}

interface AgentContent {
  sessionId: AgentsProps["sessionId"];
  runs: AgentsProps["runs"];
  onAction: AgentsProps["onAction"];
  subagents: AgentsProps["subagents"];
  onOpenSubagent: AgentsProps["onOpenSubagent"];
  onOpenSession: AgentsProps["onOpenSession"];
  onBack: AgentsProps["onBack"];
}

interface SessionViewerSidePanelProps {
  shell: SidePanelShell;
  surface?: SummarySurfaceActions;
  tabs: SidePanelTabs;
  summary: WorkspaceSummaryContent;
  summaryRuntime: WorkspaceSummaryRuntime;
  changes: WorkspaceChangesContent;
  changesContainerRef: ComponentProps<"div">["ref"];
  /** The header's summary card is up, so Changes need not repeat it. */
  summaryCardVisible: boolean;
  /** Review's inputs (the main region's); null where it cannot open. */
  review: ReviewRegion | null;
  browser: PanelBrowserContent;
  portals: PortalContent;
  agents: AgentContent;
  /** Set for a conversation that coordinates or has threads. */
  threads: SidePanelThreads | null;
}

export function SessionViewerSidePanel({
  shell,
  surface,
  tabs,
  summary,
  summaryRuntime,
  changes,
  changesContainerRef,
  summaryCardVisible,
  review,
  browser,
  portals,
  agents,
  threads,
}: SessionViewerSidePanelProps) {
  const [prBandHeight, measurePrBand] = useBoxHeight();
  const slackThread = sessionSlackThread(useSessionRecord(changes.sessionId));
  const changesStyle: CSSProperties & { "--diff-panel-top": string } = {
    "--diff-panel-top": `${prBandHeight}px`,
  };
  return (
    <>
      {/* Right region: the Workspace panel. Portaled to an app-level slot so
          it opens as a full-height column beside the left sidebar (not just
          below the session header). */}
      <SidePanelHost
        hidden={shell.hidden}
        isPhone={shell.isPhone}
        available={shell.available}
        open={shell.open}
        onOpenChange={shell.onOpenChange}
        onShowAsCard={surface?.onShowAsCard}
        onClose={surface?.onClose}
        portalTarget={shell.portalTarget}
        style={shell.style}
        onResizeStart={shell.onResizeStart}
        hasWorkspace={shell.hasWorkspace}
        page={shell.page}
        onPageChange={shell.onPageChange}
        tabs={tabs.tabs}
        availableTabs={tabs.availableTabs}
        onCloseTab={tabs.onCloseTab}
        onMoveToMain={tabs.onMoveToMain}
        movableTabs={tabs.movableTabs}
        portalsLabel={tabs.portalsLabel}
        entering={tabs.entering}
        livePortals={shell.livePortals}
        runningAgents={shell.runningAgents}
        terminalMounted={shell.terminalMounted}
        onTerminalMount={shell.onTerminalMount}
        sessionId={changes.sessionId}
        review={
          review ? (
            <PrPanel
              onOpenPr={review.openPr}
              sessionId={changes.sessionId}
              sessions={review.allSessions || review.workspaceSessions || []}
              onStartSession={
                review.openNewSession
                  ? () => void review.openNewSession?.("share")
                  : undefined
              }
              editGate={review.connected && !review.isBusy && !review.noEngine}
              onAddToInput={(text) =>
                review.setComposerPrefill((p) => ({
                  seq: (p?.seq ?? 0) + 1,
                  text,
                }))
              }
              repos={review.panelReviewRepos}
              linkedPrs={summary.session.linkedPrs}
              discoveredPrs={review.discoveredPrs}
              prRefs={summary.session.prs}
              focusTarget={review.reviewFocus}
              linkable
              walkthrough={summary.session.walkthrough}
              page={review.reviewPage}
              onPageChange={review.setReviewPage}
            />
          ) : undefined
        }
        browser={<PanelBrowser content={browser} />}
        slack={
          slackThread && (
            <SlackThreadPane
              channelId={slackThread.channel}
              thread={slackThread.threadTs}
            />
          )
        }
        pinnedThreads={threads?.pinned}
        threads={
          threads && (
            <ThreadsPanel
              workspace={threads.workspace}
              rootId={threads.rootId}
              onOpenSession={summary.onOpenSession}
              onOpenAsset={summary.onOpenAsset}
              send={summaryRuntime.send}
            />
          )
        }
        changes={
          // One box around the summary and the diff, so the pinned PR band
          // stays up for the whole scroll, and the diff's own sticky toolbar
          // and file headers land under it rather than behind it.
          <div style={changesStyle}>
            {/* `contents` lets the PR band pin against the box above rather
                than ending its stick with the summary. */}
            {/* The summary card in the header says the same, so the column
                only carries it while the card is down. */}
            {!summaryCardVisible && (
              <section
                aria-label="Workspace summary"
                {...stylex.props(styles.contents)}
              >
                <WorkspaceSummaryBody
                  prGroupRef={measurePrBand}
                  session={summary.session}
                  onOpenPanelTab={summary.onOpenPanelTab}
                  onOpenPr={summary.onOpenPr}
                  onOpenStackPr={summary.onOpenStackPr}
                  onOpenChecks={summary.onOpenChecks}
                  onOpenAsset={summary.onOpenAsset}
                  onOpenAssets={summary.onOpenAssets}
                  onOpenSession={summary.onOpenSession}
                  onArchive={summary.onArchive}
                  reviewRequest={summary.reviewRequest}
                  reviewRequestSessionId={summary.reviewRequestSessionId}
                  onReviewChange={summary.onReviewChange}
                  prReviewRequested={summary.prReviewRequested}
                  running={summary.running}
                  hideUncommitted
                  assetsGridAllowed
                  workspacePreparing={summary.workspacePreparing}
                  send={summaryRuntime.send}
                  refreshTick={summaryRuntime.refreshTick}
                  liveMedia={summaryRuntime.liveMedia}
                  close={summaryRuntime.close}
                />
                <div aria-hidden="true" {...stylex.props(styles.rule)} />
              </section>
            )}
            <div ref={changesContainerRef}>
              {changes.waitingForWorkspace ? (
                <ChangesNotStarted />
              ) : (
                <DiffPanel
                  sessionId={changes.sessionId}
                  isRunning={changes.isRunning}
                  canSend={changes.canSend}
                  send={changes.send}
                  diff={changes.diff}
                  showFileList={false}
                  source={changes.source}
                  onSourceChange={changes.onSourceChange}
                  gitRefreshTick={summaryRuntime.refreshTick}
                  onShareShipped={changes.onShareShipped}
                />
              )}
            </div>
          </div>
        }
        portals={
          <PanelPortals
            sessionId={portals.sessionId}
            status={portals.status}
            portal={portals.portal}
            onShowPortal={portals.onShowPortal}
            onStartPortal={portals.onStartPortal}
            onPortalAction={portals.onPortalAction}
          />
        }
        agents={
          <WorkflowPanel
            sessionId={agents.sessionId}
            runs={agents.runs}
            onAction={agents.onAction}
            subagents={agents.subagents}
            onOpenSubagent={agents.onOpenSubagent}
            onOpenSession={agents.onOpenSession}
            onBack={agents.onBack}
            hideHeader
          />
        }
      />
    </>
  );
}

/** The Browser tab's page. A link or the PR preview stays loaded while the
 *  panel shows another tab or session, in a frame of the session's own (the
 *  main strip's Browser tab can hold a different page). */
function PanelBrowser({ content }: { content: PanelBrowserContent }) {
  const { target, sessionId, staging, stagingUrl, shareLink } = content;
  if (target?.kind === "url")
    return (
      <SessionPreviewSurface
        surface={{ kind: "browser", url: target.url }}
        frameScope={sidePanelKey(sessionId)}
        inPanel
        commentSessionId={sessionId}
      />
    );
  if (!stagingUrl) return null;
  return (
    <SessionPreviewSurface
      surface={{
        kind: "staging",
        deployment: staging,
        url: stagingUrl,
        shareLink,
      }}
      frameScope={sidePanelKey(sessionId)}
      inPanel
      commentSessionId={sessionId}
    />
  );
}

/** Tracks an element's rendered height through a callback ref. The React
 *  Compiler keeps `measure` stable, so the observer attaches once per node. */
function useBoxHeight() {
  const [height, setHeight] = useState(0);
  const measure = (el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  };
  return [height, measure] as const;
}
