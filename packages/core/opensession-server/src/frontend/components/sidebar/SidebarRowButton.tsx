import type React from "react";
import {
  sidebarHeaderStyles,
  sidebarRowStyles,
  sidebarToolRowStyles,
  SIDEBAR_TOOL_ROW_HOOK,
  type SidebarHeaderOptions,
  type SidebarRowOptions,
} from "../../lib/sidebar-classes";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";

/** `className` is only for what a popup trigger hands the row it renders
 *  (Menu.Trigger's `focus-ring`): it lands beside the row's look, never in
 *  place of it. */
type RowProps = Omit<React.ComponentProps<typeof ListRow>, "variant">;

/**
 * The sidebar's row families as buttons. Each one's whole look is its
 * `lib/sidebar-classes` call, picked by options rather than classes, so a
 * row can be a popup's trigger (`render={<SidebarRowButton row={…} />}`)
 * without the trigger styling it.
 */
export function SidebarRowButton({
  row,
  className,
  ...props
}: RowProps & { row: SidebarRowOptions }) {
  return (
    <ListRow
      variant="bare"
      {...props}
      xstyle={sidebarRowStyles(row)}
      className={className}
    />
  );
}

/** A group heading that folds its group (a repo band, a lane, a feed). */
export function SidebarHeaderButton({
  header,
  className,
  ...props
}: RowProps & { header: SidebarHeaderOptions }) {
  return (
    <ListRow
      variant="bare"
      {...props}
      xstyle={sidebarHeaderStyles(header)}
      className={className}
    />
  );
}

/** A tools-strip row (Inbox, Pull requests…, the organization row), its look
 *  picked by `active` alone. */
export function SidebarToolRow({
  active = false,
  className,
  ...props
}: RowProps & { active?: boolean }) {
  return (
    <ListRow
      variant="bare"
      {...props}
      xstyle={sidebarToolRowStyles(active)}
      className={cn(active && SIDEBAR_TOOL_ROW_HOOK, className)}
    />
  );
}
