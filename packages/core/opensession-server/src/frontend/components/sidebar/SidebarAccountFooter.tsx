import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { usePeople } from "../../lib/people";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { color, space, stroke } from "../../ui/tokens.stylex";
import { IconGear } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { useCurrentUser } from "../UserPicker";

const styles = stylex.create({
  footer: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s8,
    borderStyle: "solid",
    borderWidth: space.s0,
    borderTopWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  avatar: { marginRight: "auto", display: "inline-flex", flexShrink: 0 },
});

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
    <div {...stylex.props(styles.footer)}>
      <span {...stylex.props(styles.avatar)} title={fullName}>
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
