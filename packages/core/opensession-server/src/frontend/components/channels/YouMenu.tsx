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
import * as stylex from "@stylexjs/stylex";
import { Button } from "../../ui/button";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { MENU_ICON, Menu } from "../../ui/menu";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { IconBellOff, IconMoon, IconSmile, IconX } from "../icons";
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
  // undefined while the first fetch is out, null when there is no one.
  const [self, setSelf] = useState<SlackSelf | null | undefined>(undefined);
  const [editing, setEditing] = useState<CurrentStatus | null>(null);
  const load = () => {
    fetchSelf()
      .then(setSelf)
      .catch(() => setSelf(null));
  };
  useEffect(load, []);
  // The phone row heads the list: hold its room while you load, or the
  // whole list drops a row's height under the reader when you arrive.
  if (self === undefined && row)
    return (
      <ListRow
        variant="bare"
        disabled
        aria-hidden
        tabIndex={-1}
        xstyle={styles.row}
      >
        <span {...stylex.props(styles.avatarPlaceholder)} />
        <span {...stylex.props(styles.rowText)}>
          <span {...stylex.props(styles.rowName)}>{"\u00a0"}</span>
          <span {...stylex.props(styles.meta)}>{"\u00a0"}</span>
        </span>
      </ListRow>
    );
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
    ? `Until ${until(self.statusExpiresAt)}`
    : "";
  const paused = self.pausedUntil
    ? `Notifications paused until ${until(self.pausedUntil)}`
    : "";
  const avatar = (
    <span {...stylex.props(styles.avatar)}>
      <UserAvatar
        name={person.name}
        image={person.avatarUrl}
        size={row ? 28 : 24}
        style={{ borderRadius: radius.sm }}
      />
      <Dot
        size="sm"
        tone={active ? "green" : "faint"}
        hollow={!active}
        xstyle={styles.presence}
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
                variant="bare"
                aria-label="Your status"
                xstyle={[styles.row, focusStyles.ringInset]}
              />
            }
          >
            {avatar}
            <span {...stylex.props(styles.rowText)}>
              <span {...stylex.props(styles.truncate, styles.rowName)}>
                {person.name}
              </span>
              <span {...stylex.props(styles.truncate, styles.meta)}>
                {hasStatus
                  ? `${person.statusEmoji ?? ""} ${person.statusText ?? ""}`.trim()
                  : paused
                    ? paused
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
          <div {...stylex.props(styles.card)}>
            <UserAvatar
              name={person.name}
              image={person.avatarUrl}
              size={36}
              xstyle={styles.shrink0}
              style={{ borderRadius: radius.control }}
            />
            <div {...stylex.props(styles.names)}>
              <span {...stylex.props(styles.truncate, styles.name)}>
                {person.name}
              </span>
              <span {...stylex.props(styles.presenceLine)}>
                <Dot
                  size="sm"
                  tone={active ? "green" : "faint"}
                  hollow={!active}
                />
                {active ? "Active" : "Away"}
              </span>
            </div>
          </div>
          {paused && (
            <div {...stylex.props(styles.paused)}>
              {PAUSED_ICON}
              <span {...stylex.props(styles.truncate)}>{paused}</span>
            </div>
          )}
          {hasStatus && (
            <div {...stylex.props(styles.status)}>
              <span {...stylex.props(styles.truncate, styles.statusText)}>
                {person.statusEmoji && `${person.statusEmoji} `}
                {person.statusText}
              </span>
              {clears && <span {...stylex.props(styles.clears)}>{clears}</span>}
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

/** "9:41 AM" today, "tomorrow at 9:00 AM" or "Fri, Dec 4 at 9:00 AM". */
function until(seconds: number): string {
  return scheduledWhen(seconds)
    .replace(/^Today at /, "")
    .replace(/^Tomorrow/, "tomorrow");
}

const PAUSED_ICON = <IconBellOff size={20} />;

const styles = stylex.create({
  avatar: { position: "relative", display: "flex", flexShrink: 0 },
  /** The row's picture before you load: the same box, nothing in it. */
  avatarPlaceholder: {
    flexShrink: 0,
    width: channelScale.youAvatarRow,
    height: channelScale.youAvatarRow,
  },
  /** Your presence on your picture's corner, cut out of the page. */
  presence: {
    position: "absolute",
    right: channelScale.presenceBleed,
    bottom: channelScale.presenceBleed,
    boxShadow: channelScale.presenceRingPage,
  },
  /** The phone list's row: you, and your status under your name. */
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s12,
    textAlign: "left",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  rowText: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  rowName: { fontSize: text.body, fontWeight: weight.medium, color: color.fg },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
  /** The menu's head: who you are and whether you are around. */
  card: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  shrink0: { flexShrink: 0 },
  names: { display: "flex", minWidth: 0, flexDirection: "column" },
  name: { fontSize: text.itemTitle, fontWeight: weight.bold, color: color.fg },
  presenceLine: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  status: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    paddingInline: space.s12,
    paddingBottom: space.s8,
  },
  statusText: { fontSize: text.label, color: color.fg },
  /** Slack's Do Not Disturb, as Slack's menu shows it under your name. */
  paused: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s12,
    paddingBottom: space.s8,
    fontSize: text.meta,
    color: color.dim,
  },
  clears: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
