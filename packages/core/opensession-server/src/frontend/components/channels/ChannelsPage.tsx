import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useBackSwipe } from "../../hooks/useBackSwipe";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { PULL_TRIGGER } from "../../lib/edge-swipe";
import { Spinner } from "../../ui/spinner";
import { useChannelMessages } from "../../hooks/useChannelMessages";
import { useNavigation } from "../../hooks/useNavigation";
import type { Route } from "../../lib/app-route";
import { cachedInfo, loadInfo } from "../../lib/channel-message-cache";
import {
  setChannelText,
  fetchThreadParent,
  pinMessage,
  remindMessage,
  type ChannelMessage,
  type Conversation,
  type ConversationInfo,
} from "../../lib/api/slack-channels";
import {
  dayTs,
  jumpPresets,
  landingTs,
  needsOlder,
  onJump,
  takeJump,
} from "../../lib/channel-jump";
import {
  heldBottom,
  recallScroll,
  rememberScroll,
  topMark,
  type ScrollMark,
} from "../../lib/channel-scroll";
import { sidebarGroups } from "../../lib/channel-section-model";
import {
  useChannelSections,
  useHiddenChannels,
} from "../../lib/channel-sections";
import {
  stepConversation,
  stepUnreadConversation,
} from "../../lib/channel-switcher";
import { setChannelMute, useChannelMutes } from "../../lib/channel-mute";
import { lightsUp, muteOf } from "../../lib/channel-mute-model";
import {
  lastEditable,
  layoutMessages,
  newSince,
  unreadBannerLabel,
  type ReactionLook,
  plusReaction,
  reactionLook,
} from "../../lib/channel-messages";
import { useCustomEmoji } from "../../lib/custom-emoji";
import {
  commandsFor,
  parseCommand,
  THREAD_COMMANDS,
  type ChannelCommand,
} from "../../lib/channel-commands";
import { emojiByName, type EmojiEntry } from "../../lib/emoji";
import { docTitle } from "../../lib/brand";
import { splitSearchQuery } from "../../lib/channel-search";
import { changeMembership } from "../../lib/channel-membership";
import {
  channelsRoute,
  rememberChannel,
  useSlackConversations,
  refreshConversations,
} from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { useConfirm } from "../../ui/confirm";
import { EmptyState, InlineAlert, LoadingState } from "../../ui/state";
import { toast } from "../../ui/toast";
import {
  copyConversationLink,
  openConversationInSlack,
} from "../../lib/channel-link";
import { staysHidden } from "../../lib/channel-section-model";
import { markConversationsRead } from "../../lib/channel-mark-read";
import { errorMessage } from "../../lib/error-message";
import { scheduledWhen } from "../../../shared/slack-scheduled";
import { withPin } from "../../lib/channel-pin-overrides";
import { ListRow } from "../../ui/list-row";
import { UnderlineTabs } from "../../ui/tabs";
import { Menu } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowDown,
  IconArrowUp,
  IconDotsVertical,
  IconHash,
  IconLink,
  IconLogOut,
  IconShare,
  IconPin,
  IconPeople,
  IconSearch,
  IconFile,
  IconX,
} from "../icons";
import { ChannelCallButton } from "./ChannelCallButton";
import { ChannelDetailsDialog, type DetailsTab } from "./ChannelDetailsDialog";
import { ChannelComposer, type ComposerHandle } from "./ChannelComposer";
import { EmojiPicker } from "./EmojiPicker";
import { useDraftSync } from "../../lib/channel-drafts";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { ConversationGlyph, ConversationList } from "./ConversationList";
import { ActivityPage } from "./ActivityPage";
import { BrowseChannelsPage } from "./BrowseChannelsPage";
import { DraftsPage } from "./DraftsPage";
import { PersonPopover } from "./PersonCard";
import { usePeopleStatus } from "../../hooks/usePeopleStatus";
import { SearchPage } from "./SearchPage";
import { FileDropZone } from "./FileDropZone";
import { MeetingList, MeetingNotePanel } from "./MeetingsTab";
import { ForwardDialog } from "./ForwardDialog";
import { ImageViewer } from "./ImageViewer";
import { JumpToDateDialog } from "./JumpToDateDialog";
import { MuteButton, MuteItem } from "./MuteMenu";
import { YouMenu } from "./YouMenu";
import { UnreadsPage } from "./UnreadsPage";
import { ThreadsPage } from "./ThreadsPage";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

/** `#name` for a channel, the name alone for a person or a group. */
function displayName(info: { name: string; kind: Conversation["kind"] }) {
  return info.kind === "channel" || info.kind === "private"
    ? `#${info.name}`
    : info.name;
}

const NO_GRANT_HINT = "Connect Slack in Settings, Connections to post";
const MORE_GLYPH = <IconDotsVertical size={22} />;
const PIN_GLYPH = <IconPin size={22} />;
const DOWN_GLYPH = <IconArrowDown size={20} />;
const UP_GLYPH = <IconArrowUp size={20} />;
const SEARCH_GLYPH = <IconSearch size={20} />;
const FILE_GLYPH = <IconFile size={20} aria-hidden />;

function MessageList({
  state,
  channelId,
  conversationId,
  openThread,
  onOpenThread,
  onOpenImage,
  intro,
  anchor = "bottom",
}: {
  state: ReturnType<typeof useChannelMessages>;
  /** Keys the scroll position: a channel, or a thread in it. */
  channelId: string;
  /** The Slack conversation the messages belong to. */
  conversationId: string;
  openThread?: string;
  onOpenThread?: (ts: string) => void;
  /** Opens a message's image in the image viewer. */
  onOpenImage?: (message: ChannelMessage, index: number) => void;
  /** Above a thread's replies: its first message. */
  intro?: React.ReactNode;
  /** A channel opens at its latest message; a thread reads from its first,
   * with the composer right under the last reply, as in Slack. */
  anchor?: "top" | "bottom";
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stick = useRef(anchor === "bottom");
  // Switching back to a conversation opens where you were reading.
  const saved = useRef(
    anchor === "bottom" ? recallScroll(channelId) : undefined,
  );
  const restored = useRef(false);
  const place = useRef<ScrollMark | null>(null);
  const items = layoutMessages(state.messages, undefined, state.unreadFrom);
  const [confirm, confirmDialog] = useConfirm();
  const [forwarding, setForwarding] = useState<ChannelMessage | null>(null);
  // Pins changed here, ahead of the next read of the conversation.
  const [pinOverrides, setPinOverrides] = useState<
    ReadonlyMap<string, boolean>
  >(new Map());
  async function togglePin(message: ChannelMessage) {
    const unpin = pinOverrides.get(message.ts) ?? !!message.pinned;
    const ok = await pinMessage(conversationId, message.ts, unpin)
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't pin the message"), {
          variant: "error",
        });
        return false;
      });
    if (!ok) return;
    setPinOverrides((prev) => new Map(prev).set(message.ts, !unpin));
    toast(unpin ? "Unpinned" : "Pinned to the channel");
  }
  async function remind(message: ChannelMessage, at: number) {
    const ok = await remindMessage(conversationId, message.ts, at)
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't set the reminder"), {
          variant: "error",
        });
        return false;
      });
    if (!ok) return;
    const when = scheduledWhen(at).replace(/^(Today|Tomorrow)/, (day) =>
      day.toLowerCase(),
    );
    toast(`Reminder set for ${when}`);
  }

  // Opened from a search result: page back to the message if it is older
  // than what loaded, then bring it to the middle and mark it.
  const [jumpTo, setJumpTo] = useState(() => takeJump(channelId));
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const pagesLeft = useRef(10);
  // Slack's Jump to on a day divider: a day's start, landing on the first
  // message from then. Up to 20 older pages are read to get there.
  const datedJump = useRef(false);
  const [pickingDate, setPickingDate] = useState(false);
  const jumpToDay = (ts: string) => {
    datedJump.current = true;
    pagesLeft.current = 20;
    setJumpTo(ts);
  };
  const stepJump = useEffectEvent(() => {
    if (!jumpTo || state.loading || state.loadingOlder) return;
    if (needsOlder(state.messages, jumpTo, state.hasMore, pagesLeft.current)) {
      pagesLeft.current -= 1;
      void state.loadOlder();
      return;
    }
    setJumpTo(undefined);
    // A jump to a date lands on its first message.
    const landing = landingTs(state.messages, jumpTo);
    const row =
      landing &&
      scrollRef.current?.querySelector(`[data-ts="${CSS.escape(landing)}"]`);
    if (!row) {
      toast(
        datedJump.current
          ? "No messages from then on here"
          : "That message is too far back to show here",
      );
      return;
    }
    stick.current = false;
    row.scrollIntoView({ block: datedJump.current ? "start" : "center" });
    setHighlighted(landing);
  });
  useEffect(() => {
    stepJump();
  }, [jumpTo, state.messages, state.loading, state.loadingOlder]);
  // A jump asked for while this list already shows (a pinned message).
  useEffect(
    () =>
      onJump((key) => {
        if (key !== channelId) return;
        datedJump.current = false;
        pagesLeft.current = 10;
        setJumpTo(takeJump(key));
      }),
    [channelId],
  );
  // Open at the "New" line when there is one, as Slack does, once per visit.
  const openedAtNew = useRef(false);
  const openAtNew = useEffectEvent(() => {
    if (openedAtNew.current || state.loading) return;
    openedAtNew.current = true;
    if (jumpTo || restored.current || !state.unreadFrom) return;
    const line = scrollRef.current?.querySelector("[data-new-line]");
    if (!line) return;
    stick.current = false;
    line.scrollIntoView({ block: "start" });
  });
  useEffect(() => {
    openAtNew();
  }, [state.loading, state.unreadFrom]);
  useEffect(() => {
    openedAtNew.current = false;
  }, [channelId]);
  useEffect(() => {
    if (!highlighted) return;
    const timer = setTimeout(() => setHighlighted(null), 2500);
    return () => clearTimeout(timer);
  }, [highlighted]);
  const askDelete = (message: ChannelMessage) =>
    confirm({
      title: "Delete message?",
      description: "It is removed for everyone. This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => state.remove(message),
    });
  // The rows' callbacks keep one identity across renders, so a change to one
  // message (a reaction, an edit) re-renders only its row, not every row's
  // action bar. They call the latest handlers through a ref.
  const latest = useRef({
    state,
    onOpenImage,
    onOpenThread,
    togglePin,
    remind,
    askDelete,
  });
  useLayoutEffect(() => {
    latest.current = {
      state,
      onOpenImage,
      onOpenThread,
      togglePin,
      remind,
      askDelete,
    };
  });
  const [rowActions] = useState<MessageRowActions>(() => ({
    openImage: (message, index) => latest.current.onOpenImage?.(message, index),
    react: (message, name, look) =>
      latest.current.state.react(message, name, look),
    openThread: (ts) => latest.current.onOpenThread?.(ts),
    forward: (message) => setForwarding(message),
    togglePin: (message) => void latest.current.togglePin(message),
    remind: (message, at) => void latest.current.remind(message, at),
    markUnread: (message) => latest.current.state.markUnread(message),
    edit: (message) => latest.current.state.setEditing(message.ts),
    saveEdit: (message, text) => latest.current.state.edit(message, text),
    cancelEdit: () => latest.current.state.setEditing(null),
    remove: (message) => latest.current.askDelete(message),
  }));

  // Follow new messages while you are at the bottom, and stay put when
  // older ones load above.
  const previousHeight = useRef(0);
  // Scrolled up: "Jump to latest", with how many came in since. The day
  // whose divider has scrolled away stays pinned at the top.
  const [away, setAway] = useState(false);
  const [seen, setSeen] = useState<string | undefined>(undefined);
  const [pinnedDay, setPinnedDay] = useState("");
  // Scrolled past the "New" line: Slack's bar with how many are new since
  // when, to go back to it or mark them read.
  const [pastNew, setPastNew] = useState(false);
  const unreadBar =
    anchor === "bottom" && pastNew && state.unreadFrom
      ? unreadBannerLabel(state.messages, state.unreadFrom)
      : "";
  const fresh = away ? newSince(state.messages, seen) : 0;
  const readScroll = (el: HTMLDivElement) => {
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = atBottom;
    if (anchor === "bottom") {
      const viewTop = el.getBoundingClientRect().top;
      place.current = atBottom
        ? null
        : topMark(
            [...el.querySelectorAll<HTMLElement>("[data-ts]")].map((row) => {
              const rect = row.getBoundingClientRect();
              return {
                ts: row.dataset.ts ?? "",
                top: rect.top,
                bottom: rect.bottom,
              };
            }),
            viewTop,
          );
    }
    const nextAway = anchor === "bottom" && !atBottom;
    if (nextAway !== away) {
      setAway(nextAway);
      setSeen(nextAway ? state.messages.at(-1)?.ts : undefined);
    }
    let day = "";
    for (const divider of el.querySelectorAll<HTMLElement>("[data-day]")) {
      if (divider.offsetTop < el.scrollTop) day = divider.dataset.day ?? "";
      else break;
    }
    if (day !== pinnedDay) setPinnedDay(day);
    const line = el.querySelector<HTMLElement>("[data-new-line]");
    const nextPast =
      !!line && line.offsetTop + line.offsetHeight < el.scrollTop;
    if (nextPast !== pastNew) setPastNew(nextPast);
  };
  const toNew = () =>
    scrollRef.current
      ?.querySelector("[data-new-line]")
      ?.scrollIntoView({ block: "start", behavior: "smooth" });
  const toLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };
  const previousFirst = useRef<string | undefined>(undefined);
  const previousLast = useRef<string | undefined>(undefined);
  const restoreScroll = useEffectEvent(
    (el: HTMLDivElement, first: string | undefined) => {
      const mark = saved.current;
      if (!mark || !first || jumpTo) return false;
      saved.current = undefined;
      const row = el.querySelector<HTMLElement>(
        `[data-ts="${CSS.escape(mark.ts)}"]`,
      );
      if (!row) return false;
      restored.current = true;
      stick.current = false;
      place.current = mark;
      el.scrollTop +=
        row.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        mark.offset;
      previousHeight.current = el.scrollHeight;
      previousFirst.current = first;
      readScroll(el);
      return true;
    },
  );
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = state.messages[0]?.ts;
    const last = state.messages.at(-1);
    // Your own send shows, wherever you were reading.
    if (last?.pending && last.ts !== previousLast.current) stick.current = true;
    previousLast.current = last?.ts;
    // Back where you were reading, the first time the messages show.
    if (restoreScroll(el, first)) return;
    if (
      previousFirst.current &&
      first !== previousFirst.current &&
      !stick.current
    )
      el.scrollTop += el.scrollHeight - previousHeight.current;
    else if (stick.current) el.scrollTop = el.scrollHeight;
    previousHeight.current = el.scrollHeight;
    previousFirst.current = first;
  }, [state.messages]);
  useEffect(() => {
    if (restored.current) return;
    stick.current = anchor === "bottom";
    previousFirst.current = undefined;
  }, [channelId, anchor]);
  useEffect(() => {
    if (anchor !== "bottom") return;
    return () => rememberScroll(channelId, place.current);
  }, [channelId, anchor]);
  // Images and files load after the messages lay out: keep the bottom in
  // view while you are there.
  const contentRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    // The frame itself gets shorter when the phone keyboard opens or the
    // composer grows: hold the bottom edge so the latest stays in view.
    let frameHeight = el.clientHeight;
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
      else if (el.clientHeight !== frameHeight)
        el.scrollTop = heldBottom(el.scrollTop, frameHeight, el.clientHeight);
      frameHeight = el.clientHeight;
      previousHeight.current = el.scrollHeight;
    });
    observer.observe(content);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      {...stylex.props(
        styles.listFrame,
        // Top: only as tall as the thread, so the composer follows it.
        anchor === "top" && styles.scrollTop,
      )}
    >
      {unreadBar ? (
        <div {...stylex.props(styles.floatRow, styles.unreadRow)}>
          <div {...stylex.props(styles.unreadBar)}>
            <Button variant="ghost" size="md" icon={UP_GLYPH} onClick={toNew}>
              {unreadBar}
            </Button>
            <Button variant="ghost" size="md" onClick={state.markAllRead}>
              Mark as read
            </Button>
          </div>
        </div>
      ) : (
        pinnedDay && (
          <div {...stylex.props(styles.floatRow, styles.pinnedDay)}>
            <span {...stylex.props(styles.dayPill)}>{pinnedDay}</span>
          </div>
        )
      )}
      {away && (
        <div {...stylex.props(styles.floatRow, styles.jumpLatest)}>
          <Button
            variant="default"
            size="md"
            icon={DOWN_GLYPH}
            onClick={toLatest}
          >
            {fresh
              ? `${fresh} new ${fresh === 1 ? "message" : "messages"}`
              : "Jump to latest"}
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        {...stylex.props(styles.scroll, anchor === "top" && styles.scrollTop)}
        onScroll={(event) => readScroll(event.currentTarget)}
      >
        <div
          ref={contentRef}
          {...stylex.props(
            styles.messages,
            anchor === "bottom" && styles.messagesBottom,
          )}
        >
          {state.hasMore && onOpenThread && (
            <div {...stylex.props(styles.loadMore)}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void state.loadOlder()}
                disabled={state.loadingOlder}
              >
                {state.loadingOlder ? "Loading…" : "Load earlier messages"}
              </Button>
            </div>
          )}
          {intro}
          {state.loading && !state.messages.length ? (
            <LoadingState />
          ) : state.error && !state.messages.length ? (
            <InlineAlert
              appearance="plain"
              onRetry={state.reload}
              xstyle={styles.listAlert}
            >
              {state.error}
            </InlineAlert>
          ) : !state.messages.length && !intro ? (
            <EmptyState title="No messages yet" />
          ) : (
            items.map((item) =>
              item.kind === "new" ? (
                // Slack's "New" line: a red rule with the word at its end.
                <div
                  key={item.key}
                  data-new-line
                  role="separator"
                  aria-label="New messages"
                  {...stylex.props(styles.newLine)}
                >
                  <span {...stylex.props(styles.newRule)} />
                  <span {...stylex.props(styles.newWord)}>New</span>
                </div>
              ) : item.kind === "day" ? (
                // Slack's day divider: a rule across, the day in a pill on it.
                <div
                  key={item.key}
                  data-day={item.label}
                  {...stylex.props(styles.day)}
                >
                  <Menu.Root>
                    <Menu.Trigger
                      render={
                        <ListRow
                          variant="bare"
                          aria-label={`${item.label}, jump to a date`}
                          className={classString(styles.dayPill)}
                        />
                      }
                    >
                      {item.label}
                    </Menu.Trigger>
                    <Menu.Popup align="center">
                      <Menu.Group>
                        <Menu.GroupLabel>Jump to</Menu.GroupLabel>
                        <Menu.Item onClick={toLatest}>
                          <Menu.Label>Most recent</Menu.Label>
                        </Menu.Item>
                        {jumpPresets().map((preset) => (
                          <Menu.Item
                            key={preset.label}
                            onClick={() => jumpToDay(preset.ts)}
                          >
                            <Menu.Label>{preset.label}</Menu.Label>
                          </Menu.Item>
                        ))}
                      </Menu.Group>
                      <Menu.Separator />
                      <Menu.Item onClick={() => setPickingDate(true)}>
                        <Menu.Label>Jump to a specific date…</Menu.Label>
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Root>
                </div>
              ) : (
                <MessageListRow
                  key={item.key}
                  channelId={conversationId}
                  message={item.message}
                  shown={withPin(item.message, pinOverrides)}
                  head={item.head}
                  threadOpen={openThread === item.message.ts}
                  highlight={highlighted === item.message.ts}
                  editing={state.editing === item.message.ts}
                  asUser={state.asUser}
                  canOpenImage={!!onOpenImage}
                  canOpenThread={!!onOpenThread}
                  actions={rowActions}
                />
              ),
            )
          )}
        </div>
        {confirmDialog}
        <JumpToDateDialog
          open={pickingDate}
          onClose={() => setPickingDate(false)}
          onJump={(date) => {
            setPickingDate(false);
            jumpToDay(dayTs(date));
          }}
        />
        <ForwardDialog
          message={forwarding}
          from={conversationId}
          onClose={() => setForwarding(null)}
        />
      </div>
    </div>
  );
}

/** Up in an empty composer: open the person's latest message to edit. */
/**
 * Slack's "+:emoji:": the latest message gets that reaction and nothing is
 * sent. True when the text was one (already there counts as done).
 */
function reactToLatest(
  state: ReturnType<typeof useChannelMessages>,
  text: string,
  files: File[],
  custom: readonly EmojiEntry[],
): boolean {
  const name = plusReaction(text);
  const latest = state.messages.at(-1);
  if (!name || files.length || !latest || !state.asUser) return false;
  if (!latest.reactions?.some((r) => r.name === name && r.mine)) {
    const entry =
      emojiByName(name) ?? custom.find((emoji) => emoji.name === name);
    state.react(latest, name, entry && reactionLook(entry));
  }
  return true;
}

function editLast(state: ReturnType<typeof useChannelMessages>) {
  if (!state.asUser) return;
  const message = lastEditable(state.messages);
  if (message) state.setEditing(message.ts);
}

/** What a message row can do, one identity for the life of the list. */
interface MessageRowActions {
  openImage: (message: ChannelMessage, index: number) => void;
  react: (message: ChannelMessage, name: string, look?: ReactionLook) => void;
  openThread: (ts: string) => void;
  forward: (message: ChannelMessage) => void;
  togglePin: (message: ChannelMessage) => void;
  remind: (message: ChannelMessage, at: number) => void;
  markUnread: (message: ChannelMessage) => void;
  edit: (message: ChannelMessage) => void;
  saveEdit: (message: ChannelMessage, text: string) => Promise<boolean>;
  cancelEdit: () => void;
  remove: (message: ChannelMessage) => void;
}

/** One message in a conversation. Its callbacks close over only this message
 *  and the list's stable actions, so they survive other messages' changes.
 *  `shown` is the message as drawn (with a pin made here); the actions get
 *  the message as read. Edit and Delete only for the person's own message. */
function MessageListRow({
  channelId,
  message,
  shown,
  head,
  threadOpen,
  highlight,
  editing,
  asUser,
  canOpenImage,
  canOpenThread,
  actions,
}: {
  channelId: string;
  message: ChannelMessage;
  shown: ChannelMessage;
  head: boolean;
  threadOpen: boolean;
  highlight: boolean;
  editing: boolean;
  asUser: boolean;
  canOpenImage: boolean;
  canOpenThread: boolean;
  actions: MessageRowActions;
}) {
  const own = asUser && !!message.mine && message.source !== undefined;
  return (
    <ChannelMessageRow
      channelId={channelId}
      message={shown}
      head={head}
      threadOpen={threadOpen}
      onOpenImage={
        canOpenImage ? (index) => actions.openImage(message, index) : undefined
      }
      highlight={highlight}
      onReact={
        asUser ? (name, look) => actions.react(message, name, look) : undefined
      }
      onOpenThread={
        canOpenThread ? () => actions.openThread(message.ts) : undefined
      }
      onForward={asUser ? () => actions.forward(message) : undefined}
      onPin={
        asUser && canOpenThread ? () => actions.togglePin(message) : undefined
      }
      onRemind={asUser ? (at) => actions.remind(message, at) : undefined}
      onMarkUnread={
        asUser && canOpenThread ? () => actions.markUnread(message) : undefined
      }
      editing={own ? editing : undefined}
      onEdit={own ? () => actions.edit(message) : undefined}
      onSaveEdit={own ? (text) => actions.saveEdit(message, text) : undefined}
      onCancelEdit={own ? actions.cancelEdit : undefined}
      onDelete={own ? () => actions.remove(message) : undefined}
    />
  );
}

function ThreadPanel({
  channelId,
  thread,
  channelLabel,
  parent,
  onReactParent,
  onOpenImage,
  quiet = false,
  onClose,
  onSent,
  docked = false,
}: {
  channelId: string;
  thread: string;
  /** A reply went out: the channel reads its reply count, and a reply also
   *  sent to the channel, again. */
  onSent?: () => void;
  /** Opened beside a picture: leave the keys to the image viewer. */
  quiet?: boolean;
  onOpenImage: (message: ChannelMessage, index: number) => void;
  channelLabel: string;
  parent: ChannelMessage | undefined;
  /** Reacting to the thread's first message updates the channel's copy. */
  onReactParent?: (
    message: ChannelMessage,
    name: string,
    look?: ReactionLook,
  ) => void;
  onClose?: () => void;
  /** Filling a session's side panel, which brings its own edge and close. */
  docked?: boolean;
}) {
  const replies = useChannelMessages(channelId, thread);
  const customEmoji = useCustomEmoji();
  const phone = useIsPhone();
  const composer = useRef<ComposerHandle>(null);
  // On a phone the thread covers the channel: swipe in from the edge to go
  // back to it. A layer above the page's own, so one swipe closes only the
  // thread and leaves the channel open.
  const pane = useRef<HTMLElement | null>(null);
  useBackSwipe({
    active: phone && !docked && !!onClose,
    onBack: () => onClose?.(),
    paneRef: pane,
    priority: 1,
  });
  return (
    <aside
      ref={pane}
      aria-label="Thread"
      {...stylex.props(
        styles.thread,
        docked
          ? styles.threadDocked
          : phone
            ? styles.threadPhone
            : styles.threadDesktop,
      )}
    >
      <FileDropZone
        label="Upload to this thread"
        disabled={!replies.asUser}
        onFiles={(files) => composer.current?.addFiles(files)}
        className={classString(styles.fill)}
      >
        <header
          className={`wco-chrome ${classString(styles.header, styles.headerRule)}`}
        >
          <div {...stylex.props(styles.threadTitle)}>
            <span {...stylex.props(styles.threadWord)}>Thread</span>
            <span {...stylex.props(styles.threadChannel)}>{channelLabel}</span>
          </div>
          {!phone && onClose && (
            <Tooltip label="Close thread">
              <Button
                variant="ghost"
                size="sm"
                icon={<IconX size={20} />}
                aria-label="Close thread"
                onClick={onClose}
              />
            </Tooltip>
          )}
        </header>
        <MessageList
          state={replies}
          channelId={`${channelId}:${thread}`}
          conversationId={channelId}
          anchor="top"
          onOpenImage={onOpenImage}
          intro={
            parent && (
              <div {...stylex.props(styles.parent)}>
                <ChannelMessageRow
                  channelId={channelId}
                  message={parent}
                  head
                  onOpenImage={(index) => onOpenImage(parent, index)}
                  onReact={
                    replies.asUser && onReactParent
                      ? (name, look) => onReactParent(parent, name, look)
                      : undefined
                  }
                />
                {/* Slack's "15 replies" rule between the message and its
                  thread. */}
                {!!parent.replyCount && (
                  <div {...stylex.props(styles.repliesRule)}>
                    {parent.replyCount}{" "}
                    {parent.replyCount === 1 ? "reply" : "replies"}
                  </div>
                )}
              </div>
            )
          }
        />
        <div {...stylex.props(styles.composer)}>
          <ChannelComposer
            key={thread}
            draftOf={{ channelId, thread }}
            placeholder="Reply"
            disabled={!replies.asUser}
            disabledHint={NO_GRANT_HINT}
            broadcastLabel={`Also send to ${channelLabel}`}
            onSend={(text, broadcast, files) => {
              if (reactToLatest(replies, text, files, customEmoji))
                return Promise.resolve(true);
              const command = files.length ? undefined : parseCommand(text);
              const body = command?.kind === "shrug" ? command.text : text;
              return replies.send(body, broadcast, files).then((ok) => {
                if (ok) onSent?.();
                return ok;
              });
            }}
            commands={THREAD_COMMANDS}
            onSchedule={replies.schedule}
            onEditLast={() => editLast(replies)}
            autoFocus={!phone && !quiet}
            acceptFiles
            ref={composer}
          />
        </div>
      </FileDropZone>
    </aside>
  );
}

/**
 * A Slack thread in a session's side panel: the thread a mention started the
 * session from, read and answered beside the conversation it started.
 */
export function SlackThreadPane({
  channelId,
  thread,
}: {
  channelId: string;
  thread: string;
}) {
  const [info, setInfo] = useState<ConversationInfo | null>(() =>
    cachedInfo(channelId),
  );
  const [parent, setParent] = useState<ChannelMessage | undefined>();
  const { payload } = useSlackConversations();
  const listed = payload?.conversations.find((c) => c.id === channelId);
  useEffect(() => {
    let alive = true;
    void loadInfo(channelId)
      .then((next) => alive && setInfo(next))
      .catch(() => {});
    void fetchThreadParent(channelId, thread)
      .then((next) => alive && setParent(next ?? undefined))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [channelId, thread]);
  const head = info ?? listed;
  const label = head ? displayName(head) : "";
  // A picture opens over the thread itself: the panel has no channel
  // column to show it in.
  const [viewing, setViewing] = useState<{
    message: ChannelMessage;
    index: number;
  } | null>(null);
  return (
    <div {...stylex.props(styles.threadPane)}>
      <ThreadPanel
        key={`${channelId}:${thread}`}
        channelId={channelId}
        thread={thread}
        channelLabel={label}
        parent={parent}
        onOpenImage={(message, index) => setViewing({ message, index })}
        quiet={!!viewing}
        docked
      />
      {viewing && (
        <ImageViewer
          message={viewing.message}
          index={viewing.index}
          channelLabel={label}
          onIndex={(index) => setViewing({ ...viewing, index })}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

/**
 * The Channels place's page: a Slack conversation as its own Slack shows it,
 * read and written as the signed-in person. The conversation list is the
 * sidebar beside it (ChannelsSidebar); on a phone, where the new layout's
 * sidebar does not run, the page lists the conversations itself until one
 * is open. A thread opens in a column on the right, or over the channel on
 * a phone. Each step is its own history entry, so the phone's top bar back
 * button walks thread, channel, list.
 */
export function ChannelsPage(props: {
  route: Extract<Route, { view: "channels" }>;
  navigate: Navigate;
}) {
  useDraftSync();
  return (
    <>
      <ChannelsPlace {...props} />
      <MarkAllReadKey />
    </>
  );
}

/** The browser tab: the page or conversation, after the count of unread
 *  conversations you have not hidden, as Slack's tab counts them. */
function useChannelsTitle(title: string | undefined) {
  const { payload } = useSlackConversations();
  const hidden = useHiddenChannels();
  const unread = (payload?.conversations ?? []).filter(
    (c) => c.unread && !staysHidden(c, hidden),
  ).length;
  const full = title
    ? `${unread ? `(${unread}) ` : ""}${docTitle(title)}`
    : undefined;
  useEffect(() => {
    if (full) document.title = full;
  }, [full]);
}

/** The browser tab's words for each Channels page. */
const PAGE_TITLES = new Map<string, string>([
  ["threads", "Threads"],
  ["drafts", "Drafts & sent"],
  ["search", "Search"],
  ["activity", "Activity"],
  ["unreads", "Unreads"],
  ["browse", "Browse channels"],
]);

/** Slack's Shift+Esc: every unread conversation outside Hidden marked read,
 *  after a confirm. Unreads takes the key first for its own list. */
function MarkAllReadKey() {
  const { payload } = useSlackConversations();
  const hidden = useHiddenChannels();
  const [confirm, confirmDialog] = useConfirm();
  const unread = (payload?.conversations ?? []).filter(
    (c) => (c.unread || c.unreadCount) && !staysHidden(c, hidden),
  );
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || !event.shiftKey || event.defaultPrevented)
      return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.querySelector("[role=dialog],[role=menu]")) return;
    event.preventDefault();
    if (!unread.length) {
      toast("Nothing unread");
      return;
    }
    const count = unread.length;
    confirm({
      title: "Mark all as read?",
      description: `${count} ${count === 1 ? "conversation" : "conversations"} will be marked read.`,
      confirmLabel: "Mark all read",
      onConfirm: () =>
        void markConversationsRead(unread).then((done) => {
          if (done < count)
            toast("Some conversations couldn't be marked read", {
              variant: "error",
            });
        }),
    });
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return confirmDialog;
}

function ChannelsPlace({
  route,
  navigate,
}: {
  route: Extract<Route, { view: "channels" }>;
  navigate: Navigate;
}) {
  const phone = useIsPhone();
  const { payload, error } = useSlackConversations(!route.id || phone);
  const pullToRefresh = usePullToRefresh(refreshConversations);
  // The tab reads the page, as a conversation's does its name.
  const pageTitle = route.id
    ? undefined
    : route.page === "search" && splitSearchQuery(route.query ?? "").text
      ? `Search: ${splitSearchQuery(route.query ?? "").text}`
      : (PAGE_TITLES.get(route.page ?? "") ?? "Channels");
  useChannelsTitle(pageTitle);
  const navigation = useNavigation();

  // Option+Up and Down step through the sidebar's conversations, as in
  // Slack, skipping the Hidden group.
  const sections = useChannelSections();
  const hidden = useHiddenChannels();
  const order = sidebarGroups(
    payload?.conversations ?? [],
    sections,
    hidden,
    route.id,
  )
    .filter((group) => group.key !== "hidden")
    .flatMap((group) => group.rows.map((row) => row.id));
  // With Shift, the nearest unread one: those that light the dot, so a
  // muted conversation is passed over.
  const mutes = useChannelMutes();
  const unread = new Set(
    (payload?.conversations ?? [])
      .filter((c) => c.unread && lightsUp(muteOf(mutes, c.id)))
      .map((c) => c.id),
  );
  const onStep = useEffectEvent((event: KeyboardEvent) => {
    if (!event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = event.shiftKey
      ? stepUnreadConversation(order, unread, route.id, step)
      : stepConversation(order, route.id, step);
    if (!next || next === route.id) return;
    event.preventDefault();
    navigate({ view: "channels", id: next });
  });
  useEffect(() => {
    window.addEventListener("keydown", onStep);
    return () => window.removeEventListener("keydown", onStep);
  }, []);

  // Desktop with nothing chosen: open the first channel, as Slack does.
  const first = payload?.conversations[0]?.id;
  useEffect(() => {
    if (!route.id && !route.page && !phone && first)
      navigate({ view: "channels", id: first }, { replace: true });
  }, [route.id, route.page, phone, first, navigate]);

  useEffect(() => {
    if (route.page) rememberChannel(route.page);
  }, [route.page]);

  if (payload && !payload.connected)
    return (
      <EmptyState
        placement="page"
        xstyle={styles.centered}
        icon={<IconHash size={22} />}
        title="Connect Slack"
        action={
          <Button
            variant="primary"
            onClick={() => navigation.openSettings("connections")}
          >
            Open Connections
          </Button>
        }
      >
        Your channels, direct messages and threads show here once your Slack
        account is connected.
      </EmptyState>
    );

  if (route.page === "activity") return <ActivityPage navigate={navigate} />;
  if (route.page === "unreads") return <UnreadsPage navigate={navigate} />;
  if (route.page === "browse")
    return <BrowseChannelsPage navigate={navigate} />;
  if (route.page === "threads") return <ThreadsPage navigate={navigate} />;
  if (route.page === "drafts") return <DraftsPage navigate={navigate} />;
  if (route.page === "search")
    return (
      <SearchPage
        query={route.query}
        tab={route.searchTab}
        navigate={navigate}
      />
    );

  if (!route.id) {
    if (phone)
      return (
        <div {...stylex.props(styles.phoneList)} {...pullToRefresh.handlers}>
          {/* Pull down from the top to read the list from Slack again. */}
          {pullToRefresh.pull > 0 && (
            <div
              aria-live="polite"
              {...stylex.props(styles.pullSlot)}
              style={{ height: pullToRefresh.pull }}
            >
              <Spinner
                size="md"
                aria-label={
                  pullToRefresh.refreshing ? "Refreshing" : "Pull to refresh"
                }
                style={{
                  opacity: Math.min(1, pullToRefresh.pull / PULL_TRIGGER),
                }}
              />
            </div>
          )}
          <YouMenu row />
          <ConversationList
            conversations={payload?.conversations ?? []}
            loading={!payload && !error}
            error={error}
            // Activity, Threads and the other pages share this list.
            onOpen={(id) => navigate(channelsRoute(id))}
            touch
          />
        </div>
      );
    return error ? (
      <InlineAlert appearance="plain" xstyle={styles.mAuto}>
        {error}
      </InlineAlert>
    ) : (
      <LoadingState xstyle={styles.mAuto} />
    );
  }

  return (
    <ConversationView
      key={route.id}
      channelId={route.id}
      thread={route.thread}
      meetings={!!route.meetings}
      note={route.note}
      listed={payload?.conversations.find((c) => c.id === route.id)}
      navigate={navigate}
    />
  );
}

function ConversationView({
  channelId,
  thread,
  meetings,
  note,
  listed,
  navigate,
}: {
  channelId: string;
  thread?: string;
  /** The Meetings tab instead of the messages. */
  meetings: boolean;
  /** On the Meetings tab, the open note. */
  note?: string;
  listed?: Conversation;
  navigate: Navigate;
}) {
  const phone = useIsPhone();
  // Seen before: the header shows whole at once and refreshes in place.
  const [info, setInfo] = useState<ConversationInfo | null>(() =>
    cachedInfo(channelId),
  );
  const main = useChannelMessages(channelId);
  const customEmoji = useCustomEmoji();
  const composer = useRef<ComposerHandle>(null);

  // Slack's Cmd+Shift+\: react to the latest message, from a picker over
  // the composer.
  const composerBox = useRef<HTMLDivElement>(null);
  const [reactingLatest, setReactingLatest] = useState(false);
  const onReactKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.code !== "Backslash" || !event.shiftKey || event.altKey) return;
    if (!(event.metaKey || event.ctrlKey) || event.defaultPrevented) return;
    if (!main.asUser || !main.messages.length) return;
    event.preventDefault();
    setReactingLatest(true);
  });
  useEffect(() => {
    window.addEventListener("keydown", onReactKey);
    return () => window.removeEventListener("keydown", onReactKey);
  }, []);

  useEffect(() => {
    rememberChannel(channelId);
    let alive = true;
    void loadInfo(channelId)
      .then((next) => alive && setInfo(next))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [channelId]);

  // Esc reads the conversation up to now and drops the "New" line, as in
  // Slack, unless something else (a menu, a dialog, an edit) takes it.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (main.unreadFrom) main.markAllRead();
  });
  useEffect(() => {
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, []);

  // A direct message's header: the person's presence and status emoji.
  const dmStatus = usePeopleStatus(
    listed?.kind === "dm" && listed.userId ? [listed.userId] : [],
  ).get(listed?.userId ?? "");
  const head = info ?? listed;
  const label = head ? displayName(head) : "";
  const isChannel = info?.kind === "channel" || info?.kind === "private";
  // A direct or group message, as Slack search's `in:` names it: a DM by the
  // other person. Its pins, files and search open like a channel's.
  const scope =
    info?.kind === "dm" && listed?.userId
      ? `in:<@${listed.userId}>`
      : info?.kind === "group"
        ? `in:<#${channelId}>`
        : undefined;
  const [joining, setJoining] = useState(false);
  // Which details tab is open, for this channel only (it closes when you
  // switch channels).
  const [detailsOf, setDetailsOf] = useState<{
    id: string;
    tab: DetailsTab;
  } | null>(null);
  const detailsTab = detailsOf?.id === channelId ? detailsOf.tab : null;
  const setDetailsTab = (tab: DetailsTab | null) =>
    setDetailsOf(tab ? { id: channelId, tab } : null);
  const [confirmLeave, leaveDialog] = useConfirm();
  async function setMember(join: boolean) {
    setJoining(true);
    const ok = await changeMembership(channelId, label, join);
    setJoining(false);
    if (!ok) return;
    // The member count is stale either way: ask Slack again.
    void loadInfo(channelId)
      .then(setInfo)
      .catch(() => {});
  }
  const leave = () =>
    info?.kind === "private"
      ? confirmLeave({
          title: `Leave ${label}?`,
          description: "It's private, so you'll need an invite to come back.",
          confirmLabel: "Leave",
          destructive: true,
          onConfirm: () => void setMember(false),
        })
      : void setMember(false);
  useChannelsTitle(label || undefined);

  // The slash commands Channels runs itself. False keeps the text in the
  // composer, so a command that can't run here can be changed.
  async function runCommand(command: ChannelCommand): Promise<boolean> {
    switch (command.kind) {
      case "shrug":
        return main.send(command.text, false, []);
      case "mute":
      case "unmute":
        setChannelMute(channelId, command.kind === "mute" ? "nothing" : "all");
        toast(command.kind === "mute" ? `Muted ${label}` : `Unmuted ${label}`);
        return true;
      case "leave":
        if (!isChannel || !info?.isMember) {
          toast("Only a channel you're in can be left");
          return false;
        }
        leave();
        return true;
      case "topic": {
        if (!isChannel) {
          toast("Only channels have a topic");
          return false;
        }
        const ok = await setChannelText(channelId, {
          field: "topic",
          value: command.text,
        })
          .then((res) => res.ok)
          .catch((e) => {
            toast(errorMessage(e, "Couldn't set the topic"), {
              variant: "error",
            });
            return false;
          });
        if (ok)
          void loadInfo(channelId)
            .then(setInfo)
            .catch(() => {});
        return ok;
      }
    }
  }

  const parent = thread
    ? main.messages.find((m) => m.ts === thread)
    : undefined;
  const showTab = (tab: string) =>
    navigate(
      tab === "meetings"
        ? { view: "channels", id: channelId, meetings: true }
        : { view: "channels", id: channelId },
      { replace: true },
    );
  const openNote = (id?: string) =>
    navigate(
      id
        ? { view: "channels", id: channelId, meetings: true, note: id }
        : { view: "channels", id: channelId, meetings: true },
      { replace: !!note && !!id },
    );
  const openThread = (ts?: string) =>
    navigate(
      ts
        ? { view: "channels", id: channelId, thread: ts }
        : { view: "channels", id: channelId },
      { replace: !!thread && !!ts },
    );
  // Slack's image view: the picture over the conversation, its thread on
  // the right. Closing it puts back the thread that was open before.
  const [viewing, setViewing] = useState<{
    message: ChannelMessage;
    index: number;
    /** The thread the picture belongs to, open on the right. */
    thread: string;
    before?: string;
  } | null>(null);
  const viewImage = (
    message: ChannelMessage,
    index: number,
    inThread = false,
  ) => {
    // A reply keeps its thread; a channel message opens its own.
    const own = inThread && thread ? thread : message.ts;
    setViewing({ message, index, thread: own, before: thread });
    if (!phone && thread !== own) openThread(own);
  };
  const closeImage = () => {
    if (!viewing) return;
    setViewing(null);
    if (!phone && thread !== viewing.before) openThread(viewing.before);
  };

  // Slack's Cmd+. closes the right pane: here the open thread.
  const onClosePaneKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "." && event.code !== "Period") return;
    if (!(event.metaKey || event.ctrlKey)) return;
    if (event.shiftKey || event.altKey || !thread) return;
    event.preventDefault();
    setViewing(null);
    openThread();
  });
  useEffect(() => {
    window.addEventListener("keydown", onClosePaneKey);
    return () => window.removeEventListener("keydown", onClosePaneKey);
  }, []);

  return (
    <div {...stylex.props(styles.page)}>
      <FileDropZone
        label={label ? `Upload to ${label}` : "Upload"}
        disabled={!main.asUser || meetings}
        onFiles={(files) => composer.current?.addFiles(files)}
        className={classString(styles.main)}
      >
        <section
          aria-label={label || "Channel"}
          {...stylex.props(styles.section)}
        >
          <header className={`wco-chrome ${classString(styles.header)}`}>
            {(isChannel || (scope && head?.kind === "group")) && head ? (
              // Slack opens a channel's details from its name, and a group
              // message's members.
              <ListRow
                onClick={() => setDetailsTab(isChannel ? "about" : "members")}
                aria-label={`${label} details`}
                variant="bare"
                xstyle={[
                  styles.headerRow,
                  styles.nameRow,
                  focusStyles.ringInset,
                ]}
              >
                <ConversationGlyph conversation={head} size={20} />
                <h1 {...stylex.props(styles.title)}>{head.name}</h1>
              </ListRow>
            ) : head?.kind === "dm" && listed?.userId ? (
              // Slack opens the person's profile from a DM's name.
              <PersonPopover
                userId={listed.userId}
                name={head.name}
                avatarUrl={head.avatarUrl}
                trigger={
                  <ListRow
                    variant="bare"
                    xstyle={[
                      styles.headerRow,
                      styles.nameRow,
                      focusStyles.ringInset,
                    ]}
                  />
                }
              >
                <ConversationGlyph
                  conversation={head}
                  size={20}
                  presence={dmStatus?.presence}
                  onPage
                />
                <h1 {...stylex.props(styles.title)}>{head.name}</h1>
                {dmStatus?.statusEmoji && (
                  <span
                    title={dmStatus.statusText}
                    aria-label={dmStatus.statusText || "Status"}
                    {...stylex.props(styles.headerStatus)}
                  >
                    {dmStatus.statusEmoji.startsWith("http") ? (
                      <img
                        src={dmStatus.statusEmoji}
                        alt=""
                        {...stylex.props(styles.headerStatusImage)}
                      />
                    ) : (
                      dmStatus.statusEmoji
                    )}
                  </span>
                )}
              </PersonPopover>
            ) : (
              <>
                {head && <ConversationGlyph conversation={head} size={20} />}
                <h1 {...stylex.props(styles.title)}>{head?.name ?? ""}</h1>
              </>
            )}
            {info?.topic && (
              <span {...stylex.props(styles.topic)}>{info.topic}</span>
            )}
            <div {...stylex.props(styles.tools)}>
              {info?.memberCount !== undefined &&
                (info.kind === "channel" || info.kind === "private") && (
                  <ListRow
                    onClick={() => setDetailsTab("members")}
                    variant="bare"
                    xstyle={[
                      styles.headerRow,
                      styles.membersRow,
                      focusStyles.ringInset,
                    ]}
                    aria-label={`${info.memberCount} ${info.memberCount === 1 ? "member" : "members"}`}
                  >
                    <IconPeople size={20} />
                    {info.memberCount}
                  </ListRow>
                )}
              {(isChannel || scope) && info && (
                <Tooltip label="Pinned and bookmarks">
                  <Button
                    variant="ghost"
                    size="md"
                    icon={PIN_GLYPH}
                    aria-label="Pinned and bookmarks"
                    onClick={() => setDetailsTab("pins")}
                  />
                </Tooltip>
              )}
              {label && <MuteButton id={channelId} />}
              {label && (
                <ChannelCallButton channelId={channelId} label={label} />
              )}
              {label && (
                <Menu.Root>
                  <Tooltip label="Conversation options">
                    <Menu.Trigger
                      render={
                        <Button
                          variant="ghost"
                          size="md"
                          icon={MORE_GLYPH}
                          aria-label="Conversation options"
                        />
                      }
                    />
                  </Tooltip>
                  <Menu.Popup align="end">
                    <Menu.Item onClick={() => copyConversationLink(channelId)}>
                      <IconLink size={20} />
                      <Menu.Label>Copy link</Menu.Label>
                    </Menu.Item>
                    {isChannel && info?.name && (
                      <Menu.Item
                        onClick={() =>
                          navigate({
                            view: "channels",
                            page: "search",
                            query: `in:#${info.name}`,
                          })
                        }
                      >
                        {SEARCH_GLYPH}
                        <Menu.Label>Search in channel</Menu.Label>
                      </Menu.Item>
                    )}
                    {scope && (
                      <Menu.Item
                        onClick={() =>
                          navigate({
                            view: "channels",
                            page: "search",
                            query: scope,
                          })
                        }
                      >
                        {SEARCH_GLYPH}
                        <Menu.Label>Search in conversation</Menu.Label>
                      </Menu.Item>
                    )}
                    {scope && (
                      // Slack's Files tab in a direct message: what was
                      // shared here, newest first.
                      <Menu.Item onClick={() => setDetailsTab("files")}>
                        {FILE_GLYPH}
                        <Menu.Label>Files</Menu.Label>
                      </Menu.Item>
                    )}
                    <MuteItem id={channelId} channel={isChannel} />
                    <Menu.Item
                      onClick={() => openConversationInSlack(channelId)}
                    >
                      <IconShare size={20} />
                      <Menu.Label>Open in Slack</Menu.Label>
                    </Menu.Item>
                    {isChannel && info?.isMember && main.asUser && (
                      <>
                        <Menu.Separator />
                        <Menu.Item onClick={leave} tone="danger">
                          <IconLogOut size={20} />
                          <Menu.Label>Leave channel</Menu.Label>
                        </Menu.Item>
                      </>
                    )}
                  </Menu.Popup>
                </Menu.Root>
              )}
            </div>
          </header>
          {/* Slack's tabs under a conversation's name. */}
          <div {...stylex.props(styles.tabs)}>
            <UnderlineTabs.Root
              label="Conversation views"
              value={meetings ? "meetings" : "messages"}
              onValueChange={showTab}
            >
              <UnderlineTabs.Tab value="messages">Messages</UnderlineTabs.Tab>
              <UnderlineTabs.Tab value="meetings">Meetings</UnderlineTabs.Tab>
            </UnderlineTabs.Root>
          </div>
          {meetings ? (
            <MeetingList
              channelId={channelId}
              label={label}
              selected={note}
              onOpen={openNote}
            />
          ) : (
            <MessageList
              state={main}
              channelId={channelId}
              conversationId={channelId}
              openThread={thread}
              onOpenThread={(ts) => openThread(ts)}
              onOpenImage={viewImage}
            />
          )}
          <div
            hidden={meetings}
            ref={composerBox}
            {...stylex.props(styles.composer)}
          >
            {reactingLatest && (
              <EmojiPicker
                open
                anchor={composerBox}
                align="start"
                onClose={() => setReactingLatest(false)}
                onPick={(entry) => {
                  const latest = main.messages.at(-1);
                  const mine = latest?.reactions?.some(
                    (r) => r.name === entry.name && r.mine,
                  );
                  if (latest && !mine)
                    main.react(latest, entry.name, reactionLook(entry));
                }}
              />
            )}
            {isChannel && info?.isMember === false ? (
              // Slack's preview of a channel you are not in: read it, then join.
              <div {...stylex.props(styles.join)}>
                <div {...stylex.props(styles.joinText)}>
                  <span {...stylex.props(styles.joinTitle)}>
                    You're not in {label}
                  </span>
                  <span {...stylex.props(styles.joinBody)}>
                    Join to post, react and get its messages in your sidebar.
                  </span>
                </div>
                <Button
                  variant="primary"
                  disabled={joining || !main.asUser}
                  onClick={() => void setMember(true)}
                >
                  Join channel
                </Button>
              </div>
            ) : (
              <ChannelComposer
                key={channelId}
                draftOf={{ channelId }}
                placeholder={label ? `Message ${label}` : "Message"}
                disabled={!main.asUser}
                disabledHint={NO_GRANT_HINT}
                onSend={(text, _broadcast, files) => {
                  const command = files.length ? undefined : parseCommand(text);
                  if (command) return runCommand(command);
                  return reactToLatest(main, text, files, customEmoji)
                    ? Promise.resolve(true)
                    : main.send(text, false, files);
                }}
                onSchedule={main.schedule}
                onEditLast={() => editLast(main)}
                acceptFiles
                ref={composer}
                autoFocus={!phone && !thread}
                commands={commandsFor({
                  channel: isChannel,
                  member: !!info?.isMember,
                })}
              />
            )}
          </div>
          {viewing && (
            <ImageViewer
              message={viewing.message}
              index={viewing.index}
              channelLabel={label}
              onIndex={(index) => setViewing({ ...viewing, index })}
              onClose={closeImage}
              onOpenThread={
                phone
                  ? () => {
                      setViewing(null);
                      openThread(viewing.thread);
                    }
                  : undefined
              }
            />
          )}
          {leaveDialog}
          {(isChannel || scope) && info && (
            <ChannelDetailsDialog
              channelId={channelId}
              scope={scope}
              conversation={info}
              tab={detailsTab}
              onTab={setDetailsTab}
              onClose={() => setDetailsTab(null)}
              canEdit={main.asUser && info.isMember !== false}
              onChanged={() =>
                void loadInfo(channelId)
                  .then(setInfo)
                  .catch(() => {})
              }
            />
          )}
        </section>
      </FileDropZone>
      {meetings && note && (
        <MeetingNotePanel key={note} id={note} onClose={() => openNote()} />
      )}
      {!meetings && thread && (
        <ThreadPanel
          key={thread}
          channelId={channelId}
          thread={thread}
          channelLabel={label}
          parent={parent}
          onReactParent={main.react}
          onSent={main.reload}
          onOpenImage={(message, index) => viewImage(message, index, true)}
          quiet={!!viewing}
          onClose={() => {
            setViewing(null);
            openThread();
          }}
        />
      )}
    </div>
  );
}

const styles = stylex.create({
  scroll: { minHeight: 0, flex: "1 1 0%", overflowY: "auto" },
  scrollTop: { flex: "0 1 auto" },
  messages: {
    display: "flex",
    minHeight: "100%",
    flexDirection: "column",
    paddingTop: space.s16,
    paddingBottom: space.s8,
  },
  /** Short conversations sit at the bottom, by the composer, as in Slack. */
  messagesBottom: { justifyContent: "flex-end" },
  /** The list and what floats over it: the day you are in, and the way
   *  back down. */
  listFrame: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  floatRow: {
    position: "absolute",
    insetInline: 0,
    zIndex: layer.sticky,
    display: "flex",
    justifyContent: "center",
  },
  pinnedDay: { pointerEvents: "none", top: space.s8 },
  jumpLatest: { bottom: space.s12 },
  unreadRow: { top: space.s8, paddingInline: space.s8 },
  /** Floats over the messages like the hover bar: glass, not a see-through
   *  control fill. */
  unreadBar: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    borderRadius: radius.pill,
    backgroundColor: color.popupGlass,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.floatingRing,
    boxShadow: shadow.ringSm,
    padding: space.s4,
  },
  loadMore: {
    marginBottom: space.s8,
    display: "flex",
    justifyContent: "center",
  },
  listAlert: { marginInline: space.s12, marginBlock: space.s24 },
  /** Slack's "New" line: a red rule with the word at its end. */
  newLine: {
    marginBlock: space.s4,
    display: "flex",
    scrollMarginTop: space.s16,
    alignItems: "center",
    gap: space.s8,
    paddingRight: space.s20,
  },
  newRule: {
    height: stroke.hairline,
    flex: "1 1 0%",
    backgroundColor: color.red,
  },
  newWord: { fontSize: text.meta, fontWeight: weight.strong, color: color.red },
  /** Slack's day divider: a rule across, the day in a pill on it. */
  day: {
    position: "relative",
    marginBlock: space.s12,
    display: "flex",
    justifyContent: "center",
    "::before": {
      content: '""',
      position: "absolute",
      insetInline: 0,
      top: "50%",
      height: stroke.hairline,
      backgroundColor: color.divider,
    },
  },
  dayPill: {
    position: "relative",
    borderRadius: radius.pill,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    backgroundColor: color.page,
    paddingInline: space.s14,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.fg,
  },
  thread: { display: "flex", minHeight: 0, flexDirection: "column" },
  /** A Slack thread in a session's side panel, with room for a picture
   *  over it. */
  threadPane: {
    position: "relative",
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  /** Filling a session's side panel, which brings its own edge. */
  threadDocked: { height: "100%" },
  /** A phone's thread covers the conversation. */
  threadPhone: {
    position: "absolute",
    inset: 0,
    zIndex: layer.float,
    backgroundColor: color.page,
  },
  threadDesktop: {
    width: channelScale.threadWidth,
    flexShrink: 0,
    borderLeftWidth: stroke.hairline,
    borderLeftStyle: "solid",
    borderLeftColor: color.divider,
  },
  fill: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  /** A conversation's header and its thread's: the window row's height,
   *  the one every page's header row takes (ui/page.tsx). */
  header: {
    display: "flex",
    height: {
      default: space.s48,
      [media.desktop]: geometry.desktopHeaderHeight,
    },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s20,
  },
  /** The thread's keeps its rule; a conversation's tabs draw it instead. */
  headerRule: {
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
  },
  /** Slack's Messages and Meetings tabs under a conversation's name. */
  tabs: {
    display: "flex",
    flexShrink: 0,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
    paddingInline: space.s14,
  },
  threadTitle: { minWidth: 0, flex: "1 1 0%" },
  threadWord: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  threadChannel: {
    marginLeft: space.s8,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  parent: { marginBottom: space.s4 },
  /** Slack's "15 replies" rule between a message and its thread. */
  repliesRule: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s20,
    paddingTop: space.s12,
    paddingBottom: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    "::after": {
      content: '""',
      height: stroke.hairline,
      flex: "1 1 0%",
      backgroundColor: color.divider,
    },
  },
  composer: {
    flexShrink: 0,
    paddingInline: { default: space.s20, [media.phone]: space.s12 },
    paddingTop: space.s4,
    paddingBottom: geometry.pagePadBottom,
  },
  centered: { marginInline: "auto" },
  phoneList: {
    minHeight: 0,
    flex: "1 1 0%",
    overflowY: "auto",
    paddingInline: space.s8,
    paddingTop: channelScale.belowHeader,
    paddingBottom: space.s24,
  },
  mAuto: { margin: "auto" },
  pullSlot: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  page: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
  },
  main: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  section: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  /** A pressable part of the header (the name, the member count): a list
   *  row's wash, hugging its content. */
  headerRow: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignItems: "center",
    textAlign: "left",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s4,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  headerStatus: { flexShrink: 0, fontSize: text.label },
  headerStatusImage: { width: space.s16, height: space.s16 },
  nameRow: {
    marginLeft: `calc(-1 * ${space.s6})`,
    flexShrink: 1,
    gap: space.s8,
  },
  membersRow: {
    gap: space.s4,
    fontSize: text.body,
    fontVariantNumeric: "tabular-nums",
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
  },
  title: {
    margin: 0,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  topic: {
    marginLeft: space.s12,
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.body,
    color: color.dim,
    display: { default: null, [media.phone]: "none" },
  },
  tools: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  /** Slack's preview of a channel you are not in: read it, then join. */
  join: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  joinText: {
    display: "flex",
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: channelScale.joinTextBasis,
    flexDirection: "column",
  },
  joinTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  joinBody: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
});
