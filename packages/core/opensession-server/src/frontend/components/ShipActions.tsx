import React, { useEffect, useState } from "react";
import { useSessionShipResource } from "../hooks/useApiResources";
import { AGENT_NAME } from "../lib/brand";
import type {
  DirectShip,
  SessionShipInfo,
  ShipButton as ShipAction,
  WSClientMessage,
} from "../lib/types";
import * as stylex from "@stylexjs/stylex";
import { sx } from "../ui/sx";
import { space } from "../ui/tokens.stylex";
import { Button } from "../ui/button";
import { ShipButton } from "../ui/ship-button";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { getCurrentUser } from "./UserPicker";
import { IconPullRequest } from "./icons";

/** The newest ship, and whether the remote has confirmed it. */
export function latestDirectShip(
  info: SessionShipInfo | undefined,
): DirectShip | undefined {
  return info?.available ? info.ships.at(-1) : undefined;
}

function useShipInfo(sessionId: string, refreshTick?: string | number) {
  const { data } = useSessionShipResource(sessionId, {
    revision: refreshTick ?? null,
  });
  return data;
}

/**
 * Ship plus the repository's own buttons (`shipActions` in config), inline in
 * Review's no-PR toolbar. Each one sends its prompt to the session's agent;
 * the server decides what Ship says for this session's ship mode.
 */
export function ShipActions({
  sessionId,
  canSend,
  send,
  refreshTick,
  className,
}: {
  sessionId: string;
  canSend: boolean;
  send?: (msg: WSClientMessage) => void;
  /** Refetch when this changes (git events, a new diff). */
  refreshTick?: string | number;
  className?: string;
}) {
  const info = useShipInfo(sessionId, refreshTick);
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(null), 6000);
    return () => clearTimeout(timer);
  }, [sent]);
  if (!info?.available || !send) return null;
  const run = (button: ShipAction) => {
    if (!canSend) return;
    send({
      type: "prompt",
      sessionId,
      user: getCurrentUser(),
      content: button.prompt,
    });
    setSent(button.id);
    toast(
      button.primary
        ? `Asked ${AGENT_NAME} to ${button.label === "Ship" ? "ship" : button.label.toLowerCase()}`
        : `Sent “${button.label}” to ${AGENT_NAME}`,
    );
  };
  const busyHint = `${AGENT_NAME} is working. You can ship once the current run finishes.`;
  const buttons = info.buttons.map((button) => {
    const control =
      button.primary && info.mode === "direct" ? (
        <ShipButton
          key={sessionId}
          variant="primary"
          target={info.target}
          disabled={!canSend}
          busy={sent === button.id}
          onShip={() => run(button)}
        />
      ) : (
        <Button
          key={button.id}
          variant={button.primary ? "primary" : "default"}
          icon={button.primary ? <IconPullRequest size={20} /> : undefined}
          disabled={!canSend || sent === button.id}
          onClick={() => run(button)}
        >
          {sent === button.id
            ? button.primary
              ? "Shipping…"
              : "Sent"
            : button.label}
        </Button>
      );
    return canSend ? (
      control
    ) : (
      <Tooltip key={button.id} label={busyHint}>
        <span {...stylex.props(styles.tipHost)}>{control}</span>
      </Tooltip>
    );
  });
  return <span {...sx(styles.row, className)}>{buttons}</span>;
}

/** The workspace's latest direct ship, refetched when `refreshTick` moves. */
export function useLatestDirectShip(
  sessionId: string,
  refreshTick?: string | number,
): DirectShip | undefined {
  return latestDirectShip(useShipInfo(sessionId, refreshTick));
}

const styles = stylex.create({
  tipHost: { display: "inline-flex" },
  row: { display: "inline-flex", alignItems: "center", gap: space.s8 },
});
