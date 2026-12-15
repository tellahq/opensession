/**
 * "Add to sidebar" for a Library page that can have a place of its own in
 * your navigation (ChartMogul, Analytics): the minibar on desktop, the
 * tools list on phones. The page heads it in its `action` slot.
 */

import { useEffect, useState } from "react";
import { useIsPhone } from "../hooks/useIsPhone";
import { useCalmLayout } from "../lib/calm-layout";
import {
  parseMinibarItems,
  setMinibarItemShown,
  useMinibarItems,
} from "../lib/minibar-pref";
import type { MinibarItemId } from "../lib/minibar-items";
import {
  onSidebarToolsChanged,
  readHiddenSidebarTools,
  setSidebarToolVisible,
  type SidebarToolId,
} from "../lib/sidebar-tools";
import { Button } from "../ui/button";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { IconCheck, IconPin } from "./icons";

/** A page both the minibar and the phone's tools list can carry. */
type PinnablePage = MinibarItemId & SidebarToolId;

export function PinToSidebarButton({
  page,
  name,
  compact = false,
}: {
  page: PinnablePage;
  /** The page's name, for the tooltip ("Keep Analytics one click away"). */
  name: string;
  /** Icon only, as on a phone: for a header narrowed by a side panel. */
  compact?: boolean;
}) {
  const isPhone = useIsPhone();
  const single = useCalmLayout();
  const iconOnly = isPhone || compact;
  const minibar = parseMinibarItems(useMinibarItems(single));
  const [toolShown, setToolShown] = useState(
    () => !readHiddenSidebarTools().has(page),
  );
  useEffect(
    () =>
      onSidebarToolsChanged(() =>
        setToolShown(!readHiddenSidebarTools().has(page)),
      ),
    [page],
  );
  const pinned = isPhone && !single ? toolShown : minibar.has(page);
  const toggle = () => {
    if (isPhone && !single) setSidebarToolVisible(page, !pinned);
    else setMinibarItemShown(page, !pinned, single);
    toast(pinned ? "Removed from your sidebar" : "Added to your sidebar");
  };
  return (
    <Tooltip
      label={
        pinned
          ? "In your sidebar. Click to remove it."
          : `Keep ${name} one click away`
      }
    >
      <Button
        variant="ghost"
        size="md"
        icon={pinned ? <IconCheck size={20} /> : <IconPin size={20} />}
        aria-pressed={pinned}
        aria-label={iconOnly ? "Add to sidebar" : undefined}
        onClick={toggle}
      >
        {iconOnly ? null : pinned ? "In sidebar" : "Add to sidebar"}
      </Button>
    </Tooltip>
  );
}
