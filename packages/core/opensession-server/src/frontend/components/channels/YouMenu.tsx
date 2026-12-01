import { useEffect, useState } from "react";
import {
  fetchSelf,
  setAway,
  setStatus,
  type SlackSelf,
} from "../../lib/api/slack-channels";
import { errorMessage } from "../../lib/error-message";
import type { StatusBody } from "../../../shared/slack-status";
import { scheduledWhen } from "../../../shared/slack-scheduled";
import { Button } from "../../ui/button";
import { MENU_ICON, Menu } from "../../ui/menu";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { IconMoon, IconSmile, IconX } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { StatusDialog, type CurrentStatus } from "./StatusDialog";

/**
 * You, at the top of the Channels sidebar: your picture with your presence,
 * and a menu to set or clear your Slack status and set yourself away, as
 * Slack's own avatar menu does.
 */
export function YouMenu({
  row = false,
}: {
  /** A full-width row with your name and status, for the phone list. */
  row?: boolean;
}) {
  const [self, setSelf] = useState<SlackSelf | null>(null);
  const [editing, setEditing] = useState<CurrentStatus | null>(null);
  const load = () => {
    fetchSelf()
      .then(setSelf)
      .catch(() => setSelf(null));
  };
  useEffect(load, []);
  if (!self) return null;
  const { person } = self;
  const active = person.presence === "active" && !self.away;
  const hasStatus = !!(person.statusText || self.statusCode);
  const saveStatus = async (body: StatusBody) => {
    const ok = await setStatus(body)
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't update your status"), {
          variant: "error",
        });
        return false;
      });
    if (!ok) return;
    setEditing(null);
    toast(body.text || body.emoji ? "Status set" : "Status cleared");
    load();
  };
  const toggleAway = async () => {
    const ok = await setAway(!self.away)
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't change your presence"), {
          variant: "error",
        });
        return false;
      });
    if (ok) load();
  };
  const clears = self.statusExpiresAt
    ? `Until ${scheduledWhen(self.statusExpiresAt).replace(/^(Today|Tomorrow)/, (day) => day.toLowerCase())}`
    : "";
  const avatar = (
    <span className="relative flex shrink-0">
      <UserAvatar
        name={person.name}
        image={person.avatarUrl}
        size={row ? 28 : 24}
        className="rounded-md"
      />
      <Dot
        size="sm"
        tone={active ? "green" : "faint"}
        hollow={!active}
        className="absolute -right-0.5 -bottom-0.5 ring-2 ring-bg"
      />
    </span>
  );
  return (
    <>
      <Menu.Root>
        {row ? (
          <Menu.Trigger
            render={
              <ListRow
                align="center"
                aria-label="Your status"
                className="min-h-11 gap-3 rounded-lg px-2 py-1.5 hover:bg-hover"
              />
            }
          >
            {avatar}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body font-medium text-fg">
                {person.name}
              </span>
              <span className="truncate text-meta text-dim">
                {hasStatus
                  ? `${person.statusEmoji ?? ""} ${person.statusText ?? ""}`.trim()
                  : active
                    ? "Active, set a status"
                    : "Away, set a status"}
              </span>
            </span>
          </Menu.Trigger>
        ) : (
          <Tooltip label="Your status">
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  size="md"
                  aria-label="Your status"
                  icon={avatar}
                />
              }
            />
          </Tooltip>
        )}
        <Menu.Popup align={row ? "start" : "end"}>
          <div className="flex items-center gap-3 px-3 py-2">
            <UserAvatar
              name={person.name}
              image={person.avatarUrl}
              size={36}
              className="shrink-0 rounded-lg"
            />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-item-title font-bold text-fg">
                {person.name}
              </span>
              <span className="flex items-center gap-1.5 text-meta text-dim">
                <Dot
                  size="sm"
                  tone={active ? "green" : "faint"}
                  hollow={!active}
                />
                {active ? "Active" : "Away"}
              </span>
            </div>
          </div>
          {hasStatus && (
            <div className="flex min-w-0 flex-col px-3 pb-2">
              <span className="truncate text-label text-fg">
                {person.statusEmoji && `${person.statusEmoji} `}
                {person.statusText}
              </span>
              {clears && <span className="text-meta text-faint">{clears}</span>}
            </div>
          )}
          <Menu.Separator />
          <Menu.Item
            onClick={() =>
              setEditing({
                text: person.statusText ?? "",
                emoji: person.statusEmoji ?? "",
                code: self.statusCode,
              })
            }
          >
            <IconSmile size={20} className={MENU_ICON} />
            <Menu.Label>
              {hasStatus ? "Edit status" : "Set a status"}
            </Menu.Label>
          </Menu.Item>
          {hasStatus && (
            <Menu.Item
              onClick={() =>
                void saveStatus({ text: "", emoji: "", expiresAt: 0 })
              }
            >
              <IconX size={20} className={MENU_ICON} />
              <Menu.Label>Clear status</Menu.Label>
            </Menu.Item>
          )}
          <Menu.Item onClick={() => void toggleAway()}>
            <IconMoon size={20} className={MENU_ICON} />
            <Menu.Label>
              {self.away ? "Set yourself as active" : "Set yourself as away"}
            </Menu.Label>
          </Menu.Item>
        </Menu.Popup>
      </Menu.Root>
      <StatusDialog
        current={editing}
        onSave={(body) => void saveStatus(body)}
        onClose={() => setEditing(null)}
      />
    </>
  );
}
