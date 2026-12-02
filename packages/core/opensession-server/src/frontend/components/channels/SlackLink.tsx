import type { ReactNode } from "react";
import type * as stylex from "@stylexjs/stylex";
import { useNavigation } from "../../hooks/useNavigation";
import { jumpKey, requestJump } from "../../lib/channel-jump";
import { parseSlackPermalink } from "../../lib/slack-permalink";

/** A link; one to a Slack conversation or message opens it in Channels,
 *  at the message, unless a modifier asks for the browser. */
export function SlackLink({
  href,
  look,
  children,
}: {
  href: string;
  /** The link's stylex.props. */
  look: ReturnType<typeof stylex.props>;
  children: ReactNode;
}) {
  const navigation = useNavigation();
  const target = parseSlackPermalink(href);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        if (!target || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        if (target.ts)
          requestJump(jumpKey(target.channelId, target.thread), target.ts);
        navigation.openChannels(target.channelId, target.thread);
      }}
      {...look}
    >
      {children}
    </a>
  );
}
