import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useChannelMessages } from "../../hooks/useChannelMessages";
import { useNavigation } from "../../hooks/useNavigation";
import type { Route } from "../../lib/app-route";
import {
  fetchConversationInfo,
  pinMessage,
  remindMessage,
  type ChannelMessage,
  type Conversation,
  type ConversationInfo,
} from "../../lib/api/slack-channels";
import { needsOlder, onJump, takeJump } from "../../lib/channel-jump";
import { sidebarGroups } from "../../lib/channel-section-model";
import {
  useChannelSections,
  useHiddenChannels,
} from "../../lib/channel-sections";
import { stepConversation } from "../../lib/channel-switcher";
import { lastEditable, layoutMessages } from "../../lib/channel-messages";
import { docTitle } from "../../lib/brand";
import { changeMembership } from "../../lib/channel-membership";
import {
  channelsRoute,
  rememberChannel,
  useSlackConversations,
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
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { useConfirm } from "../../ui/confirm";
import { EmptyState, InlineAlert, LoadingState } from "../../ui/state";
import { toast } from "../../ui/toast";
import { errorMessage } from "../../lib/error-message";
import { scheduledWhen } from "../../../shared/slack-scheduled";
import { withPin } from "../../lib/channel-pin-overrides";
import { ListRow } from "../../ui/list-row";
import { Menu } from "../../ui/menu";
import { Tooltip } from "../../ui/tooltip";
import {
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
import { ForwardDialog } from "./ForwardDialog";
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

const NO_GRANT_HINT = "Connect Slack in Settings, Account to post";
const MORE_GLYPH = <IconDotsVertical size={22} />;
const PIN_GLYPH = <IconPin size={22} />;

function MessageList({
  state,
  channelId,
  conversationId,
  openThread,
  onOpenThread,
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
  /** Above a thread's replies: its first message. */
  intro?: React.ReactNode;
  /** A channel opens at its latest message; a thread reads from its first,
   * with the composer right under the last reply, as in Slack. */
  anchor?: "top" | "bottom";
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stick = useRef(anchor === "bottom");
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
    if (jumpTo || !state.unreadFrom) return;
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
  const previousFirst = useRef<string | undefined>(undefined);
  const previousLast = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = state.messages[0]?.ts;
    const last = state.messages.at(-1);
    // Your own send shows, wherever you were reading.
    if (last?.pending && last.ts !== previousLast.current) stick.current = true;
    previousLast.current = last?.ts;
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
    stick.current = anchor === "bottom";
    previousFirst.current = undefined;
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
      ref={scrollRef}
      {...stylex.props(
        styles.scroll,
        // Top: only as tall as the thread, so the composer follows it.
        anchor === "top" && styles.scrollTop,
      )}
      onScroll={(event) => {
        const el = event.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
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
            className={classString(styles.listAlert)}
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
              <div key={item.key} {...stylex.props(styles.day)}>
                <span {...stylex.props(styles.dayPill)}>{item.label}</span>
              </div>
            ) : (
              <ChannelMessageRow
                key={item.key}
                channelId={conversationId}
                message={withPin(item.message, pinOverrides)}
                head={item.head}
                threadOpen={openThread === item.message.ts}
                highlight={highlighted === item.message.ts}
                onReact={
                  state.asUser
                    ? (name, emoji) => state.react(item.message, name, emoji)
                    : undefined
                }
                onOpenThread={
                  onOpenThread ? () => onOpenThread(item.message.ts) : undefined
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
  onClose,
}: {
  channelId: string;
  thread: string;
  channelLabel: string;
  parent: ChannelMessage | undefined;
  /** Reacting to the thread's first message updates the channel's copy. */
  onReactParent: (
    message: ChannelMessage,
    name: string,
    emoji?: string,
  ) => void;
  onClose: () => void;
}) {
  const replies = useChannelMessages(channelId, thread);
  const phone = useIsPhone();
  const composer = useRef<ComposerHandle>(null);
  return (
    <aside
      aria-label="Thread"
      {...stylex.props(
        styles.thread,
        phone ? styles.threadPhone : styles.threadDesktop,
      )}
    >
      <FileDropZone
        label="Upload to this thread"
        disabled={!replies.asUser}
        onFiles={(files) => composer.current?.addFiles(files)}
        className={classString(styles.fill)}
      >
        <header {...stylex.props(styles.header)}>
          <div {...stylex.props(styles.threadTitle)}>
            <span {...stylex.props(styles.threadWord)}>Thread</span>
            <span {...stylex.props(styles.threadChannel)}>{channelLabel}</span>
          </div>
          {!phone && (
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
          intro={
            parent && (
              <div {...stylex.props(styles.parent)}>
                <ChannelMessageRow
                  channelId={channelId}
                  message={parent}
                  head
                  onReact={
                    replies.asUser
                      ? (name, emoji) => onReactParent(parent, name, emoji)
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
            onSend={replies.send}
            onSchedule={replies.schedule}
            onEditLast={() => editLast(replies)}
            autoFocus={!phone}
            acceptFiles
            ref={composer}
          />
        </div>
      </FileDropZone>
    </aside>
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
        className={classString(styles.centered)}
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
        <div {...stylex.props(styles.phoneList)}>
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
      <InlineAlert appearance="plain" className={classString(styles.mAuto)}>
        {error}
      </InlineAlert>
    ) : (
      <LoadingState className={classString(styles.mAuto)} />
    );
  }

  return (
    <ConversationView
      key={route.id}
      channelId={route.id}
      thread={route.thread}
      listed={payload?.conversations.find((c) => c.id === route.id)}
      navigate={navigate}
    />
  );
}

/** Whether the app is dark, read off `<html data-theme>`, the one place the
 *  resolved theme lives (a system theme included). */
function subscribeHtmlTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}
function useDarkTheme() {
  return useSyncExternalStore(
    subscribeHtmlTheme,
    () => document.documentElement.dataset.theme !== "light",
    () => true,
  );
}

function ConversationView({
  channelId,
  thread,
  listed,
  navigate,
}: {
  channelId: string;
  thread?: string;
  listed?: Conversation;
  navigate: Navigate;
}) {
  const phone = useIsPhone();
  const dark = useDarkTheme();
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
  const openThread = (ts?: string) =>
    navigate(
      ts
        ? { view: "channels", id: channelId, thread: ts }
        : { view: "channels", id: channelId },
      { replace: !!thread && !!ts },
    );

  // In dark mode macOS thickens light-on-dark text, and a column of messages
  // reads bold even at regular weight. Slack draws it antialiased (thinner
  // stems); the conversation does the same. Light mode keeps the app's
  // default rendering. No effect off macOS.
  // In dark mode macOS thickens light-on-dark text, and a column of messages
  // reads bold even at regular weight. Slack draws it antialiased (thinner
  // stems); the conversation does the same. Light mode keeps the app's
  // default rendering. No effect off macOS.
  return (
    <div {...stylex.props(styles.page, dark && styles.thinText)}>
      <FileDropZone
        label={label ? `Upload to ${label}` : "Upload"}
        disabled={!main.asUser}
        onFiles={(files) => composer.current?.addFiles(files)}
        className={classString(styles.main)}
      >
        <section
          aria-label={label || "Channel"}
          {...stylex.props(styles.section)}
        >
          <header {...stylex.props(styles.header)}>
            {isChannel && head ? (
              // Slack opens a channel's details from its name.
              <ListRow
                onClick={() => setDetailsTab("about")}
                aria-label={`${label} details`}
                variant="bare"
                xstyle={[
                  styles.headerRow,
                  styles.nameRow,
                  focusStyles.ringInset,
                ]}
              >
                <ConversationGlyph conversation={head} size={22} />
                <h1 {...stylex.props(styles.title)}>{head.name}</h1>
              </ListRow>
            ) : (
              <>
                {head && <ConversationGlyph conversation={head} size={22} />}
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
          <MessageList
            state={main}
            channelId={channelId}
            conversationId={channelId}
            openThread={thread}
            onOpenThread={(ts) => openThread(ts)}
          />
          <div {...stylex.props(styles.composer)}>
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
      {thread && (
        <ThreadPanel
          key={thread}
          channelId={channelId}
          thread={thread}
          channelLabel={label}
          parent={parent}
          onReactParent={main.react}
          onClose={() => openThread()}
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
  header: {
    display: "flex",
    height: space.s48,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
    paddingInline: space.s20,
  },
  threadTitle: { minWidth: 0, flex: "1 1 0%" },
  threadWord: {
    fontSize: text.itemTitle,
    fontWeight: weight.bold,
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
  page: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: "1 1 0%",
  },
  thinText: {
    WebkitFontSmoothing: "antialiased",
    MozOsxFontSmoothing: "grayscale",
  },
  main: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
  },
  section: {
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
    borderRadius: radius.lg,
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
    fontSize: text.dialogTitle,
    fontWeight: weight.bold,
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
    borderRadius: radius.xl,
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
