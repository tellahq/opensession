import { use, useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { NavigationContext } from "../hooks/useNavigation";
import { useIsPhone } from "../hooks/useIsPhone";
import { useSessionRecord } from "../lib/session-records";
import {
  openSidePanelTab,
  sidePanelHostOnScreen,
} from "../lib/side-panel-store";
import { fetchConversationInfo } from "../lib/api/slack-channels";
import {
  conversationLabel,
  useSlackConversations,
} from "../lib/slack-conversations";
import {
  sessionSlackThread,
  type SlackThreadMessage,
  type SlackThreadPrompt,
} from "../lib/slack-thread-prompt";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import {
  color,
  geometry,
  leading,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { IconChevronRight, IconHash, IconPaperclip } from "./icons";
import { VideoPlayer } from "./media/VideoPlayer";

const styles = stylex.create({
  card: {
    display: "flex",
    flexDirection: "column",
    alignSelf: "flex-end",
    minWidth: 0,
    maxWidth: geometry.bubbleCardMaxWidth,
    marginBottom: space.s6,
    padding: space.s4,
    borderRadius: radius.xl,
    backgroundColor: color.panel,
  },
  head: {
    display: "flex",
    flex: 1,
    alignItems: "center",
    gap: space.s6,
    minWidth: 0,
    fontSize: text.label,
    lineHeight: leading.tight,
    fontWeight: weight.medium,
    color: color.fg,
  },
  headStatic: {
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  title: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  glyph: { flexShrink: 0, color: color.faint },
  open: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    margin: space.s0,
    paddingInline: space.s8,
    paddingTop: space.s2,
    paddingBottom: space.s8,
    listStyle: "none",
  },
  message: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    minWidth: 0,
    fontSize: text.label,
    lineHeight: leading.label,
  },
  author: { fontWeight: weight.medium, color: color.fg },
  body: {
    display: "-webkit-box",
    overflow: "hidden",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    color: color.dim,
    overflowWrap: "anywhere",
    whiteSpace: "pre-line",
  },
  bodyOpen: { display: "block", WebkitLineClamp: "none" },
  strong: { fontWeight: weight.medium, color: color.fg },
  mention: { fontWeight: weight.medium, color: color.link },
  file: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    minWidth: 0,
    fontSize: text.meta,
    color: color.faint,
  },
  fileName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  video: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    minWidth: 0,
    paddingTop: space.s4,
  },
});

/** `**@Name**` mentions, other `**bold**` and `[label](url)` links, inline. */
function MessageText({ value }: { value: string }) {
  const parts = value
    .replace(/\[([^\]\n]+)\]\((?:[^)\s]+)\)/g, "$1")
    .split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) => {
    const bold = part.match(/^\*\*([^*\n]+)\*\*$/);
    if (!bold) return part;
    const inner = bold[1]!;
    return (
      <span
        key={i}
        {...stylex.props(
          inner.startsWith("@") ? styles.mention : styles.strong,
        )}
      >
        {inner}
      </span>
    );
  });
}

/**
 * A video posted in the thread, played in place with the Channels player. The
 * box takes the video's own shape, at most 300px tall, so a phone recording
 * stands upright and a screen recording does not take the whole column.
 */
function ThreadVideo({ name, src }: { name: string; src: string }) {
  const [ratio, setRatio] = useState(16 / 10);
  return (
    <span {...stylex.props(styles.video)}>
      <VideoPlayer
        src={src}
        name={name}
        onAspect={setRatio}
        style={{
          aspectRatio: String(ratio),
          width: `min(100%, ${Math.round(300 * ratio)}px)`,
        }}
      />
    </span>
  );
}

function Message({
  message,
  open,
  videos,
}: {
  message: SlackThreadMessage;
  open: boolean;
  videos: Record<string, string>;
}) {
  return (
    <li {...stylex.props(styles.message)}>
      {message.author && (
        <span {...stylex.props(styles.author)}>{message.author}</span>
      )}
      {message.text && (
        <span {...stylex.props(styles.body, open && styles.bodyOpen)}>
          <MessageText value={message.text} />
        </span>
      )}
      {message.files.map((name) =>
        videos[name] ? (
          <ThreadVideo key={name} name={name} src={videos[name]} />
        ) : (
          <span key={name} {...stylex.props(styles.file)}>
            <IconPaperclip dense size={12} {...stylex.props(styles.glyph)} />
            <span {...stylex.props(styles.fileName)}>{name}</span>
          </span>
        ),
      )}
    </li>
  );
}

/** How many messages a closed card shows: the first, and the latest ones. */
const SHOWN = 3;
const NO_VIDEOS: Record<string, string> = {};

/** Channel names looked up for cards, so each conversation is asked once. */
const channelNames = new Map<string, Promise<string | null>>();

function lookUpChannel(id: string): Promise<string | null> {
  let name = channelNames.get(id);
  if (!name) {
    name = fetchConversationInfo(id).then(
      (info) => (info.name ? conversationLabel([info], id).label : null),
      () => null,
    );
    channelNames.set(id, name);
  }
  return name;
}

/** `#name` for the conversation, from Channels' list or asked for once. */
function useChannelLabel(id: string | undefined): string | null {
  const { payload } = useSlackConversations();
  const listed = id ? payload?.conversations.find((c) => c.id === id) : null;
  const [fetched, setFetched] = useState<{ id: string; label: string } | null>(
    null,
  );
  useEffect(() => {
    if (!id || listed) return;
    let alive = true;
    void lookUpChannel(id).then(
      (label) => alive && label && setFetched({ id, label }),
    );
    return () => {
      alive = false;
    };
  }, [id, listed]);
  if (!id) return null;
  if (listed) return conversationLabel([listed], id).label;
  return fetched?.id === id ? fetched.label : null;
}

/**
 * The Slack thread a mention was asked in, over the person's bubble: the
 * conversation, its messages a few lines each, and a way into the thread
 * itself (the side panel's Slack tab on desktop, Channels on a phone).
 */
export function SlackThreadCard({
  thread,
  sessionId,
  videos = NO_VIDEOS,
}: {
  thread: SlackThreadPrompt;
  sessionId?: string;
  /** Videos the person's message carries, by the thread file they are. */
  videos?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const navigation = use(NavigationContext);
  const phone = useIsPhone();
  const origin = sessionSlackThread(useSessionRecord(sessionId ?? null));
  const channel = useChannelLabel(origin?.channel);
  const title = channel ? `Thread in ${channel}` : "Slack thread";

  const openThread =
    origin && sessionId && navigation
      ? () => {
          if (!phone && sidePanelHostOnScreen(sessionId))
            openSidePanelTab("slack", sessionId);
          else navigation.openChannels(origin.channel, origin.threadTs);
        }
      : null;

  const { messages } = thread;
  // Closed, the card keeps the first message, the latest ones and any that
  // play a video; the rest fold into one "more" line where they start.
  const folded = new Set<number>();
  if (!open)
    messages.forEach((message, i) => {
      const kept =
        i === 0 ||
        i >= messages.length - (SHOWN - 1) ||
        message.files.some((name) => videos[name]);
      if (!kept) folded.add(i);
    });
  // Roughly where three lines of a message run out at each width.
  const longText = messages.some((m) => m.text.length > (phone ? 110 : 240));

  return (
    <section {...stylex.props(styles.card)} aria-label={title}>
      {openThread ? (
        <ListRow align="center" onClick={openThread}>
          <span {...stylex.props(styles.head)}>
            <IconHash dense size={14} {...stylex.props(styles.glyph)} />
            <span {...stylex.props(styles.title)}>{title}</span>
            <span {...stylex.props(styles.open)}>
              Open thread
              <IconChevronRight dense size={14} />
            </span>
          </span>
        </ListRow>
      ) : (
        <div {...stylex.props(styles.head, styles.headStatic)}>
          <IconHash dense size={14} {...stylex.props(styles.glyph)} />
          <span {...stylex.props(styles.title)}>{title}</span>
        </div>
      )}
      <ol {...stylex.props(styles.list)}>
        {messages.map((message, i) => {
          if (folded.has(i)) {
            if (folded.has(i - 1)) return null;
            let run = 1;
            while (folded.has(i + run)) run += 1;
            return (
              <li key={`more-${i}`}>
                <Button
                  variant="quiet"
                  size="inline"
                  onClick={() => setOpen(true)}
                >
                  {run} more {run === 1 ? "message" : "messages"}
                </Button>
              </li>
            );
          }
          return (
            <Message
              key={`${i}-${message.author}`}
              message={message}
              open={open}
              videos={videos}
            />
          );
        })}
        {!open && !folded.size && longText && (
          <li>
            <Button variant="quiet" size="inline" onClick={() => setOpen(true)}>
              Show more
            </Button>
          </li>
        )}
      </ol>
    </section>
  );
}
