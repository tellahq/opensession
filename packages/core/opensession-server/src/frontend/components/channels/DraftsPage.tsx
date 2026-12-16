import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import type { Route } from "../../lib/app-route";
import {
  cancelScheduled,
  fetchScheduled,
  fetchSent,
  type ScheduledMessage,
  type SentMessage,
} from "../../lib/api/slack-channels";
import { scheduledWhen } from "../../../shared/slack-scheduled";
import { toast } from "../../ui/toast";
import { deleteDraft, useChannelDrafts } from "../../lib/channel-drafts";
import { shortWhen } from "../../lib/channel-messages";
import { errorMessage } from "../../lib/error-message";
import { isTouchPrimary } from "../../lib/platform";
import {
  conversationLabel,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { channelPage } from "../../lib/channel-page";
import { channelScale } from "../../lib/channels.stylex";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
} from "../../ui/tokens.stylex";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { UnderlineTabs } from "../../ui/tabs";
import { Tooltip } from "../../ui/tooltip";
import { IconClock, IconPencil, IconSend, IconTrash, IconX } from "../icons";
import { ConversationGlyph } from "./ConversationList";
import { SlackText } from "./SlackText";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;
type Tab = "drafts" | "scheduled" | "sent";

const TRASH_GLYPH = <IconTrash size={20} />;
const CANCEL_GLYPH = <IconX size={20} />;

/** One draft or sent message: where it goes, what it says, and when. The
 *  row's wash runs past the page's text edge so the text lines up with the
 *  title above it. */
function MessageListRow({
  conversation,
  label,
  inThread,
  text,
  when,
  onOpen,
  trailing,
}: {
  conversation: Parameters<typeof ConversationGlyph>[0]["conversation"];
  label: string;
  inThread: boolean;
  text: string;
  when: string;
  onOpen: () => void;
  /** An action beside the row, kept out of the row's own button. */
  trailing?: ReactNode;
}) {
  return (
    <li {...stylex.props(styles.item)}>
      <ListRow
        onClick={onOpen}
        variant="bare"
        xstyle={[
          styles.row,
          // The action stays beside the time, never waiting for a hover.
          trailing != null && styles.rowWithAction,
          focusStyles.ringInset,
        ]}
      >
        <span {...stylex.props(styles.glyph)}>
          <ConversationGlyph conversation={conversation} size={22} />
        </span>
        <span {...stylex.props(styles.body)}>
          <span {...stylex.props(styles.line)}>
            <span {...stylex.props(channelPage.groupTitle)}>{label}</span>
            {inThread && (
              <span {...stylex.props(channelPage.groupMeta, styles.shrink0)}>
                In a thread
              </span>
            )}
            <span
              {...stylex.props(
                channelPage.groupMeta,
                styles.shrink0,
                styles.when,
              )}
            >
              {when}
            </span>
          </span>
          <span {...stylex.props(styles.excerpt)}>
            <SlackText text={text} xstyle={styles.excerptText} muted />
          </span>
        </span>
      </ListRow>
      {trailing && <span {...stylex.props(styles.action)}>{trailing}</span>}
    </li>
  );
}

/**
 * Drafts & sent: what you left unsent in a message box, what Slack will send
 * later, and what you sent lately, newest first. A draft opens its conversation (or thread) with the
 * text back in the box.
 */
export function DraftsPage({ navigate }: { navigate: Navigate }) {
  const [tab, setTab] = useState<Tab>("drafts");
  const drafts = useChannelDrafts();
  const [sent, setSent] = useState<SentMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState<ScheduledMessage[] | null>(null);
  const [scheduledError, setScheduledError] = useState<string | null>(null);
  const { payload } = useSlackConversations();
  const conversations = payload?.conversations;

  function loadSent() {
    setError(null);
    return fetchSent()
      .then((body) => setSent(body.messages))
      .catch((e) => setError(errorMessage(e, "Couldn't load sent messages")));
  }

  function loadScheduled() {
    setScheduledError(null);
    return fetchScheduled()
      .then((body) => setScheduled(body.messages))
      .catch((e) =>
        setScheduledError(errorMessage(e, "Couldn't load scheduled messages")),
      );
  }

  // Scheduled is asked for each time it opens: Slack sends them meanwhile.
  const loadTab = useEffectEvent((which: Tab) => {
    if (which === "sent" && sent === null) void loadSent();
    if (which === "scheduled") void loadScheduled();
  });
  useEffect(() => {
    loadTab(tab);
  }, [tab]);

  async function cancel(message: ScheduledMessage) {
    const ok = await cancelScheduled(message.channelId, message.id)
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't cancel the scheduled message"), {
          variant: "error",
        });
        return false;
      });
    if (!ok) return;
    setScheduled((list) => list?.filter((m) => m.id !== message.id) ?? null);
    toast("Scheduled message cancelled");
  }

  const open = (channelId: string, thread?: string) =>
    navigate(
      thread
        ? { view: "channels", id: channelId, thread }
        : { view: "channels", id: channelId },
    );

  return (
    <Page
      title="Drafts & sent"
      controls={
        <UnderlineTabs.Root
          value={tab}
          onValueChange={(value) =>
            setTab(
              value === "sent"
                ? "sent"
                : value === "scheduled"
                  ? "scheduled"
                  : "drafts",
            )
          }
          label="Drafts and sent messages"
        >
          <UnderlineTabs.Tab value="drafts" count={drafts.length || undefined}>
            Drafts
          </UnderlineTabs.Tab>
          <UnderlineTabs.Tab
            value="scheduled"
            count={scheduled?.length || undefined}
          >
            Scheduled
          </UnderlineTabs.Tab>
          <UnderlineTabs.Tab value="sent">Sent</UnderlineTabs.Tab>
        </UnderlineTabs.Root>
      }
    >
      {tab === "drafts" ? (
        drafts.length ? (
          <ul {...stylex.props(styles.list)}>
            {drafts.map((draft) => {
              const { label, conversation } = conversationLabel(
                conversations,
                draft.channelId,
              );
              return (
                <MessageListRow
                  key={`${draft.channelId}:${draft.thread ?? ""}`}
                  conversation={conversation}
                  label={label}
                  inThread={!!draft.thread}
                  text={draft.text}
                  when={shortWhen(new Date(draft.at))}
                  onOpen={() => open(draft.channelId, draft.thread)}
                  trailing={
                    <Tooltip label="Delete draft">
                      <Button
                        variant="quiet"
                        size={isTouchPrimary ? "xl" : "sm"}
                        icon={TRASH_GLYPH}
                        aria-label={`Delete draft to ${label}`}
                        onClick={() =>
                          deleteDraft(draft.channelId, draft.thread)
                        }
                      />
                    </Tooltip>
                  }
                />
              );
            })}
          </ul>
        ) : (
          <EmptyState
            placement="page"
            icon={<IconPencil size={22} />}
            title="No drafts"
          >
            Anything you leave unsent in a message box waits here.
          </EmptyState>
        )
      ) : tab === "scheduled" ? (
        scheduled === null && !scheduledError ? (
          <ListSkeleton
            variant="bare"
            placement="page"
            lines={2}
            rows={6}
            label="Loading scheduled messages"
          />
        ) : scheduledError ? (
          <InlineAlert appearance="plain" onRetry={() => void loadScheduled()}>
            {scheduledError}
          </InlineAlert>
        ) : scheduled?.length ? (
          <ul {...stylex.props(styles.list)}>
            {scheduled.map((message) => {
              const { label, conversation } = conversationLabel(
                conversations,
                message.channelId,
              );
              return (
                <MessageListRow
                  key={message.id}
                  conversation={conversation}
                  label={label}
                  inThread={!!message.threadTs}
                  text={message.text}
                  when={scheduledWhen(message.postAt)}
                  onOpen={() => open(message.channelId, message.threadTs)}
                  trailing={
                    <Tooltip label="Cancel">
                      <Button
                        variant="quiet"
                        size={isTouchPrimary ? "xl" : "sm"}
                        icon={CANCEL_GLYPH}
                        aria-label={`Cancel scheduled message to ${label}`}
                        onClick={() => void cancel(message)}
                      />
                    </Tooltip>
                  }
                />
              );
            })}
          </ul>
        ) : (
          <EmptyState
            placement="page"
            icon={<IconClock size={22} />}
            title="Nothing scheduled"
          >
            Use the clock beside send to have a message go out later.
          </EmptyState>
        )
      ) : sent === null && !error ? (
        <ListSkeleton
          variant="bare"
          placement="page"
          lines={2}
          rows={6}
          label="Loading sent messages"
        />
      ) : error ? (
        <InlineAlert appearance="plain" onRetry={() => void loadSent()}>
          {error}
        </InlineAlert>
      ) : sent?.length ? (
        <ul {...stylex.props(styles.list)}>
          {sent.map((message) => {
            const { label, conversation } = conversationLabel(
              conversations,
              message.channelId,
              { name: message.channelName, isDirect: message.isDirect },
            );
            return (
              <MessageListRow
                key={`${message.channelId}:${message.ts}`}
                conversation={conversation}
                label={label}
                inThread={!!message.threadTs}
                text={message.text}
                when={shortWhen(new Date(Number(message.ts) * 1000))}
                onOpen={() => open(message.channelId, message.threadTs)}
              />
            );
          })}
        </ul>
      ) : (
        <EmptyState
          placement="page"
          icon={<IconSend size={22} />}
          title="Nothing sent yet"
        >
          Messages you send in Slack show here.
        </EmptyState>
      )}
    </Page>
  );
}

const styles = stylex.create({
  list: {
    margin: 0,
    display: "flex",
    listStyle: "none",
    flexDirection: "column",
    padding: 0,
    paddingBottom: space.s40,
  },
  item: { position: "relative" },
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
    textAlign: "left",
    marginInline: `calc(-1 * ${space.s12})`,
    width: channelScale.draftRowWidth,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s12,
    paddingBlock: space.s10,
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
  rowWithAction: { paddingRight: channelScale.draftActionRoom },
  /** The glyph drops a hair to sit on the title's line. */
  glyph: { paddingTop: stroke.hairline },
  body: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s2,
  },
  line: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  shrink0: { flexShrink: 0 },
  when: { marginLeft: "auto", fontVariantNumeric: "tabular-nums" },
  excerpt: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    minWidth: 0,
    color: color.dim,
  },
  excerptText: { color: color.dim },
  /** The row's action, beside the time on the row's far edge. */
  action: {
    position: "absolute",
    top: "50%",
    right: `calc(-1 * ${space.s12})`,
    translate: "0 -50%",
  },
});
