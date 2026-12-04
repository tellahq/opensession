import { useChannelActivity } from "../../hooks/useChannelActivity";
import { prefetchConversation } from "../../lib/channel-message-cache";
import { useActivitySeen } from "../../lib/channel-activity";
import { unseenCount } from "../../lib/channel-activity-model";
import { mentionCounts } from "../../lib/channel-notify-model";
import { unreadConversations } from "../../lib/channel-unreads-model";
import { useReadMarks } from "../../lib/channel-read-marks";
import { useEffect, useState } from "react";
import type { SlackMentionUser } from "../../../shared/slack-mentions";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import { startConversation } from "../../lib/channel-open";
import { pickCandidates } from "../../lib/new-message-model";
import { markConversationsRead } from "../../lib/channel-mark-read";
import { toast } from "../../ui/toast";
import { Input } from "../../ui/input";
import { useChannelMutes } from "../../lib/channel-mute";
import { lightsUp, muteOf } from "../../lib/channel-mute-model";
import { copyConversationLink } from "../../lib/channel-link";
import { MuteItem, MuteSubmenu } from "./MuteMenu";

const SORTS: readonly { id: SidebarSort; label: string }[] = [
  { id: "default", label: "Your order" },
  { id: "alpha", label: "Alphabetical" },
  { id: "recent", label: "Most recent" },
];
import { usePeopleStatus } from "../../hooks/usePeopleStatus";
import type {
  Conversation,
  SearchResult,
  SlackPersonStatus,
} from "../../lib/api/slack-channels";
import {
  createSection,
  deleteSection,
  moveChannelToSection,
  moveSection,
  renameSection,
  foldedRows,
  isFolded,
  jumpMatches,
  setChannelsHidden,
  setGroupFolded,
  setSidebarSort,
  sidebarGroups,
  sortedRows,
  useFlippedGroups,
  useSidebarSort,
  type SidebarSort,
  useHiddenChannels,
  useChannelSections,
  type ChannelSection,
  type SidebarGroup,
} from "../../lib/channel-sections";
import { useChannelDrafts } from "../../lib/channel-drafts";
import * as stylex from "@stylexjs/stylex";
import { cn } from "../../ui/cn";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  sidebarScale,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { sidebarToolScale } from "../../lib/sidebar.stylex";
import { useConfirm } from "../../ui/confirm";
import { ListRow } from "../../ui/list-row";
import { ContextMenu, MENU_ICON, Menu, MenuLabel } from "../../ui/menu";
import { Dot } from "../../ui/status";
import { CountBadge } from "../../ui/badge";
import { InlineAlert, ListSkeleton } from "../../ui/state";
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronsUpDown,
  IconEye,
  IconEyeOff,
  IconFilter,
  IconFolderPlus,
  IconHash,
  IconLink,
  IconLock,
  IconMessages,
  IconPencil,
  IconBell,
  IconBellOff,
  IconInbox,
  IconPlus,
  IconSearch,
  IconSend,
  type IconSize,
  IconTrash,
  IconX,
} from "../icons";
import { RenameDialog } from "../RenameDialog";
import { NewMessageDialog } from "./NewMessageDialog";
import {
  SidebarToolRowBody,
  sidebarToolRowClass,
} from "../sidebar/SidebarToolsNav";
import { UserAvatar } from "../UserAvatar";

/** The evenodd path of a `box` square with a rounded `cut` square punched
 *  out at `at`, as a mask: the back face of a pair gives way to the front
 *  one whatever the row behind them is painted. */
function punchedMask(box: number, at: number, cut: number): string {
  const r = cut * 0.32;
  const e = at + cut;
  const hole = `M${at + r} ${at}H${e - r}Q${e} ${at} ${e} ${at + r}V${e - r}Q${e} ${e} ${e - r} ${e}H${at + r}Q${at} ${e} ${at} ${e - r}V${at + r}Q${at} ${at} ${at + r} ${at}Z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}"><path fill-rule="evenodd" d="M0 0H${box}V${box}H0Z${hole}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** A face's corner, set inline: the avatar's own corner utility would
 *  outrank a StyleX class. */
/** The drag data type of a conversation picked up in the sidebar. */
const CHANNEL_DRAG = "application/x-opensession-channel";

const isChannelDrag = (event: React.DragEvent) =>
  event.dataTransfer.types.includes(CHANNEL_DRAG);

const FACE_CORNER = { borderRadius: radius.sm };

/** A group message's mark, as Slack draws it: two of the people, the
 *  second in front at the bottom right. */
function GroupFaces({
  members,
  size,
}: {
  members: NonNullable<Conversation["members"]>;
  size: number;
}) {
  const box = size - 2;
  const [back, front] = members;
  if (!front)
    return (
      <span {...stylex.props(styles.faceSolo)} aria-hidden>
        <UserAvatar
          name={back!.name}
          image={back!.avatarUrl}
          size={box}
          style={FACE_CORNER}
        />
      </span>
    );
  const face = Math.round(box * 0.7);
  const at = box - face;
  const gap = 1.5;
  const mask = punchedMask(face, at - gap, face + gap * 2);
  return (
    <span
      {...stylex.props(styles.faces)}
      style={{ width: box, height: box }}
      aria-hidden
    >
      <span
        {...stylex.props(styles.faceBack)}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <UserAvatar
          name={back!.name}
          image={back!.avatarUrl}
          size={face}
          style={FACE_CORNER}
        />
      </span>
      <span {...stylex.props(styles.faceFront)} style={{ left: at, top: at }}>
        <UserAvatar
          name={front.name}
          image={front.avatarUrl}
          size={face}
          style={FACE_CORNER}
        />
      </span>
    </span>
  );
}

/** A conversation's leading mark: `#`, a lock, or the person's photo. */
export function ConversationGlyph({
  conversation,
  size = 22,
  presence,
  onPage = false,
}: {
  conversation: Pick<Conversation, "kind" | "name" | "avatarUrl" | "members">;
  size?: IconSize;
  /** A direct message: whether the person is around, as Slack's dot. */
  presence?: "active" | "away";
  /** Drawn on the page (a header), not the sidebar: the dot's cut matches. */
  onPage?: boolean;
}) {
  if (conversation.kind === "dm")
    return (
      <span
        {...stylex.props(styles.dmGlyph)}
        style={{ width: size, height: size }}
      >
        <UserAvatar
          name={conversation.name}
          image={conversation.avatarUrl}
          size={size - 2}
          style={{ borderRadius: radius.sm }}
        />
        {presence && (
          <Dot
            tone={presence === "active" ? "green" : "faint"}
            size={onPage ? "sm" : "badge"}
            // Away is the same ring, hollow, filled with the sidebar so the
            // photo does not show through it.
            hollow={presence !== "active"}
            title={presence === "active" ? "Active" : "Away"}
            className={classString(
              styles.presence,
              onPage && styles.presenceOnPage,
              presence !== "active" &&
                (onPage ? styles.presenceAwayOnPage : styles.presenceAway),
            )}
          />
        )}
      </span>
    );
  if (conversation.kind === "group" && conversation.members?.length)
    return <GroupFaces members={conversation.members} size={size} />;
  if (conversation.kind === "group")
    return (
      <span
        {...stylex.props(styles.groupGlyph)}
        style={{ width: size - 2, height: size - 2, margin: 1 }}
        aria-hidden
      >
        {conversation.name.split(",").length}
      </span>
    );
  const Glyph = conversation.kind === "private" ? IconLock : IconHash;
  return <Glyph size={size} className={classString(styles.channelGlyph)} />;
}

const PLUS_GLYPH = <IconPlus />;

const PAGES = [
  { id: "search", label: "Search", icon: <IconSearch /> },
  { id: "activity", label: "Activity", icon: <IconBell /> },
  { id: "unreads", label: "Unreads", icon: <IconInbox /> },
  { id: "threads", label: "Threads", icon: <IconMessages /> },
  { id: "drafts", label: "Drafts & sent", icon: <IconSend /> },
] as const;

/** Search, Activity, Threads and Drafts & sent, above the sections, as the
 *  tools sit above the session list. Activity counts mentions you have not
 *  seen, Drafts what is waiting to be sent. */
function PageRows({
  activeId,
  onOpen,
  mentions,
  unreads,
}: {
  activeId?: string;
  onOpen: (id: string) => void;
  /** Messages that mention you, for Activity's count. */
  mentions: readonly SearchResult[];
  /** Unread conversations you have not hidden, for Unreads' count. */
  unreads: number;
}) {
  const drafts = useChannelDrafts().length;
  const unseen = unseenCount(mentions, useActivitySeen());
  return (
    <div {...stylex.props(styles.pages)}>
      {PAGES.map((page) => {
        const active = page.id === activeId;
        return (
          <ListRow
            align="center"
            key={page.id}
            className={cn(
              sidebarToolRowClass(active),
              classString(styles.toolRow),
            )}
            aria-current={active ? "page" : undefined}
            onClick={() => onOpen(page.id)}
          >
            <SidebarToolRowBody
              icon={page.icon}
              label={page.label}
              // New mentions call for you, as a channel's do; how many
              // conversations are unread or drafted is only a tally.
              count={
                page.id === "activity" && activeId !== "activity"
                  ? unseen
                  : undefined
              }
              countLabel={`${unseen} new ${unseen === 1 ? "mention" : "mentions"}`}
              tally={
                page.id === "drafts"
                  ? drafts
                  : page.id === "unreads"
                    ? unreads
                    : undefined
              }
              active={active}
            />
          </ListRow>
        );
      })}
    </div>
  );
}

/** What the name dialog is doing: naming a new section (with the
 *  conversation it was asked for from), or renaming one. */
type Naming =
  | { mode: "new"; channelId?: string; draft: string }
  | { mode: "rename"; id: string; draft: string };

function ConversationRow({
  conversation,
  status,
  mentionCount,
  active,
  sections,
  inSection,
  hidden,
  onOpen,
  onNewSection,
  onDropBefore,
  drag,
  picked = false,
}: {
  /** It can be picked up with the mouse and dropped on a section. */
  drag: boolean;
  /** Jump to's keyboard choice: drawn as selected. */
  picked?: boolean;
  conversation: Conversation;
  /** Mouse drag: a conversation dropped on this row goes just before it. */
  onDropBefore?: (channelId: string) => void;
  /** A direct message: the person's presence and status emoji. */
  status?: SlackPersonStatus;
  /** A channel: unread mentions of you, as Slack's red badge. */
  mentionCount?: number;
  active: boolean;
  /** It sits under Hidden. */
  hidden: boolean;
  sections: readonly ChannelSection[];
  /** The section of your own it sits in. */
  inSection?: string;
  onOpen: (id: string) => void;
  onNewSection: (channelId: string) => void;
}) {
  // Muted or mentions only: Slack draws it faint and keeps it plain.
  const level = muteOf(useChannelMutes(), conversation.id);
  // An unsent message waits here: Slack's pencil, while you are elsewhere.
  const drafts = useChannelDrafts();
  const drafted =
    !active &&
    drafts.some(
      (draft) =>
        draft.channelId === conversation.id &&
        !draft.thread &&
        !!draft.text.trim(),
    );
  const unread = !!conversation.unread && lightsUp(level);
  const muted = level === "nothing";
  const targets = sections.filter((section) => section.id !== inSection);
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={
          <ListRow
            align="center"
            aria-current={active ? "page" : undefined}
            onClick={() => onOpen(conversation.id)}
            // Loaded on the way to the click, so it opens at once.
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse")
                prefetchConversation(conversation.id);
            }}
            data-channel-unread={(unread && !active) || undefined}
            // Drag to move: onto a section's header or a row in one.
            draggable={drag || undefined}
            onDragStart={(event) => {
              event.dataTransfer.setData(CHANNEL_DRAG, conversation.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => {
              if (!onDropBefore || !isChannelDrag(event)) return;
              event.preventDefault();
            }}
            onDrop={(event) => {
              const id = event.dataTransfer.getData(CHANNEL_DRAG);
              if (!onDropBefore || !id) return;
              event.preventDefault();
              event.stopPropagation();
              if (id !== conversation.id) onDropBefore(id);
            }}
            data-jump-picked={picked || undefined}
            className={cn(
              sidebarToolRowClass(active || picked),
              classString(
                styles.toolRow,
                styles.conversationRow,
                muted && !active && styles.mutedRow,
              ),
            )}
          />
        }
      >
        <ConversationGlyph
          conversation={conversation}
          presence={status?.presence}
        />
        <span {...stylex.props(styles.conversationName)}>
          {conversation.name}
        </span>
        {status?.statusEmoji && (
          <span
            title={status.statusText}
            aria-label={status.statusText || "Status"}
            {...stylex.props(styles.shrink0)}
          >
            {status.statusEmoji.startsWith("http") ? (
              <img
                src={status.statusEmoji}
                alt=""
                {...stylex.props(styles.statusEmoji)}
              />
            ) : (
              status.statusEmoji
            )}
          </span>
        )}
        <span {...stylex.props(styles.spacer)} />
        {drafted && (
          <IconPencil
            size={20}
            aria-label="Draft"
            {...stylex.props(styles.mutedGlyph)}
          />
        )}
        {muted && (
          <IconBellOff
            size={20}
            aria-label="Muted"
            {...stylex.props(styles.mutedGlyph)}
          />
        )}
        {!!(
          (unread && conversation.unreadCount) ||
          (!muted && mentionCount)
        ) && (
          <CountBadge
            inline
            count={(unread && conversation.unreadCount) || mentionCount || 0}
            label={
              unread && conversation.unreadCount
                ? `${conversation.unreadCount} unread`
                : `${mentionCount} ${mentionCount === 1 ? "mention" : "mentions"}`
            }
            className={classString(styles.end)}
          />
        )}
      </ContextMenu.Trigger>
      <ContextMenu.Popup>
        <ContextMenu.SubmenuRoot>
          <ContextMenu.SubmenuTrigger>
            <IconFolderPlus size={20} className={MENU_ICON} />
            <MenuLabel>Move to section</MenuLabel>
            <ContextMenu.SubmenuArrow />
          </ContextMenu.SubmenuTrigger>
          <Menu.Popup>
            {targets.map((section) => (
              <Menu.Item
                key={section.id}
                onClick={() =>
                  moveChannelToSection(conversation.id, section.id)
                }
              >
                <MenuLabel>
                  {section.emoji ? `${section.emoji} ` : ""}
                  {section.name}
                </MenuLabel>
              </Menu.Item>
            ))}
            {targets.length > 0 && <Menu.Separator />}
            <Menu.Item onClick={() => onNewSection(conversation.id)}>
              <MenuLabel>New section…</MenuLabel>
            </Menu.Item>
          </Menu.Popup>
        </ContextMenu.SubmenuRoot>
        {inSection && (
          <ContextMenu.Item
            onClick={() => moveChannelToSection(conversation.id, null)}
          >
            <IconX size={20} className={MENU_ICON} />
            <MenuLabel>Remove from section</MenuLabel>
          </ContextMenu.Item>
        )}
        {unread && (
          <ContextMenu.Item
            onClick={() =>
              void markConversationsRead([conversation]).then(
                (count) =>
                  !count &&
                  toast("Couldn't mark it read", { variant: "error" }),
              )
            }
          >
            <IconCheck size={20} className={MENU_ICON} />
            <MenuLabel>Mark as read</MenuLabel>
          </ContextMenu.Item>
        )}
        <MuteItem
          id={conversation.id}
          channel={
            conversation.kind === "channel" || conversation.kind === "private"
          }
        />
        <MuteSubmenu id={conversation.id} />
        <ContextMenu.Item onClick={() => copyConversationLink(conversation.id)}>
          <IconLink size={20} className={MENU_ICON} />
          <MenuLabel>Copy link</MenuLabel>
        </ContextMenu.Item>
        <ContextMenu.Separator />
        <ContextMenu.Item
          onClick={() => setChannelsHidden([conversation.id], !hidden)}
        >
          {hidden ? (
            <IconEye size={20} className={MENU_ICON} />
          ) : (
            <IconEyeOff size={20} className={MENU_ICON} />
          )}
          <MenuLabel>{hidden ? "Show in sidebar" : "Hide"}</MenuLabel>
        </ContextMenu.Item>
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );
}

function Group({
  group,
  people,
  mentions,
  onNewMessage,
  index,
  sectionCount,
  sections,
  activeId,
  onOpen,
  touch,
  onNewSection,
  onRename,
  onDelete,
}: {
  group: SidebarGroup;
  /** The people in direct messages: presence and status emoji. */
  people: ReadonlyMap<string, SlackPersonStatus>;
  /** Channels' unread mentions of you, for their badge. */
  mentions: ReadonlyMap<string, number>;
  onNewMessage: () => void;
  index: number;
  sectionCount: number;
  sections: readonly ChannelSection[];
  activeId?: string;
  onOpen: (id: string) => void;
  touch: boolean;
  onNewSection: (channelId?: string) => void;
  onRename: (section: ChannelSection) => void;
  onDelete: (section: ChannelSection) => void;
}) {
  // Hidden starts folded: it is there to find things, not to read. A
  // folded group still shows its unread rows and the open one, as Slack's.
  const open = !isFolded(group.key, useFlippedGroups());
  const [dropping, setDropping] = useState(false);
  const sort = useSidebarSort();
  const setOpen = (next: boolean) => setGroupFolded(group.key, !next);
  const section = group.section;
  // Your sections take drops, and so do Channels and Direct messages,
  // which take a conversation back out of a section. Mouse only.
  const target: string | null | undefined = touch
    ? undefined
    : section
      ? section.id
      : group.key === "channels" || group.key === "direct"
        ? null
        : undefined;
  const dropHandlers =
    target === undefined
      ? undefined
      : {
          onDragOver: (event: React.DragEvent) => {
            if (!isChannelDrag(event)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDropping(true);
          },
          onDragLeave: (event: React.DragEvent) => {
            const next = event.relatedTarget;
            if (!(next instanceof Node && event.currentTarget.contains(next)))
              setDropping(false);
          },
          onDrop: (event: React.DragEvent) => {
            setDropping(false);
            const id = event.dataTransfer.getData(CHANNEL_DRAG);
            if (!id) return;
            event.preventDefault();
            moveChannelToSection(id, target);
          },
        };
  const ids = group.rows.map((row) => row.id);
  const unreadRows = group.rows.filter((row) => row.unread || row.unreadCount);
  const shown = open
    ? group.rows
    : group.key === "hidden"
      ? []
      : foldedRows(group.rows, activeId);
  const markAllRead = async () => {
    const count = await markConversationsRead(unreadRows);
    if (count < unreadRows.length)
      toast("Some conversations couldn't be marked read", {
        variant: "error",
      });
  };
  // A built-in group with nothing left in it has nothing to say; an empty
  // section of your own stays, so you can see where to move things.
  // Channels and Direct messages stay for their "Add" rows.
  if (
    !group.rows.length &&
    !section &&
    group.key !== "channels" &&
    group.key !== "direct"
  )
    return null;
  return (
    <div
      {...stylex.props(styles.group, dropping && styles.dropping)}
      {...dropHandlers}
    >
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={
            <ListRow
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              variant="bare"
              // The session list's new-layout lane caption (LANE_NEW_LAYOUT
              // in sidebar-classes): the rows' size and weight, in muted ink.
              xstyle={[
                styles.groupHead,
                touch ? styles.groupHeadTouch : styles.groupHeadCaption,
                focusStyles.ringInset,
              ]}
            />
          }
        >
          {group.emoji && <span aria-hidden>{group.emoji}</span>}
          <span {...stylex.props(styles.truncate)}>{group.title}</span>
          {group.key === "hidden" && (
            // Set apart by ink alone, like a session lane's count.
            <span {...stylex.props(styles.groupCount)}>{ids.length}</span>
          )}
          <IconChevronDown
            size={20}
            className={classString(
              styles.groupChevron,
              !open && styles.groupChevronClosed,
            )}
          />
        </ContextMenu.Trigger>
        <ContextMenu.Popup>
          {section && (
            <>
              <ContextMenu.Item onClick={() => onRename(section)}>
                <IconPencil size={20} className={MENU_ICON} />
                <MenuLabel>Rename section</MenuLabel>
              </ContextMenu.Item>
              {index > 0 && (
                <ContextMenu.Item onClick={() => moveSection(section.id, -1)}>
                  <IconArrowUp size={20} className={MENU_ICON} />
                  <MenuLabel>Move up</MenuLabel>
                </ContextMenu.Item>
              )}
              {index < sectionCount - 1 && (
                <ContextMenu.Item onClick={() => moveSection(section.id, 1)}>
                  <IconArrowDown size={20} className={MENU_ICON} />
                  <MenuLabel>Move down</MenuLabel>
                </ContextMenu.Item>
              )}
            </>
          )}
          {unreadRows.length > 0 && (
            <ContextMenu.Item onClick={() => void markAllRead()}>
              <IconCheck size={20} className={MENU_ICON} />
              <MenuLabel>Mark all as read</MenuLabel>
            </ContextMenu.Item>
          )}
          <ContextMenu.SubmenuRoot>
            <ContextMenu.SubmenuTrigger>
              <IconChevronsUpDown size={20} className={MENU_ICON} />
              <MenuLabel>Sort</MenuLabel>
              <ContextMenu.SubmenuArrow />
            </ContextMenu.SubmenuTrigger>
            <Menu.Popup>
              {SORTS.map((option) => (
                <Menu.Item
                  key={option.id}
                  onClick={() => setSidebarSort(option.id)}
                >
                  <MenuLabel>{option.label}</MenuLabel>
                  <ContextMenu.Check on={sort === option.id} />
                </Menu.Item>
              ))}
            </Menu.Popup>
          </ContextMenu.SubmenuRoot>
          <ContextMenu.Item onClick={() => onNewSection()}>
            <IconFolderPlus size={20} className={MENU_ICON} />
            <MenuLabel>New section…</MenuLabel>
          </ContextMenu.Item>
          {group.key === "channels" && (
            <ContextMenu.Item onClick={() => setChannelsHidden(ids, true)}>
              <IconEyeOff size={20} className={MENU_ICON} />
              <MenuLabel>Hide all {ids.length}</MenuLabel>
            </ContextMenu.Item>
          )}
          {group.key === "hidden" && (
            <ContextMenu.Item onClick={() => setChannelsHidden(ids, false)}>
              <IconEye size={20} className={MENU_ICON} />
              <MenuLabel>Show all in sidebar</MenuLabel>
            </ContextMenu.Item>
          )}
          {section && (
            <>
              <ContextMenu.Separator />
              <ContextMenu.Item onClick={() => onDelete(section)} tone="danger">
                <IconTrash size={20} className={classString(styles.danger)} />
                <MenuLabel>Delete section</MenuLabel>
              </ContextMenu.Item>
            </>
          )}
        </ContextMenu.Popup>
      </ContextMenu.Root>
      {shown.length > 0 || open ? (
        <div {...stylex.props(styles.rows)}>
          {shown.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              status={
                conversation.userId
                  ? people.get(conversation.userId)
                  : undefined
              }
              mentionCount={mentions.get(conversation.id)}
              active={conversation.id === activeId}
              sections={sections}
              inSection={section?.id}
              hidden={group.key === "hidden"}
              onOpen={onOpen}
              onNewSection={onNewSection}
              drag={!touch && group.key !== "hidden"}
              onDropBefore={
                section && !touch && sort === "default"
                  ? (id) => {
                      setDropping(false);
                      moveChannelToSection(id, section.id, conversation.id);
                    }
                  : undefined
              }
            />
          ))}
          {open &&
            group.key === "channels" && (
              // Slack's "Add channels" under its channels: browse and join.
              <ListRow
                align="center"
                onClick={() => onOpen("browse")}
                aria-current={activeId === "browse" ? "page" : undefined}
                className={cn(
                  sidebarToolRowClass(activeId === "browse"),
                  classString(styles.toolRow, styles.addRow),
                )}
              >
                <SidebarToolRowBody
                  icon={PLUS_GLYPH}
                  label="Add channels"
                  active={activeId === "browse"}
                />
              </ListRow>
            )}
          {open &&
            group.key === "direct" && (
              // Slack's "New message": a direct or group message with anyone.
              <ListRow
                align="center"
                onClick={onNewMessage}
                className={cn(
                  sidebarToolRowClass(false),
                  classString(styles.toolRow),
                )}
              >
                <SidebarToolRowBody
                  icon={PLUS_GLYPH}
                  label="New message"
                  active={false}
                />
              </ListRow>
            )}
          {open && section && !group.rows.length && (
            <p {...stylex.props(styles.sectionHint)}>
              Right-click a channel to move it here
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A person's Slack sidebar: their own sections first (Start, Projects, ...),
 * then the other channels, then direct and group messages, with unread ones
 * in bold and a count on a direct message, as Slack shows them. Right-click a
 * row, or long-press it on a touch screen, to move it between sections.
 */
export function ConversationList({
  conversations,
  activeId,
  loading,
  error,
  onOpen,
  touch = false,
}: {
  conversations: readonly Conversation[];
  activeId?: string;
  loading: boolean;
  error: string | null;
  onOpen: (id: string) => void;
  /** Phone rows: 44px targets. */
  touch?: boolean;
}) {
  const sections = useChannelSections();
  const hidden = useHiddenChannels();
  const unreads = unreadConversations(conversations, hidden).length;
  const [naming, setNaming] = useState<Naming | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [newMessage, setNewMessage] = useState(false);
  // Slack's "Jump to": type part of a name to narrow the list to it.
  const [jump, setJump] = useState("");
  // Up and Down move through Jump to's results; Enter opens this one.
  const [cursor, setCursor] = useState(0);
  // Slack's switcher finds people too: anyone without a DM yet, loaded the
  // first time something is typed.
  const [everyone, setEveryone] = useState<SlackMentionUser[] | null>(null);
  const typing = !!jump.trim();
  useEffect(() => {
    if (!typing || everyone) return;
    let alive = true;
    void fetchSlackUsers().then((users) => alive && setEveryone(users));
    return () => {
      alive = false;
    };
  }, [typing, everyone]);
  const sort = useSidebarSort();
  // Mentions of you: Activity's count and each channel's badge.
  const activity = useChannelActivity();
  const mentionBadges = mentionCounts(
    activity.items ?? [],
    conversations,
    useReadMarks(),
  );
  // Hidden direct messages are not worth a Slack call each.
  const people = usePeopleStatus(
    conversations.flatMap((c) =>
      c.kind === "dm" && c.userId && !hidden.has(c.id) ? [c.userId] : [],
    ),
  );

  if (loading)
    return (
      <div {...stylex.props(styles.list)}>
        <PageRows
          activeId={activeId}
          onOpen={onOpen}
          mentions={activity.items ?? []}
          unreads={unreads}
        />
        <ListSkeleton
          rows={8}
          variant="bare"
          className={classString(styles.skeleton)}
        />
      </div>
    );
  if (error && !conversations.length)
    return (
      <div {...stylex.props(styles.list)}>
        <PageRows
          activeId={activeId}
          onOpen={onOpen}
          mentions={activity.items ?? []}
          unreads={unreads}
        />
        <InlineAlert appearance="plain" xstyle={styles.alert}>
          {error}
        </InlineAlert>
      </div>
    );
  const groups = sidebarGroups(conversations, sections, hidden, activeId).map(
    (group) => ({ ...group, rows: sortedRows(group.rows, sort) }),
  );
  const matches = jumpMatches(conversations, jump);
  const openMatch = (id: string) => {
    setJump("");
    onOpen(id);
  };
  const withDm = new Set(conversations.flatMap((c) => c.userId ?? []));
  const personMatches =
    typing && everyone && !jump.trim().startsWith("#")
      ? pickCandidates(everyone, jump, withDm, 5)
      : [];
  const shown = matches.slice(0, 30);
  const total = shown.length + personMatches.length;
  const openPerson = async (person: SlackMentionUser) => {
    setJump("");
    const id = await startConversation([person.id]);
    if (id) onOpen(id);
  };
  const commit = () => {
    if (!naming?.draft.trim()) return;
    if (naming.mode === "new") createSection(naming.draft, naming.channelId);
    else renameSection(naming.id, naming.draft);
    setNaming(null);
  };
  return (
    <div {...stylex.props(styles.list)}>
      <PageRows
        activeId={activeId}
        onOpen={onOpen}
        mentions={activity.items ?? []}
        unreads={unreads}
      />
      {/* Jump to is a row of the list, not a slab between its parts: at
          rest it reads like the rows around it, and the well only shows
          under the pointer and while you type. */}
      <label {...stylex.props(styles.jump)}>
        <span {...stylex.props(styles.jumpGlyph)}>
          <IconFilter size={22} />
        </span>
        <Input
          value={jump}
          size="sm"
          appearance="bare"
          xstyle={styles.jumpInput}
          aria-label="Jump to"
          placeholder="Jump to…"
          onChange={(event) => {
            setJump(event.target.value);
            setCursor(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && jump) {
              event.preventDefault();
              setJump("");
            } else if (
              (event.key === "ArrowDown" || event.key === "ArrowUp") &&
              total
            ) {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              setCursor(
                (at) => (Math.min(at, total - 1) + step + total) % total,
              );
              requestAnimationFrame(() =>
                document
                  .querySelector("[data-jump-picked]")
                  ?.scrollIntoView({ block: "nearest" }),
              );
            } else if (event.key === "Enter" && total) {
              event.preventDefault();
              const at = Math.min(cursor, total - 1);
              const conversation = shown[at];
              if (conversation) openMatch(conversation.id);
              else void openPerson(personMatches[at - shown.length]!);
            }
          }}
        />
      </label>
      {jump.trim() ? (
        <div {...stylex.props(styles.rows, styles.jumpResults)}>
          {matches.length ? (
            shown.map((conversation, index) => (
              <ConversationRow
                key={conversation.id}
                picked={index === Math.min(cursor, total - 1)}
                conversation={conversation}
                status={
                  conversation.userId
                    ? people.get(conversation.userId)
                    : undefined
                }
                mentionCount={mentionBadges.get(conversation.id)}
                active={conversation.id === activeId}
                sections={sections}
                hidden={hidden.has(conversation.id)}
                drag={false}
                onOpen={openMatch}
                onNewSection={(channelId) =>
                  setNaming({ mode: "new", channelId, draft: "" })
                }
              />
            ))
          ) : personMatches.length ? null : (
            <p {...stylex.props(styles.sectionHint)}>No conversations match</p>
          )}
          {personMatches.length > 0 && (
            <>
              <p {...stylex.props(styles.sectionHint, styles.peopleHint)}>
                People
              </p>
              {personMatches.map((person, index) => (
                <ListRow
                  align="center"
                  key={person.id}
                  onClick={() => void openPerson(person)}
                  data-jump-picked={
                    shown.length + index === Math.min(cursor, total - 1) ||
                    undefined
                  }
                  className={cn(
                    sidebarToolRowClass(
                      shown.length + index === Math.min(cursor, total - 1),
                    ),
                    classString(styles.toolRow),
                  )}
                >
                  <SidebarToolRowBody
                    icon={
                      <UserAvatar
                        name={person.name}
                        image={person.image}
                        size={20}
                        style={{ borderRadius: radius.sm }}
                      />
                    }
                    label={person.realName || person.name}
                    active={false}
                  />
                </ListRow>
              ))}
            </>
          )}
        </div>
      ) : null}
      {!jump.trim() &&
        groups.map((group, index) => (
          <Group
            key={group.key}
            group={group}
            people={people}
            mentions={mentionBadges}
            onNewMessage={() => setNewMessage(true)}
            index={index}
            sectionCount={sections.length}
            sections={sections}
            activeId={activeId}
            onOpen={onOpen}
            touch={touch}
            onNewSection={(channelId) =>
              setNaming({ mode: "new", channelId, draft: "" })
            }
            onRename={(section) =>
              setNaming({ mode: "rename", id: section.id, draft: section.name })
            }
            onDelete={(section) =>
              confirm({
                title: `Delete ${section.name}?`,
                description:
                  "Its channels go back under Channels and Direct messages.",
                confirmLabel: "Delete",
                destructive: true,
                onConfirm: () => deleteSection(section.id),
              })
            }
          />
        ))}
      <NewMessageDialog
        open={newMessage}
        onClose={() => setNewMessage(false)}
        onOpened={onOpen}
      />
      <RenameDialog
        title={naming?.mode === "rename" ? "Rename section" : "New section"}
        submitLabel={naming?.mode === "rename" ? "Rename" : "Create"}
        placeholder="Projects"
        draft={naming?.draft ?? null}
        onDraftChange={(draft) => naming && setNaming({ ...naming, draft })}
        onCommit={commit}
        onCancel={() => setNaming(null)}
      />
      {confirmDialog}
    </div>
  );
}

const styles = stylex.create({
  dmGlyph: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  /** Slack's presence dot on the photo's corner, cut out of the sidebar. */
  presence: {
    position: "absolute",
    right: channelScale.presenceBleed,
    bottom: channelScale.presenceBleed,
    boxShadow: channelScale.presenceRing,
  },
  presenceAway: { backgroundColor: color.sidebar },
  presenceOnPage: { boxShadow: channelScale.presenceRingPage },
  presenceAwayOnPage: { backgroundColor: color.page },
  groupGlyph: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  channelGlyph: { flexShrink: 0, color: color.faint },
  // The first row starts as far under the title as a session list's does,
  // and Jump to follows the rows at their own pitch.
  // 2px between rows, as in the session list, so a hover pill never
  // touches the open row's plate; Jump to follows at the same step.
  pages: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    paddingTop: space.s4,
    paddingBottom: space.s2,
  },
  /**
   * The rows wear the sidebar's tool-row look (`sidebarToolRow`, still
   * utilities), whose hover layer paints the wash; the row itself keeps
   * its fill under the pointer. Written against `aria-current` so the rule
   * outranks the list row's own hover wash rather than racing it on
   * stylesheet order.
   */
  toolRow: {
    backgroundColor: {
      default: null,
      ":is([aria-current]):hover": {
        default: null,
        [media.hover]: color.selected,
      },
      ":not([aria-current]):hover": {
        default: null,
        [media.hover]: color.transparent,
      },
    },
  },
  /** Unread, as Slack shows it: bold and bright. */
  conversationRow: {
    fontWeight: { default: null, ":is([data-channel-unread])": weight.strong },
    color: { default: null, ":is([data-channel-unread])": color.fg },
  },
  /** Add channels stays dim while its page is open: it is an action. */
  addRow: { color: { default: null, ":is([aria-current])": color.dim } },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // A conversation's name centres halfway between its x-height and its cap
  // band. The names are lowercase (a channel's always): a line box or cap
  // band centred on the row read low on a Mac, and the x-height alone put
  // the ascenders of `design-polish` high in the plate. The trim shrinks the
  // box to the x-height, and the translate lowers that band by a quarter of
  // the cap to x-height step, in whatever font renders. It is a transform,
  // not padding or `top`, because layout snaps a text offset to whole CSS
  // pixels and this step is under one; a transform lands on device pixels.
  // The box clips only across the line, never above or below it.
  conversationName: {
    minWidth: 0,
    overflowX: "clip",
    overflowY: "visible",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textBox: "trim-both ex alphabetic",
    transform: "translateY(calc((1cap - 1ex) / 4))",
  },
  shrink0: { flexShrink: 0 },
  // A muted conversation reads one step back, as Slack's.
  mutedRow: { color: color.faint },
  mutedGlyph: { flexShrink: 0, color: color.faint },
  statusEmoji: { width: space.s16, height: space.s16 },
  spacer: { flex: "1 1 0%" },
  end: { marginLeft: "auto" },
  // Groups part at the session list's group gap (14px, 8px compact); the
  // phone list, with its taller rows, keeps a wider step.
  group: {
    marginTop: {
      default: space.s16,
      [media.desktop]: sidebarScale.groupGapVar,
    },
    borderRadius: radius.md,
  },
  /** A conversation dragged over a group that takes it. */
  dropping: { backgroundColor: color.selected },
  /** A section's caption: a label, so it brightens but takes no wash. */
  groupHead: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingBlock: 0,
    paddingInline: channelScale.railPad,
    fontSize: { default: text.body, [media.desktop]: text.itemTitle },
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  groupHeadTouch: { minHeight: controlHeight.touch },
  groupHeadCaption: { height: channelScale.captionHeight, minHeight: 0 },
  /** A group message's faces, inset a pixel inside the glyph's box. */
  faceSolo: { display: "inline-flex", flexShrink: 0, margin: stroke.hairline },
  faces: {
    position: "relative",
    display: "inline-block",
    flexShrink: 0,
    margin: stroke.hairline,
  },
  faceBack: { position: "absolute", top: 0, left: 0, display: "inline-flex" },
  faceFront: { position: "absolute", display: "inline-flex" },
  groupCount: {
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  groupChevron: {
    flexShrink: 0,
    color: color.faint,
    transitionProperty: "transform, translate, scale, rotate",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  groupChevronClosed: { rotate: "-90deg" },
  danger: { color: color.red },
  // The session list's 2px between rows: pills stand apart.
  rows: { display: "flex", flexDirection: "column", gap: space.s2 },
  /** Jump to: the field's text on the rows' rail. */
  /** Jump to: a tool row's box (rail, gap, pad, corner) holding a bare
   *  field, so its words sit on the labels' edge. */
  jump: {
    display: "flex",
    alignItems: "center",
    gap: sidebarScale.railGap,
    paddingInline: sidebarScale.railPadVar,
    paddingBlock: { default: sidebarToolScale.padVar, [media.phone]: space.s0 },
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    cursor: "text",
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
      ":focus-within": color.hover,
    },
    transitionProperty: "background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** The matches start a step under the field's well. */
  jumpResults: { paddingTop: space.s4 },
  jumpGlyph: { display: "inline-flex", flexShrink: 0, color: color.faint },
  // The rail's height on desktop, so the row keeps the rows' pitch; a
  // phone keeps the field's touch height.
  jumpInput: {
    minWidth: 0,
    height: {
      default: controlHeight.touch,
      [media.desktop]: sidebarScale.rail,
    },
    minHeight: {
      default: controlHeight.touch,
      [media.desktop]: sidebarScale.rail,
    },
    flex: "1 1 0%",
    // The rows' size; a phone keeps the no-zoom input size.
    fontSize: { default: text.inputPhone, [media.desktop]: text.itemTitle },
    fontWeight: weight.medium,
  },
  sectionHint: {
    margin: 0,
    paddingInline: channelScale.railPad,
    paddingBlock: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  /** People under the conversations, a step apart as a group. */
  peopleHint: { paddingTop: space.s10 },
  list: { paddingBottom: space.s16 },
  skeleton: { paddingInline: space.s8 },
  alert: { marginInline: space.s12, marginBlock: space.s16 },
});
