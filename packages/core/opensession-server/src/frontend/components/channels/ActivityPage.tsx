import * as stylex from "@stylexjs/stylex";
import { channelPage } from "../../lib/channel-page";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import { useEffect, useState } from "react";
import { useChannelActivity } from "../../hooks/useChannelActivity";
import type { Route } from "../../lib/app-route";
import type { SearchResult } from "../../lib/api/slack-channels";
import { markActivitySeen, useActivitySeen } from "../../lib/channel-activity";
import { newestTs } from "../../lib/channel-activity-model";
import { jumpKey, requestJump } from "../../lib/channel-jump";
import { shortWhen, tsDate } from "../../lib/channel-messages";
import {
  conversationLabel,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { Dot } from "../../ui/status";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { IconBell } from "../icons";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { ConversationGlyph } from "./ConversationList";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const BELL_GLYPH = <IconBell size={22} />;

/**
 * Activity: messages that mention you, newest first, as Slack's Activity
 * lists them. Each names its conversation and opens there, at the message.
 * Opening the page marks them seen, which clears the count on its row;
 * mentions that came in since you last looked keep a dot.
 */
export function ActivityPage({ navigate }: { navigate: Navigate }) {
  const { items, error, reload } = useChannelActivity();
  const { payload } = useSlackConversations();
  // What was seen before this visit, so new mentions keep their dot while
  // the page is open.
  const seen = useActivitySeen();
  const newest = items ? newestTs(items) : undefined;
  useEffect(() => {
    if (newest) markActivitySeen(newest);
  }, [newest]);
  const [seenBefore] = useState(seen);

  function open(item: SearchResult) {
    requestJump(jumpKey(item.channelId, item.threadTs), item.message.ts);
    navigate(
      item.threadTs
        ? { view: "channels", id: item.channelId, thread: item.threadTs }
        : { view: "channels", id: item.channelId },
    );
  }

  return (
    <Page title="Activity">
      {items === null && !error ? (
        <ListSkeleton
          variant="bare"
          placement="page"
          lines={2}
          rows={6}
          label="Loading mentions"
        />
      ) : error && !items?.length ? (
        <InlineAlert appearance="plain" onRetry={reload}>
          {error}
        </InlineAlert>
      ) : !items?.length ? (
        <EmptyState placement="page" icon={BELL_GLYPH} title="No mentions">
          When someone mentions you, it shows here.
        </EmptyState>
      ) : (
        <div {...stylex.props(channelPage.groups)}>
          {items.map((item) => {
            const { label, conversation } = conversationLabel(
              payload?.conversations,
              item.channelId,
              { name: item.channelName, isDirect: item.isDirect },
            );
            const fresh =
              !seenBefore || Number(item.message.ts) > Number(seenBefore);
            return (
              <section
                key={`${item.channelId}:${item.message.ts}`}
                aria-label={`Mention in ${label}`}
                {...stylex.props(channelPage.group)}
              >
                <ListRow
                  onClick={() => open(item)}
                  variant="bare"
                  xstyle={[
                    channelPage.groupHead,
                    channelPage.hug,
                    focusStyles.ringInset,
                  ]}
                >
                  <ConversationGlyph conversation={conversation} size={20} />
                  <span {...stylex.props(channelPage.groupTitle)}>{label}</span>
                  <span {...stylex.props(channelPage.groupMeta)}>
                    {item.threadTs
                      ? "Mentioned you in a thread"
                      : "Mentioned you"}
                    {" · "}
                    {shortWhen(tsDate(item.message.ts))}
                  </span>
                  <Dot
                    tone="accent"
                    title={fresh ? "New" : undefined}
                    xstyle={fresh ? undefined : styles.hidden}
                  />
                </ListRow>
                <div {...stylex.props(channelPage.card)}>
                  <ChannelMessageRow
                    channelId={item.channelId}
                    message={item.message}
                    head
                    className={classString(channelPage.cardRow)}
                    inThread={!!item.threadTs}
                    onJump={() => open(item)}
                  />
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}

const styles = stylex.create({
  hidden: { visibility: "hidden" },
});
