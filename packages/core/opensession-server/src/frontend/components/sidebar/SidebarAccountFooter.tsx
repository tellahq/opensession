import type { ReactNode } from "react";
import { usePeople } from "../../lib/people";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { IconGear } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { useCurrentUser } from "../UserPicker";

/**
 * Desktop only: the last row of the sidebar. Your avatar on the left (name on hover), Settings
 * on the right, with `accessory` (the Update nudge) beside it. Phones reach
 * both through the top bar's organization menu and the Settings sheet's own
 * account card, so they carry no second copy here.
 */
export function SidebarAccountFooter({
  onOpenSettings,
  accessory,
}: {
  onOpenSettings: () => void;
  accessory?: ReactNode;
}) {
  const currentUser = useCurrentUser();
  const people = usePeople();
  const fullName =
    people.find((p) => p.name.toLowerCase() === currentUser.toLowerCase())
      ?.fullName || currentUser;

  return (
    <div className="flex flex-none items-center gap-2 border-x-0 border-b-0 border-t border-solid border-divider px-3 py-2">
      <span className="mr-auto inline-flex shrink-0" title={fullName}>
        <UserAvatar name={currentUser} size={28} />
      </span>
      {accessory}
      <Tooltip label="Settings" side="top">
        <Button
          variant="ghost"
          icon={<IconGear size={22} />}
          onClick={() => onOpenSettings()}
          aria-label="Settings"
        />
      </Tooltip>
    </div>
  );
}
