import * as stylex from "@stylexjs/stylex";
import { CountBadge } from "../../ui/badge";
import { type CSSProperties, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigation } from "../../hooks/useNavigation";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  bindHuddles,
  canShareScreen,
  huddleRoom,
  inviteToHuddle,
  joinHuddle,
  leaveHuddle,
  setHuddleChatOpen,
  setHuddleMuted,
  setHuddleNotes,
  startScreenShare,
  stopScreenShare,
  useHuddles,
} from "../../lib/huddle";
import { usePeople } from "../../lib/people";
import { useWorkspaceRecord } from "../../lib/workspace-records";
import type { WSClientMessage, WSServerMessage } from "../../lib/types";
import { Button } from "../../ui/button";
import { classString } from "../../ui/sx";
import {
  color,
  corner,
  layer,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { huddleScale } from "../../lib/channels.stylex";
import { Menu } from "../../ui/menu";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import {
  IconChevronRight,
  IconHeadphones,
  IconMic,
  IconMessage,
  IconMicOff,
  IconPeople,
  IconScreenShare,
} from "../icons";
import { HuddleChat } from "./HuddleChat";
import { HuddleScreen } from "./HuddleScreen";
import { useDockPlacement } from "./useDockPlacement";

interface DockStyle extends CSSProperties {
  "--dock-right"?: string;
  "--dock-bottom"?: string;
}
import { UserAvatar } from "../UserAvatar";
import { getCurrentUser, TEAM } from "../UserPicker";

/**
 * The call wherever the person goes: a small card in the corner while they
 * are in a huddle, with who is inside (a ring on whoever is talking), the
 * screen someone shares, the chat, and mute, share, invite, notes and leave. Also binds the huddle client to the app socket
 * and turns a teammate's invite into a toast with Join.
 */
export function HuddleDock({
  send,
  addHandler,
  connected,
}: {
  send: (message: WSClientMessage) => void;
  addHandler: (handler: (msg: WSServerMessage) => void) => () => void;
  connected: boolean;
}) {
  useEffect(
    () =>
      bindHuddles({
        send,
        addHandler,
        connected,
        onNotice: (text) => toast(text, { variant: "error" }),
        onInvite: (invite) =>
          toast(`${invite.from} invites you to a huddle in ${invite.label}`, {
            duration: 30_000,
            action: {
              label: "Join",
              onClick: () =>
                void joinHuddle({
                  roomId: invite.roomId,
                  label: invite.label,
                  sessionId: invite.sessionId ?? undefined,
                }),
            },
          }),
      }),
    [send, addHandler, connected],
  );
  const { call } = useHuddles();
  if (!call) return null;
  // On the body: an ancestor's transform would pin a fixed card to it.
  return createPortal(<Dock />, document.body);
}

function Dock() {
  const { call, rooms, online, screens } = useHuddles();
  const workspace = useWorkspaceRecord(
    call?.roomId.startsWith("workspace:")
      ? call.roomId.slice("workspace:".length)
      : null,
  );
  const phone = useIsPhone();
  const navigation = useNavigation();
  const [collapsed, setCollapsed] = useState(false);
  // Beside an open side panel and above the composer, not over either.
  const placement = useDockPlacement(!phone);
  usePeople();
  if (!call) return null;
  const room =
    rooms.find((r) => r.roomId === call.roomId) ?? huddleRoom(call.roomId);
  const members = room?.members ?? [];
  const speaking = new Set(call.speaking);
  const inside = new Set(members.map((m) => m.user.toLowerCase()));
  const me = getCurrentUser().toLowerCase();
  // The roster, whoever is online, and the space's own people.
  const invitable = [
    ...new Map(
      [
        ...TEAM,
        ...online,
        ...(workspace
          ? [
              workspace.createdBy,
              ...(workspace.collaborators ?? []).map((c) => c.name),
            ]
          : []),
      ]
        .filter((name) => name && name !== "Anonymous")
        .map((name) => [name.toLowerCase(), name]),
    ).values(),
  ].filter((name) => {
    const key = name.toLowerCase();
    return key !== me && !inside.has(key);
  });
  const alone = call.status === "live" && members.length <= 1;
  const sharers = members.filter((m) => m.sharing && m.peerId !== call.peerId);
  const watching = sharers.some((m) => screens[m.peerId]);
  const sharable = canShareScreen();
  const dockStyle: DockStyle = {
    "--dock-right": `${placement.right}px`,
    "--dock-bottom": `${placement.bottom}px`,
  };

  return (
    <section
      aria-label="Huddle"
      style={dockStyle}
      {...stylex.props(
        styles.dock,
        phone
          ? styles.dockPhone
          : [
              styles.dockDesktop,
              watching && !collapsed ? styles.dockWide : styles.dockNarrow,
            ],
      )}
    >
      <div {...stylex.props(styles.head)}>
        {/* The green headphones and the name are one link, pulled back by
            the Button's icon lead so the disc sits on the card's edge. */}
        <Button
          variant="ghost"
          title="Go to the huddle's conversation"
          xstyle={styles.headLink}
          iconTone="full"
          icon={
            <span {...stylex.props(styles.headDisc)}>
              <IconHeadphones size={20} />
            </span>
          }
          onClick={() => {
            if (call.sessionId) navigation.openSession(call.sessionId);
          }}
        >
          <span {...stylex.props(styles.headLabel)}>{call.label}</span>
        </Button>
        <Button
          variant="ghost"
          xstyle={styles.end}
          aria-label={collapsed ? "Expand huddle" : "Collapse huddle"}
          aria-expanded={!collapsed}
          icon={
            <IconChevronRight
              size={20}
              className={classString(
                styles.chevron,
                !collapsed && styles.chevronOpen,
              )}
            />
          }
          onClick={() => setCollapsed(!collapsed)}
        />
      </div>

      {!collapsed && (
        <>
          <div {...stylex.props(styles.members)} aria-label="In the huddle">
            {members.map((m) => (
              <span
                key={m.peerId}
                {...stylex.props(styles.member)}
                title={m.muted ? `${m.user} (muted)` : m.user}
              >
                <span
                  {...stylex.props(
                    // The ring follows the avatar's own squircle, not a
                    // circle drawn around a square.
                    styles.ring,
                    speaking.has(m.peerId) && styles.ringSpeaking,
                  )}
                >
                  <UserAvatar name={m.user} size={24} />
                </span>
                <span {...stylex.props(styles.memberName)}>{m.user}</span>
                {m.muted && (
                  <IconMicOff size={20} className={classString(styles.faint)} />
                )}
                {m.sharing && (
                  <IconScreenShare
                    size={20}
                    className={classString(styles.accent)}
                    aria-label="Sharing their screen"
                  />
                )}
              </span>
            ))}
          </div>
          {call.status === "connecting" ? (
            <p {...stylex.props(styles.note)}>Connecting…</p>
          ) : alone ? (
            <p {...stylex.props(styles.note)}>
              Nobody else is here yet. Invite someone to talk.
            </p>
          ) : null}
          {room?.notes && (
            <p {...stylex.props(styles.note, styles.noteDim)}>
              Notes are on. Everyone's microphone and the chat are transcribed,
              and a summary is posted when the huddle ends.
            </p>
          )}
          <HuddleScreen
            sharers={sharers}
            screens={screens}
            ownScreen={call.screen}
          />
          {call.chatOpen && <HuddleChat messages={call.chat} />}
        </>
      )}

      <div {...stylex.props(styles.controls)}>
        <Tooltip label={call.muted ? "Unmute" : "Mute"}>
          <Button
            size="sm"
            variant={call.muted ? "danger" : "soft"}
            aria-label={call.muted ? "Unmute" : "Mute"}
            aria-pressed={call.muted}
            icon={call.muted ? <IconMicOff size={20} /> : <IconMic size={20} />}
            onClick={() => setHuddleMuted(!call.muted)}
          />
        </Tooltip>
        {sharable && (
          <Tooltip label={call.screen ? "Stop sharing" : "Share your screen"}>
            <Button
              size="sm"
              variant={call.screen ? "success" : "soft"}
              aria-label={call.screen ? "Stop sharing" : "Share your screen"}
              aria-pressed={!!call.screen}
              icon={<IconScreenShare size={20} />}
              disabled={call.status !== "live"}
              onClick={() =>
                call.screen ? stopScreenShare() : void startScreenShare()
              }
            />
          </Tooltip>
        )}
        <Tooltip label={call.chatOpen ? "Hide chat" : "Chat"}>
          <span {...stylex.props(styles.badgeHost)}>
            <Button
              size="sm"
              variant={call.chatOpen ? "success" : "soft"}
              aria-label={
                call.unread > 0
                  ? `Chat, ${call.unread} unread`
                  : call.chatOpen
                    ? "Hide chat"
                    : "Chat"
              }
              aria-pressed={call.chatOpen}
              icon={<IconMessage size={20} />}
              onClick={() => {
                setHuddleChatOpen(!call.chatOpen);
                if (!call.chatOpen) setCollapsed(false);
              }}
            />
            {call.unread > 0 && <CountBadge count={call.unread} max={9} />}
          </span>
        </Tooltip>
        <Menu.Root>
          <Tooltip label="Invite">
            <Menu.Trigger
              render={
                <Button
                  size="sm"
                  variant="soft"
                  aria-label="Invite to huddle"
                  icon={<IconPeople size={20} />}
                />
              }
            />
          </Tooltip>
          <Menu.Popup side="top" align="start">
            {invitable.length === 0 ? (
              <div {...stylex.props(styles.menuNote)}>
                Everyone is already here.
              </div>
            ) : (
              invitable.map((name) => (
                <Menu.Item
                  key={name}
                  onClick={() => {
                    inviteToHuddle(name);
                    toast(`Invited ${name}`);
                  }}
                >
                  <UserAvatar name={name} size={22} />
                  <span {...stylex.props(styles.menuName)}>{name}</span>
                </Menu.Item>
              ))
            )}
          </Menu.Popup>
        </Menu.Root>
        <Tooltip
          label={
            room?.notes
              ? "Stop notes"
              : "Take notes: transcribe and summarize this huddle"
          }
        >
          <Button
            size="sm"
            variant={room?.notes ? "success" : "soft"}
            aria-pressed={!!room?.notes}
            disabled={call.status !== "live"}
            onClick={() => setHuddleNotes(!room?.notes)}
          >
            Notes
          </Button>
        </Tooltip>
        <span {...stylex.props(styles.spacer)} />
        <Button size="sm" variant="danger-strong" onClick={leaveHuddle}>
          Leave
        </Button>
      </div>
    </section>
  );
}

const styles = stylex.create({
  dock: {
    position: "fixed",
    zIndex: layer.dock,
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.divider,
    backgroundColor: color.raised,
    padding: space.s10,
    boxShadow: shadow.md,
  },
  /** A phone's dock spans the screen above the tab bar. */
  dockPhone: {
    insetInline: space.s12,
    bottom: huddleScale.dockBottomPhone,
  },
  /** A desktop's dock rests where it was dragged (useDockPlacement). */
  dockDesktop: {
    right: huddleScale.dockRight,
    bottom: huddleScale.dockBottom,
  },
  dockNarrow: { width: huddleScale.dockWidth },
  dockWide: { width: huddleScale.dockWidthWatching },
  head: { display: "flex", alignItems: "center", gap: space.s8 },
  headLink: { marginInlineStart: `calc(-1 * ${space.s8})`, minWidth: 0 },
  headDisc: {
    display: "flex",
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.greenSoft,
    color: color.green,
  },
  headLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.strong,
    color: color.fg,
  },
  end: { marginInlineStart: "auto" },
  chevron: {
    transitionProperty: "transform, translate, scale, rotate",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  chevronOpen: { rotate: "90deg" },
  members: {
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
    paddingInline: space.s2,
  },
  member: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  ring: {
    display: "flex",
    borderRadius: huddleScale.avatarRadius,
    ["cornerShape"]: corner.squircle,
    boxShadow: huddleScale.ringQuiet,
    transitionProperty: "box-shadow",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  ringSpeaking: { boxShadow: huddleScale.ringSpeaking },
  memberName: {
    maxWidth: huddleScale.memberNameMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  faint: { color: color.faint },
  accent: { color: color.accentInk },
  note: {
    margin: 0,
    paddingInline: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  noteDim: { color: color.dim },
  controls: { display: "flex", alignItems: "center", gap: space.s4 },
  badgeHost: { position: "relative", display: "inline-flex" },
  menuNote: {
    paddingInline: space.s10,
    paddingBlock: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  menuName: {
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  spacer: { flex: "1 1 0%" },
});
