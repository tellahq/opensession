import React, { useEffect, useState } from "react";
import { IconInbox } from "../components/icons";
import { isClaimed, pinnedLane } from "./sidebar-lanes";
import type { CtxEntry, LaneChoice } from "./sidebar-types";
import type { UnifiedSession } from "./types";

// Right-click wiring for the feed-shaped rows (Support tickets, feed items).
// They render as Base UI popover triggers rather than as workspace rows, so
// they never inherited the workspace row's menu — but they stand for the same
// work, so they get the same one. Touch keeps the native callout: these rows
// have no long-press sheet to conflict with.
export function useRowCtxMenu(onOpen?: () => void) {
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [ctxMenu]);
  return {
    ctxMenu,
    close: () => setCtxMenu(null),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      // The sidebar's background carries a menu of its own, so a row's menu
      // has to claim the event rather than let both open.
      e.stopPropagation();
      onOpen?.();
      setCtxMenu({ x: e.clientX, y: e.clientY });
    },
  };
}

// The claim + lane pair a feed-shaped row offers once a run exists for its
// item — the same two entries the workspace rows' menu carries. Without them
// a ticket whose only session is an automation run (Plain triage) could be
// claimed from the Automations band but not from the band it actually reads
// in. Nothing to claim yet (no session) means no entries.
export function laneCtxEntries(
  session: UnifiedSession | null,
  onSetStatus?: (status: LaneChoice | null) => void,
): CtxEntry[] {
  if (!session || !onSetStatus) return [];
  const claimed = isClaimed(session);
  return [
    {
      kind: "item",
      icon: <IconInbox size={20} />,
      label: claimed ? "Stop keeping in sidebar" : "Keep in sidebar",
      onClick: () => onSetStatus(claimed ? null : "mine"),
    },
    {
      kind: "status",
      current: pinnedLane(session) ?? null,
      onPick: onSetStatus,
    },
  ];
}
