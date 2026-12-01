import { useChannelActivity } from "../../hooks/useChannelActivity";
import { prefetchConversation } from "../../lib/channel-message-cache";
import { useActivitySeen } from "../../lib/channel-activity";
import { unseenCount } from "../../lib/channel-activity-model";
import { mentionCounts } from "../../lib/channel-notify-model";
import { unreadConversations } from "../../lib/channel-unreads-model";
import { useReadMarks } from "../../lib/channel-read-marks";
import { useState } from "react";
import { markConversationsRead } from "../../lib/channel-mark-read";
import { toast } from "../../ui/toast";
import { Input } from "../../ui/input";
import { useChannelMutes } from "../../lib/channel-mute";
import { lightsUp, muteOf } from "../../lib/channel-mute-model";
import { MuteSubmenu } from "./MuteMenu";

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
import { cn } from "../../ui/cn";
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
  IconFolderPlus,
  IconHash,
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
      <span className="inline-flex shrink-0" style={{ margin: 1 }} aria-hidden>
        <UserAvatar
          name={back!.name}
          image={back!.avatarUrl}
          size={box}
          className="rounded-sm"
        />
      </span>
    );
  const face = Math.round(box * 0.7);
  const at = box - face;
  const gap = 1.5;
  const mask = punchedMask(face, at - gap, face + gap * 2);
  return (
    <span
      className="relative inline-block shrink-0"
      style={{ width: box, height: box, margin: 1 }}
      aria-hidden
    >
      <span
        className="absolute top-0 left-0 inline-flex"
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <UserAvatar
          name={back!.name}
          image={back!.avatarUrl}
          size={face}
          className="rounded-sm"
        />
      </span>
      <UserAvatar
        name={front.name}
        image={front.avatarUrl}
        size={face}
        className="absolute rounded-sm"
        style={{ left: at, top: at }}
      />
    </span>
  );
}

/** A conversation's leading mark: `#`, a lock, or the person's photo. */
export function ConversationGlyph({
  conversation,
  size = 22,
  presence,
}: {
  conversation: Pick<Conversation, "kind" | "name" | "avatarUrl" | "members">;
  size?: IconSize;
  /** A direct message: whether the person is around, as Slack's dot. */
  presence?: "active" | "away";
}) {
  if (conversation.kind === "dm")
    return (
      <span
        className="relative inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <UserAvatar
          name={conversation.name}
          image={conversation.avatarUrl}
          size={size - 2}
          className="rounded-sm"
        />
        {presence && (
          <Dot
            tone={presence === "active" ? "green" : "faint"}
            size="badge"
            // Away is the same ring, hollow, filled with the sidebar so the
            // photo does not show through it.
            hollow={presence !== "active"}
            title={presence === "active" ? "Active" : "Away"}
            className={cn(
              "absolute -right-0.5 -bottom-0.5 ring-2 ring-sidebar",
              presence !== "active" && "bg-sidebar",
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
        className="inline-flex shrink-0 items-center justify-center rounded-sm bg-hover text-meta font-semibold text-dim tabular-nums"
        style={{ width: size - 2, height: size - 2, margin: 1 }}
        aria-hidden
      >
        {conversation.name.split(",").length}
      </span>
    );
  const Glyph = conversation.kind === "private" ? IconLock : IconHash;
  return <Glyph size={size} className="shrink-0 text-faint" />;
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
    <div className="flex flex-col gap-0.5 pb-3">
      {PAGES.map((page) => {
        const active = page.id === activeId;
        return (
          <ListRow
            key={page.id}
            className={cn(
              sidebarToolRowClass(active),
              active ? "hover:bg-selected" : "hover:bg-transparent",
            )}
            aria-current={active ? "page" : undefined}
            onClick={() => onOpen(page.id)}
          >
            <SidebarToolRowBody
              icon={page.icon}
              label={page.label}
              count={
                page.id === "drafts"
                  ? drafts
                  : page.id === "activity" && activeId !== "activity"
                    ? unseen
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
}: {
  conversation: Conversation;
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
  const unread = !!conversation.unread && lightsUp(level);
  const muted = level === "nothing";
  const targets = sections.filter((section) => section.id !== inSection);
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={
          <ListRow
            aria-current={active ? "page" : undefined}
            onClick={() => onOpen(conversation.id)}
            // Loaded on the way to the click, so it opens at once.
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse")
                prefetchConversation(conversation.id);
            }}
            className={cn(
              sidebarToolRowClass(active),
              active ? "hover:bg-selected" : "hover:bg-transparent",
              unread && !active && "font-semibold text-fg",
              muted && !active && "text-faint",
            )}
          />
        }
      >
        <ConversationGlyph
          conversation={conversation}
          presence={status?.presence}
        />
        <span className="min-w-0 truncate">{conversation.name}</span>
        {status?.statusEmoji && (
          <span
            title={status.statusText}
            aria-label={status.statusText || "Status"}
            className="shrink-0"
          >
            {status.statusEmoji.startsWith("http") ? (
              <img src={status.statusEmoji} alt="" className="size-4" />
            ) : (
              status.statusEmoji
            )}
          </span>
        )}
        <span className="flex-1" />
        {muted && (
          <IconBellOff
            size={20}
            aria-label="Muted"
            className="shrink-0 text-faint"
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
            className="ml-auto"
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
        <MuteSubmenu id={conversation.id} />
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
  const sort = useSidebarSort();
  const setOpen = (next: boolean) => setGroupFolded(group.key, !next);
  const section = group.section;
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
    <div className="mt-3 first:mt-1">
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={
            <ListRow
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className={cn(
                // The session list's new-layout lane caption (LANE_NEW_LAYOUT
                // in sidebar-classes): the rows' size and weight, in muted ink.
                "items-center gap-1 py-0 px-[calc(var(--sidebar-icon-left,16px)-var(--sidebar-nav-x,10px))] text-body font-medium text-dim hover:bg-transparent hover:text-fg desktop:text-item-title",
                touch ? "min-h-11" : "h-[var(--sidebar-cap-h,28px)] min-h-0",
              )}
            />
          }
        >
          {group.emoji && <span aria-hidden>{group.emoji}</span>}
          <span className="min-w-0 truncate">{group.title}</span>
          {group.key === "hidden" && (
            // Set apart by ink alone, like a session lane's count.
            <span className="text-faint tabular-nums">{ids.length}</span>
          )}
          <IconChevronDown
            size={20}
            className={cn(
              "shrink-0 text-faint transition-transform",
              !open && "-rotate-90",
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
                <IconTrash size={20} className="text-red" />
                <MenuLabel>Delete section</MenuLabel>
              </ContextMenu.Item>
            </>
          )}
        </ContextMenu.Popup>
      </ContextMenu.Root>
      {shown.length > 0 || open ? (
        <div className="flex flex-col gap-0.5">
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
            />
          ))}
          {open &&
            group.key === "channels" && (
              // Slack's "Add channels" under its channels: browse and join.
              <ListRow
                onClick={() => onOpen("browse")}
                aria-current={activeId === "browse" ? "page" : undefined}
                className={cn(
                  sidebarToolRowClass(activeId === "browse"),
                  "text-dim hover:text-fg",
                  activeId === "browse"
                    ? "hover:bg-selected"
                    : "hover:bg-transparent",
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
                onClick={onNewMessage}
                className={cn(
                  sidebarToolRowClass(false),
                  "text-dim hover:bg-transparent hover:text-fg",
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
            <p className="px-[calc(var(--sidebar-icon-left,16px)-var(--sidebar-nav-x,10px))] py-1 text-meta text-faint">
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
      <div className="pb-4">
        <PageRows
          activeId={activeId}
          onOpen={onOpen}
          mentions={activity.items ?? []}
          unreads={unreads}
        />
        <ListSkeleton rows={8} variant="bare" className="px-2" />
      </div>
    );
  if (error && !conversations.length)
    return (
      <div className="pb-4">
        <PageRows
          activeId={activeId}
          onOpen={onOpen}
          mentions={activity.items ?? []}
          unreads={unreads}
        />
        <InlineAlert appearance="plain" className="mx-3 my-4">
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
  const commit = () => {
    if (!naming?.draft.trim()) return;
    if (naming.mode === "new") createSection(naming.draft, naming.channelId);
    else renameSection(naming.id, naming.draft);
    setNaming(null);
  };
  return (
    <div className="pb-4">
      <PageRows
        activeId={activeId}
        onOpen={onOpen}
        mentions={activity.items ?? []}
        unreads={unreads}
      />
      <div className="px-[calc(var(--sidebar-icon-left,16px)-var(--sidebar-nav-x,10px)-8px)] pb-2">
        <Input
          value={jump}
          size={touch ? "md" : "sm"}
          aria-label="Jump to"
          placeholder="Jump to…"
          onChange={(event) => setJump(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && jump) {
              event.preventDefault();
              setJump("");
            } else if (event.key === "Enter" && matches[0]) {
              event.preventDefault();
              openMatch(matches[0].id);
            }
          }}
        />
      </div>
      {jump.trim() ? (
        <div className="flex flex-col gap-0.5">
          {matches.length ? (
            matches
              .slice(0, 30)
              .map((conversation) => (
                <ConversationRow
                  key={conversation.id}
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
                  onOpen={openMatch}
                  onNewSection={(channelId) =>
                    setNaming({ mode: "new", channelId, draft: "" })
                  }
                />
              ))
          ) : (
            <p className="px-[calc(var(--sidebar-icon-left,16px)-var(--sidebar-nav-x,10px))] py-1 text-meta text-faint">
              No conversations match
            </p>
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
