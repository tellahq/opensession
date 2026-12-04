import type { ComponentProps } from "react";
import * as stylex from "@stylexjs/stylex";
import { VIEWER_REVIEW_MAIN } from "../../lib/session-viewer-classes";
import { IconArrowUpRight, IconCopy, IconGlobe } from "../icons";
import { EmptyState } from "../../ui/state";
import { Button } from "../../ui/button";
import { BrowserPane } from "../BrowserPane";
import { keptFrameKey } from "../../lib/kept-frames";
import { LINK_FRAME, PREVIEW_FRAME } from "../../lib/preview-url";
import { PortalPane } from "../PortalPane";
import { color, leading, space, text } from "../../ui/tokens.stylex";

interface StagingDeployment {
  status: string;
  embeddable?: boolean;
}

interface SessionStagingPaneProps {
  deployment: StagingDeployment | null;
  url: string;
  shareLink: (
    link: string,
    options?: { toast?: string | boolean; title?: string },
  ) => void;
}

type PreviewSurface =
  | {
      kind: "portal";
      target: ComponentProps<typeof PortalPane>["target"];
    }
  | { kind: "browser"; url: string }
  | {
      kind: "staging";
      deployment: StagingDeployment | null;
      url: string;
      shareLink: SessionStagingPaneProps["shareLink"];
    };

/** The active workspace preview tab. */
export function SessionPreviewSurface({
  surface,
  frameScope,
  inPanel = false,
  commentSessionId,
}: {
  surface: PreviewSurface;
  /** Keeps the page loaded across tab and session switches; see BrowserPane. */
  frameScope?: string;
  /** The side panel's Browser tab, whose page is kept apart from the main
   *  strip's: the two can hold different pages. */
  inPanel?: boolean;
  /** Where a comment on the page goes; see BrowserAnnotationLayer. */
  commentSessionId?: string;
}) {
  const browserKey =
    frameScope && keptFrameKey(inPanel ? "panel" : "staging", frameScope);
  switch (surface.kind) {
    case "portal":
      return (
        <div className={VIEWER_REVIEW_MAIN}>
          <PortalPane
            target={surface.target}
            keepAliveKey={frameScope && keptFrameKey("portal", frameScope)}
            commentSessionId={commentSessionId}
          />
        </div>
      );
    case "browser":
      // A link opened from the transcript. It shares the Browser tab, and so
      // its kept-alive frame, with the preview deployment.
      return (
        <div className={VIEWER_REVIEW_MAIN}>
          <BrowserPane
            url={surface.url}
            name={LINK_FRAME.name}
            frameTitle={LINK_FRAME.title}
            keepAliveKey={browserKey}
            commentSessionId={commentSessionId}
            inPanel={inPanel}
            allow={LINK_FRAME.allow}
            sandbox={LINK_FRAME.sandbox}
          />
        </div>
      );
    case "staging":
      return (
        <SessionStagingPane
          deployment={surface.deployment}
          url={surface.url}
          shareLink={surface.shareLink}
          keepAliveKey={browserKey}
          commentSessionId={commentSessionId}
          inPanel={inPanel}
        />
      );
  }
}

/** The embedded or first-party fallback view for a PR preview deployment. */
function SessionStagingPane({
  deployment,
  url,
  shareLink,
  keepAliveKey,
  commentSessionId,
  inPanel,
}: SessionStagingPaneProps & {
  keepAliveKey?: string;
  commentSessionId?: string;
  inPanel?: boolean;
}) {
  if (deployment?.embeddable) {
    // This deploy opts into being framed by this app (its CSP frame-ancestors
    // names our origin), so we embed it inline. When the deploy's session
    // cookie is scoped to a parent domain this app also sits under
    // (SameSite=None; Secure), it rides into the frame on every device, iOS
    // included, so a logged-in reviewer sees the deploy directly. A logged-OUT
    // one gets a blank frame (staging redirects to WorkOS AuthKit, which refuses
    // framing), so the header keeps a first-party "Open" break-out to log in,
    // then come back.
    return (
      <div className={VIEWER_REVIEW_MAIN}>
        <BrowserPane
          url={url}
          name={PREVIEW_FRAME.name}
          keepAliveKey={keepAliveKey}
          commentSessionId={commentSessionId}
          inPanel={inPanel}
          frameTitle={PREVIEW_FRAME.title}
          allow={PREVIEW_FRAME.allow}
          leading={
            deployment.status !== "Ready" ? (
              <span {...stylex.props(styles.status)}>{deployment.status}…</span>
            ) : undefined
          }
          actions={
            <Button
              variant="ghost"
              size="md"
              icon={<IconCopy size={20} />}
              onClick={() => shareLink(url, { toast: "Link copied" })}
              aria-label="Copy preview link"
              title="Copy link"
            />
          }
        />
      </div>
    );
  }

  // The deploy does not let this app frame it (its CSP does not name this
  // origin, or a login wall such as Vercel Authentication answers first), so
  // open it first-party in a new tab rather than show a blocked frame.
  return (
    <div className={VIEWER_REVIEW_MAIN}>
      <EmptyState
        placement="page"
        icon={<IconGlobe size={22} />}
        title="Preview environment"
        action={
          <Button
            variant="default"
            size="md"
            trailing={<IconArrowUpRight size={20} />}
            render={<a href={url} target="_blank" rel="noopener" />}
          >
            Open
          </Button>
        }
      >
        {fallbackLine(deployment?.status)}
      </EmptyState>
    </div>
  );
}

/** One line under the fallback's title: where Open goes, or why not yet. */
function fallbackLine(status: string | undefined): string {
  if (status === "Ready") return "Opens in a new tab";
  if (status && /error|fail|cancel/i.test(status)) return "Deploy failed";
  return "Deploying…";
}

const styles = stylex.create({
  status: {
    marginRight: space.s4,
    flexShrink: 0,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.dim,
  },
});
