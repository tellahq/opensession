import { useEffect, useEffectEvent, useRef } from "react";
import type { Conversation, SearchResult } from "../lib/api/slack-channels";
import { jumpKey, requestJump } from "../lib/channel-jump";
import {
  directMessageAlerts,
  mentionAlerts,
  type ChannelAlert,
} from "../lib/channel-notify-model";
import { newestTs } from "../lib/channel-activity-model";
import { useHiddenChannels } from "../lib/channel-sections";
import { showAlert } from "../lib/notify";
import { useChannelMutes } from "../lib/channel-mute";
import { lightsUp, mentionsCount, muteOf } from "../lib/channel-mute-model";
import { useSlackConversations } from "../lib/slack-conversations";
import { useChannelActivity } from "./useChannelActivity";

/** A burst after being away announces a few, not dozens. */
const MAX_AT_ONCE = 3;

/**
 * Slack's default notifications, app-wide: a new direct or group message,
 * and a new mention of you anywhere. Hidden conversations and the one on
 * screen stay quiet. How (sound, banner, only when away) follows this
 * device's Settings, Notifications.
 */
export function useChannelNotifications(
  activeId: string | undefined,
  open: (channelId: string, thread?: string) => void,
): void {
  const { payload } = useSlackConversations();
  const hidden = useHiddenChannels();
  const mutes = useChannelMutes();
  const connected = !!payload?.connected;
  const { items } = useChannelActivity(connected);
  const previous = useRef<readonly Conversation[] | null>(null);
  const announced = useRef<string | null>(null);

  const announce = (alerts: ChannelAlert[]) => {
    for (const alert of alerts.slice(-MAX_AT_ONCE))
      showAlert({
        tag: alert.tag,
        title: alert.title,
        body: alert.body,
        onClick: () => {
          if (alert.ts)
            requestJump(jumpKey(alert.channelId, alert.thread), alert.ts);
          open(alert.channelId, alert.thread);
        },
      });
  };

  // Only a new answer from Slack is news; who is hidden and what is on
  // screen are read at that moment.
  const onConversations = useEffectEvent((next: readonly Conversation[]) => {
    announce(
      directMessageAlerts(previous.current, next, hidden, activeId).filter(
        (alert) => lightsUp(muteOf(mutes, alert.channelId)),
      ),
    );
    previous.current = next;
  });
  const conversations = payload?.conversations;
  useEffect(() => {
    if (conversations) onConversations(conversations);
  }, [conversations]);

  // Mentions are announced once each: the first answer only sets the mark.
  const onMentions = useEffectEvent((next: readonly SearchResult[]) => {
    announce(
      mentionAlerts(next, announced.current, hidden).filter(
        (alert) =>
          (alert.channelId !== activeId || alert.thread) &&
          mentionsCount(muteOf(mutes, alert.channelId)),
      ),
    );
    announced.current = newestTs(next) ?? announced.current ?? "0";
  });
  useEffect(() => {
    if (items) onMentions(items);
  }, [items]);
}
