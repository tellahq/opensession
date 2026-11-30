import type React from "react";
import {
  sidebarHeader,
  sidebarRow,
  sidebarToolRow,
  type SidebarHeaderOptions,
  type SidebarRowOptions,
} from "../../lib/sidebar-classes";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";

type RowProps = Omit<React.ComponentProps<typeof ListRow>, "variant">;

/**
 * The sidebar's row families as buttons. Each one's whole look is its
 * `lib/sidebar-classes` call, picked by options rather than classes, so a
 * row can be a popup's trigger (`render={<SidebarRowButton row={…} />}`)
 * without the trigger styling it.
 */
export function SidebarRowButton({
  row,
  ...props
}: Omit<RowProps, "className"> & { row: SidebarRowOptions }) {
  return <ListRow variant="bare" className={sidebarRow(row)} {...props} />;
}

/** A group heading that folds its group (a repo band, a lane, a feed). */
export function SidebarHeaderButton({
  header,
  ...props
}: Omit<RowProps, "className"> & { header: SidebarHeaderOptions }) {
  return (
    <ListRow
      variant="bare"
      className={cn("group", sidebarHeader(header))}
      {...props}
    />
  );
}

/** A tools-strip row (Inbox, Pull requests…, the organization row), its look
 *  picked by `active` alone. */
export function SidebarToolRow({
  active = false,
  ...props
}: Omit<RowProps, "className"> & { active?: boolean }) {
  return (
    <ListRow variant="bare" className={sidebarToolRow(active)} {...props} />
  );
}
