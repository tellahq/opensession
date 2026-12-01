import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useChannelMessages } from "../../hooks/useChannelMessages";
import { useNavigation } from "../../hooks/useNavigation";
import type { Route } from "../../lib/app-route";
import {
  fetchConversationInfo,
  fetchThreadParent,
  pinMessage,
  remindMessage,
  type ChannelMessage,
  type Conversation,
  type ConversationInfo,
} from "../../lib/api/slack-channels";
import { needsOlder, onJump, takeJump } from "../../lib/channel-jump";
import {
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
import { stepConversation } from "../../lib/channel-switcher";
import {
  lastEditable,
  layoutMessages,
  newSince,
} from "../../lib/channel-messages";
import { docTitle } from "../../lib/brand";
import { changeMembership } from "../../lib/channel-membership";
import {
  channelsRoute,
  rememberChannel,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { useConfirm } from "../../ui/confirm";
import { EmptyState, InlineAlert, LoadingState } from "../../ui/state";
import { toast } from "../../ui/toast";
import { errorMessage } from "../../lib/error-message";
import { scheduledWhen } from "../../../shared/slack-scheduled";
import { withPin } from "../../lib/channel-pin-overrides";
import { ListRow } from "../../ui/list-row";
import { UnderlineTabs } from "../../ui/tabs";
import { Menu } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowDown,
  IconDotsVertical,
  IconHash,
  IconLogOut,
  IconPin,
  IconPeople,
  IconX,
} from "../icons";
import { ChannelCallButton } from "./ChannelCallButton";
import { ChannelDetailsDialog, type DetailsTab } from "./ChannelDetailsDialog";
import { ChannelComposer, type ComposerHandle } from "./ChannelComposer";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { ConversationGlyph, ConversationList } from "./ConversationList";
import { ActivityPage } from "./ActivityPage";
import { BrowseChannelsPage } from "./BrowseChannelsPage";
import { DraftsPage } from "./DraftsPage";
import { SearchPage } from "./SearchPage";
import { FileDropZone } from "./FileDropZone";
import { MeetingList, MeetingNotePanel } from "./MeetingsTab";
import { ForwardDialog } from "./ForwardDialog";
import { ImageViewer } from "./ImageViewer";
import { MuteButton } from "./MuteMenu";
import { YouMenu } from "./YouMenu";
import { UnreadsPage } from "./UnreadsPage";
import { ThreadsPage } from "./ThreadsPage";

/** A conversation's header and its thread's: the window row's height, the
 *  one every page's header row takes (ui/page.tsx), with the name at the
 *  page title's size. The conversation is a workspace, so the header spans
 *  it; its rule stays, since a chat is always scrolled to its newest line. */
const CONVERSATION_HEADER =
  "wco-chrome flex h-12 shrink-0 items-center gap-2 border-b border-divider-soft px-5 desktop:h-[var(--desktop-header-h)]";
/** A conversation's own header: the Messages and Meetings tabs under it
 *  draw the divider instead. */
const CONVERSATION_HEADER_ABOVE_TABS =
  "wco-chrome flex h-12 shrink-0 items-center gap-2 px-5 desktop:h-[var(--desktop-header-h)]";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

/** `#name` for a channel, the name alone for a person or a group. */
function displayName(info: { name: string; kind: Conversation["kind"] }) {
  return info.kind === "channel" || info.kind === "private"
    ? `#${info.name}`
    : info.name;
}

const NO_GRANT_HINT = "Connect Slack in Settings, Account to post";
const MORE_GLYPH = <IconDotsVertical size={22} />;
const PIN_GLYPH = <IconPin size={22} />;
const DOWN_GLYPH = <IconArrowDown size={20} />;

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
  const stepJump = useEffectEvent(() => {
    if (!jumpTo || state.loading || state.loadingOlder) return;
    if (needsOlder(state.messages, jumpTo, state.hasMore, pagesLeft.current)) {
      pagesLeft.current -= 1;
      void state.loadOlder();
      return;
    }
    setJumpTo(undefined);
    const row = scrollRef.current?.querySelector(
      `[data-ts="${CSS.escape(jumpTo)}"]`,
    );
    if (!row) {
      toast("That message is too far back to show here");
      return;
    }
    stick.current = false;
    row.scrollIntoView({ block: "center" });
    setHighlighted(jumpTo);
  });
  useEffect(() => {
    stepJump();
  }, [jumpTo, state.messages, state.loading, state.loadingOlder]);
  // A jump asked for while this list already shows (a pinned message).
  useEffect(
    () =>
      onJump((key) => {
        if (key !== channelId) return;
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

  // Follow new messages while you are at the bottom, and stay put when
  // older ones load above.
  const previousHeight = useRef(0);
  // Scrolled up: "Jump to latest", with how many came in since. The day
  // whose divider has scrolled away stays pinned at the top.
  const [away, setAway] = useState(false);
  const [seen, setSeen] = useState<string | undefined>(undefined);
  const [pinnedDay, setPinnedDay] = useState("");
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
  };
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
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
      previousHeight.current = el.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={cn(
        "relative flex min-h-0 flex-col",
        // Top: only as tall as the thread, so the composer follows it.
        anchor === "bottom" ? "flex-1" : "flex-initial",
      )}
    >
      {pinnedDay && (
        <div className="pointer-events-none absolute inset-x-0 top-2 z-sticky flex justify-center">
          <span className="rounded-full border border-line bg-surface px-3.5 py-0.5 text-meta font-semibold text-fg">
            {pinnedDay}
          </span>
        </div>
      )}
      {away && (
        <div className="absolute inset-x-0 bottom-3 z-sticky flex justify-center">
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
        className={cn(
          "min-h-0 overflow-y-auto",
          anchor === "bottom" ? "flex-1" : "flex-initial",
        )}
        onScroll={(event) => readScroll(event.currentTarget)}
      >
        <div
          ref={contentRef}
          className={cn(
            "flex min-h-full flex-col pt-4 pb-2",
            anchor === "bottom" && "justify-end",
          )}
        >
          {state.hasMore && onOpenThread && (
            <div className="mb-2 flex justify-center">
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
            <LoadingState className="py-10" />
          ) : state.error && !state.messages.length ? (
            <InlineAlert
              appearance="plain"
              onRetry={state.reload}
              className="mx-3 my-6"
            >
              {state.error}
            </InlineAlert>
          ) : !state.messages.length && !intro ? (
            <EmptyState className="py-10" title="No messages yet" />
          ) : (
            items.map((item) =>
              item.kind === "new" ? (
                // Slack's "New" line: a red rule with the word at its end.
                <div
                  key={item.key}
                  data-new-line
                  role="separator"
                  aria-label="New messages"
                  className="my-1 flex scroll-mt-4 items-center gap-2 pr-5"
                >
                  <span className="h-px flex-1 bg-red" />
                  <span className="text-meta font-semibold text-red">New</span>
                </div>
              ) : item.kind === "day" ? (
                // Slack's day divider: a rule across, the day in a pill on it.
                <div
                  key={item.key}
                  data-day={item.label}
                  className="relative my-3 flex justify-center before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-divider"
                >
                  <span className="relative rounded-full border border-line bg-surface px-3.5 py-0.5 text-meta font-semibold text-fg">
                    {item.label}
                  </span>
                </div>
              ) : (
                <ChannelMessageRow
                  key={item.key}
                  channelId={conversationId}
                  message={withPin(item.message, pinOverrides)}
                  head={item.head}
                  threadOpen={openThread === item.message.ts}
                  onOpenImage={
                    onOpenImage
                      ? (index) => onOpenImage(item.message, index)
                      : undefined
                  }
                  highlight={highlighted === item.message.ts}
                  onReact={
                    state.asUser
                      ? (name, emoji) => state.react(item.message, name, emoji)
                      : undefined
                  }
                  onOpenThread={
                    onOpenThread
                      ? () => onOpenThread(item.message.ts)
                      : undefined
                  }
                  onForward={
                    state.asUser ? () => setForwarding(item.message) : undefined
                  }
                  onPin={
                    state.asUser && onOpenThread
                      ? () => void togglePin(item.message)
                      : undefined
                  }
                  onRemind={
                    state.asUser
                      ? (at) => void remind(item.message, at)
                      : undefined
                  }
                  onMarkUnread={
                    state.asUser && onOpenThread
                      ? () => state.markUnread(item.message)
                      : undefined
                  }
                  {...ownMessageProps(state, item.message, askDelete)}
                />
              ),
            )
          )}
        </div>
        {confirmDialog}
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
function editLast(state: ReturnType<typeof useChannelMessages>) {
  if (!state.asUser) return;
  const message = lastEditable(state.messages);
  if (message) state.setEditing(message.ts);
}

/** Edit and Delete for the person's own message; nothing for anyone else's. */
function ownMessageProps(
  state: ReturnType<typeof useChannelMessages>,
  message: ChannelMessage,
  askDelete: (message: ChannelMessage) => void,
): Partial<React.ComponentProps<typeof ChannelMessageRow>> {
  if (!state.asUser || !message.mine || message.source === undefined) return {};
  return {
    editing: state.editing === message.ts,
    onEdit: () => state.setEditing(message.ts),
    onSaveEdit: (text) => state.edit(message, text),
    onCancelEdit: () => state.setEditing(null),
    onDelete: () => askDelete(message),
  };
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
  docked = false,
}: {
  channelId: string;
  thread: string;
  /** Opened beside a picture: leave the keys to the image viewer. */
  quiet?: boolean;
  onOpenImage: (message: ChannelMessage, index: number) => void;
  channelLabel: string;
  parent: ChannelMessage | undefined;
  /** Reacting to the thread's first message updates the channel's copy. */
  onReactParent?: (
    message: ChannelMessage,
    name: string,
    emoji?: string,
  ) => void;
  onClose?: () => void;
  /** Filling a session's side panel, which brings its own edge and close. */
  docked?: boolean;
}) {
  const replies = useChannelMessages(channelId, thread);
  const phone = useIsPhone();
  const composer = useRef<ComposerHandle>(null);
  return (
    <aside
      aria-label="Thread"
      className={cn(
        "flex min-h-0 flex-col",
        docked
          ? "h-full"
          : phone
            ? "absolute inset-0 z-float bg-surface"
            : "w-[min(420px,42%)] shrink-0 border-l border-divider",
      )}
    >
      <FileDropZone
        label="Upload to this thread"
        disabled={!replies.asUser}
        onFiles={(files) => composer.current?.addFiles(files)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <header className={CONVERSATION_HEADER}>
          <div className="min-w-0 flex-1">
            <span className="text-label font-medium text-fg">Thread</span>
            <span className="ml-2 truncate text-meta text-faint">
              {channelLabel}
            </span>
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
              <div className="mb-1">
                <ChannelMessageRow
                  channelId={channelId}
                  message={parent}
                  head
                  onOpenImage={(index) => onOpenImage(parent, index)}
                  onReact={
                    replies.asUser && onReactParent
                      ? (name, emoji) => onReactParent(parent, name, emoji)
                      : undefined
                  }
                />
                {/* Slack's "15 replies" rule between the message and its
                  thread. */}
                {!!parent.replyCount && (
                  <div className="flex items-center gap-3 px-5 pt-3 pb-1 text-meta text-dim after:h-px after:flex-1 after:bg-divider">
                    {parent.replyCount}{" "}
                    {parent.replyCount === 1 ? "reply" : "replies"}
                  </div>
                )}
              </div>
            )
          }
        />
        <div className="shrink-0 px-5 pt-1 pb-[max(16px,env(safe-area-inset-bottom))] phone:px-3">
          <ChannelComposer
            key={thread}
            draftOf={{ channelId, thread }}
            placeholder="Reply"
            disabled={!replies.asUser}
            disabledHint={NO_GRANT_HINT}
            broadcastLabel={`Also send to ${channelLabel}`}
            onSend={replies.send}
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
  const [info, setInfo] = useState<ConversationInfo | null>(null);
  const [parent, setParent] = useState<ChannelMessage | undefined>();
  const { payload } = useSlackConversations();
  const listed = payload?.conversations.find((c) => c.id === channelId);
  useEffect(() => {
    let alive = true;
    void fetchConversationInfo(channelId)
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
    <div className="relative flex h-full min-h-0 flex-col">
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
export function ChannelsPage({
  route,
  navigate,
}: {
  route: Extract<Route, { view: "channels" }>;
  navigate: Navigate;
}) {
  const phone = useIsPhone();
  const { payload, error } = useSlackConversations(!route.id || phone);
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
  const onStep = useEffectEvent((event: KeyboardEvent) => {
    if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const next = stepConversation(
      order,
      route.id,
      event.key === "ArrowDown" ? 1 : -1,
    );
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
        className="mx-auto"
        icon={<IconHash size={22} />}
        title="Connect Slack"
        action={
          <Button
            variant="primary"
            onClick={() => navigation.openSettings("myAccounts")}
          >
            Open account settings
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
    return <SearchPage query={route.query} navigate={navigate} />;

  if (!route.id) {
    if (phone)
      return (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-[var(--header-h,0px)] pb-6">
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
      <InlineAlert appearance="plain" className="m-auto">
        {error}
      </InlineAlert>
    ) : (
      <LoadingState className="m-auto" />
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
  const [info, setInfo] = useState<ConversationInfo | null>(null);
  const main = useChannelMessages(channelId);
  const composer = useRef<ComposerHandle>(null);

  useEffect(() => {
    rememberChannel(channelId);
    let alive = true;
    void fetchConversationInfo(channelId)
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

  const head = info ?? listed;
  const label = head ? displayName(head) : "";
  const isChannel = info?.kind === "channel" || info?.kind === "private";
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
    void fetchConversationInfo(channelId)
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
  useEffect(() => {
    if (label) document.title = docTitle(label);
  }, [label]);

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

  return (
    <div className="relative flex min-h-0 flex-1">
      <FileDropZone
        label={label ? `Upload to ${label}` : "Upload"}
        disabled={!main.asUser || meetings}
        onFiles={(files) => composer.current?.addFiles(files)}
        className="flex min-w-0 flex-1 flex-col"
      >
        <section
          aria-label={label || "Channel"}
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <header className={CONVERSATION_HEADER_ABOVE_TABS}>
            {isChannel && head ? (
              // Slack opens a channel's details from its name.
              <ListRow
                onClick={() => setDetailsTab("about")}
                aria-label={`${label} details`}
                className="-ml-1.5 w-auto shrink items-center gap-2 rounded-lg px-1.5 py-1"
              >
                <ConversationGlyph conversation={head} size={20} />
                <h1 className="m-0 min-w-0 truncate text-label font-medium text-fg">
                  {head.name}
                </h1>
              </ListRow>
            ) : (
              <>
                {head && <ConversationGlyph conversation={head} size={20} />}
                <h1 className="m-0 min-w-0 truncate text-label font-medium text-fg">
                  {head?.name ?? ""}
                </h1>
              </>
            )}
            {info?.topic && (
              <span className="ml-3 min-w-0 flex-1 truncate text-body text-dim phone:hidden">
                {info.topic}
              </span>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {info?.memberCount !== undefined &&
                (info.kind === "channel" || info.kind === "private") && (
                  <ListRow
                    onClick={() => setDetailsTab("members")}
                    className="w-auto items-center gap-1 rounded-lg px-1.5 py-1 text-body text-dim tabular-nums hover:text-fg"
                    aria-label={`${info.memberCount} ${info.memberCount === 1 ? "member" : "members"}`}
                  >
                    <IconPeople size={20} />
                    {info.memberCount}
                  </ListRow>
                )}
              {isChannel && info && (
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
              {isChannel && info?.isMember && main.asUser && (
                <Menu.Root>
                  <Tooltip label="Channel options">
                    <Menu.Trigger
                      render={
                        <Button
                          variant="ghost"
                          size="md"
                          icon={MORE_GLYPH}
                          aria-label="Channel options"
                        />
                      }
                    />
                  </Tooltip>
                  <Menu.Popup align="end">
                    <Menu.Item onClick={leave} tone="danger">
                      <IconLogOut size={20} />
                      <Menu.Label>Leave channel</Menu.Label>
                    </Menu.Item>
                  </Menu.Popup>
                </Menu.Root>
              )}
            </div>
          </header>
          {/* Slack's tabs under a conversation's name. */}
          <div className="flex shrink-0 border-b border-divider-soft px-3.5">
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
            className="shrink-0 px-5 pt-1 pb-[max(16px,env(safe-area-inset-bottom))] phone:px-3"
          >
            {isChannel && info?.isMember === false ? (
              // Slack's preview of a channel you are not in: read it, then join.
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-panel px-4 py-3">
                <div className="flex min-w-0 flex-1 basis-60 flex-col">
                  <span className="truncate text-item-title font-semibold text-fg">
                    You're not in {label}
                  </span>
                  <span className="text-meta text-dim">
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
                onSend={(text, _broadcast, files) =>
                  main.send(text, false, files)
                }
                onSchedule={main.schedule}
                onEditLast={() => editLast(main)}
                acceptFiles
                ref={composer}
                autoFocus={!phone && !thread}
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
          {isChannel && info && (
            <ChannelDetailsDialog
              channelId={channelId}
              conversation={info}
              tab={detailsTab}
              onTab={setDetailsTab}
              onClose={() => setDetailsTab(null)}
              canEdit={main.asUser && info.isMember !== false}
              onChanged={() =>
                void fetchConversationInfo(channelId)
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
