import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { space } from "../ui/tokens.stylex";
import type { PortalTarget } from "../lib/portals";
import { Dot } from "../ui/status";
import { Button } from "../ui/button";
import { BrowserPane } from "./BrowserPane";
import { IconExpand, IconX } from "./icons";

/** Browser-like pane for one service exposed by a session portal. */
export function PortalPane({
  target,
  onExpand,
  onClose,
  keepAliveKey,
  commentSessionId,
  leading,
  inPanel,
}: {
  target: PortalTarget;
  keepAliveKey?: string;
  /** Where a comment on the page goes; enables Annotate. */
  commentSessionId?: string;
  onExpand?: () => void;
  onClose?: () => void;
  /** Left of the address bar, in place of the live dot. */
  leading?: ReactNode;
  /** In the side panel; see BrowserPane. */
  inPanel?: boolean;
}) {
  return (
    <BrowserPane
      url={target.url}
      name={target.name}
      frameTitle={`${target.name} portal`}
      openWindowName={`portal-${target.sessionId}-${target.key}`}
      allow="clipboard-read; clipboard-write; fullscreen"
      keepAliveKey={keepAliveKey}
      commentSessionId={commentSessionId}
      inPanel={inPanel}
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
      leading={leading ?? <Dot tone="green" xstyle={[styles.dot]} />}
      actions={
        <>
          {onExpand ? (
            <Button
              variant="ghost"
              size="md"
              icon={<IconExpand size={20} />}
              onClick={onExpand}
              aria-label={`Expand ${target.name} to full width`}
              title="Expand to full width"
            />
          ) : null}
          {onClose ? (
            <Button
              variant="ghost"
              size="md"
              icon={<IconX size={20} />}
              onClick={onClose}
              aria-label={`Close ${target.name} side panel`}
              title="Close side panel"
            />
          ) : null}
        </>
      }
    />
  );
}

const styles = stylex.create({
  dot: { marginRight: space.s4 },
});
