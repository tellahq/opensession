import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import {
  color,
  sidebarScale,
  space,
  text,
} from "../../ui/tokens.stylex";
import {
  SIDEBAR_DENSITY_VARS,
  SIDEBAR_NAV_X,
  SIDEBAR_PLACE_TITLE,
} from "../../lib/sidebar-classes";
import { useSlackConversations } from "../../lib/slack-conversations";
import { cn } from "../../ui/cn";
import { ConversationList } from "./ConversationList";

/**
 * The sidebar in the Channels place: its title, then the person's Slack
 * conversations. It takes the whole column, the way the session list does
 * in Sessions, and scrolls under the fixed title.
 */
export function ChannelsSidebar({
  density,
  activeId,
  onOpen,
}: {
  density: string;
  activeId?: string;
  onOpen: (id: string) => void;
}) {
  const { payload, error } = useSlackConversations(true);
  return (
    <nav
      aria-label="Channels"
      data-density={density}
      className={cn(
        classString(styles.nav),
        SIDEBAR_DENSITY_VARS,
        SIDEBAR_NAV_X,
      )}
    >
      <div
        className={cn(
          SIDEBAR_PLACE_TITLE,
          classString(styles.title),
        )}
      >
        Channels
      </div>
      <div {...stylex.props(styles.scroll)}>
        {payload && !payload.connected ? (
          <p {...stylex.props(styles.connect)}>
            Connect your Slack account to see your channels here.
          </p>
        ) : (
          <ConversationList
            conversations={payload?.conversations ?? []}
            activeId={activeId}
            loading={!payload && !error}
            error={error}
            onOpen={onOpen}
          />
        )}
      </div>
    </nav>
  );
}

const styles = stylex.create({
  nav: {
    display: "flex",
    minHeight: 0,
    width: "100%",
    flex: "1 1 0%",
    flexDirection: "column",
  },
  title: {
    display: "flex",
    height: sidebarScale.bandSlotVar,
    flexShrink: 0,
    alignItems: "center",
    paddingInline: space.s16,
  },
  scroll: {
    minHeight: 0,
    flex: "1 1 0%",
    overflowY: "auto",
    paddingInline: sidebarScale.navXVar,
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  /** On the rail, like the rows below would be. */
  connect: {
    paddingInline: sidebarScale.railPadVar,
    paddingTop: space.s8,
    fontSize: text.body,
    color: color.dim,
  },
});
