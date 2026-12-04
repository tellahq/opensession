import { setChannelMute, useChannelMutes } from "../../lib/channel-mute";
import { MUTE_LEVELS, muteOf } from "../../lib/channel-mute-model";
import { Button } from "../../ui/button";
import { ContextMenu, MENU_ICON, Menu, MenuLabel } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import { IconBell, IconBellOff } from "../icons";

const BELL_GLYPH = <IconBell size={22} />;
const BELL_OFF_GLYPH = <IconBellOff size={22} />;

function LevelItems({ id }: { id: string }) {
  const level = muteOf(useChannelMutes(), id);
  return MUTE_LEVELS.map((option) => (
    <Menu.Item key={option.id} onClick={() => setChannelMute(id, option.id)}>
      <MenuLabel>{option.label}</MenuLabel>
      <Menu.Check on={level === option.id} />
    </Menu.Item>
  ));
}

/** Slack's notification bell on a conversation's header: all new
 *  messages, mentions only, or nothing. */
export function MuteButton({ id }: { id: string }) {
  const level = muteOf(useChannelMutes(), id);
  const label =
    level === "nothing"
      ? "Muted"
      : level === "mentions"
        ? "Notifications: mentions only"
        : "Notifications";
  return (
    <Menu.Root>
      <Tooltip label={label}>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="md"
              icon={level === "all" ? BELL_GLYPH : BELL_OFF_GLYPH}
              aria-label={label}
            />
          }
        />
      </Tooltip>
      <Menu.Popup align="end">
        <Menu.Group>
          <Menu.GroupLabel>Notify me about</Menu.GroupLabel>
          <LevelItems id={id} />
        </Menu.Group>
      </Menu.Popup>
    </Menu.Root>
  );
}

/** Slack's one-step "Mute channel" in a conversation's menus: nothing at
 *  all from it, or back to every new message. */
export function MuteItem({ id, channel }: { id: string; channel: boolean }) {
  const muted = muteOf(useChannelMutes(), id) === "nothing";
  const noun = channel ? "channel" : "conversation";
  return (
    <Menu.Item onClick={() => setChannelMute(id, muted ? "all" : "nothing")}>
      {muted ? (
        <IconBell size={20} className={MENU_ICON} />
      ) : (
        <IconBellOff size={20} className={MENU_ICON} />
      )}
      <MenuLabel>{muted ? `Unmute ${noun}` : `Mute ${noun}`}</MenuLabel>
    </Menu.Item>
  );
}

/** The same choice in a sidebar row's right-click or long-press menu. */
export function MuteSubmenu({ id }: { id: string }) {
  const muted = muteOf(useChannelMutes(), id) !== "all";
  return (
    <ContextMenu.SubmenuRoot>
      <ContextMenu.SubmenuTrigger>
        {muted ? (
          <IconBellOff size={20} className={MENU_ICON} />
        ) : (
          <IconBell size={20} className={MENU_ICON} />
        )}
        <MenuLabel>Notifications</MenuLabel>
        <ContextMenu.SubmenuArrow />
      </ContextMenu.SubmenuTrigger>
      <Menu.Popup>
        <LevelItems id={id} />
      </Menu.Popup>
    </ContextMenu.SubmenuRoot>
  );
}
